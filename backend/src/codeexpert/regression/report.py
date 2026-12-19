"""Automatic batch regression metrics and side-by-side comparison (G7-2).

All metrics are strictly objective (no human judgement; human review lives in G7-3).
Unavailable scope verdicts (e.g. runs produced before G2-2) are tracked as
`unavailable` and never counted as passing.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from codeexpert.domain import ContentAxis, Difficulty, LLMUsage, ScopeVerdict
from codeexpert.workspace import SCOPE, TESTCASES, RunWorkspace


def _safe_rate(numerator: int, denominator: int) -> float | None:
    if denominator <= 0:
        return None
    return round(numerator / denominator, 4)


def _safe_avg(values: list[float]) -> float | None:
    if not values:
        return None
    return round(sum(values) / len(values), 4)


def extract_run_metrics(
    workspace: RunWorkspace,
    *,
    duration_seconds: float | None = None,
    usage_delta: LLMUsage | None = None,
    input_cost_per_million: float | None = None,
    output_cost_per_million: float | None = None,
) -> dict[str, Any]:
    """Extract objective per-item metrics from a workspace without human labels."""
    meta = workspace.read_metadata()
    job = workspace.read_job()

    # 1. Compilation: `testcases.json` is written only after `runner.compile` succeeds.
    # If `solution.c` was never produced (e.g. LLM failure at statement), compilation
    # was not attempted.
    has_solution = workspace.exists("solution.c")
    compiled: bool | None
    if not has_solution:
        compiled = None
    elif workspace.exists(TESTCASES):
        compiled = True
    elif job is not None and job.error == "CompilationError":
        compiled = False
    else:
        compiled = False

    # 2. Scope compliance: read strictly from `scope.json`. Missing `scope.json`
    # means unavailable data — NEVER treated as passing.
    scope_available = workspace.exists(SCOPE)
    scope_satisfied: bool | None = None
    if scope_available:
        verdict = ScopeVerdict.model_validate(workspace.read_json(SCOPE))
        scope_satisfied = verdict.satisfied

    # 3. Regeneration rate: derived from `meta.scope_attempts` (G2-2).
    attempts_count = len(meta.scope_attempts)
    regenerated: bool | None = (attempts_count > 1) if attempts_count > 0 else None
    extra_regenerations: int | None = max(0, attempts_count - 1) if attempts_count > 0 else None

    # 4. Duration: prefer explicit wall-clock measurement; fallback to metadata timestamps.
    measured_duration = duration_seconds
    if measured_duration is None and meta.steps:
        try:
            start_dt = datetime.fromisoformat(meta.created_at)
            end_dt = datetime.fromisoformat(meta.steps[-1].finished_at)
            measured_duration = max(0.0, (end_dt - start_dt).total_seconds())
        except ValueError:
            measured_duration = None

    # 5. Usage & cost: prefer explicit client delta; fallback to recorded step usages.
    effective_usage = usage_delta
    if effective_usage is None:
        step_usages = [s.usage for s in meta.steps if s.usage is not None]
        if step_usages:
            effective_usage = LLMUsage(
                calls=sum(u.calls for u in step_usages),
                prompt_tokens=sum(u.prompt_tokens for u in step_usages),
                completion_tokens=sum(u.completion_tokens for u in step_usages),
            )

    cost_usd: float | None = None
    if (
        effective_usage is not None
        and input_cost_per_million is not None
        and output_cost_per_million is not None
    ):
        cost_usd = round(
            (effective_usage.prompt_tokens / 1_000_000) * input_cost_per_million
            + (effective_usage.completion_tokens / 1_000_000) * output_cost_per_million,
            6,
        )

    return {
        "compiled": compiled,
        "scope_available": scope_available,
        "scope_satisfied": scope_satisfied,
        "regenerated": regenerated,
        "scope_attempts": attempts_count if attempts_count > 0 else None,
        "extra_regenerations": extra_regenerations,
        "duration_seconds": round(measured_duration, 4) if measured_duration is not None else None,
        "usage": effective_usage.model_dump() if effective_usage is not None else None,
        "cost_usd": cost_usd,
    }


def aggregate_items(items: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate objective metrics over a slice of batch items (overall, axis, or difficulty)."""
    total = len(items)
    succeeded = sum(
        1
        for it in items
        if it.get("status") in {"gerado_concluido", "retomado_concluido", "pulado_ja_concluido"}
    )

    metrics_list = [it.get("metrics") or {} for it in items]

    comp_attempted = [m["compiled"] for m in metrics_list if m.get("compiled") is not None]
    comp_passed = sum(1 for c in comp_attempted if c is True)

    scope_eval = [
        m["scope_satisfied"]
        for m in metrics_list
        if m.get("scope_available") and m.get("scope_satisfied") is not None
    ]
    scope_passed = sum(1 for s in scope_eval if s is True)
    scope_unavailable = sum(1 for m in metrics_list if not m.get("scope_available"))

    regen_eval = [m["regenerated"] for m in metrics_list if m.get("regenerated") is not None]
    regen_count = sum(1 for r in regen_eval if r is True)
    extra_regens = [
        float(m["extra_regenerations"])
        for m in metrics_list
        if m.get("extra_regenerations") is not None
    ]

    durations = [
        float(m["duration_seconds"]) for m in metrics_list if m.get("duration_seconds") is not None
    ]
    costs = [float(m["cost_usd"]) for m in metrics_list if m.get("cost_usd") is not None]
    prompt_tokens = [
        float(m["usage"]["prompt_tokens"]) for m in metrics_list if isinstance(m.get("usage"), dict)
    ]
    completion_tokens = [
        float(m["usage"]["completion_tokens"])
        for m in metrics_list
        if isinstance(m.get("usage"), dict)
    ]
    calls = [float(m["usage"]["calls"]) for m in metrics_list if isinstance(m.get("usage"), dict)]

    return {
        "total": total,
        "succeeded": succeeded,
        "success_rate": _safe_rate(succeeded, total),
        "compilation": {
            "passed": comp_passed,
            "attempted": len(comp_attempted),
            "rate": _safe_rate(comp_passed, len(comp_attempted)),
        },
        "scope_compliance": {
            "passed": scope_passed,
            "evaluated": len(scope_eval),
            "unavailable": scope_unavailable,
            "rate": _safe_rate(scope_passed, len(scope_eval)),
        },
        "regeneration": {
            "regenerated_items": regen_count,
            "evaluated": len(regen_eval),
            "rate": _safe_rate(regen_count, len(regen_eval)),
            "avg_extra_attempts": _safe_avg(extra_regens),
        },
        "avg_duration_seconds": _safe_avg(durations),
        "avg_cost_usd": _safe_avg(costs),
        "avg_prompt_tokens": _safe_avg(prompt_tokens),
        "avg_completion_tokens": _safe_avg(completion_tokens),
        "avg_llm_calls": _safe_avg(calls),
    }


def build_metrics_breakdown(items: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute overall, per-axis, and per-difficulty breakdowns."""
    by_axis = {
        axis.value: aggregate_items([it for it in items if it.get("axis") == axis.value])
        for axis in ContentAxis
    }
    by_difficulty = {
        diff.value: aggregate_items([it for it in items if it.get("difficulty") == diff.value])
        for diff in Difficulty
    }
    return {
        "overall": aggregate_items(items),
        "by_axis": by_axis,
        "by_difficulty": by_difficulty,
    }


def _fmt_pct(rate: float | None) -> str:
    return f"{rate * 100:.1f}%" if rate is not None else "N/A"


def _fmt_num(val: float | None, suffix: str = "", decimals: int = 2) -> str:
    return f"{val:.{decimals}f}{suffix}" if val is not None else "N/A"


def render_report_markdown(summary: dict[str, Any]) -> str:
    """Render an automatic Markdown report for a single batch execution."""
    metrics = summary.get("metrics") or build_metrics_breakdown(summary.get("items", []))
    overall = metrics["overall"]

    lines = [
        f"# Relatório de Regressão — Lote {summary.get('lote_version', '1.0')}",
        "",
        f"- **Executado em:** `{summary.get('executed_at', '-')}`",
        f"- **Modelo:** `{summary.get('model', '-')}`",
        f"- **Versões de prompt:** `{summary.get('prompt_versions', {})}`",
        "- **Escopo de métricas:** estritamente objetivas (avaliação humana pertence a G7-3).",
        "",
        "## Resumo Geral",
        "",
        "| Métrica | Valor | Detalhe |",
        "| --- | --- | --- |",
        f"| Aprovação ponta a ponta | {_fmt_pct(overall['success_rate'])} | {overall['succeeded']}/{overall['total']} |",
        f"| Taxa de compilação | {_fmt_pct(overall['compilation']['rate'])} | {overall['compilation']['passed']}/{overall['compilation']['attempted']} |",
        f"| Conformidade de escopo | {_fmt_pct(overall['scope_compliance']['rate'])} | {overall['scope_compliance']['passed']}/{overall['scope_compliance']['evaluated']} (indisponível: {overall['scope_compliance']['unavailable']}) |",
        f"| Taxa de regeneração | {_fmt_pct(overall['regeneration']['rate'])} | {overall['regeneration']['regenerated_items']}/{overall['regeneration']['evaluated']} (média extras: {_fmt_num(overall['regeneration']['avg_extra_attempts'])}) |",
        f"| Tempo médio por pedido | {_fmt_num(overall['avg_duration_seconds'], 's')} | média de execução |",
        f"| Custo médio por pedido | {_fmt_num(overall['avg_cost_usd'], ' USD', 6)} | tokens médios: {_fmt_num(overall['avg_prompt_tokens'], ' in', 0)} / {_fmt_num(overall['avg_completion_tokens'], ' out', 0)} |",
        "",
    ]

    if overall["scope_compliance"]["unavailable"] > 0:
        lines.extend(
            [
                "> **Nota sobre conformidade de escopo:** "
                f"{overall['scope_compliance']['unavailable']} item(ns) não possuem `scope.json` "
                "(ex.: runs anteriores ao G2-2 ou interrompidos antes da etapa `scope`) e foram "
                "computados como dado indisponível (`N/A`), nunca como aprovação.",
                "",
            ]
        )

    for title, key in [
        ("Por Eixo de Conteúdo", "by_axis"),
        ("Por Nível de Dificuldade", "by_difficulty"),
    ]:
        lines.extend(
            [
                f"## {title}",
                "",
                "| Grupo | Sucesso | Compilação | Escopo | Regeneração | Tempo médio | Custo médio |",
                "| --- | --- | --- | --- | --- | --- | --- |",
            ]
        )
        for group_name, stats in metrics[key].items():
            comp_str = f"{_fmt_pct(stats['compilation']['rate'])} ({stats['compilation']['passed']}/{stats['compilation']['attempted']})"
            scope_str = f"{_fmt_pct(stats['scope_compliance']['rate'])} ({stats['scope_compliance']['passed']}/{stats['scope_compliance']['evaluated']})"
            if stats["scope_compliance"]["unavailable"] > 0:
                scope_str += f" [indisp: {stats['scope_compliance']['unavailable']}]"
            regen_str = f"{_fmt_pct(stats['regeneration']['rate'])} ({stats['regeneration']['regenerated_items']}/{stats['regeneration']['evaluated']})"
            lines.append(
                f"| `{group_name}` | {stats['succeeded']}/{stats['total']} | {comp_str} | {scope_str} | {regen_str} | "
                f"{_fmt_num(stats['avg_duration_seconds'], 's')} | {_fmt_num(stats['avg_cost_usd'], ' USD', 6)} |"
            )
        lines.append("")

    return "\n".join(lines)


def _diff_metric(a: float | None, b: float | None) -> float | None:
    if a is None or b is None:
        return None
    return round(b - a, 6)


def _compare_slice(slice_a: dict[str, Any], slice_b: dict[str, Any]) -> dict[str, Any]:
    return {
        "success_rate": {
            "baseline": slice_a["success_rate"],
            "candidate": slice_b["success_rate"],
            "delta": _diff_metric(slice_a["success_rate"], slice_b["success_rate"]),
        },
        "compilation_rate": {
            "baseline": slice_a["compilation"]["rate"],
            "candidate": slice_b["compilation"]["rate"],
            "delta": _diff_metric(slice_a["compilation"]["rate"], slice_b["compilation"]["rate"]),
        },
        "scope_compliance_rate": {
            "baseline": slice_a["scope_compliance"]["rate"],
            "candidate": slice_b["scope_compliance"]["rate"],
            "delta": _diff_metric(
                slice_a["scope_compliance"]["rate"], slice_b["scope_compliance"]["rate"]
            ),
            "baseline_unavailable": slice_a["scope_compliance"]["unavailable"],
            "candidate_unavailable": slice_b["scope_compliance"]["unavailable"],
        },
        "regeneration_rate": {
            "baseline": slice_a["regeneration"]["rate"],
            "candidate": slice_b["regeneration"]["rate"],
            "delta": _diff_metric(slice_a["regeneration"]["rate"], slice_b["regeneration"]["rate"]),
        },
        "avg_duration_seconds": {
            "baseline": slice_a["avg_duration_seconds"],
            "candidate": slice_b["avg_duration_seconds"],
            "delta": _diff_metric(slice_a["avg_duration_seconds"], slice_b["avg_duration_seconds"]),
        },
        "avg_cost_usd": {
            "baseline": slice_a["avg_cost_usd"],
            "candidate": slice_b["avg_cost_usd"],
            "delta": _diff_metric(slice_a["avg_cost_usd"], slice_b["avg_cost_usd"]),
        },
    }


def compare_batch_reports(
    baseline_report: dict[str, Any], candidate_report: dict[str, Any]
) -> dict[str, Any]:
    """Compare two batch reports side by side (baseline vs candidate) with deltas."""
    metrics_a = baseline_report.get("metrics") or build_metrics_breakdown(
        baseline_report.get("items", [])
    )
    metrics_b = candidate_report.get("metrics") or build_metrics_breakdown(
        candidate_report.get("items", [])
    )

    by_axis = {
        axis.value: _compare_slice(
            metrics_a["by_axis"][axis.value], metrics_b["by_axis"][axis.value]
        )
        for axis in ContentAxis
    }
    by_difficulty = {
        diff.value: _compare_slice(
            metrics_a["by_difficulty"][diff.value], metrics_b["by_difficulty"][diff.value]
        )
        for diff in Difficulty
    }

    return {
        "baseline": {
            "model": baseline_report.get("model"),
            "prompt_versions": baseline_report.get("prompt_versions"),
            "executed_at": baseline_report.get("executed_at"),
        },
        "candidate": {
            "model": candidate_report.get("model"),
            "prompt_versions": candidate_report.get("prompt_versions"),
            "executed_at": candidate_report.get("executed_at"),
        },
        "overall": _compare_slice(metrics_a["overall"], metrics_b["overall"]),
        "by_axis": by_axis,
        "by_difficulty": by_difficulty,
    }


def _fmt_delta_pct(delta: float | None) -> str:
    if delta is None:
        return "N/A"
    sign = "+" if delta > 0 else ""
    return f"{sign}{delta * 100:.1f} pp"


def _fmt_delta_num(delta: float | None, suffix: str = "", decimals: int = 2) -> str:
    if delta is None:
        return "N/A"
    sign = "+" if delta > 0 else ""
    return f"{sign}{delta:.{decimals}f}{suffix}"


def render_comparison_markdown(diff: dict[str, Any]) -> str:
    """Render a side-by-side Markdown comparison table between two batch reports."""
    base = diff["baseline"]
    cand = diff["candidate"]
    ov = diff["overall"]

    lines = [
        "# Comparação de Lotes (Baseline vs Candidato)",
        "",
        f"- **Baseline (A):** modelo=`{base.get('model')}`, prompts=`{base.get('prompt_versions')}`",
        f"- **Candidato (B):** modelo=`{cand.get('model')}`, prompts=`{cand.get('prompt_versions')}`",
        "",
        "## Visão Geral (Lado a Lado)",
        "",
        "| Métrica | Baseline (A) | Candidato (B) | Diferença (B - A) |",
        "| --- | --- | --- | --- |",
        f"| Aprovação ponta a ponta | {_fmt_pct(ov['success_rate']['baseline'])} | {_fmt_pct(ov['success_rate']['candidate'])} | {_fmt_delta_pct(ov['success_rate']['delta'])} |",
        f"| Taxa de compilação | {_fmt_pct(ov['compilation_rate']['baseline'])} | {_fmt_pct(ov['compilation_rate']['candidate'])} | {_fmt_delta_pct(ov['compilation_rate']['delta'])} |",
        f"| Conformidade de escopo | {_fmt_pct(ov['scope_compliance_rate']['baseline'])} | {_fmt_pct(ov['scope_compliance_rate']['candidate'])} | {_fmt_delta_pct(ov['scope_compliance_rate']['delta'])} |",
        f"| Taxa de regeneração | {_fmt_pct(ov['regeneration_rate']['baseline'])} | {_fmt_pct(ov['regeneration_rate']['candidate'])} | {_fmt_delta_pct(ov['regeneration_rate']['delta'])} |",
        f"| Tempo médio | {_fmt_num(ov['avg_duration_seconds']['baseline'], 's')} | {_fmt_num(ov['avg_duration_seconds']['candidate'], 's')} | {_fmt_delta_num(ov['avg_duration_seconds']['delta'], 's')} |",
        f"| Custo médio | {_fmt_num(ov['avg_cost_usd']['baseline'], ' USD', 6)} | {_fmt_num(ov['avg_cost_usd']['candidate'], ' USD', 6)} | {_fmt_delta_num(ov['avg_cost_usd']['delta'], ' USD', 6)} |",
        "",
    ]

    for title, key in [("Diferença por Eixo", "by_axis"), ("Diferença por Nível", "by_difficulty")]:
        lines.extend(
            [
                f"## {title}",
                "",
                "| Grupo | Compilação (A → B / Δ) | Escopo (A → B / Δ) | Regeneração (A → B / Δ) | Tempo (Δ) | Custo (Δ) |",
                "| --- | --- | --- | --- | --- | --- |",
            ]
        )
        for group_name, g in diff[key].items():
            comp = f"{_fmt_pct(g['compilation_rate']['baseline'])} → {_fmt_pct(g['compilation_rate']['candidate'])} ({_fmt_delta_pct(g['compilation_rate']['delta'])})"
            scope = f"{_fmt_pct(g['scope_compliance_rate']['baseline'])} → {_fmt_pct(g['scope_compliance_rate']['candidate'])} ({_fmt_delta_pct(g['scope_compliance_rate']['delta'])})"
            regen = f"{_fmt_pct(g['regeneration_rate']['baseline'])} → {_fmt_pct(g['regeneration_rate']['candidate'])} ({_fmt_delta_pct(g['regeneration_rate']['delta'])})"
            t_delta = _fmt_delta_num(g["avg_duration_seconds"]["delta"], "s")
            c_delta = _fmt_delta_num(g["avg_cost_usd"]["delta"], " USD", 6)
            lines.append(f"| `{group_name}` | {comp} | {scope} | {regen} | {t_delta} | {c_delta} |")
        lines.append("")

    return "\n".join(lines)
