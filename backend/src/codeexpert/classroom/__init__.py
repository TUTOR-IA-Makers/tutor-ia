"""The student side: classes, lists, materials, submissions and grades (docs/adr/0027, 0028).

Nothing here imports FastAPI. The grade is computed from the test cases (C1)
and the scope check (C2) only; no model call is anywhere on its path.
"""

from codeexpert.classroom.models import (
    Activity,
    ActivitySnapshot,
    CaseOutcome,
    Classroom,
    Enrollment,
    EvaluationMode,
    GradeResult,
    Material,
    MaterialFile,
    MaterialKind,
    Practice,
    Section,
    Submission,
    SubmissionState,
    Unit,
)
from codeexpert.classroom.store import ClassroomStore, LocalClassroomStore, build_classroom_store

__all__ = [
    "Activity",
    "ActivitySnapshot",
    "CaseOutcome",
    "Classroom",
    "ClassroomStore",
    "Enrollment",
    "EvaluationMode",
    "GradeResult",
    "LocalClassroomStore",
    "Material",
    "MaterialFile",
    "MaterialKind",
    "Practice",
    "Section",
    "Submission",
    "SubmissionState",
    "Unit",
    "build_classroom_store",
]
