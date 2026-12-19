from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parents[3]
SCRIPTS_DIR = ROOT_DIR / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from import_acervo import (  # noqa: E402
    CatalogValidationError,
    import_questions,
    validate_and_collect,
)

from codeexpert.domain import QuestionState, RunMetadata  # noqa: E402
from codeexpert.store.local import LocalFilesystemStore  # noqa: E402


def _write_sample_catalog(base_dir: Path) -> Path:
    e1_dir = base_dir / "e1"
    e1_dir.mkdir(parents=True)
    payload = {
        "eixo": "E1",
        "nivel": "MF",
        "total": 2,
        "questoes": [
            {
                "id": "E1-MF-001",
                "eixo": "E1",
                "nivel": "MF",
                "estruturas": [],
                "origem": "Livro Teste — Cap. 1",
                "enunciado": "Leia um inteiro e imprima o dobro.",
                "solucao_referencia": '#include <stdio.h>\nint main(void){int x;scanf("%d",&x);printf("%d\\n",2*x);return 0;}\n',
                "casos_teste": [{"entrada": "3\n", "saida": "6\n"}],
            },
            {
                "id": "E1-MF-002",
                "eixo": "E1",
                "nivel": "MF",
                "estruturas": [],
                "origem": "Livro Teste — Cap. 1",
                "enunciado": "Leia dois inteiros e imprima a soma.",
                "solucao_referencia": '#include <stdio.h>\nint main(void){int a,b;scanf("%d %d",&a,&b);printf("%d\\n",a+b);return 0;}\n',
                "casos_teste": [{"entrada": "2 5\n", "saida": "7\n"}],
            },
        ],
    }
    (e1_dir / "e1_MF.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return base_dir


def test_import_acervo_loads_approved_curated_questions(tmp_path: Path) -> None:
    catalog_dir = _write_sample_catalog(tmp_path / "catalog")
    store = LocalFilesystemStore(tmp_path / "runs")

    questions = validate_and_collect(catalog_dir)
    summary = import_questions(questions, store)

    assert summary["total"] == 2
    assert summary["created"] == 2
    assert summary["updated"] == 0

    runs = store.list_runs(["statement.json", "solution.c", "testcases.json", "meta.json"])
    assert len(runs) == 2

    for run in runs:
        assert run.state is QuestionState.APROVADA
        meta = RunMetadata.model_validate_json(run.artifacts["meta.json"])
        assert meta.reviewed is True
        assert meta.approved_by == "curadoria humana"
        assert meta.steps[0].step == "curadoria humana"


def test_reimport_is_idempotent_and_does_not_duplicate(tmp_path: Path) -> None:
    catalog_dir = _write_sample_catalog(tmp_path / "catalog")
    store = LocalFilesystemStore(tmp_path / "runs")

    questions = validate_and_collect(catalog_dir)
    first = import_questions(questions, store)
    second = import_questions(questions, store)

    assert first["created"] == 2
    assert second["created"] == 0
    assert second["updated"] == 2

    runs = store.list_runs(["meta.json"])
    assert len(runs) == 2


def test_invalid_catalog_fails_with_line_and_reason(tmp_path: Path) -> None:
    catalog_dir = tmp_path / "catalog"
    e1_dir = catalog_dir / "e1"
    e1_dir.mkdir(parents=True)

    # Linha 6 tem "total": 99 divergindo da quantidade real (1)
    bad_json = (
        "{\n"
        '  "eixo": "E1",\n'
        '  "nivel": "MF",\n'
        '  "total": 99,\n'
        '  "questoes": [\n'
        "    {\n"
        '      "id": "E1-MF-001",\n'
        '      "eixo": "E1",\n'
        '      "nivel": "MF",\n'
        '      "enunciado": "Teste",\n'
        '      "solucao_referencia": "int main(void){return 0;}",\n'
        '      "casos_teste": [{"entrada": "", "saida": ""}]\n'
        "    }\n"
        "  ]\n"
        "}\n"
    )
    bad_file = e1_dir / "e1_MF.json"
    bad_file.write_text(bad_json, encoding="utf-8")

    with pytest.raises(CatalogValidationError) as exc_info:
        validate_and_collect(catalog_dir)

    err = exc_info.value
    assert err.filepath == bad_file
    assert err.line == 4
    assert "total" in err.reason
    assert ":4 -" in str(err)


def test_real_repository_catalog_validates_cleanly() -> None:
    real_catalog = ROOT_DIR / "data" / "catalog" / "index"
    if not real_catalog.exists():
        pytest.skip("Catálogo real não presente no diretório")

    questions = validate_and_collect(real_catalog)
    assert len(questions) >= 16
