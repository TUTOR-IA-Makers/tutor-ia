"""Where classes, enrolments, sections, lists, materials, activities and submissions are kept.

The same two backends as runs and accounts, chosen by the same `store_backend`
(docs/adr/0012): one JSON file for a laptop and the tests, Postgres in
production. The store keeps rows and answers compare-and-set; it judges no rule.
"""

import json
import threading
from datetime import datetime
from pathlib import Path
from typing import Protocol

from codeexpert.classroom.models import (
    PENDING_STATES,
    Activity,
    Classroom,
    Enrollment,
    Material,
    Practice,
    Section,
    Submission,
    SubmissionState,
    Unit,
)
from codeexpert.errors import ConfigurationError
from codeexpert.settings import Settings


class ClassroomStore(Protocol):
    # ── Classes and enrolments ────────────────────────────────────────────────

    def create_classroom(self, classroom: Classroom) -> bool:
        """Store a new class. `False` when its join code is already taken."""
        ...

    def get_classroom(self, classroom_id: str) -> Classroom | None: ...

    def classroom_by_code(self, join_code: str) -> Classroom | None: ...

    def classrooms_of_teacher(self, teacher_id: str) -> list[Classroom]:
        """The teacher's classes, newest first."""
        ...

    def enroll(self, enrollment: Enrollment) -> bool:
        """Add a student to a class. `False` when they already are in it."""
        ...

    def enrollments(self, classroom_id: str) -> list[Enrollment]:
        """The class's students, in the order they joined."""
        ...

    def classrooms_of_student(self, student_id: str) -> list[Classroom]:
        """The classes the student is in, newest enrolment first."""
        ...

    def is_enrolled(self, classroom_id: str, student_id: str) -> bool: ...

    # ── Sections, lists and materials ─────────────────────────────────────────

    def create_section(self, section: Section) -> None: ...

    def get_section(self, section_id: str) -> Section | None: ...

    def sections(self, classroom_id: str) -> list[Section]:
        """The class's sections, in their order."""
        ...

    def create_unit(self, unit: Unit) -> None: ...

    def get_unit(self, unit_id: str) -> Unit | None: ...

    def units(self, classroom_id: str) -> list[Unit]:
        """Every list of the class."""
        ...

    def section_units(self, section_id: str) -> list[Unit]:
        """The section's lists, in their order."""
        ...

    def create_material(self, material: Material, data: bytes | None = None) -> None:
        """Store a material, and the bytes of its file when it is one."""
        ...

    def get_material(self, material_id: str) -> Material | None: ...

    def materials(self, section_id: str) -> list[Material]:
        """The section's materials, in their order."""
        ...

    def material_file(self, material_id: str) -> bytes | None:
        """The uploaded file's bytes, or `None` when there is none."""
        ...

    def delete_material(self, material_id: str) -> bool:
        """Delete a material and its file. `False` when it did not exist."""
        ...

    # ── Activities ────────────────────────────────────────────────────────────

    def create_activity(self, activity: Activity) -> None: ...

    def get_activity(self, activity_id: str) -> Activity | None: ...

    def activities(self, classroom_id: str) -> list[Activity]:
        """The class's activities, newest first."""
        ...

    def unit_activities(self, unit_id: str) -> list[Activity]:
        """The list's activities, in their order."""
        ...

    # ── Submissions ───────────────────────────────────────────────────────────

    def create_submission(self, submission: Submission) -> None: ...

    def create_submission_within_limit(
        self, submission: Submission, since: datetime, limit: int
    ) -> bool:
        """Insert unless the student already sent `limit` submissions to this activity after `since`.

        Counting and inserting are one atomic step: checked separately,
        simultaneous requests would all see room and all get in. Returns
        whether the submission was stored.
        """
        ...

    def get_submission(self, submission_id: str) -> Submission | None: ...

    def save_submission(self, submission: Submission) -> None:
        """Overwrite a submission. Only the job grading it calls this."""
        ...

    def claim_submission(
        self, submission_id: str, expected: SubmissionState, new: SubmissionState, now: str
    ) -> bool:
        """Move the state from `expected` to `new` only if it is still `expected`.

        What keeps two graders — a request and the startup sweep — from grading
        the same submission twice.
        """
        ...

    def submissions(self, activity_id: str, student_id: str | None = None) -> list[Submission]:
        """The activity's submissions, newest first; only one student's when given."""
        ...

    def pending_submissions(self) -> list[Submission]:
        """Every submission still ENFILEIRADA or AVALIANDO, oldest first."""
        ...

    def delete_submissions_before(self, cutoff: datetime) -> int:
        """Delete submissions sent before `cutoff`; return how many. The retention sweep."""
        ...

    # ── Practice ──────────────────────────────────────────────────────────────

    def record_practice(self, practice: Practice) -> bool:
        """Store a solved practice. `False` when the student had already solved it."""
        ...

    def practiced(self, student_id: str) -> set[str]:
        """The ids of the activities whose practice the student solved."""
        ...


def _newest_first(items: list, key: str) -> list:
    return sorted(items, key=lambda item: getattr(item, key), reverse=True)


# One lock per file, not per instance. The API builds a store per request and
# grades in a background thread with another; a lock of their own would let both
# read, change and replace the same file at once.
_file_locks: dict[Path, threading.RLock] = {}
_file_locks_guard = threading.Lock()


def _lock_for(path: Path) -> threading.RLock:
    with _file_locks_guard:
        return _file_locks.setdefault(path.resolve(), threading.RLock())


class LocalClassroomStore:
    """One JSON file, for a laptop and the tests. Not for more than one process.

    Written through a temporary file and `replace`, like the account store, so
    a crash mid-write leaves the previous file.
    """

    def __init__(self, path: Path) -> None:
        self._path = path
        # Uploaded files sit beside the JSON, one per material, named by its id.
        self._files = path.parent / "materials"
        self._lock = _lock_for(path)

    def _load(self) -> dict:
        data = json.loads(self._path.read_text(encoding="utf-8")) if self._path.exists() else {}
        # Files written before lists existed lack the newer keys.
        for key in ("classrooms", "activities", "submissions", "sections", "units", "materials"):
            data.setdefault(key, {})
        data.setdefault("enrollments", [])
        data.setdefault("practices", [])
        return data

    def _save(self, data: dict) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self._path.with_suffix(".tmp")
        temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        temporary.replace(self._path)

    # ── Classes and enrolments ────────────────────────────────────────────────

    def create_classroom(self, classroom: Classroom) -> bool:
        with self._lock:
            data = self._load()
            if any(row["join_code"] == classroom.join_code for row in data["classrooms"].values()):
                return False
            data["classrooms"][classroom.id] = classroom.model_dump(mode="json")
            self._save(data)
            return True

    def get_classroom(self, classroom_id: str) -> Classroom | None:
        with self._lock:
            row = self._load()["classrooms"].get(classroom_id)
        return Classroom.model_validate(row) if row else None

    def classroom_by_code(self, join_code: str) -> Classroom | None:
        with self._lock:
            rows = self._load()["classrooms"].values()
        found = next((row for row in rows if row["join_code"] == join_code), None)
        return Classroom.model_validate(found) if found else None

    def classrooms_of_teacher(self, teacher_id: str) -> list[Classroom]:
        with self._lock:
            rows = self._load()["classrooms"].values()
        mine = [Classroom.model_validate(row) for row in rows if row["teacher_id"] == teacher_id]
        return _newest_first(mine, "created_at")

    def enroll(self, enrollment: Enrollment) -> bool:
        with self._lock:
            data = self._load()
            if any(
                row["classroom_id"] == enrollment.classroom_id
                and row["student_id"] == enrollment.student_id
                for row in data["enrollments"]
            ):
                return False
            data["enrollments"].append(enrollment.model_dump(mode="json"))
            self._save(data)
            return True

    def enrollments(self, classroom_id: str) -> list[Enrollment]:
        with self._lock:
            rows = self._load()["enrollments"]
        return [
            Enrollment.model_validate(row) for row in rows if row["classroom_id"] == classroom_id
        ]

    def classrooms_of_student(self, student_id: str) -> list[Classroom]:
        with self._lock:
            data = self._load()
        mine = sorted(
            (row for row in data["enrollments"] if row["student_id"] == student_id),
            key=lambda row: row["enrolled_at"],
            reverse=True,
        )
        return [
            Classroom.model_validate(data["classrooms"][row["classroom_id"]])
            for row in mine
            if row["classroom_id"] in data["classrooms"]
        ]

    def is_enrolled(self, classroom_id: str, student_id: str) -> bool:
        with self._lock:
            rows = self._load()["enrollments"]
        return any(
            row["classroom_id"] == classroom_id and row["student_id"] == student_id for row in rows
        )

    # ── Sections, lists and materials ─────────────────────────────────────────

    def create_section(self, section: Section) -> None:
        with self._lock:
            data = self._load()
            data["sections"][section.id] = section.model_dump(mode="json")
            self._save(data)

    def get_section(self, section_id: str) -> Section | None:
        with self._lock:
            row = self._load()["sections"].get(section_id)
        return Section.model_validate(row) if row else None

    def sections(self, classroom_id: str) -> list[Section]:
        with self._lock:
            rows = self._load()["sections"].values()
        found = [Section.model_validate(row) for row in rows if row["classroom_id"] == classroom_id]
        return sorted(found, key=lambda section: (section.position, section.created_at))

    def section_units(self, section_id: str) -> list[Unit]:
        with self._lock:
            rows = self._load()["units"].values()
        found = [Unit.model_validate(row) for row in rows if row["section_id"] == section_id]
        return sorted(found, key=lambda unit: unit.position)

    def create_unit(self, unit: Unit) -> None:
        with self._lock:
            data = self._load()
            data["units"][unit.id] = unit.model_dump(mode="json")
            self._save(data)

    def get_unit(self, unit_id: str) -> Unit | None:
        with self._lock:
            row = self._load()["units"].get(unit_id)
        return Unit.model_validate(row) if row else None

    def units(self, classroom_id: str) -> list[Unit]:
        with self._lock:
            rows = self._load()["units"].values()
        found = [Unit.model_validate(row) for row in rows if row["classroom_id"] == classroom_id]
        return sorted(found, key=lambda unit: (unit.position, unit.created_at))

    def create_material(self, material: Material, data: bytes | None = None) -> None:
        with self._lock:
            if data is not None:
                self._files.mkdir(parents=True, exist_ok=True)
                (self._files / material.id).write_bytes(data)
            stored = self._load()
            stored["materials"][material.id] = material.model_dump(mode="json")
            self._save(stored)

    def get_material(self, material_id: str) -> Material | None:
        with self._lock:
            row = self._load()["materials"].get(material_id)
        return Material.model_validate(row) if row else None

    def materials(self, section_id: str) -> list[Material]:
        with self._lock:
            rows = self._load()["materials"].values()
        found = [Material.model_validate(row) for row in rows if row["section_id"] == section_id]
        return sorted(found, key=lambda material: material.position)

    def material_file(self, material_id: str) -> bytes | None:
        path = self._files / material_id
        with self._lock:
            return path.read_bytes() if path.is_file() else None

    def delete_material(self, material_id: str) -> bool:
        with self._lock:
            data = self._load()
            if data["materials"].pop(material_id, None) is None:
                return False
            self._save(data)
            (self._files / material_id).unlink(missing_ok=True)
            return True

    # ── Activities ────────────────────────────────────────────────────────────

    def create_activity(self, activity: Activity) -> None:
        with self._lock:
            data = self._load()
            data["activities"][activity.id] = activity.model_dump(mode="json")
            self._save(data)

    def get_activity(self, activity_id: str) -> Activity | None:
        with self._lock:
            row = self._load()["activities"].get(activity_id)
        return Activity.model_validate(row) if row else None

    def activities(self, classroom_id: str) -> list[Activity]:
        with self._lock:
            rows = self._load()["activities"].values()
        found = [
            Activity.model_validate(row) for row in rows if row["classroom_id"] == classroom_id
        ]
        return _newest_first(found, "published_at")

    def unit_activities(self, unit_id: str) -> list[Activity]:
        with self._lock:
            rows = self._load()["activities"].values()
        found = [Activity.model_validate(row) for row in rows if row.get("unit_id") == unit_id]
        return sorted(found, key=lambda activity: activity.position)

    # ── Submissions ───────────────────────────────────────────────────────────

    def create_submission(self, submission: Submission) -> None:
        self.save_submission(submission)

    def create_submission_within_limit(
        self, submission: Submission, since: datetime, limit: int
    ) -> bool:
        with self._lock:
            recent = [
                row
                for row in self._load()["submissions"].values()
                if row["activity_id"] == submission.activity_id
                and row["student_id"] == submission.student_id
                and datetime.fromisoformat(row["submitted_at"]) > since
            ]
            if len(recent) >= limit:
                return False
            self.save_submission(submission)  # same RLock: count and insert stay one step
            return True

    def get_submission(self, submission_id: str) -> Submission | None:
        with self._lock:
            row = self._load()["submissions"].get(submission_id)
        return Submission.model_validate(row) if row else None

    def save_submission(self, submission: Submission) -> None:
        with self._lock:
            data = self._load()
            data["submissions"][submission.id] = submission.model_dump(mode="json")
            self._save(data)

    def claim_submission(
        self, submission_id: str, expected: SubmissionState, new: SubmissionState, now: str
    ) -> bool:
        with self._lock:
            data = self._load()
            row = data["submissions"].get(submission_id)
            if row is None or row["state"] != expected.value:
                return False
            row["state"], row["updated_at"] = new.value, now
            self._save(data)
            return True

    def submissions(self, activity_id: str, student_id: str | None = None) -> list[Submission]:
        with self._lock:
            rows = self._load()["submissions"].values()
        found = [
            Submission.model_validate(row)
            for row in rows
            if row["activity_id"] == activity_id
            and (student_id is None or row["student_id"] == student_id)
        ]
        return _newest_first(found, "submitted_at")

    def pending_submissions(self) -> list[Submission]:
        with self._lock:
            rows = self._load()["submissions"].values()
        pending = [
            Submission.model_validate(row)
            for row in rows
            if SubmissionState(row["state"]) in PENDING_STATES
        ]
        return sorted(pending, key=lambda submission: submission.submitted_at)

    def delete_submissions_before(self, cutoff: datetime) -> int:
        with self._lock:
            data = self._load()
            expired = [
                key
                for key, row in data["submissions"].items()
                if datetime.fromisoformat(row["submitted_at"]) < cutoff
            ]
            for key in expired:
                del data["submissions"][key]
            if expired:
                self._save(data)
            return len(expired)

    # ── Practice ──────────────────────────────────────────────────────────────

    def record_practice(self, practice: Practice) -> bool:
        with self._lock:
            data = self._load()
            if any(
                row["activity_id"] == practice.activity_id
                and row["student_id"] == practice.student_id
                for row in data["practices"]
            ):
                return False
            data["practices"].append(practice.model_dump())
            self._save(data)
            return True

    def practiced(self, student_id: str) -> set[str]:
        with self._lock:
            rows = self._load()["practices"]
        return {row["activity_id"] for row in rows if row["student_id"] == student_id}


_postgres_stores: dict[str, ClassroomStore] = {}


def build_classroom_store(settings: Settings) -> ClassroomStore:
    """The same backend as runs and accounts: `store_backend` decides all three."""
    if settings.store_backend == "local":
        # Beside the runs, like accounts.json, so a test's tmp_path holds it too.
        return LocalClassroomStore(settings.workspace_root.parent / "classroom.json")
    if settings.database_url is None or not settings.database_url.get_secret_value().strip():
        raise ConfigurationError(
            "CODEEXPERT_STORE_BACKEND=postgres needs CODEEXPERT_DATABASE_URL, or the "
            "secret file /run/secrets/codeexpert_database_url."
        )
    dsn = settings.database_url.get_secret_value()
    if dsn not in _postgres_stores:
        from codeexpert.classroom.postgres import PostgresClassroomStore

        _postgres_stores[dsn] = PostgresClassroomStore(dsn)
    return _postgres_stores[dsn]
