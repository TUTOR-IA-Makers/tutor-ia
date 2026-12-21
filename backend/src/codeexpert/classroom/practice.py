"""Practice: predicting the output of an activity's public example (ADR-0029).

Nothing here touches a grade or a submission.
"""

import logging

from codeexpert.accounts import Account
from codeexpert.classroom.models import (
    Activity,
    Practice,
)
from codeexpert.classroom.service import now_iso
from codeexpert.classroom.store import ClassroomStore
from codeexpert.domain import CaseVisibility
from codeexpert.errors import ValidationFailedError

logger = logging.getLogger(__name__)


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
