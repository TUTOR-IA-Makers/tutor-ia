"""The rules of classes, sections, lists, materials, activities and submissions (ADR-0027, 0028).

No HTTP in sight.

The routes in `codeexpert.api.routes.classroom` translate requests into these
calls. Grading runs here too, outside the request, so a future worker process
can run the same functions — the same reason `generation.job` lives below `api`.
"""

import logging
import secrets
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from pathlib import PurePosixPath
from urllib.parse import urlsplit

from codeexpert.accounts import Account
from codeexpert.classroom.grading import grade_submission
from codeexpert.classroom.models import (
    Activity,
    ActivitySnapshot,
    Classroom,
    Enrollment,
    Material,
    MaterialFile,
    MaterialKind,
    Practice,
    Section,
    Submission,
    SubmissionState,
    Unit,
)
from codeexpert.classroom.store import ClassroomStore
from codeexpert.domain import CaseVisibility, Constraints, QuestionState, Statement, TestCase
from codeexpert.errors import (
    ConfigurationError,
    InvalidTransitionError,
    NotFoundError,
    TooManyRequestsError,
    ValidationFailedError,
)
from codeexpert.execution import CodeRunner
from codeexpert.lifecycle import check_approvable

logger = logging.getLogger(__name__)

# No 0/O or 1/I: a code is read aloud in class and copied from a projector.
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 6
_CODE_ATTEMPTS = 5
SUBMISSION_WINDOW = timedelta(hours=1)

# Student-facing, Portuguese, never the exception text: a stack trace or a
# sandbox's error body is not something to show a student.
INFRA_REASON = (
    "Não foi possível avaliar o envio agora, por um problema do servidor. Isso não conta como "
    "nota: envie de novo em alguns minutos."
)


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


def new_id() -> str:
    return uuid.uuid4().hex


def new_join_code() -> str:
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LENGTH))


def normalise_join_code(code: str) -> str:
    return code.strip().upper()


# ── Classes ───────────────────────────────────────────────────────────────────


def create_classroom(store: ClassroomStore, teacher: Account, name: str) -> Classroom:
    """A new class with a fresh join code. Retries the rare code collision."""
    for _ in range(_CODE_ATTEMPTS):
        classroom = Classroom(
            id=new_id(),
            name=name,
            teacher_id=teacher.id,
            teacher_name=teacher.name,
            join_code=new_join_code(),
            created_at=now_iso(),
        )
        if store.create_classroom(classroom):
            logger.info("Classroom %s created", classroom.id)
            return classroom
    # 32^6 codes: reaching this means the store is refusing every insert.
    raise ConfigurationError("Could not find a free join code for the class. Try again.")


def _not_found(kind: str, identifier: str) -> NotFoundError:
    return NotFoundError(f"{kind} '{identifier}' not found.")


def classroom_of_teacher(store: ClassroomStore, classroom_id: str, teacher: Account) -> Classroom:
    """The class, if this teacher runs it. Another teacher's class is a 404."""
    classroom = store.get_classroom(classroom_id)
    if classroom is None or classroom.teacher_id != teacher.id:
        raise _not_found("Class", classroom_id)
    return classroom


def classroom_of_student(store: ClassroomStore, classroom_id: str, student: Account) -> Classroom:
    """The class, if this student is in it. A class they are not in is a 404."""
    classroom = store.get_classroom(classroom_id)
    if classroom is None or not store.is_enrolled(classroom_id, student.id):
        raise _not_found("Class", classroom_id)
    return classroom


def join_classroom(store: ClassroomStore, student: Account, join_code: str) -> Classroom:
    """Enrol the student in the class with this code. Joining twice is not an error."""
    classroom = store.classroom_by_code(normalise_join_code(join_code))
    if classroom is None:
        raise NotFoundError("No class has this code. Check it with your teacher.")
    store.enroll(
        Enrollment(
            classroom_id=classroom.id,
            student_id=student.id,
            student_name=student.name,
            enrolled_at=now_iso(),
        )
    )
    return classroom


# ── Sections and lists ────────────────────────────────────────────────────────


def create_section(
    store: ClassroomStore, classroom: Classroom, title: str, description: str = ""
) -> Section:
    """A new section at the end of the class."""
    existing = store.sections(classroom.id)
    section = Section(
        id=new_id(),
        classroom_id=classroom.id,
        title=title,
        description=description,
        position=max((item.position for item in existing), default=-1) + 1,
        created_at=now_iso(),
    )
    store.create_section(section)
    logger.info("Section %s created in classroom %s", section.id, classroom.id)
    return section


def section_of_teacher(store: ClassroomStore, section_id: str, teacher: Account) -> Section:
    section = store.get_section(section_id)
    if section is None:
        raise _not_found("Section", section_id)
    classroom_of_teacher(store, section.classroom_id, teacher)
    return section


def section_position(store: ClassroomStore, section_id: str) -> int:
    """After the last item of the section, whether it is a list or a material."""
    positions = [item.position for item in store.section_units(section_id)]
    positions += [item.position for item in store.materials(section_id)]
    return max(positions, default=-1) + 1


def create_unit(store: ClassroomStore, section: Section, title: str, description: str = "") -> Unit:
    """A new list of questions at the end of the section."""
    unit = Unit(
        id=new_id(),
        classroom_id=section.classroom_id,
        section_id=section.id,
        title=title,
        description=description,
        position=section_position(store, section.id),
        created_at=now_iso(),
    )
    store.create_unit(unit)
    logger.info("Unit %s created in section %s", unit.id, section.id)
    return unit


def unit_of_teacher(store: ClassroomStore, unit_id: str, teacher: Account) -> Unit:
    unit = store.get_unit(unit_id)
    if unit is None:
        raise _not_found("List", unit_id)
    classroom_of_teacher(store, unit.classroom_id, teacher)
    return unit


def unit_of_student(store: ClassroomStore, unit_id: str, student: Account) -> Unit:
    unit = store.get_unit(unit_id)
    if unit is None or not store.is_enrolled(unit.classroom_id, student.id):
        raise _not_found("List", unit_id)
    return unit


def next_position(store: ClassroomStore, unit_id: str) -> int:
    """After the last question of the list."""
    return max((item.position for item in store.unit_activities(unit_id)), default=-1) + 1


# ── Materials ─────────────────────────────────────────────────────────────────

# What a teacher may upload, by extension, and the type it is served as. The
# type comes from this table, never from the browser, and the first bytes must
# agree with it: a page renamed `.pdf` is refused, not served (docs/adr/0028).
_ZIP, _PDF = b"PK\x03\x04", b"%PDF-"
_OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"  # .ppt and .doc
_TEXT = None  # must decode as UTF-8 instead
FILE_TYPES: dict[str, tuple[str, tuple[bytes, ...] | None]] = {
    "pdf": ("application/pdf", (_PDF,)),
    "pptx": (
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        (_ZIP,),
    ),
    "ppt": ("application/vnd.ms-powerpoint", (_OLE,)),
    "odp": ("application/vnd.oasis.opendocument.presentation", (_ZIP,)),
    "docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        (_ZIP,),
    ),
    "png": ("image/png", (b"\x89PNG\r\n\x1a\n",)),
    "jpg": ("image/jpeg", (b"\xff\xd8\xff",)),
    "jpeg": ("image/jpeg", (b"\xff\xd8\xff",)),
    "txt": ("text/plain; charset=utf-8", _TEXT),
    "c": ("text/plain; charset=utf-8", _TEXT),
    "h": ("text/plain; charset=utf-8", _TEXT),
}


def _material(
    section: Section, store: ClassroomStore, title: str, kind: MaterialKind, **fields
) -> Material:
    return Material(
        id=new_id(),
        classroom_id=section.classroom_id,
        section_id=section.id,
        title=title,
        kind=kind,
        position=section_position(store, section.id),
        created_at=now_iso(),
        **fields,
    )


def add_link(
    store: ClassroomStore, section: Section, title: str, url: str, body: str = ""
) -> Material:
    """A link to slides, a video or a page elsewhere. Only http and https."""
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.netloc:
        raise ValidationFailedError("The link must start with http:// or https://.")
    material = _material(section, store, title, MaterialKind.LINK, url=url.strip(), body=body)
    store.create_material(material)
    return material


def add_text(store: ClassroomStore, section: Section, title: str, body: str) -> Material:
    """A note written in the platform: instructions, a summary, a reading guide."""
    if not body.strip():
        raise ValidationFailedError("Write the text of the material.")
    material = _material(section, store, title, MaterialKind.TEXTO, body=body)
    store.create_material(material)
    return material


def file_type(filename: str, data: bytes) -> str:
    """The content type to serve this upload as, or a refusal saying what is accepted."""
    extension = PurePosixPath(filename).suffix.lower().lstrip(".")
    known = FILE_TYPES.get(extension)
    accepted = ", ".join(sorted(FILE_TYPES))
    if known is None:
        raise ValidationFailedError(f"Files of this type are not accepted. Accepted: {accepted}.")
    content_type, signatures = known
    if signatures is None:
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            raise ValidationFailedError("A text file must be UTF-8.") from None
    elif not data.startswith(signatures):
        raise ValidationFailedError(f"The file's content is not a valid .{extension}.")
    return content_type


def add_file(
    store: ClassroomStore, section: Section, title: str, filename: str, data: bytes
) -> Material:
    """An uploaded file: slides, a PDF, an image. The size limit is the route's."""
    if not data:
        raise ValidationFailedError("The file is empty.")
    name = PurePosixPath(filename.replace("\\", "/")).name.strip() or "arquivo"
    content_type = file_type(name, data)
    material = _material(
        section,
        store,
        title or name,
        MaterialKind.ARQUIVO,
        file=MaterialFile(name=name, content_type=content_type, size=len(data)),
    )
    store.create_material(material, data)
    logger.info(
        "File material %s (%d bytes) added to section %s", material.id, len(data), section.id
    )
    return material


def material_for(store: ClassroomStore, material_id: str, account: Account) -> Material:
    """The material, if the account runs its class or is enrolled in it."""
    material = store.get_material(material_id)
    if material is None:
        raise _not_found("Material", material_id)
    classroom = store.get_classroom(material.classroom_id)
    if classroom is None or (
        classroom.teacher_id != account.id and not store.is_enrolled(classroom.id, account.id)
    ):
        raise _not_found("Material", material_id)
    return material


def delete_material(store: ClassroomStore, material_id: str, teacher: Account) -> None:
    material = store.get_material(material_id)
    if material is None:
        raise _not_found("Material", material_id)
    classroom_of_teacher(store, material.classroom_id, teacher)
    store.delete_material(material_id)


# ── Activities ────────────────────────────────────────────────────────────────


def publish_activity(
    store: ClassroomStore,
    unit: Unit,
    *,
    question_id: str,
    state: QuestionState,
    statement: Statement,
    constraints: Constraints | None,
    testcases: Sequence[TestCase],
    scope_penalty: float,
) -> Activity:
    """Publish an approved question in a class, frozen as it is now (RN-ARQ-01).

    Only `APROVADA`: nothing a teacher has not reviewed reaches a student, the
    same rule the export keeps (docs/adr/0024). The same question may be
    published again — in another class, or in the same one after an edit — and
    each publication is its own snapshot.
    """
    if state is not QuestionState.APROVADA:
        raise InvalidTransitionError(
            f"Question '{question_id}' is {state}; only APROVADA questions can be published."
        )
    check_approvable(question_id, testcases)
    activity = Activity(
        id=new_id(),
        classroom_id=unit.classroom_id,
        unit_id=unit.id,
        position=next_position(store, unit.id),
        title=statement.name or "Questão sem título",
        published_at=now_iso(),
        snapshot=ActivitySnapshot(
            question_id=question_id,
            statement=statement,
            constraints=constraints or Constraints(),
            testcases=list(testcases),
            scope_penalty=scope_penalty,
        ),
    )
    store.create_activity(activity)
    logger.info("Question %s published as activity %s", question_id, activity.id)
    return activity


def activity_of_teacher(store: ClassroomStore, activity_id: str, teacher: Account) -> Activity:
    activity = store.get_activity(activity_id)
    if activity is None:
        raise _not_found("Activity", activity_id)
    classroom_of_teacher(store, activity.classroom_id, teacher)
    return activity


def activity_of_student(store: ClassroomStore, activity_id: str, student: Account) -> Activity:
    activity = store.get_activity(activity_id)
    if activity is None or not store.is_enrolled(activity.classroom_id, student.id):
        raise _not_found("Activity", activity_id)
    return activity


# ── Submissions ───────────────────────────────────────────────────────────────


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
    recent = sorted(
        datetime.fromisoformat(submission.submitted_at)
        for submission in store.submissions(activity.id, student.id)
        if datetime.fromisoformat(submission.submitted_at) > since
    )
    if len(recent) >= hourly_limit:
        oldest = recent[len(recent) - hourly_limit]
        retry_after = max(1, int((oldest + SUBMISSION_WINDOW - now).total_seconds()) + 1)
        raise TooManyRequestsError(
            f"Limit of {hourly_limit} submissions per hour for this activity reached.",
            retry_after,
        )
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
    store.create_submission(submission)
    logger.info("Submission %s queued for activity %s", submission.id, activity.id)
    return submission


def submission_for(store: ClassroomStore, submission_id: str, account: Account) -> Submission:
    """The submission, if it is this student's own or from a class this teacher runs."""
    submission = store.get_submission(submission_id)
    if submission is None:
        raise _not_found("Submission", submission_id)
    if submission.student_id == account.id:
        return submission
    classroom = store.get_classroom(submission.classroom_id)
    if classroom is None or classroom.teacher_id != account.id:
        raise _not_found("Submission", submission_id)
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


# ── Practice ──────────────────────────────────────────────────────────────────


def _lines(text: str) -> list[str]:
    # Spaces at the ends of a line and blank lines at the end do not count, nor
    # how many spaces separate two values: the student is reading the example,
    # not formatting it.
    return [" ".join(line.split()) for line in text.strip().splitlines()]


def practice_example(
    store: ClassroomStore, activity: Activity, student: Account, answer: str
) -> tuple[bool, bool]:
    """Check the student's prediction of the first public example's output.

    Only a public case is used, the one the activity already shows, so nothing
    private leaves the server (docs/adr/0029). Returns `(correct, new)`: `new`
    when this solve is the student's first for the activity. Nothing here
    touches a grade or a submission.
    """
    example = next(
        (case for case in activity.snapshot.testcases if case.visibility is CaseVisibility.PUBLICO),
        None,
    )
    if example is None:
        raise ValidationFailedError(f"Activity '{activity.id}' has no public example.")
    correct = _lines(answer) == _lines(example.output)
    if not correct:
        return False, False
    new = store.record_practice(
        Practice(
            activity_id=activity.id,
            classroom_id=activity.classroom_id,
            student_id=student.id,
            solved_at=now_iso(),
        )
    )
    if new:
        logger.info("Practice of activity %s solved by a student", activity.id)
    return True, new
