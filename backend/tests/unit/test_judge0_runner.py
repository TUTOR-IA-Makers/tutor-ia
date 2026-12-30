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
    get_code_runner,
    get_submission_runner,
)
from codeexpert.execution import judge0 as judge0_module
from codeexpert.settings import Settings, reset_settings_cache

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


def _record_clients(monkeypatch) -> list[dict]:
    """Replace httpx.Client in the runner with a recorder: no socket, no TLS context."""
    opened: list[dict] = []
    real_client = httpx.Client

    def recorder(**options):
        opened.append(options)
        return real_client(transport=httpx.MockTransport(lambda _: _status(3)), **options)

    monkeypatch.setattr(judge0_module.httpx, "Client", recorder)
    return opened


def test_the_auth_token_travels_as_a_header(monkeypatch) -> None:
    opened = _record_clients(monkeypatch)

    _ = Judge0Runner(_settings())._client

    assert opened[0]["headers"]["X-Auth-Token"] == "token-de-teste"


def test_building_a_runner_opens_no_client_until_it_is_used(monkeypatch, tmp_path: Path) -> None:
    opened = _record_clients(monkeypatch)
    runner = Judge0Runner(_settings())
    assert opened == []

    binary = tmp_path / "a"
    binary.write_text("src", encoding="utf-8")
    runner.run(binary, "")
    runner.run(binary, "")

    assert len(opened) == 1


def test_the_run_reports_judge0s_cpu_time_in_milliseconds(tmp_path: Path) -> None:
    binary = tmp_path / "a"
    binary.write_text("src", encoding="utf-8")

    timed = _runner(lambda _: _status(3, stdout=_b64("3\n"), time="0.012")).run(binary, "")
    untimed = _runner(lambda _: _status(3, stdout=_b64("3\n"))).run(binary, "")

    assert timed.elapsed_ms == 12.0
    assert untimed.elapsed_ms is None


@pytest.mark.parametrize("time", ["nan", "inf", "-0.5", "abc"])
def test_a_time_judge0_could_not_have_measured_is_dropped(tmp_path: Path, time: str) -> None:
    binary = tmp_path / "a"
    binary.write_text("src", encoding="utf-8")

    outcome = _runner(lambda _: _status(3, stdout=_b64("3\n"), time=time)).run(binary, "")

    assert outcome.elapsed_ms is None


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


class TestSharedRunner:
    """The dependencies hand out one runner per settings, not a new client per request."""

    @pytest.fixture
    def judge0_env(self, monkeypatch):
        monkeypatch.setenv("CODEEXPERT_EXECUTION_BACKEND", "judge0")
        monkeypatch.setenv("CODEEXPERT_JUDGE0_URL", URL)
        reset_settings_cache()
        yield
        reset_settings_cache()

    def test_every_request_gets_the_same_runner(self, judge0_env) -> None:
        first = get_code_runner()

        assert isinstance(first, Judge0Runner)
        assert get_code_runner() is first
        assert get_submission_runner() is first

    def test_new_settings_get_a_new_runner(self, judge0_env) -> None:
        first = get_code_runner()
        reset_settings_cache()

        assert get_code_runner() is not first

    def test_student_code_still_needs_the_sandbox(self, monkeypatch) -> None:
        monkeypatch.setenv("CODEEXPERT_EXECUTION_BACKEND", "local")
        monkeypatch.setenv("CODEEXPERT_ALLOW_UNSANDBOXED_STUDENT_CODE", "false")
        reset_settings_cache()

        with pytest.raises(SandboxRequiredError):
            get_submission_runner()
        reset_settings_cache()
