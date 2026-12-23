"""`CodeRunner` on Judge0, the sandbox the target architecture names (SAD ADR-002).

Judge0 compiles and runs inside `isolate`, on a machine that is not the API's:
the API never executes the code, it sends it over HTTP and reads the verdict.
That is the seam docs/adr/0004 left for this, filled without changing a caller.

Judge0 has no compile-only call, so `compile` submits the program once with no
input to learn whether it builds, and keeps the source where the binary would
be; `run` submits source and input together. That compiles once per case — a
cost of the protocol's shape, paid in sandbox time and not in correctness.
Batching the cases is a later optimisation. See docs/adr/0027.
"""

import base64
import logging
import math
import threading
from pathlib import Path

import httpx

from codeexpert.errors import CompilationError, ExecutionError
from codeexpert.execution.runner import RunOutcome
from codeexpert.settings import Settings

logger = logging.getLogger(__name__)

# Judge0 status ids (CE 1.13). Everything not listed is the sandbox's own failure.
_ACCEPTED = 3
_WRONG_ANSWER = 4  # only when expected_output is sent, which this never does
_TIME_LIMIT = 5
_COMPILATION_ERROR = 6
_RUNTIME_ERRORS = frozenset(range(7, 13))  # SIGSEGV, SIGXFSZ, SIGFPE, SIGABRT, NZEC, other
_COMPILER_OPTIONS = "-std=c11 -O1"


def _encode(text: str) -> str:
    return base64.b64encode(text.encode("utf-8")).decode("ascii")


def _decode(value: str | None) -> str:
    if not value:
        return ""
    return base64.b64decode(value).decode("utf-8", errors="replace")


def _milliseconds(seconds: object) -> float | None:
    """Judge0's `time` is CPU seconds as a string ("0.012"), or null when it did not run."""
    if not isinstance(seconds, str | int | float):
        return None
    try:
        value = float(seconds)
    except ValueError:
        return None
    # A NaN, an infinity or a negative time is nothing Judge0 measured; round() on
    # the first two would fail later, when the result is saved.
    if not math.isfinite(value) or value < 0:
        return None
    return value * 1000


class Judge0Runner:
    """Sends each compile and run to Judge0 and waits for the answer (`wait=true`).

    Meant to be shared: one instance keeps one connection pool for the whole
    process (see `execution.factory`). The HTTP client is opened on the first
    call, so building a runner costs nothing and touches no network or TLS.
    """

    def __init__(self, settings: Settings, client: httpx.Client | None = None) -> None:
        if not settings.judge0_url:
            raise ExecutionError(
                "CODEEXPERT_EXECUTION_BACKEND=judge0 needs CODEEXPERT_JUDGE0_URL "
                "(for example http://sandbox.internal:2358)."
            )
        self._settings = settings
        self._client_instance = client
        self._client_lock = threading.Lock()

    @property
    def _client(self) -> httpx.Client:
        with self._client_lock:
            if self._client_instance is None:
                headers = {}
                if self._settings.judge0_auth_token is not None:
                    headers["X-Auth-Token"] = self._settings.judge0_auth_token.get_secret_value()
                self._client_instance = httpx.Client(
                    base_url=(self._settings.judge0_url or "").rstrip("/"),
                    headers=headers,
                    timeout=self._settings.judge0_timeout_seconds,
                )
            return self._client_instance

    def close(self) -> None:
        """Close the connection pool, if one was opened."""
        with self._client_lock:
            if self._client_instance is not None:
                self._client_instance.close()
                self._client_instance = None

    def _submit(self, source: str, stdin: str) -> dict:
        limit = self._settings.run_timeout_seconds
        payload = {
            "source_code": _encode(source),
            "language_id": self._settings.judge0_language_id,
            "stdin": _encode(stdin),
            "compiler_options": _COMPILER_OPTIONS,
            "cpu_time_limit": limit,
            "wall_time_limit": limit * 2,
            "memory_limit": self._settings.judge0_memory_limit_kb,
            # No network inside the sandbox, whatever the instance's default is.
            "enable_network": False,
        }
        try:
            response = self._client.post(
                "/submissions", params={"base64_encoded": "true", "wait": "true"}, json=payload
            )
            response.raise_for_status()
            body = response.json()
        except (httpx.HTTPError, ValueError) as error:
            # The sandbox is down or answered nonsense: the server's problem,
            # never the code's. Callers turn this into FALHA_INFRA, not a grade.
            raise ExecutionError(f"The Judge0 sandbox could not be reached: {error}") from error
        status = (body.get("status") or {}).get("id")
        if status is None or (
            status not in {_ACCEPTED, _WRONG_ANSWER, _TIME_LIMIT, _COMPILATION_ERROR}
            and status not in _RUNTIME_ERRORS
        ):
            raise ExecutionError(f"Judge0 failed to run the code (status {status}).")
        return body

    def compile(self, source: Path, binary: Path) -> None:
        code = source.read_text(encoding="utf-8")
        body = self._submit(code, "")
        if body["status"]["id"] == _COMPILATION_ERROR:
            raise CompilationError(_decode(body.get("compile_output")))
        # Judge0 keeps no binary for later; the "binary" is the source to send again.
        binary.write_text(code, encoding="utf-8")

    def run(self, binary: Path, stdin: str) -> RunOutcome:
        body = self._submit(binary.read_text(encoding="utf-8"), stdin)
        limit = self._settings.run_max_output_bytes
        stdout = _decode(body.get("stdout"))
        truncated = len(stdout) > limit
        status = body["status"]["id"]
        exit_code = body.get("exit_code")
        return RunOutcome(
            stdout=stdout[:limit],
            stderr=_decode(body.get("stderr"))[:limit],
            exit_code=exit_code
            if isinstance(exit_code, int)
            else (0 if status == _ACCEPTED else 1),
            timed_out=status == _TIME_LIMIT,
            truncated=truncated,
            elapsed_ms=_milliseconds(body.get("time")),
        )
