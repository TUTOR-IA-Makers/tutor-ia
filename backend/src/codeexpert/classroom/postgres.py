"""Classes, activities and submissions in Postgres, beside runs and accounts (docs/adr/0027).

Its own pool and schema file, like the account store: a separate concern that
can change without touching the others.
"""

from datetime import UTC, datetime
from importlib import resources
from typing import Any

from psycopg import Connection, errors
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from codeexpert.classroom.models import (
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

_TIMES = ("created_at", "enrolled_at", "published_at", "submitted_at", "updated_at")


def _row(row: dict[str, Any]) -> dict[str, Any]:
    # timestamptz comes back in the session's zone; the models carry UTC ISO text.
    return {
        key: value.astimezone(UTC).isoformat()
        if key in _TIMES and isinstance(value, datetime)
        else value
        for key, value in row.items()
    }


class PostgresClassroomStore:
    def __init__(self, dsn: str) -> None:
        self._pool = ConnectionPool(dsn, min_size=1, max_size=5, open=True)
        schema = (resources.files("codeexpert.classroom") / "schema.sql").read_text(
            encoding="utf-8"
        )
        with self._pool.connection() as conn:
            conn.execute(schema)

    def _all(self, query: str, params: tuple) -> list[dict[str, Any]]:
        with self._pool.connection() as conn, conn.cursor(row_factory=dict_row) as cursor:
            cursor.execute(query, params)
            return [_row(row) for row in cursor.fetchall()]

    def _one(self, query: str, params: tuple) -> dict[str, Any] | None:
        rows = self._all(query, params)
        return rows[0] if rows else None

    # ── Classes and enrolments ────────────────────────────────────────────────

    def create_classroom(self, classroom: Classroom) -> bool:
        try:
            with self._pool.connection() as conn:
                conn.execute(
                    """
                    INSERT INTO classrooms
                        (id, name, teacher_id, teacher_name, join_code, created_at)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (
                        classroom.id,
                        classroom.name,
                        classroom.teacher_id,
                        classroom.teacher_name,
                        classroom.join_code,
                        classroom.created_at,
                    ),
                )
        except errors.UniqueViolation:
            return False
        return True

    def get_classroom(self, classroom_id: str) -> Classroom | None:
        row = self._one("SELECT * FROM classrooms WHERE id = %s", (classroom_id,))
        return Classroom.model_validate(row) if row else None

    def classroom_by_code(self, join_code: str) -> Classroom | None:
        row = self._one("SELECT * FROM classrooms WHERE join_code = %s", (join_code,))
        return Classroom.model_validate(row) if row else None

    def classrooms_of_teacher(self, teacher_id: str) -> list[Classroom]:
        rows = self._all(
            "SELECT * FROM classrooms WHERE teacher_id = %s ORDER BY created_at DESC",
            (teacher_id,),
        )
        return [Classroom.model_validate(row) for row in rows]

    def enroll(self, enrollment: Enrollment) -> bool:
        with self._pool.connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO enrollments (classroom_id, student_id, student_name, enrolled_at)
                VALUES (%s, %s, %s, %s)
                ON CONFLICT DO NOTHING
                """,
                (
                    enrollment.classroom_id,
                    enrollment.student_id,
                    enrollment.student_name,
                    enrollment.enrolled_at,
                ),
            )
            return cursor.rowcount == 1

    def enrollments(self, classroom_id: str) -> list[Enrollment]:
        rows = self._all(
            "SELECT * FROM enrollments WHERE classroom_id = %s ORDER BY enrolled_at",
            (classroom_id,),
        )
        return [Enrollment.model_validate(row) for row in rows]

    def classrooms_of_student(self, student_id: str) -> list[Classroom]:
        rows = self._all(
            """
            SELECT c.* FROM classrooms c JOIN enrollments e ON e.classroom_id = c.id
            WHERE e.student_id = %s ORDER BY e.enrolled_at DESC
            """,
            (student_id,),
        )
        return [Classroom.model_validate(row) for row in rows]

    def is_enrolled(self, classroom_id: str, student_id: str) -> bool:
        return (
            self._one(
                "SELECT 1 AS found FROM enrollments WHERE classroom_id = %s AND student_id = %s",
                (classroom_id, student_id),
            )
            is not None
        )

    # ── Sections, lists and materials ─────────────────────────────────────────

    def create_section(self, section: Section) -> None:
        with self._pool.connection() as conn:
            conn.execute(
                """
                INSERT INTO sections (id, classroom_id, title, description, position, created_at)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    section.id,
                    section.classroom_id,
                    section.title,
                    section.description,
                    section.position,
                    section.created_at,
                ),
            )

    def get_section(self, section_id: str) -> Section | None:
        row = self._one("SELECT * FROM sections WHERE id = %s", (section_id,))
        return Section.model_validate(row) if row else None

    def sections(self, classroom_id: str) -> list[Section]:
        rows = self._all(
            "SELECT * FROM sections WHERE classroom_id = %s ORDER BY position, created_at",
            (classroom_id,),
        )
        return [Section.model_validate(row) for row in rows]

    def section_units(self, section_id: str) -> list[Unit]:
        rows = self._all(
            "SELECT * FROM units WHERE section_id = %s ORDER BY position", (section_id,)
        )
        return [Unit.model_validate(row) for row in rows]

    def create_unit(self, unit: Unit) -> None:
        with self._pool.connection() as conn:
            conn.execute(
                """
                INSERT INTO units
                    (id, classroom_id, section_id, title, description, position, created_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    unit.id,
                    unit.classroom_id,
                    unit.section_id,
                    unit.title,
                    unit.description,
                    unit.position,
                    unit.created_at,
                ),
            )

    def get_unit(self, unit_id: str) -> Unit | None:
        row = self._one("SELECT * FROM units WHERE id = %s", (unit_id,))
        return Unit.model_validate(row) if row else None

    def units(self, classroom_id: str) -> list[Unit]:
        rows = self._all(
            "SELECT * FROM units WHERE classroom_id = %s ORDER BY position, created_at",
            (classroom_id,),
        )
        return [Unit.model_validate(row) for row in rows]

    def create_material(self, material: Material, data: bytes | None = None) -> None:
        # One transaction: a material never exists without the file it names.
        with self._pool.connection() as conn, conn.transaction():
            conn.execute(
                """
                INSERT INTO materials
                    (id, classroom_id, section_id, title, kind, url, body, file, position,
                     created_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    material.id,
                    material.classroom_id,
                    material.section_id,
                    material.title,
                    material.kind.value,
                    material.url,
                    material.body,
                    Jsonb(material.file.model_dump(mode="json")) if material.file else None,
                    material.position,
                    material.created_at,
                ),
            )
            if data is not None:
                conn.execute(
                    "INSERT INTO material_files (material_id, data) VALUES (%s, %s)",
                    (material.id, data),
                )

    def get_material(self, material_id: str) -> Material | None:
        row = self._one("SELECT * FROM materials WHERE id = %s", (material_id,))
        return Material.model_validate(row) if row else None

    def materials(self, section_id: str) -> list[Material]:
        rows = self._all(
            "SELECT * FROM materials WHERE section_id = %s ORDER BY position", (section_id,)
        )
        return [Material.model_validate(row) for row in rows]

    def material_file(self, material_id: str) -> bytes | None:
        row = self._one("SELECT data FROM material_files WHERE material_id = %s", (material_id,))
        return bytes(row["data"]) if row else None

    def delete_material(self, material_id: str) -> bool:
        with self._pool.connection() as conn:
            cursor = conn.execute("DELETE FROM materials WHERE id = %s", (material_id,))
            return cursor.rowcount == 1

    # ── Activities ────────────────────────────────────────────────────────────

    def create_activity(self, activity: Activity) -> None:
        with self._pool.connection() as conn:
            conn.execute(
                """
                INSERT INTO activities
                    (id, classroom_id, unit_id, position, title, published_at, snapshot)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    activity.id,
                    activity.classroom_id,
                    activity.unit_id,
                    activity.position,
                    activity.title,
                    activity.published_at,
                    Jsonb(activity.snapshot.model_dump(mode="json")),
                ),
            )

    def get_activity(self, activity_id: str) -> Activity | None:
        row = self._one("SELECT * FROM activities WHERE id = %s", (activity_id,))
        return Activity.model_validate(row) if row else None

    def activities(self, classroom_id: str) -> list[Activity]:
        rows = self._all(
            "SELECT * FROM activities WHERE classroom_id = %s ORDER BY published_at DESC",
            (classroom_id,),
        )
        return [Activity.model_validate(row) for row in rows]

    def unit_activities(self, unit_id: str) -> list[Activity]:
        rows = self._all(
            "SELECT * FROM activities WHERE unit_id = %s ORDER BY position", (unit_id,)
        )
        return [Activity.model_validate(row) for row in rows]

    # ── Submissions ───────────────────────────────────────────────────────────

    def create_submission(self, submission: Submission) -> None:
        with self._pool.connection() as conn:
            self._insert_submission(conn, submission)

    def create_submission_within_limit(
        self, submission: Submission, since: datetime, limit: int
    ) -> bool:
        with self._pool.connection() as conn, conn.transaction():
            # Serialises one student's submissions to one activity until the
            # transaction ends; every other student and activity runs in parallel.
            conn.execute(
                "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
                (f"submission:{submission.activity_id}:{submission.student_id}",),
            )
            row = conn.execute(
                """
                SELECT count(*) FROM submissions
                WHERE activity_id = %s AND student_id = %s AND submitted_at > %s
                """,
                (submission.activity_id, submission.student_id, since),
            ).fetchone()
            if row is not None and row[0] >= limit:
                return False
            self._insert_submission(conn, submission)
            return True

    @staticmethod
    def _insert_submission(conn: Connection, submission: Submission) -> None:
        conn.execute(
            """
                INSERT INTO submissions
                    (id, activity_id, classroom_id, student_id, student_name, source,
                     submitted_at, state, updated_at, result, failure_reason)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
            (
                submission.id,
                submission.activity_id,
                submission.classroom_id,
                submission.student_id,
                submission.student_name,
                submission.source,
                submission.submitted_at,
                submission.state.value,
                submission.updated_at,
                _result(submission),
                submission.failure_reason,
            ),
        )

    def get_submission(self, submission_id: str) -> Submission | None:
        row = self._one("SELECT * FROM submissions WHERE id = %s", (submission_id,))
        return Submission.model_validate(row) if row else None

    def save_submission(self, submission: Submission) -> None:
        with self._pool.connection() as conn:
            conn.execute(
                """
                UPDATE submissions
                SET state = %s, updated_at = %s, result = %s, failure_reason = %s
                WHERE id = %s
                """,
                (
                    submission.state.value,
                    submission.updated_at,
                    _result(submission),
                    submission.failure_reason,
                    submission.id,
                ),
            )

    def claim_submission(
        self, submission_id: str, expected: SubmissionState, new: SubmissionState, now: str
    ) -> bool:
        # One statement: of two graders racing, only one sees its row updated.
        with self._pool.connection() as conn:
            cursor = conn.execute(
                "UPDATE submissions SET state = %s, updated_at = %s WHERE id = %s AND state = %s",
                (new.value, now, submission_id, expected.value),
            )
            return cursor.rowcount == 1

    def submissions(self, activity_id: str, student_id: str | None = None) -> list[Submission]:
        rows = self._all(
            """
            SELECT * FROM submissions
            WHERE activity_id = %s AND (%s::text IS NULL OR student_id = %s)
            ORDER BY submitted_at DESC
            """,
            (activity_id, student_id, student_id),
        )
        return [Submission.model_validate(row) for row in rows]

    def pending_submissions(self) -> list[Submission]:
        rows = self._all(
            """
            SELECT * FROM submissions WHERE state IN ('ENFILEIRADA', 'AVALIANDO')
            ORDER BY submitted_at
            """,
            (),
        )
        return [Submission.model_validate(row) for row in rows]

    def delete_submissions_before(self, cutoff: datetime) -> int:
        with self._pool.connection() as conn:
            cursor = conn.execute("DELETE FROM submissions WHERE submitted_at < %s", (cutoff,))
            return cursor.rowcount

    # ── Practice ──────────────────────────────────────────────────────────────

    def record_practice(self, practice: Practice) -> bool:
        with self._pool.connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO practices (activity_id, classroom_id, student_id, solved_at)
                VALUES (%s, %s, %s, %s)
                ON CONFLICT DO NOTHING
                """,
                (
                    practice.activity_id,
                    practice.classroom_id,
                    practice.student_id,
                    practice.solved_at,
                ),
            )
            return cursor.rowcount == 1

    def practiced(self, student_id: str) -> set[str]:
        rows = self._all("SELECT activity_id FROM practices WHERE student_id = %s", (student_id,))
        return {row["activity_id"] for row in rows}


def _result(submission: Submission) -> Jsonb | None:
    return Jsonb(submission.result.model_dump(mode="json")) if submission.result else None
