"""Which `CodeRunner` the server uses, and whether student code may use it.

Two questions, two functions. Generated code (a model's answer to a teacher's
prompt) may run locally, as it always has (docs/adr/0004). Student code may
not, unless the setting says the risk is taken knowingly: it is the input the
sandbox exists for. See docs/adr/0027.
"""

import threading

from codeexpert.errors import SandboxRequiredError
from codeexpert.execution.judge0 import Judge0Runner
from codeexpert.execution.local import LocalGccRunner
from codeexpert.execution.runner import CodeRunner
from codeexpert.settings import Settings, get_settings


def build_code_runner(settings: Settings) -> CodeRunner:
    if settings.execution_backend == "judge0":
        return Judge0Runner(settings)
    return LocalGccRunner(settings)


# The runner the dependencies hand out, with the settings it was built from.
# A Judge0 runner holds a connection pool; building one per request opened a
# client that nobody closed. `get_settings` is cached, so this follows it: new
# settings (a test, `reset_settings_cache`) get a new runner and close the old.
_shared: tuple[Settings, CodeRunner] | None = None
_shared_lock = threading.Lock()


def _shared_runner(settings: Settings) -> CodeRunner:
    global _shared
    with _shared_lock:
        if _shared is not None and _shared[0] is settings:
            return _shared[1]
        if _shared is not None and isinstance(_shared[1], Judge0Runner):
            _shared[1].close()
        runner = build_code_runner(settings)
        _shared = (settings, runner)
        return runner


def get_code_runner() -> CodeRunner:
    """FastAPI dependency for generated code: the configured backend, shared across requests."""
    return _shared_runner(get_settings())


def require_sandbox(settings: Settings) -> None:
    """Refuse student code when it would run unsandboxed without the risk being chosen."""
    if settings.execution_backend == "local" and not settings.allow_unsandboxed_student_code:
        raise SandboxRequiredError(
            "Student code needs the sandbox: set CODEEXPERT_EXECUTION_BACKEND=judge0 and "
            "CODEEXPERT_JUDGE0_URL. On a development machine only, "
            "CODEEXPERT_ALLOW_UNSANDBOXED_STUDENT_CODE=true runs it locally instead."
        )


def build_submission_runner(settings: Settings) -> CodeRunner:
    """The runner for student code, or `SandboxRequiredError` when there is no sandbox."""
    require_sandbox(settings)
    return build_code_runner(settings)


def get_submission_runner() -> CodeRunner:
    """FastAPI dependency for student code: the shared runner, once the sandbox check passes."""
    settings = get_settings()
    require_sandbox(settings)
    return _shared_runner(settings)
