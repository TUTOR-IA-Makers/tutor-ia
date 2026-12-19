"""Which `CodeRunner` the server uses, and whether student code may use it.

Two questions, two functions. Generated code (a model's answer to a teacher's
prompt) may run locally, as it always has (docs/adr/0004). Student code may
not, unless the setting says the risk is taken knowingly: it is the input the
sandbox exists for. See docs/adr/0027.
"""

from codeexpert.errors import SandboxRequiredError
from codeexpert.execution.judge0 import Judge0Runner
from codeexpert.execution.local import LocalGccRunner
from codeexpert.execution.runner import CodeRunner
from codeexpert.settings import Settings, get_settings


def build_code_runner(settings: Settings) -> CodeRunner:
    if settings.execution_backend == "judge0":
        return Judge0Runner(settings)
    return LocalGccRunner(settings)


def get_code_runner() -> CodeRunner:
    """FastAPI dependency for generated code: the configured backend."""
    return build_code_runner(get_settings())


def build_submission_runner(settings: Settings) -> CodeRunner:
    """The runner for student code, or `SandboxRequiredError` when there is no sandbox."""
    if settings.execution_backend == "local" and not settings.allow_unsandboxed_student_code:
        raise SandboxRequiredError(
            "Student code needs the sandbox: set CODEEXPERT_EXECUTION_BACKEND=judge0 and "
            "CODEEXPERT_JUDGE0_URL. On a development machine only, "
            "CODEEXPERT_ALLOW_UNSANDBOXED_STUDENT_CODE=true runs it locally instead."
        )
    return build_code_runner(settings)


def get_submission_runner() -> CodeRunner:
    """FastAPI dependency for student code."""
    return build_submission_runner(get_settings())
