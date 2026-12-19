from __future__ import annotations

from pathlib import Path

from codeexpert.domain import (
    Constraints,
    ContentAxis,
    CStructure,
    Difficulty,
    LLMUsage,
    ScopeAttempt,
    ScopeVerdict,
    StructureCheck,
)
from codeexpert.regression.report import (
    build_metrics_breakdown,
    compare_batch_reports,
    extract_run_metrics,
    render_comparison_markdown,
    render_report_markdown,
)
from codeexpert.store.local import LocalFilesystemStore
from codeexpert.workspace import SCOPE, SOLUTION, TESTCASES, RunWorkspace


def _create_workspace(
    tmp_path: Path,
    *,
    with_solution: bool = True,
    with_testcases: bool = True,
    scope_satisfied: bool | None = True,
    scope_attempts: int = 1,
) -> RunWorkspace:
    store = LocalFilesystemStore(tmp_path)
    ws = RunWorkspace.create(store)
    meta = ws.read_metadata().model_copy(
        update={
            "constraints": Constraints(
                axis=ContentAxis.FUNDAMENTOS,
                difficulty=Difficulty.MUITO_FACIL,
            ),
            "scope_attempts": [
                ScopeAttempt(
                    attempt=i + 1,
                    satisfied=(i == scope_attempts - 1 and bool(scope_satisfied)),
                    violated=[] if i == scope_attempts - 1 else [CStructure.IF],
                    usage=LLMUsage(calls=1, prompt_tokens=100, completion_tokens=50),
                )
                for i in range(scope_attempts)
            ]
            if scope_satisfied is not None
            else [],
        }
    )
    ws.write_metadata(meta)

    if with_solution:
        ws.write_text(SOLUTION, "int main(void) { return 0; }\n")
    if with_testcases:
        ws.write_json(TESTCASES, {"testcases": []})
    if scope_satisfied is not None:
        verdict = ScopeVerdict(
            analyzer="tree-sitter-c",
            checks=[
                StructureCheck(
                    structure=CStructure.IF,
                    rule="forbidden",
                    satisfied=scope_satisfied,
                    lines=[] if scope_satisfied else [1],
                )
            ],
        )
        ws.write_json(SCOPE, verdict.model_dump(mode="json"))

    return ws


def test_missing_scope_is_reported_as_unavailable_never_as_passed(tmp_path: Path) -> None:
    ws_no_scope = _create_workspace(tmp_path / "r1", scope_satisfied=None)
    ws_pass = _create_workspace(tmp_path / "r2", scope_satisfied=True, scope_attempts=2)

    m1 = extract_run_metrics(
        ws_no_scope,
        duration_seconds=1.5,
        usage_delta=LLMUsage(calls=3, prompt_tokens=300, completion_tokens=150),
        input_cost_per_million=0.10,
        output_cost_per_million=0.40,
    )
    m2 = extract_run_metrics(
        ws_pass,
        duration_seconds=2.5,
        usage_delta=LLMUsage(calls=4, prompt_tokens=500, completion_tokens=200),
        input_cost_per_million=0.10,
        output_cost_per_million=0.40,
    )

    assert m1["scope_available"] is False
    assert m1["scope_satisfied"] is None
    assert m2["scope_available"] is True
    assert m2["scope_satisfied"] is True
    assert m2["regenerated"] is True
    assert m2["extra_regenerations"] == 1

    items = [
        {
            "id": "P1",
            "axis": ContentAxis.FUNDAMENTOS.value,
            "difficulty": Difficulty.MUITO_FACIL.value,
            "status": "gerado_concluido",
            "metrics": m1,
        },
        {
            "id": "P2",
            "axis": ContentAxis.CONTROLE_FLUXO.value,
            "difficulty": Difficulty.FACIL.value,
            "status": "gerado_concluido",
            "metrics": m2,
        },
    ]
    breakdown = build_metrics_breakdown(items)
    overall = breakdown["overall"]

    # Apenas 1 item avaliado em escopo (o outro tem scope_available=False)
    assert overall["scope_compliance"]["evaluated"] == 1
    assert overall["scope_compliance"]["passed"] == 1
    assert overall["scope_compliance"]["unavailable"] == 1
    assert overall["scope_compliance"]["rate"] == 1.0
    assert overall["compilation"]["rate"] == 1.0
    assert overall["regeneration"]["rate"] == 1.0
    assert overall["avg_duration_seconds"] == 2.0
    assert overall["avg_cost_usd"] is not None

    # Breakdown por eixo e nível presente para todos os valores fechados
    assert set(breakdown["by_axis"].keys()) == {a.value for a in ContentAxis}
    assert set(breakdown["by_difficulty"].keys()) == {d.value for d in Difficulty}

    md = render_report_markdown(
        {
            "lote_version": "1.0",
            "executed_at": "2026-12-06T00:00:00Z",
            "model": "gemini-3.5-flash-lite",
            "prompt_versions": {"code": "2026-09-18.1"},
            "metrics": breakdown,
            "items": items,
        }
    )
    assert "dado indisponível" in md
    assert "Por Eixo de Conteúdo" in md
    assert "Por Nível de Dificuldade" in md


def test_compare_batch_reports_side_by_side_and_deltas(tmp_path: Path) -> None:
    ws_fail = _create_workspace(
        tmp_path / "base", with_testcases=False, scope_satisfied=False, scope_attempts=3
    )
    ws_ok = _create_workspace(
        tmp_path / "cand", with_testcases=True, scope_satisfied=True, scope_attempts=1
    )

    base_item = {
        "id": "P1",
        "axis": ContentAxis.MODULARIZACAO.value,
        "difficulty": Difficulty.DIFICIL.value,
        "status": "falhou",
        "metrics": extract_run_metrics(ws_fail, duration_seconds=4.0),
    }
    cand_item = {
        "id": "P1",
        "axis": ContentAxis.MODULARIZACAO.value,
        "difficulty": Difficulty.DIFICIL.value,
        "status": "gerado_concluido",
        "metrics": extract_run_metrics(ws_ok, duration_seconds=2.5),
    }

    report_a = {
        "model": "gemini-3.5-flash-lite",
        "prompt_versions": {"code": "2026-09-18.1"},
        "executed_at": "2026-12-06T10:00:00Z",
        "metrics": build_metrics_breakdown([base_item]),
        "items": [base_item],
    }
    report_b = {
        "model": "gemini-3.5-flash-lite",
        "prompt_versions": {"code": "2026-12-06.1"},
        "executed_at": "2026-12-06T11:00:00Z",
        "metrics": build_metrics_breakdown([cand_item]),
        "items": [cand_item],
    }

    diff = compare_batch_reports(report_a, report_b)
    assert diff["overall"]["compilation_rate"]["baseline"] == 0.0
    assert diff["overall"]["compilation_rate"]["candidate"] == 1.0
    assert diff["overall"]["compilation_rate"]["delta"] == 1.0
    assert diff["overall"]["scope_compliance_rate"]["delta"] == 1.0
    assert diff["overall"]["regeneration_rate"]["delta"] == -1.0
    assert diff["overall"]["avg_duration_seconds"]["delta"] == -1.5

    md = render_comparison_markdown(diff)
    assert "Comparação de Lotes (Baseline vs Candidato)" in md
    assert "+100.0 pp" in md
    assert "-1.50s" in md
