from __future__ import annotations

import json
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT_DIR = Path(__file__).resolve().parents[3]
SCRIPTS_DIR = ROOT_DIR / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from run_lote import execute_lote, load_lote  # noqa: E402

from codeexpert.domain import ContentAxis, Difficulty  # noqa: E402
from codeexpert.generation.prompts import PROMPT_VERSIONS  # noqa: E402


class FakeLLM:
    def __init__(self, fail_on_inputs_once: bool = False) -> None:
        self.calls: list[str] = []
        self._fail_on_inputs_once = fail_on_inputs_once

    def complete(self, *, system: str, user: str) -> str:
        if "problem statement generator" in system:
            self.calls.append("statement")
            return (
                "[Soma Simples]\n\n"
                "[Leia dois inteiros e imprima a soma.]\n\n"
                "[Dois numeros inteiros.]\n\n"
                "[A soma dos dois inteiros.]\n"
            )
        if "C code generator" in system:
            self.calls.append("code")
            return (
                "#include <stdio.h>\n"
                "int main(void) {\n"
                "    int n;\n"
                '    scanf("%d", &n);\n'
                '    printf("%d\\n", n);\n'
                "    return 0;\n"
                "}\n"
            )
        self.calls.append("inputs")
        if self._fail_on_inputs_once:
            self._fail_on_inputs_once = False
            raise RuntimeError("Falha simulada na API de LLM")
        return json.dumps(
            [
                {"entrada": "2\n3\n", "categoria": "tipico"},
                {"entrada": "10\n20\n", "categoria": "limite"},
                {"entrada": "-5\n5\n", "categoria": "borda"},
                {"entrada": "0\n0\n", "categoria": "invalido"},
            ]
        )


class FakeRunner:
    def compile(self, source: Path, binary: Path) -> None:
        binary.write_text("fake-binary", encoding="utf-8")

    def run(self, binary: Path, stdin: str) -> SimpleNamespace:
        return SimpleNamespace(
            exit_code=0,
            stdout="42\n",
            stderr="",
            timed_out=False,
            truncated=False,
        )


def test_pedidos_json_covers_all_20_axis_difficulty_combinations() -> None:
    spec = load_lote()
    assert len(spec.pedidos) == 20

    expected = {(axis, diff) for axis in ContentAxis for diff in Difficulty}
    found = {(p.constraints.axis, p.constraints.difficulty) for p in spec.pedidos}
    assert found == expected


def test_lote_runs_20_and_resumes_without_duplicate_llm_calls(tmp_path: Path) -> None:
    spec = load_lote()
    llm = FakeLLM()
    runner = FakeRunner()
    out_dir = tmp_path / "var" / "lote"

    # 1ª execução: gera todos os 20 (3 chamadas de LLM por pedido = 60 chamadas)
    first = execute_lote(spec, out_dir=out_dir, llm=llm, runner=runner, model_name="fake-model")
    assert first["counts"]["total"] == 20
    assert first["counts"]["succeeded"] == 20
    assert first["counts"]["failed"] == 0
    assert first["counts"]["started_fresh"] == 20
    assert first["counts"]["skipped_already_complete"] == 0
    assert first["model"] == "fake-model"
    assert first["prompt_versions"] == dict(PROMPT_VERSIONS)
    assert len(llm.calls) == 60

    report_path = out_dir / "relatorio.json"
    assert report_path.is_file()

    # 2ª execução (retomada): 0 chamadas novas à LLM
    llm.calls.clear()
    second = execute_lote(spec, out_dir=out_dir, llm=llm, runner=runner, model_name="fake-model")
    assert second["counts"]["succeeded"] == 20
    assert second["counts"]["skipped_already_complete"] == 20
    assert second["counts"]["started_fresh"] == 0
    assert len(llm.calls) == 0


def test_lote_resumes_partially_failed_item_without_repaying_completed_steps(
    tmp_path: Path,
) -> None:
    spec = load_lote()
    # Reduz para 1 pedido para isolar a retomada parcial de etapas
    single_spec = spec.model_copy(update={"pedidos": [spec.pedidos[0]]})
    llm = FakeLLM(fail_on_inputs_once=True)
    runner = FakeRunner()
    out_dir = tmp_path / "var" / "lote"

    # 1ª tentativa: paga statement + code e falha em inputs
    first = execute_lote(
        single_spec, out_dir=out_dir, llm=llm, runner=runner, model_name="fake-model"
    )
    assert first["counts"]["failed"] == 1
    assert llm.calls == ["statement", "code", "inputs"]

    # 2ª tentativa: retoma apenas a partir de inputs (não repete statement nem code)
    llm.calls.clear()
    second = execute_lote(
        single_spec, out_dir=out_dir, llm=llm, runner=runner, model_name="fake-model"
    )
    assert second["counts"]["succeeded"] == 1
    assert second["counts"]["resumed_partial"] == 1
    assert llm.calls == ["inputs"]
