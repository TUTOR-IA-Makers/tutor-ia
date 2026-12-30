"""Application factory.

A factory rather than a module-level singleton, so tests build an app with
overridden dependencies instead of mutating a global.
"""

import asyncio
import logging
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import RedirectResponse

from codeexpert import __version__
from codeexpert.accounts import AttemptLimiter, AuthLimits
from codeexpert.api.errors import register_error_handlers
from codeexpert.api.routes import (
    catalog,
    classroom,
    health,
    materials,
    questions,
    resources,
    session,
    submissions,
)
from codeexpert.api.spa import mount_spa
from codeexpert.classroom import build_classroom_store
from codeexpert.classroom.submissions import (
    grade_pending,
    purge_expired_submissions,
    requeue_interrupted,
)
from codeexpert.errors import SandboxRequiredError
from codeexpert.execution import build_submission_runner
from codeexpert.generation.job import recover_interrupted_jobs
from codeexpert.settings import get_settings
from codeexpert.store import build_store

logger = logging.getLogger(__name__)

# The retention limit is counted in days, so one sweep a day is enough.
RETENTION_SWEEP_INTERVAL_SECONDS = 24 * 60 * 60

DESCRIPTION = """
Generates C programming exercises — statement, reference solution, test inputs
and expected outputs — and exports them as Moodle CodeRunner XML.

Expected outputs come from compiling and running the solution, never from the
model. Everything else is assisted generation that a human must review.
"""


def _recover_interrupted_jobs() -> None:
    """A job left EM_ANDAMENTO by the previous process becomes INTERROMPIDO (G0-8).

    Never stops the server from starting: like /config reporting a missing key,
    a store that cannot be reached is logged and the rest of the site still
    serves. The jobs stay EM_ANDAMENTO until a start that reaches the store.
    """
    try:
        recover_interrupted_jobs(build_store(get_settings()))
    except Exception:
        logger.exception("Could not look for interrupted generations; they still read as running")


def _purge_expired() -> None:
    """Run one retention sweep. A store that cannot be reached is logged and retried next time."""
    settings = get_settings()
    try:
        purge_expired_submissions(
            build_classroom_store(settings), settings.submission_retention_days
        )
    except Exception:
        logger.exception("Could not delete expired submissions")


async def _sweep_retention(interval_seconds: float) -> None:
    """Purge expired submissions now, then every `interval_seconds`, until shutdown cancels it.

    Student code is personal data (LGPD). If the sweep ran only at startup, a
    server that stayed up for months would never delete anything, so it repeats
    for as long as the process lives.
    """
    while True:
        await run_in_threadpool(_purge_expired)
        await asyncio.sleep(interval_seconds)


def _resume_grading() -> threading.Thread | None:
    """Grade what a previous process left queued.

    Grading compiles and runs code, so it happens in a thread and the server
    starts serving at once. Same rule as above: a store or sandbox that cannot
    be reached is logged, and never keeps the site from starting. Without a
    sandbox the queue simply waits for one (docs/adr/0027).
    """
    settings = get_settings()
    try:
        store = build_classroom_store(settings)
        requeue_interrupted(store)
        runner = build_submission_runner(settings)
    except SandboxRequiredError:
        logger.info("No sandbox configured; queued submissions wait for one")
        return None
    except Exception:
        logger.exception("Could not look for queued submissions")
        return None

    def grade() -> None:
        try:
            grade_pending(store, runner)
        except Exception:
            logger.exception("Grading the queued submissions failed")

    thread = threading.Thread(target=grade, name="grade-pending", daemon=True)
    thread.start()
    return thread


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    _recover_interrupted_jobs()
    app.state.grading_thread = _resume_grading()
    sweep = asyncio.create_task(_sweep_retention(RETENTION_SWEEP_INTERVAL_SECONDS))
    try:
        yield
    finally:
        sweep.cancel()
        with suppress(asyncio.CancelledError):
            await sweep


def create_app() -> FastAPI:
    app = FastAPI(title="Milani", version=__version__, description=DESCRIPTION, lifespan=_lifespan)
    register_error_handlers(app)
    # Per app, not per module: each test's app starts with no failed attempts.
    app.state.auth_limits = AuthLimits()
    app.state.test_run_limiter = AttemptLimiter(
        max_failures=get_settings().test_run_hourly_limit, window_seconds=60 * 60
    )
    app.include_router(health.router)
    app.include_router(catalog.router)
    app.include_router(classroom.router)
    app.include_router(materials.router)
    app.include_router(submissions.router)
    app.include_router(questions.router)
    app.include_router(resources.router)
    app.include_router(session.router)

    # Last, so the SPA's catch-all only sees what the API routes left behind.
    frontend_dir = get_settings().frontend_dir
    if frontend_dir is not None:
        mount_spa(app, frontend_dir)
    else:

        @app.get("/", include_in_schema=False)
        async def root() -> RedirectResponse:
            return RedirectResponse(url="/docs")

    return app


app = create_app()
