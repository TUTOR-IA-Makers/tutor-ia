#!/usr/bin/env python3
"""Execute the fixed 20-item regression batch and generate objective reports (G7-2)."""

from __future__ import annotations

import json
import os
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_SRC = ROOT_DIR / "backend" / "src"
if str(BACKEND_SRC) not in sys.path:
    sys.path.insert(0, str(BACKEND_SRC))

from codeexpert.domain import Constraints, ContentAxis, Difficulty, JobState  # noqa: E402
from codeexpert.execution import CodeRunner, get_code_runner  # noqa: E402
from codeexpert.generation.job import read_job, run_generation  # noqa: E402
from codeexpert.generation.prompts import PROMPT_VERSIONS  # noqa: E402
from codeexpert.llm import LLMClient, get_llm_client, usage_of  # noqa: E402
from codeexpert.regression.report import (  # noqa: E402
    build_metrics_breakdown,
    extract_run_metrics,
    render_report_markdown,
)
from codeexpert.settings import Settings, get_settings, reset_settings_cache  # noqa: E402
from codeexpert.store.local import LocalFilesystemStore  # noqa: E402
from codeexpert.workspace import RunWorkspace  # noqa: E402

PEDIDOS_FILE = ROOT_DIR / "data" / "regression" / "pedidos.json"
DEFAULT_OUT_DIR = ROOT_DIR / "var" / "lote"


class LotePedido(BaseModel):
    id: str
    constraints: Constraints
    input_quantity: int = 3


class LoteSpec(BaseModel):
    version: str
    description: str = ""
    pedidos: list[LotePedido]


def load_lote(pedidos_file: Path = PEDIDOS_FILE) -> LoteSpec:
    spec = LoteSpec.model_validate_json(pedidos_file.read_text(encoding="utf-8"))
    if len(spec.pedidos) != 20:
        raise ValueError(
            f"O lote deve conter exatamente 20 pedidos (encontrados: {len(spec.pedidos)})."
        )

    expected_pairs = {(axis, diff) for axis in ContentAxis for diff in Difficulty}
    found_pairs = {(p.constraints.axis, p.constraints.difficulty) for p in spec.pedidos}
    if found_pairs != expected_pairs:
        missing = expected_pairs - found_pairs
        raise ValueError(f"Cobertura eixo x nível incompleta; faltando: {sorted(missing)}")

    return spec


def _load_settings() -> Settings:
    backend_env = ROOT_DIR / "backend" / ".env"
    if backend_env.is_file() and not Path(".env").is_file():
        loaded = Settings(_env_file=backend_env)
        if loaded.llm_api_key and not os.getenv("CODEEXPERT_LLM_API_KEY"):
            os.environ["CODEEXPERT_LLM_API_KEY"] = loaded.llm_api_key.get_secret_value()
        if not os.getenv("CODEEXPERT_LLM_MODEL"):
            os.environ["CODEEXPERT_LLM_MODEL"] = loaded.llm_model
        if not os.getenv("CODEEXPERT_LLM_BASE_URL"):
            os.environ["CODEEXPERT_LLM_BASE_URL"] = loaded.llm_base_url
        reset_settings_cache()
    return get_settings()


def _optional_float_env(name: str) -> float | None:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return None
    return float(raw)


def _build_default_runner(settings: Settings) -> CodeRunner:
    try:
        return get_code_runner(settings)  # type: ignore[call-arg]
    except TypeError:
        return get_code_runner()  # type: ignore[call-arg]


def _build_default_llm(settings: Settings) -> LLMClient:
    settings.require_api_key()
    try:
        return get_llm_client(settings)  # type: ignore[call-arg]
    except TypeError:
        return get_llm_client()  # type: ignore[call-arg]


def _load_existing_items(report_path: Path) -> dict[str, dict]:
    if not report_path.is_file():
        return {}
    try:
        data = json.loads(report_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}
    return {
        item["id"]: item
        for item in data.get("items", [])
        if isinstance(item, dict) and item.get("id") and item.get("run_id")
    }


def _persist_report(report_path: Path, markdown_path: Path, summary: dict) -> None:
    report_path.write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    markdown_path.write_text(render_report_markdown(summary) + "\n", encoding="utf-8")


def execute_lote(
    spec: LoteSpec,
    out_dir: Path,
    llm: LLMClient,
    runner: CodeRunner,
    model_name: str,
    delay_seconds: float = 0.0,
    input_cost_per_million: float | None = None,
    output_cost_per_million: float | None = None,
) -> dict:
    runs_dir = out_dir / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    report_path = out_dir / "relatorio.json"
    markdown_path = out_dir / "relatorio.md"

    store = LocalFilesystemStore(runs_dir)
    known_items = _load_existing_items(report_path)

    skipped = 0
    resumed = 0
    started = 0
    succeeded = 0
    failed = 0
    items_by_id: dict[str, dict] = {}

    def build_summary() -> dict:
        ordered_items = [items_by_id[p.id] for p in spec.pedidos if p.id in items_by_id]
        return {
            "executed_at": datetime.now(UTC).isoformat(),
            "lote_version": spec.version,
            "model": model_name,
            "prompt_versions": dict(PROMPT_VERSIONS),
            "counts": {
                "total": len(spec.pedidos),
                "succeeded": succeeded,
                "failed": failed,
                "skipped_already_complete": skipped,
                "resumed_partial": resumed,
                "started_fresh": started,
            },
            "metrics": build_metrics_breakdown(ordered_items),
            "items": ordered_items,
        }

    for pedido in spec.pedidos:
        prior_item = known_items.get(pedido.id)
        existing_run_id = prior_item.get("run_id") if prior_item else None
        if existing_run_id and store.run_exists(existing_run_id):
            workspace = RunWorkspace.open(store, existing_run_id)
        else:
            workspace = RunWorkspace.create(store)

        if workspace.is_complete():
            skipped += 1
            succeeded += 1
            meta = workspace.read_metadata()
            prior_metrics = prior_item.get("metrics") if prior_item else None
            prior_duration = (
                prior_metrics.get("duration_seconds") if isinstance(prior_metrics, dict) else None
            )
            item_metrics = extract_run_metrics(
                workspace,
                duration_seconds=prior_duration,
                input_cost_per_million=input_cost_per_million,
                output_cost_per_million=output_cost_per_million,
            )
            items_by_id[pedido.id] = {
                "id": pedido.id,
                "run_id": workspace.run_id,
                "axis": pedido.constraints.axis.value,
                "difficulty": pedido.constraints.difficulty.value,
                "status": "pulado_ja_concluido",
                "state": workspace.state.value,
                "metrics": item_metrics,
                "steps": [s.model_dump() for s in meta.steps],
            }
            _persist_report(report_path, markdown_path, build_summary())
            continue

        prior_steps = [s.step for s in workspace.read_metadata().steps]
        if prior_steps:
            resumed += 1
        else:
            started += 1

        usage_before = usage_of(llm)
        t0 = time.perf_counter()
        run_generation(workspace, pedido.constraints, pedido.input_quantity, llm, runner)
        elapsed = time.perf_counter() - t0
        usage_after = usage_of(llm)
        usage_delta = (
            (usage_after - usage_before)
            if (usage_before is not None and usage_after is not None)
            else None
        )

        job = read_job(workspace)
        meta = workspace.read_metadata()
        is_ok = workspace.is_complete() and job.state is JobState.CONCLUIDO
        if is_ok:
            succeeded += 1
            status = "retomado_concluido" if prior_steps else "gerado_concluido"
        else:
            failed += 1
            status = "falhou"

        item_metrics = extract_run_metrics(
            workspace,
            duration_seconds=elapsed,
            usage_delta=usage_delta,
            input_cost_per_million=input_cost_per_million,
            output_cost_per_million=output_cost_per_million,
        )

        items_by_id[pedido.id] = {
            "id": pedido.id,
            "run_id": workspace.run_id,
            "axis": pedido.constraints.axis.value,
            "difficulty": pedido.constraints.difficulty.value,
            "status": status,
            "state": workspace.state.value,
            "job_state": job.state.value,
            "failure_reason": job.failure_reason,
            "metrics": item_metrics,
            "steps_before_run": prior_steps,
            "steps": [s.model_dump() for s in meta.steps],
        }
        _persist_report(report_path, markdown_path, build_summary())

        if job.error in {"LLMError", "ConfigurationError"}:
            print(
                f"[ERRO] Interrompendo lote no pedido {pedido.id} devido a falha no provedor ({job.error}).",
                file=sys.stderr,
            )
            break

        if delay_seconds > 0:
            time.sleep(delay_seconds)

    summary = build_summary()
    _persist_report(report_path, markdown_path, summary)
    return summary


def main() -> int:
    spec = load_lote()
    settings = _load_settings()
    try:
        settings.require_api_key()
    except Exception as exc:
        print(f"[ERRO] {exc}", file=sys.stderr)
        return 1

    delay = float(os.getenv("LOTE_DELAY_SECONDS", "4"))
    in_cost = _optional_float_env("LOTE_INPUT_COST_PER_M")
    out_cost = _optional_float_env("LOTE_OUTPUT_COST_PER_M")
    llm = _build_default_llm(settings)
    runner = _build_default_runner(settings)

    summary = execute_lote(
        spec=spec,
        out_dir=DEFAULT_OUT_DIR,
        llm=llm,
        runner=runner,
        model_name=settings.llm_model,
        delay_seconds=delay,
        input_cost_per_million=in_cost,
        output_cost_per_million=out_cost,
    )
    counts = summary["counts"]
    overall = summary["metrics"]["overall"]
    comp_rate = overall["compilation"]["rate"]
    scope_rate = overall["scope_compliance"]["rate"]
    regen_rate = overall["regeneration"]["rate"]
    print(
        f"Lote {summary['lote_version']} finalizado (modelo={summary['model']}, "
        f"prompts={summary['prompt_versions']}): "
        f"{counts['succeeded']}/{counts['total']} concluídos "
        f"({counts['started_fresh']} novos, {counts['resumed_partial']} retomados, "
        f"{counts['skipped_already_complete']} pulados, {counts['failed']} falhas)."
    )
    print(
        f"Métricas objetivas: compilação={comp_rate}, escopo={scope_rate} "
        f"(indisp={overall['scope_compliance']['unavailable']}), "
        f"regeneração={regen_rate}, tempo_médio={overall['avg_duration_seconds']}s."
    )
    print(f"Relatório JSON: {DEFAULT_OUT_DIR.relative_to(ROOT_DIR) / 'relatorio.json'}")
    print(f"Relatório MD:   {DEFAULT_OUT_DIR.relative_to(ROOT_DIR) / 'relatorio.md'}")
    return 0 if counts["failed"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())