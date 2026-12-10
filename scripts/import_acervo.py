from __future__ import annotations

import json
import os
import re
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_SRC = ROOT_DIR / "backend" / "src"
if str(BACKEND_SRC) not in sys.path:
    sys.path.insert(0, str(BACKEND_SRC))

from codeexpert.domain import (  # noqa: E402
    Constraints,
    ContentAxis,
    Difficulty,
    QuestionState,
    RunMetadata,
    Statement,
    StepRecord,
    TestCase,
)
from codeexpert.settings import Settings  # noqa: E402
from codeexpert.settings import get_settings  # noqa: E402
from codeexpert.store.local import LocalFilesystemStore  # noqa: E402
from codeexpert.store.postgres import PostgresStore  # noqa: E402

CATALOG_DIR = ROOT_DIR / "data" / "catalog" / "index"

DIFFICULTY_MAP: dict[str, Difficulty] = {
    "MF": Difficulty.MUITO_FACIL,
    "F": Difficulty.FACIL,
    "M": Difficulty.MEDIO,
    "D": Difficulty.DIFICIL,
    "MD": Difficulty.MUITO_DIFICIL,
}

AXIS_MAP: dict[str, ContentAxis] = {
    "E1": ContentAxis.FUNDAMENTOS,
    "E2": ContentAxis.CONTROLE_FLUXO,
    "E3": ContentAxis.ESTRUTURAS_PONTEIROS,
    "E4": ContentAxis.MODULARIZACAO,
}

REQUIRED_QUESTION_FIELDS = (
    "id",
    "eixo",
    "nivel",
    "enunciado",
    "solucao_referencia",
    "casos_teste",
)


class CatalogValidationError(Exception):
    def __init__(self, filepath: Path, line: int, reason: str) -> None:
        self.filepath = filepath
        self.line = line
        self.reason = reason
        try:
            rel_path = filepath.relative_to(ROOT_DIR)
        except ValueError:
            rel_path = filepath
        super().__init__(f"{rel_path}:{line} - {reason}")


def find_key_line(raw_text: str, key: str, value: str | None = None, fallback_line: int = 1) -> int:
    if value is not None:
        pattern = rf'"{re.escape(key)}"\s*:\s*"{re.escape(str(value))}"'
    else:
        pattern = rf'"{re.escape(key)}"\s*:'
    match = re.search(pattern, raw_text)
    if match:
        return raw_text.count("\n", 0, match.start()) + 1
    return fallback_line


def validate_and_collect(catalog_dir: Path = CATALOG_DIR) -> list[dict]:
    if not catalog_dir.exists():
        raise CatalogValidationError(catalog_dir, 1, "Diretório do catálogo não encontrado")

    seen_ids: set[str] = set()
    collected: list[dict] = []

    for axis_dir in sorted(p for p in catalog_dir.iterdir() if p.is_dir()):
        expected_eixo = axis_dir.name.upper()

        for json_file in sorted(axis_dir.glob("*.json")):
            raw_text = json_file.read_text(encoding="utf-8")

            try:
                data = json.loads(raw_text)
            except json.JSONDecodeError as exc:
                raise CatalogValidationError(json_file, exc.lineno, f"Sintaxe JSON inválida ({exc.msg})")

            if not isinstance(data, dict):
                raise CatalogValidationError(json_file, 1, "A raiz do arquivo deve ser um objeto JSON")

            questoes = data.get("questoes")
            if not isinstance(questoes, list):
                line = find_key_line(raw_text, "questoes")
                raise CatalogValidationError(json_file, line, "Campo 'questoes' ausente ou não é uma lista")

            expected_nivel = json_file.stem.split("_")[-1]
            if expected_nivel not in DIFFICULTY_MAP:
                raise CatalogValidationError(json_file, 1, f"Nível inválido no nome do arquivo: '{expected_nivel}'")

            if expected_eixo not in AXIS_MAP:
                raise CatalogValidationError(json_file, 1, f"Eixo inválido no diretório: '{expected_eixo}'")

            if data.get("eixo") != expected_eixo:
                line = find_key_line(raw_text, "eixo")
                raise CatalogValidationError(
                    json_file, line, f"Eixo divergente: esperado '{expected_eixo}', encontrado '{data.get('eixo')}'"
                )

            if data.get("nivel") != expected_nivel:
                line = find_key_line(raw_text, "nivel")
                raise CatalogValidationError(
                    json_file, line, f"Nível divergente: esperado '{expected_nivel}', encontrado '{data.get('nivel')}'"
                )

            total = data.get("total")
            if not isinstance(total, int) or total != len(questoes):
                line = find_key_line(raw_text, "total")
                raise CatalogValidationError(
                    json_file, line, f"'total' ({total}) difere da quantidade real de questões ({len(questoes)})"
                )

            for idx, item in enumerate(questoes, start=1):
                item_id = item.get("id") if isinstance(item, dict) else None
                line = find_key_line(raw_text, "id", item_id) if item_id else find_key_line(raw_text, "questoes")

                if not isinstance(item, dict):
                    raise CatalogValidationError(json_file, line, f"Questão #{idx} deve ser um objeto JSON")

                for field in REQUIRED_QUESTION_FIELDS:
                    if not item.get(field):
                        raise CatalogValidationError(
                            json_file, line, f"Campo obrigatório ausente ou vazio na questão #{idx}: '{field}'"
                        )

                if item_id in seen_ids:
                    raise CatalogValidationError(json_file, line, f"ID de questão duplicado no acervo: '{item_id}'")
                seen_ids.add(item_id)

                if item["eixo"] != expected_eixo:
                    raise CatalogValidationError(
                        json_file, line, f"Questão '{item_id}' tem eixo '{item['eixo']}', esperado '{expected_eixo}'"
                    )

                if item["nivel"] != expected_nivel:
                    raise CatalogValidationError(
                        json_file, line, f"Questão '{item_id}' tem nível '{item['nivel']}', esperado '{expected_nivel}'"
                    )

                if not isinstance(item["casos_teste"], list) or any(
                    not isinstance(tc, dict) or "entrada" not in tc or "saida" not in tc
                    for tc in item["casos_teste"]
                ):
                    tc_line = find_key_line(raw_text, "casos_teste", fallback_line=line)
                    raise CatalogValidationError(
                        json_file, tc_line, f"Questão '{item_id}' possui 'casos_teste' malformados"
                    )

                collected.append(item)

    return collected


def build_constraints(item: dict) -> Constraints:
    estruturas = set(item.get("estruturas") or [])
    return Constraints(
        can_has_if=True,
        can_has_else=True,
        can_has_repetition=bool(estruturas & {"for", "while", "do-while"}),
        can_has_function=bool(estruturas & {"funcao", "recursao"}),
        can_has_matrix="matriz" in estruturas,
        difficulty=DIFFICULTY_MAP[item["nivel"]],
        axis=AXIS_MAP[item["eixo"]],
    )


def import_questions(questions: list[dict], store: PostgresStore | LocalFilesystemStore) -> dict:
    now = datetime.now(UTC).isoformat()
    created_count = 0
    updated_count = 0
    coverage: Counter[tuple[str, str]] = Counter()

    for item in questions:
        run_id = item["id"]
        is_existing = store.run_exists(run_id)

        if not is_existing:
            store.create_run(run_id)
            created_count += 1
        else:
            updated_count += 1

        statement = Statement(
            name=item.get("titulo") or run_id,
            statement=item["enunciado"],
        )
        testcases = [
            TestCase(input=tc["entrada"], output=tc["saida"])
            for tc in item["casos_teste"]
        ]

        existing_meta_raw = store.get(run_id, "meta.json")
        if existing_meta_raw:
            existing_meta = RunMetadata.model_validate_json(existing_meta_raw)
            created_at = existing_meta.created_at
            approved_at = existing_meta.approved_at or now
        else:
            created_at = now
            approved_at = now

        metadata = RunMetadata(
            run_id=run_id,
            created_at=created_at,
            constraints=build_constraints(item),
            input_quantity=len(testcases),
            steps=[
                StepRecord(
                    step="curadoria humana",
                    prompt_version=item.get("origem"),
                    model="curadoria humana",
                    finished_at=approved_at,
                )
            ],
            reviewed=True,
            approved_by="curadoria humana",
            approved_at=approved_at,
        )

        store.put(run_id, "statement.json", statement.model_dump_json(indent=2) + "\n")
        store.put(run_id, "solution.c", item["solucao_referencia"])
        store.put(
            run_id,
            "testcases.json",
            json.dumps({"testcases": [tc.model_dump() for tc in testcases]}, ensure_ascii=False, indent=2) + "\n",
        )
        store.put(run_id, "meta.json", metadata.model_dump_json(indent=2) + "\n")

        store.mark_complete(run_id)

        current_state = store.get_state(run_id)
        if current_state is not QuestionState.APROVADA:
            store.record_approval(run_id, expected=current_state, metadata=metadata)

        coverage[(item["eixo"], item["nivel"])] += 1

    return {
        "total": len(questions),
        "created": created_count,
        "updated": updated_count,
        "coverage": coverage,
    }


def get_store() -> PostgresStore | LocalFilesystemStore:
    backend_env = ROOT_DIR / "backend" / ".env"
    if backend_env.is_file() and not Path(".env").is_file():
        settings = Settings(_env_file=backend_env)
    else:
        settings = get_settings()

    if settings.store_backend == "postgres":
        if settings.database_url is None or not settings.database_url.get_secret_value().strip():
            raise RuntimeError(
                "CODEEXPERT_STORE_BACKEND=postgres exige CODEEXPERT_DATABASE_URL configurado."
            )
        return PostgresStore(settings.database_url.get_secret_value())

    workspace_root = settings.workspace_root
    if not workspace_root.is_absolute():
        workspace_root = ROOT_DIR / workspace_root
    return LocalFilesystemStore(workspace_root)


def main() -> int:
    catalog_arg = Path(sys.argv[1]) if len(sys.argv) > 1 else CATALOG_DIR
    try:
        questions = validate_and_collect(catalog_arg)
    except CatalogValidationError as exc:
        print(f"[ERRO] {exc}", file=sys.stderr)
        return 1

    store = get_store()
    summary = import_questions(questions, store)

    print(
        f"Importação concluída: {summary['total']} questões processadas "
        f"({summary['created']} inseridas, {summary['updated']} atualizadas)."
    )
    print("Cobertura por (eixo, nível):")
    for (eixo, nivel), count in sorted(summary["coverage"].items()):
        print(f"  - {eixo} / {nivel}: {count}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())