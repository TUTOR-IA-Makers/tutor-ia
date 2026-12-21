"""Submissions and practice: what a student sends and how it comes back (docs/adr/0027, 0029).

A submission is queued and graded in a background task, like generation; the
client polls it. Practice compares a prediction with the public example and
never touches a grade.
"""

from fastapi import APIRouter, BackgroundTasks, Depends, status

from codeexpert.api import classroom_views as views
from codeexpert.api.classroom_schemas import (
    PracticeCreate,
    PracticeResult,
    SubmissionCreate,
    SubmissionView,
)
from codeexpert.api.deps import (
    ClassroomStoreDep,
    CurrentAccount,
    CurrentStudent,
    SettingsDep,
    SubmissionRunnerDep,
    require_web_client,
)
from codeexpert.classroom import (
    practice,
    submissions,
)
from codeexpert.classroom import service as classes
from codeexpert.errors import (
    PayloadTooLargeError,
)

router = APIRouter(prefix="/api/v1", tags=["classroom"], dependencies=[Depends(require_web_client)])


@router.post("/activities/{activity_id}/practice", response_model=PracticeResult)
def practice_activity(
    activity_id: str, body: PracticeCreate, store: ClassroomStoreDep, student: CurrentStudent
) -> PracticeResult:
    """Check the student's prediction of the public example's output (docs/adr/0029).

    Practice only: the grade, the submissions and the answered count stay as
    they are. A right answer is remembered, once, for the reading achievement.
    """
    activity = classes.activity_of_student(store, activity_id, student)
    correct, first_time = practice.practice_example(store, activity, student, body.answer)
    return PracticeResult(correct=correct, first_time=first_time)


# ── Submissions ───────────────────────────────────────────────────────────────


@router.post(
    "/activities/{activity_id}/submissions",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=SubmissionView,
)
def create_submission(
    activity_id: str,
    body: SubmissionCreate,
    background: BackgroundTasks,
    store: ClassroomStoreDep,
    runner: SubmissionRunnerDep,
    student: CurrentStudent,
    settings: SettingsDep,
) -> SubmissionView:
    """Queue the student's code and answer at once; poll the submission for the grade.

    Without a sandbox configured this is a 503 before anything is stored: the
    runner dependency refuses first (docs/adr/0027).
    """
    activity = classes.activity_of_student(store, activity_id, student)
    if len(body.source.encode("utf-8")) > settings.submission_max_bytes:
        raise PayloadTooLargeError(
            f"The code is larger than {settings.submission_max_bytes} bytes."
        )
    submission = submissions.submit(
        store, activity, student, body.source, hourly_limit=settings.submission_hourly_limit
    )
    background.add_task(submissions.evaluate, store, submission.id, runner)
    return views.submission_view(store, submission, student)


@router.get("/submissions/{submission_id}", response_model=SubmissionView)
def get_submission(
    submission_id: str, store: ClassroomStoreDep, account: CurrentAccount
) -> SubmissionView:
    """A submission and its grade: the student's own, or one from the teacher's class."""
    submission = submissions.submission_for(store, submission_id, account)
    return views.submission_view(store, submission, account)
