"""The Judge0 runner speaks Judge0's HTTP API and maps its verdicts onto `CodeRunner`.

No sandbox is reached: an `httpx.MockTransport` answers as Judge0 CE 1.13 does.
"""

import base64
import json
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr

from codeexpert.errors import CompilationError, ExecutionError, SandboxRequiredError
from codeexpert.execution import (
    Judge0Runner,
    LocalGccRunner,
    build_code_runner,
    build_submission_runner,
)
from codeexpert.settings import Settings

URL = "http://sandbox.test:2358"


def _b64(text: str) -> str:
    return base64.b64encode(text.encode()).decode()


def _settings(**changes) -> Settings:
    base = {
        "execution_backend": "judge0",
        "judge0_url": URL,
        "judge0_auth_token": SecretStr("token-de-teste"),
    }
    return Settings(**{**base, **changes})


def _runner(answer, seen: list | None = None) -> Judge0Runner:
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return answer(request)

    client = httpx.Client(base_url=URL, transport=httpx.MockTransport(handler))
    return Judge0Runner(_settings(), client=client)


def _status(status: int, **fields) -> httpx.Response:
    return httpx.Response(200, json={"status": {"id": status, "description": "x"}, **fields})


def test_compile_then_run_sends_the_source_and_the_input(tmp_path: Path) -> None:
    seen: list[httpx.Request] = []
    runner = _runner(lambda _: _status(3, stdout=_b64("3\n"), exit_code=0), seen)
    source, binary = tmp_path / "a.c", tmp_path / "a"
    source.write_text("int main(void){}", encoding="utf-8")

    runner.compile(source, binary)
    outcome = runner.run(binary, "1 2\n")

    assert outcome.stdout == "3\n" and outcome.exit_code == 0 and not outcome.timed_out
    sent = json.loads(seen[-1].content)
    assert base64.b64decode(sent["source_code"]).decode() == "int main(void){}"
    assert base64.b64decode(sent["stdin"]).decode() == "1 2\n"
    assert sent["enable_network"] is False
    assert seen[-1].url.params["wait"] == "true"
    assert seen[-1].url.params["base64_encoded"] == "true"


def test_the_auth_token_travels_as_a_header() -> None:
    runner = Judge0Runner(_settings())

    assert runner._client.headers["X-Auth-Token"] == "token-de-teste"


def test_a_compilation_error_is_the_codes_fault(tmp_path: Path) -> None:
    runner = _runner(lambda _: _status(6, compile_output=_b64("error: expected ';'")))
    source = tmp_path / "a.c"
    source.write_text("int main(void){", encoding="utf-8")

    with pytest.raises(CompilationError, match="expected ';'"):
        runner.compile(source, tmp_path / "a")


def test_time_limit_is_a_timeout(tmp_path: Path) -> None:
    runner = _runner(lambda _: _status(5))
    binary = tmp_path / "a"
    binary.write_text("src", encoding="utf-8")

    assert runner.run(binary, "").timed_out


def test_a_runtime_error_is_an_outcome_not_a_failure(tmp_path: Path) -> None:
    runner = _runner(lambda _: _status(11, stdout=_b64("parcial"), exit_code=139))
    binary = tmp_path / "a"
    binary.write_text("src", encoding="utf-8")

    outcome = runner.run(binary, "")

    assert outcome.exit_code == 139 and outcome.stdout == "parcial"


@pytest.mark.parametrize(
    "answer",
    [
        lambda _: httpx.Response(503, text="busy"),
        lambda _: _status(13),  # Judge0's internal error
        lambda _: httpx.Response(200, text="not json"),
    ],
)
def test_the_sandbox_failing_is_an_execution_error(tmp_path: Path, answer) -> None:
    binary = tmp_path / "a"
    binary.write_text("src", encoding="utf-8")

    with pytest.raises(ExecutionError):
        _runner(answer).run(binary, "")


def test_an_unreachable_sandbox_is_an_execution_error(tmp_path: Path) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    binary = tmp_path / "a"
    binary.write_text("src", encoding="utf-8")

    with pytest.raises(ExecutionError, match="could not be reached"):
        _runner(refuse).run(binary, "")


class TestWhichRunner:
    def test_generated_code_uses_the_configured_backend(self) -> None:
        assert isinstance(build_code_runner(Settings(execution_backend="local")), LocalGccRunner)
        assert isinstance(build_code_runner(_settings()), Judge0Runner)

    def test_student_code_needs_the_sandbox(self) -> None:
        # Explicit, so a developer's own .env allowing local grading cannot hide a regression.
        settings = Settings(execution_backend="local", allow_unsandboxed_student_code=False)

        with pytest.raises(SandboxRequiredError, match="CODEEXPERT_JUDGE0_URL"):
            build_submission_runner(settings)

    def test_running_student_code_locally_must_be_chosen_explicitly(self) -> None:
        settings = Settings(execution_backend="local", allow_unsandboxed_student_code=True)

        assert isinstance(build_submission_runner(settings), LocalGccRunner)
        assert isinstance(build_submission_runner(_settings()), Judge0Runner)

    def test_judge0_without_a_url_says_what_is_missing(self) -> None:
        with pytest.raises(ExecutionError, match="CODEEXPERT_JUDGE0_URL"):
            Judge0Runner(Settings(execution_backend="judge0"))
