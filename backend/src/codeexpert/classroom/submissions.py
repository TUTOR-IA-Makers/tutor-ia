"""Submissions: the hourly limit, grading outside the request and retention (ADR-0027).

Grading runs here, outside the request, so a future worker process can run the
same functions: the same reason `generation.job` lives below `api`.
"""

import logging
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from codeexpert.accounts import Account
from codeexpert.classroom.grading import grade_submission
from codeexpert.classroom.models import (
    Activity,
    Submission,
    SubmissionState,
)
from codeexpert.classroom.service import (
    new_id,
    not_found,
    now_iso,
)
from codeexpert.classroom.store import ClassroomStore
from codeexpert.errors import TooManyRequestsError
from codeexpert.execution import CodeRunner

logger = logging.getLogger(__name__)

SUBMISSION_WINDOW = timedelta(hours=1)

# Student-facing, Portuguese, never the exception text: a stack trace or a
# sandbox's error body is not something to show a student.
INFRA_REASON = (
    "Não foi possível avaliar o envio agora, por um problema do servidor. Isso não conta como "
    "nota: envie de novo em alguns minutos."
)


def submit(
    store: ClassroomStore,
    activity: Activity,
    student: Account,
    source: str,
    *,
    hourly_limit: int,
    now: datetime | None = None,
) -> Submission:
    """Record a student's code as `ENFILEIRADA`. Grading is `evaluate`'s job.

    Each submission compiles and runs code, so a student may send `hourly_limit`
    per activity in any hour. The limit protects the sandbox, not the grade:
    every submission is kept and graded.
    """
    now = now or datetime.now(UTC)
    since = now - SUBMISSION_WINDOW
    stamp = now.isoformat()
    submission = Submission(
        id=new_id(),
        activity_id=activity.id,
        classroom_id=activity.classroom_id,
        student_id=student.id,
        student_name=student.name,
        source=source,
        submitted_at=stamp,
        updated_at=stamp,
    )
    # The store counts and inserts in one step, so simultaneous requests cannot
    # all slip under the limit.
    if not store.create_submission_within_limit(submission, since, hourly_limit):
        raise TooManyRequestsError(
            f"Limit of {hourly_limit} submissions per hour for this activity reached.",
            _retry_after(store, activity, student, hourly_limit, now),
        )
    logger.info("Submission %s queued for activity %s", submission.id, activity.id)
    return submission


def _retry_after(
    store: ClassroomStore, activity: Activity, student: Account, hourly_limit: int, now: datetime
) -> int:
    """Seconds until the oldest submission inside the window leaves it and frees a slot."""
    since = now - SUBMISSION_WINDOW
    recent = sorted(
        stamp
        for stamp in (
            datetime.fromisoformat(item.submitted_at)
            for item in store.submissions(activity.id, student.id)
        )
        if stamp > since
    )
    if len(recent) < hourly_limit:  # a slot freed up since the refusal
        return 1
    oldest = recent[len(recent) - hourly_limit]
    return max(1, int((oldest + SUBMISSION_WINDOW - now).total_seconds()) + 1)


def submission_for(store: ClassroomStore, submission_id: str, account: Account) -> Submission:
    """The submission, if it is this student's own or from a class this teacher runs."""
    submission = store.get_submission(submission_id)
    if submission is None:
        raise not_found("Submission", submission_id)
    if submission.student_id == account.id:
        return submission
    classroom = store.get_classroom(submission.classroom_id)
    if classroom is None or classroom.teacher_id != account.id:
        raise not_found("Submission", submission_id)
    return submission


def evaluate(store: ClassroomStore, submission_id: str, runner: CodeRunner) -> Submission | None:
    """Grade one queued submission. Never raises: a failure is a state (RN-ARQ-03).

    Returns `None` when another grader already claimed it. Any error that is not
    the student's code — the runner missing, the sandbox down, a bug here —
    leaves the submission `FALHA_INFRA` with no grade, and the student sends it
    again. A compilation error is not one of those: it is graded.
    """
    if not store.claim_submission(
        submission_id, SubmissionState.ENFILEIRADA, SubmissionState.AVALIANDO, now_iso()
    ):
        return None
    submission = store.get_submission(submission_id)
    if submission is None:  # deleted by the retention sweep in between
        return None
    activity = store.get_activity(submission.activity_id)
    try:
        if activity is None:
            raise LookupError(f"activity {submission.activity_id} is gone")
        result = grade_submission(submission.source, activity.snapshot, runner)
    except Exception:
        logger.exception("Submission %s could not be graded", submission_id)
        failed = submission.model_copy(
            update={
                "state": SubmissionState.FALHA_INFRA,
                "failure_reason": INFRA_REASON,
                "updated_at": now_iso(),
            }
        )
        store.save_submission(failed)
        return failed
    graded = submission.model_copy(
        update={"state": SubmissionState.AVALIADA, "result": result, "updated_at": now_iso()}
    )
    store.save_submission(graded)
    logger.info("Submission %s graded %.2f", submission_id, result.grade)
    return graded


def requeue_interrupted(store: ClassroomStore) -> list[str]:
    """Put back in the queue what a previous process was grading when it stopped.

    Called once at startup, when nothing in this process can be grading yet.
    Grading is deterministic and costs no model call, so it simply runs again.
    """
    requeued = []
    for submission in store.pending_submissions():
        if submission.state is SubmissionState.AVALIANDO and store.claim_submission(
            submission.id, SubmissionState.AVALIANDO, SubmissionState.ENFILEIRADA, now_iso()
        ):
            requeued.append(submission.id)
    return requeued


def grade_pending(store: ClassroomStore, runner: CodeRunner) -> int:
    """Grade every queued submission, oldest first. Returns how many it graded."""
    graded = 0
    for submission in store.pending_submissions():
        if submission.state is SubmissionState.ENFILEIRADA and evaluate(
            store, submission.id, runner
        ):
            graded += 1
    return graded


def purge_expired_submissions(
    store: ClassroomStore, retention_days: int, now: datetime | None = None
) -> int:
    """Delete submissions older than the retention period. A student's code is personal data."""
    cutoff = (now or datetime.now(UTC)) - timedelta(days=retention_days)
    deleted = store.delete_submissions_before(cutoff)
    if deleted:
        logger.info("Deleted %d submission(s) past the %d-day retention", deleted, retention_days)
    return deleted


def best_grade(submissions: Sequence[Submission]) -> float | None:
    """The best graded submission's grade, or `None` when none was graded yet.

    The best and not the last: a student who tries again after a correct
    answer should not lose it. A choice for the teachers to confirm (ADR-0027).
    """
    grades = [
        submission.result.grade
        for submission in submissions
        if submission.state is SubmissionState.AVALIADA and submission.result is not None
    ]
    return max(grades) if grades else None
