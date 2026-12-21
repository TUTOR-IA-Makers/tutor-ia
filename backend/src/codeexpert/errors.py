"""Domain exceptions.

Nothing below `codeexpert.api` knows about HTTP. Services raise these; a single
set of handlers in `codeexpert.api.errors` turns them into responses. That keeps
every service callable from a test, a script or a future worker process.

Every message is written for a human to read, because it reaches the client as
the `detail` field. State what is missing *and* what to do about it.
"""

from collections.abc import Sequence


class CodeExpertError(Exception):
    """Base class for every error this package raises deliberately.

    `run_id` is set when the failure happened inside a run that stays on disk,
    so the client can resume it step by step instead of starting over.
    """

    run_id: str | None = None


class ConfigurationError(CodeExpertError):
    """A required setting is missing or unusable."""


class JoinCodeExhaustedError(CodeExpertError):
    """No free join code turned up after several tries.

    With 32^6 codes this means the store refuses every insert: the server's
    state, not a missing setting and not the teacher's request.
    """


class RunNotFoundError(CodeExpertError):
    """The requested run id does not exist under the workspace root."""


class MissingArtefactError(CodeExpertError):
    """A pipeline step ran before the step that produces its input."""


class InvalidTransitionError(CodeExpertError):
    """The question's current state does not allow the requested one."""


class NotApprovedError(InvalidTransitionError):
    """Questions to export that are not `APROVADA`. Names every one, with its state."""

    def __init__(self, refused: Sequence[tuple[str, str]]) -> None:
        names = ", ".join(f"'{run_id}' ({state})" for run_id, state in refused)
        super().__init__(
            f"Only APROVADA questions can be exported; not approved: {names}. "
            "Approve them or remove them from the selection."
        )
        self.refused = list(refused)
        self.run_id = refused[0][0]


class JobNotResumableError(CodeExpertError):
    """Only an interrupted generation can be resumed; this one is running or ended."""


class NotSignedInError(CodeExpertError):
    """No session, an expired one, or credentials that do not match an account."""


class AccountRefusedError(CodeExpertError):
    """The account was not created. Why stays in the log: e-mail taken, bad invite."""


class ForbiddenRequestError(CodeExpertError):
    """A state-changing request without the header only the web client sends."""


class WrongRoleError(ForbiddenRequestError):
    """A signed-in account asked for something its role does not do (docs/adr/0027).

    A 403 and not a 404: the route exists for everyone, and saying so leaks
    nothing. Which classes or questions exist is still a 404 for outsiders.
    """


class NotFoundError(CodeExpertError):
    """A class, activity or submission that does not exist, or that this account may not see.

    The two are the same answer on purpose, as with questions: a 403 would
    confirm that the id is real.
    """


class PayloadTooLargeError(CodeExpertError):
    """A submission or an uploaded file larger than the configured limit."""


class ValidationFailedError(CodeExpertError):
    """A field a schema cannot judge alone: a link that is not http, a file of a refused type."""


class SandboxRequiredError(ConfigurationError):
    """Student code would run outside a sandbox, and the server is not allowed to.

    The prototype accepted running generated code unsandboxed because no student
    code ran here (docs/adr/0004). Submissions change that; see docs/adr/0027.
    """


class TooManyRequestsError(CodeExpertError):
    """Too many attempts, or the daily generation limit. `retry_after` is in seconds."""

    def __init__(self, message: str, retry_after: int) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class BatchTooLargeError(CodeExpertError):
    """A batch larger than the daily generation limit: it would never fit, so no wait helps."""


class LLMError(CodeExpertError):
    """The language model provider failed or answered in an unusable shape."""


class CompilationError(CodeExpertError):
    """The generated C source did not compile."""

    def __init__(self, stderr: str) -> None:
        super().__init__(f"Compilation failed:\n{stderr}")
        self.stderr = stderr


class ExecutionError(CodeExpertError):
    """The compiled program could not be run to completion."""


class ScopeViolationError(CodeExpertError):
    """Every attempt produced a solution that breaks the requested constraints."""

    def __init__(self, violated: list[str], attempts: int) -> None:
        super().__init__(
            f"The solution still violates the constraints after {attempts} attempt(s): "
            f"{', '.join(violated)}."
        )
        self.violated = violated
        self.attempts = attempts
