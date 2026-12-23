"""FastAPI dependencies.

Every external effect the routes need — the model provider, the compiler, the
artefact store — arrives through one of these, so a test overrides three
functions instead of patching modules.
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, Request

from codeexpert.accounts import (
    Account,
    AccountStore,
    AttemptLimiter,
    AuthLimits,
    Role,
    Teacher,
    build_account_store,
    session_token_hash,
)
from codeexpert.classroom import ClassroomStore, build_classroom_store
from codeexpert.errors import (
    ForbiddenRequestError,
    NotSignedInError,
    TooManyRequestsError,
    WrongRoleError,
)
from codeexpert.execution import CodeRunner, get_code_runner, get_submission_runner
from codeexpert.llm import LLMClient, get_llm_client
from codeexpert.settings import Settings, get_settings
from codeexpert.store import ArtifactStore, build_store
from codeexpert.workspace import RunWorkspace

SettingsDep = Annotated[Settings, Depends(get_settings)]
LLMDep = Annotated[LLMClient, Depends(get_llm_client)]
RunnerDep = Annotated[CodeRunner, Depends(get_code_runner)]
# Student code: resolving it is a 503 when there is no sandbox (docs/adr/0027).
SubmissionRunnerDep = Annotated[CodeRunner, Depends(get_submission_runner)]


def get_store(settings: SettingsDep) -> ArtifactStore:
    return build_store(settings)


StoreDep = Annotated[ArtifactStore, Depends(get_store)]


def get_classroom_store(settings: SettingsDep) -> ClassroomStore:
    return build_classroom_store(settings)


ClassroomStoreDep = Annotated[ClassroomStore, Depends(get_classroom_store)]


def open_run(run_id: str, store: ArtifactStore) -> RunWorkspace:
    return RunWorkspace.open(store, run_id)


def create_run(store: ArtifactStore) -> RunWorkspace:
    return RunWorkspace.create(store)


# ── Who is asking ─────────────────────────────────────────────────────────────

SESSION_COOKIE = "session"
# The value `frontend/src/lib/http/client.ts` sends. A form on another site
# cannot set a custom header, and a script there would need a CORS preflight
# this API never grants, so its presence closes form-based CSRF together with
# SameSite=Lax.
WEB_CLIENT_HEADER = "X-Requested-With"
WEB_CLIENT_VALUE = "codeexpert-web"
_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def get_account_store(settings: SettingsDep) -> AccountStore:
    return build_account_store(settings)


AccountStoreDep = Annotated[AccountStore, Depends(get_account_store)]


def require_web_client(request: Request) -> None:
    if request.method in _SAFE_METHODS:
        return
    if request.headers.get(WEB_CLIENT_HEADER) != WEB_CLIENT_VALUE:
        raise ForbiddenRequestError(
            f"State-changing requests must send the header {WEB_CLIENT_HEADER}: {WEB_CLIENT_VALUE}."
        )


def get_current_account(request: Request, accounts: AccountStoreDep) -> Account:
    """Whoever the session belongs to, teacher or student; 401 without one."""
    token = request.cookies.get(SESSION_COOKIE)
    account = (
        accounts.teacher_for_session(session_token_hash(token), datetime.now(UTC))
        if token
        else None
    )
    if account is None:
        raise NotSignedInError("Sign in to continue.")
    return account


CurrentAccount = Annotated[Account, Depends(get_current_account)]


def get_current_teacher(account: CurrentAccount) -> Teacher:
    """A teacher's session. A student's is a 403: the question bank is not theirs."""
    if account.role is not Role.PROFESSOR:
        raise WrongRoleError("Only teachers can do this.")
    return account


CurrentTeacher = Annotated[Teacher, Depends(get_current_teacher)]


def get_current_student(account: CurrentAccount) -> Account:
    """A student's session. A teacher's is a 403: teachers do not submit."""
    if account.role is not Role.ALUNO:
        raise WrongRoleError("Only students can do this.")
    return account


CurrentStudent = Annotated[Account, Depends(get_current_student)]


class TestRunQuota:
    """One teacher's hourly allowance of requests that compile and run code (docs/adr/0030).

    Kept in memory like the sign-in limits: one process serves the API
    (docs/adr/0011). A route charges it after its own checks (the question is
    editable, the case exists, the ceiling is not reached), so a request refused
    there costs nothing; once the solution is being checked (scope, compilation,
    run), a refusal still counts.
    """

    def __init__(self, limiter: AttemptLimiter, teacher_id: str) -> None:
        self._limiter = limiter
        self._teacher_id = teacher_id

    def charge(self) -> None:
        wait = self._limiter.take(self._teacher_id)
        if wait is not None:
            raise TooManyRequestsError(
                "Too many runs of the code in the last hour. Try again later.", wait
            )


def get_test_run_quota(request: Request, teacher: CurrentTeacher) -> TestRunQuota:
    return TestRunQuota(request.app.state.test_run_limiter, teacher.id)


TestRunQuotaDep = Annotated[TestRunQuota, Depends(get_test_run_quota)]


def get_auth_limits(request: Request) -> AuthLimits:
    return request.app.state.auth_limits


AuthLimitsDep = Annotated[AuthLimits, Depends(get_auth_limits)]
