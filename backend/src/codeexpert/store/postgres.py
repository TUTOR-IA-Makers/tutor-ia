"""A run's artefacts in Postgres.

`runs` carries the status, `run_artifacts` one row per artefact. A
row per artefact (not one document per run) means two steps writing different
artefacts never overwrite each other. See docs/adr/0012.
"""

import json
from collections.abc import Collection
from datetime import UTC, datetime
from importlib import resources

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from codeexpert.domain import (
    JobRecord,
    JobState,
    QuestionState,
    RunMetadata,
    Statement,
    StoredQuestion,
    load_testcases,
)
from codeexpert.errors import RunNotFoundError
from codeexpert.store.base import RunListing


def _save_question(conn: Connection, run_id: str) -> None:
    """Snapshot a complete artifact set in the caller's completion transaction."""
    artifacts = dict(
        conn.execute(
            "SELECT name, content FROM run_artifacts WHERE run_id = %s", (run_id,)
        ).fetchall()
    )
    required = {"statement.json", "solution.c", "testcases.json", "meta.json"}
    if not required <= artifacts.keys():
        # ArtifactStore also supports runs without a generated question.
        return
    statement = Statement.model_validate_json(artifacts["statement.json"])
    metadata = RunMetadata.model_validate_json(artifacts["meta.json"])
    if metadata.run_id != run_id:
        raise ValueError("Metadata run_id must match the generation run.")
    cases = load_testcases(json.loads(artifacts["testcases.json"])["testcases"])
    constraints = metadata.constraints
    requested = Jsonb(constraints.model_dump(mode="json")) if constraints else None
    conn.execute(
        """
        UPDATE runs SET created_at = %s, constraints = %s, input_quantity = %s,
                        reviewed = %s, approved_by = %s, approved_at = %s, steps = %s
        WHERE run_id = %s
        """,
        (
            metadata.created_at,
            requested,
            metadata.input_quantity,
            metadata.reviewed,
            metadata.approved_by,
            metadata.approved_at,
            Jsonb([step.model_dump(mode="json") for step in metadata.steps]),
            run_id,
        ),
    )
    conn.execute(
        """
        INSERT INTO questions
            (run_id, name, statement, reference_solution, constraints, difficulty, axis)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (run_id) DO UPDATE SET
            name = EXCLUDED.name, statement = EXCLUDED.statement,
            reference_solution = EXCLUDED.reference_solution,
            constraints = EXCLUDED.constraints, difficulty = EXCLUDED.difficulty,
            axis = EXCLUDED.axis
        """,
        (
            run_id,
            statement.name,
            statement.statement,
            artifacts["solution.c"],
            requested,
            constraints.difficulty.value if constraints else None,
            constraints.axis.value if constraints and constraints.axis else None,
        ),
    )
    conn.execute("DELETE FROM test_cases WHERE run_id = %s", (run_id,))
    with conn.cursor() as cursor:
        cursor.executemany(
            """
            INSERT INTO test_cases (run_id, position, input, output, category, visibility)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            [
                (
                    run_id,
                    index,
                    case.input,
                    case.output,
                    case.category.value if case.category else None,
                    case.visibility.value,
                )
                for index, case in enumerate(cases)
            ],
        )


def _job_params(job: JobRecord) -> tuple[str, str | None, str | None, str | None, str]:
    return (job.state.value, job.step, job.failure_reason, job.error, job.updated_at)


def _job_from_row(
    state: str | None,
    step: str | None,
    reason: str | None,
    error: str | None,
    updated_at: datetime | None,
) -> JobRecord | None:
    """The `runs.job_*` columns as a record; `None` when no job was ever saved."""
    if state is None or updated_at is None:
        return None
    return JobRecord(
        state=JobState(state),
        step=step,
        failure_reason=reason,
        error=error,
        # Same as approved_at: timestamptz comes back in the session's zone.
        updated_at=updated_at.astimezone(UTC).isoformat(),
    )


class PostgresStore:
    def __init__(self, dsn: str) -> None:
        self._pool = ConnectionPool(dsn, min_size=1, max_size=5, open=True)
        schema = (resources.files("codeexpert.store") / "schema.sql").read_text(encoding="utf-8")
        with self._pool.connection() as conn:
            conn.execute(schema)

    def create_run(self, run_id: str) -> None:
        with self._pool.connection() as conn:
            conn.execute("INSERT INTO runs (run_id) VALUES (%s)", (run_id,))

    def run_exists(self, run_id: str) -> bool:
        with self._pool.connection() as conn:
            row = conn.execute("SELECT 1 FROM runs WHERE run_id = %s", (run_id,)).fetchone()
        return row is not None

    def put(self, run_id: str, name: str, content: str) -> None:
        with self._pool.connection() as conn:
            # Keep artifact writes from interleaving with the completion snapshot.
            conn.execute("SELECT run_id FROM runs WHERE run_id = %s FOR UPDATE", (run_id,))
            conn.execute(
                """
                INSERT INTO run_artifacts (run_id, name, content) VALUES (%s, %s, %s)
                ON CONFLICT (run_id, name)
                DO UPDATE SET content = EXCLUDED.content, updated_at = now()
                """,
                (run_id, name, content),
            )

    def get(self, run_id: str, name: str) -> str | None:
        with self._pool.connection() as conn:
            row = conn.execute(
                "SELECT content FROM run_artifacts WHERE run_id = %s AND name = %s",
                (run_id, name),
            ).fetchone()
        return row[0] if row else None

    def delete_run(self, run_id: str) -> None:
        with self._pool.connection() as conn:
            conn.execute("DELETE FROM runs WHERE run_id = %s", (run_id,))

    def mark_complete(self, run_id: str) -> None:
        with self._pool.connection() as conn:
            conn.execute("SELECT run_id FROM runs WHERE run_id = %s FOR UPDATE", (run_id,))
            _save_question(conn, run_id)
            conn.execute(
                "UPDATE runs SET status = 'complete', completed_at = now() WHERE run_id = %s",
                (run_id,),
            )

    def get_question(self, run_id: str) -> StoredQuestion | None:
        """Read structured data without depending on the artifact documents."""
        with self._pool.connection() as conn, conn.cursor(row_factory=dict_row) as cursor:
            cursor.execute(
                """
                SELECT q.*, r.created_at, r.input_quantity, r.reviewed, r.steps, r.state,
                    r.approved_by, r.approved_at,
                    COALESCE((SELECT jsonb_agg(
                        jsonb_build_object('input', t.input, 'output', t.output,
                                           'category', t.category, 'visibility', t.visibility)
                        ORDER BY t.position)
                        FROM test_cases t WHERE t.run_id = q.run_id), '[]'::jsonb) AS testcases
                FROM questions q JOIN runs r USING (run_id)
                WHERE q.run_id = %s AND r.status = 'complete'
                """,
                (run_id,),
            )
            row = cursor.fetchone()
        if row is None:
            return None
        return StoredQuestion(
            run_id=run_id,
            statement=Statement(name=row["name"], statement=row["statement"]),
            reference_solution=row["reference_solution"],
            constraints=row["constraints"],
            difficulty=row["difficulty"],
            axis=row["axis"],
            state=row["state"],
            testcases=load_testcases(row["testcases"]),
            metadata=RunMetadata(
                run_id=run_id,
                created_at=row["created_at"].isoformat(),
                constraints=row["constraints"],
                input_quantity=row["input_quantity"],
                reviewed=row["reviewed"],
                steps=row["steps"],
                approved_by=row["approved_by"],
                # timestamptz comes back in the session's time zone; the contract is UTC.
                approved_at=(
                    row["approved_at"].astimezone(UTC).isoformat() if row["approved_at"] else None
                ),
            ),
        )

    def is_complete(self, run_id: str) -> bool:
        with self._pool.connection() as conn:
            row = conn.execute(
                "SELECT status = 'complete' FROM runs WHERE run_id = %s", (run_id,)
            ).fetchone()
        return bool(row and row[0])

    def get_state(self, run_id: str) -> QuestionState:
        with self._pool.connection() as conn:
            row = conn.execute("SELECT state FROM runs WHERE run_id = %s", (run_id,)).fetchone()
        if row is None:
            raise RunNotFoundError(f"Run '{run_id}' not found.")
        return QuestionState(row[0])

    def set_state(self, run_id: str, expected: QuestionState, new: QuestionState) -> bool:
        # Compare-and-set in one statement: two reviewers acting at once cannot
        # both succeed from the same starting state.
        with self._pool.connection() as conn:
            cursor = conn.execute(
                "UPDATE runs SET state = %s WHERE run_id = %s AND state = %s",
                (new.value, run_id, expected.value),
            )
            return cursor.rowcount == 1

    def record_approval(self, run_id: str, expected: QuestionState, metadata: RunMetadata) -> bool:
        # One transaction: the compare-and-set picks the single winner, and only the
        # winner's record reaches meta.json and the structured columns.
        with self._pool.connection() as conn:
            cursor = conn.execute(
                """
                UPDATE runs SET state = %s, reviewed = true, approved_by = %s, approved_at = %s
                WHERE run_id = %s AND state = %s
                """,
                (
                    QuestionState.APROVADA.value,
                    metadata.approved_by,
                    metadata.approved_at,
                    run_id,
                    expected.value,
                ),
            )
            if cursor.rowcount != 1:
                return False
            conn.execute(
                """
                INSERT INTO run_artifacts (run_id, name, content) VALUES (%s, 'meta.json', %s)
                ON CONFLICT (run_id, name)
                DO UPDATE SET content = EXCLUDED.content, updated_at = now()
                """,
                (run_id, metadata.model_dump_json(indent=2) + "\n"),
            )
            return True

    def get_job(self, run_id: str) -> JobRecord | None:
        with self._pool.connection() as conn:
            row = conn.execute(
                """
                SELECT job_state, job_step, job_failure_reason, job_error, job_updated_at
                FROM runs WHERE run_id = %s
                """,
                (run_id,),
            ).fetchone()
        return None if row is None else _job_from_row(*row)

    def save_job(self, run_id: str, job: JobRecord) -> None:
        with self._pool.connection() as conn:
            conn.execute(
                """
                UPDATE runs SET job_state = %s, job_step = %s, job_failure_reason = %s,
                                job_error = %s, job_updated_at = %s
                WHERE run_id = %s
                """,
                (*_job_params(job), run_id),
            )

    def replace_job(self, run_id: str, expected: JobState | None, job: JobRecord) -> bool:
        # One statement, so of two resumes racing only one sees its row updated.
        with self._pool.connection() as conn:
            cursor = conn.execute(
                """
                UPDATE runs SET job_state = %s, job_step = %s, job_failure_reason = %s,
                                job_error = %s, job_updated_at = %s
                WHERE run_id = %s AND job_state IS NOT DISTINCT FROM %s
                """,
                (*_job_params(job), run_id, expected.value if expected else None),
            )
            return cursor.rowcount == 1

    def interrupt_running_jobs(self) -> list[str]:
        with self._pool.connection() as conn:
            rows = conn.execute(
                """
                UPDATE runs SET job_state = 'INTERROMPIDO', job_updated_at = %s
                WHERE job_state = 'EM_ANDAMENTO'
                RETURNING run_id
                """,
                (datetime.now(UTC),),
            ).fetchall()
        return sorted(row[0] for row in rows)

    def list_runs(self, names: Collection[str]) -> list[RunListing]:
        # One query for the whole library: a run without any of the artefacts
        # still comes back once, with a NULL name, from the LEFT JOIN.
        with self._pool.connection() as conn:
            rows = conn.execute(
                """
                SELECT r.run_id, r.state, a.name, a.content,
                       r.job_state, r.job_step, r.job_failure_reason, r.job_error,
                       r.job_updated_at
                FROM runs r
                LEFT JOIN run_artifacts a ON a.run_id = r.run_id AND a.name = ANY(%s)
                """,
                (list(names),),
            ).fetchall()
        states: dict[str, QuestionState] = {}
        jobs: dict[str, JobRecord | None] = {}
        artifacts: dict[str, dict[str, str]] = {}
        for run_id, state, name, content, *job in rows:
            states[run_id] = QuestionState(state)
            jobs[run_id] = _job_from_row(*job)
            found = artifacts.setdefault(run_id, {})
            if name is not None:
                found[name] = content
        return [
            RunListing(run_id, state, artifacts[run_id], jobs[run_id])
            for run_id, state in states.items()
        ]
