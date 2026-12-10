"""The XML that reaches Moodle.

A wrong macro or an unescaped character is invisible until the import fails, so
the export is asserted on its output rather than on its internals.
"""

import re
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from xml.etree import ElementTree

import pytest

from codeexpert.domain import (
    CaseVisibility,
    Constraints,
    Difficulty,
    QuestionState,
    RunMetadata,
    Statement,
)
from codeexpert.domain import TestCase as Case  # a bare `TestCase` is collected by pytest
from codeexpert.errors import MissingArtefactError, NotApprovedError
from codeexpert.export import (
    ExportQuestion,
    export_questions,
    export_run,
    read_question,
    read_questions,
)
from codeexpert.store import LocalFilesystemStore
from codeexpert.workspace import SOLUTION, STATEMENT, TESTCASES, RunWorkspace

PUBLIC = CaseVisibility.PUBLICO
PRIVATE = CaseVisibility.PRIVADO


def _question(
    name: str = "Soma",
    *,
    output: str = "3\n",
    state: QuestionState = QuestionState.APROVADA,
    cases: tuple[Case, ...] | None = None,
) -> ExportQuestion:
    return ExportQuestion(
        statement=Statement(name=name, statement="Some 1 e 2."),
        code="int main(void) { return 0; }",
        testcases=cases or (Case(input="1\n2\n", output=output, visibility=PUBLIC),),
        metadata=RunMetadata(
            run_id=f"run-{name}",
            created_at="2026-11-19T00:00:00+00:00",
            constraints=Constraints(difficulty=Difficulty.FACIL),
            reviewed=state is QuestionState.APROVADA,
        ),
        state=state,
    )


def _populate(workspace: RunWorkspace, *, name: str = "Soma", approve: bool = True) -> None:
    """A run with everything step 5 reads, approved unless asked otherwise."""
    workspace.write_json(STATEMENT, {"name": name, "statement": "Some 1 e 2."})
    workspace.write_text(SOLUTION, "int main(void) { return 0; }")
    cases = [{"input": "1\n2\n", "output": "3\n"}, {"input": "5\n5\n", "output": "10\n"}]
    workspace.write_json(TESTCASES, {"testcases": cases})
    metadata = workspace.read_metadata()
    metadata.constraints = Constraints(difficulty=Difficulty.FACIL)
    workspace.write_metadata(metadata)
    if approve:
        workspace.complete()
        workspace.approve("Profa. Ana Lima")


def _cases(xml: str) -> list[tuple[str | None, str | None, str | None]]:
    """Each test case's stdin, `useasexample` and `display`, in document order."""
    return [
        (case.findtext("stdin/text"), case.get("useasexample"), case.findtext("display/text"))
        for case in ElementTree.fromstring(xml).iter("testcase")
    ]


def _names(xml: str) -> list[str | None]:
    return [q.findtext("name/text") for q in ElementTree.fromstring(xml).findall("question")]


def _numbers(xml: str) -> list[str]:
    """The `<!-- question: N -->` comment each question carries, in document order."""
    return re.findall(r"<!-- question: (\d+)\s+-->", xml)


def _files_under(root: Path) -> dict[Path, bytes]:
    return {path: path.read_bytes() for path in root.rglob("*") if path.is_file()}


# ── The rendered XML ──────────────────────────────────────────────────────────


def test_export_produces_parseable_xml() -> None:
    root = ElementTree.fromstring(export_questions([_question()]))
    assert root.tag == "quiz"
    assert len(root.findall("question")) == 1


def test_no_macro_placeholder_survives() -> None:
    assert "Macro_" not in export_questions([_question("A"), _question("B")])


def test_special_characters_in_output_do_not_break_the_xml() -> None:
    root = ElementTree.fromstring(export_questions([_question(output="a < b && c > d\n")]))
    assert root.findtext(".//testcase/expected/text") == "a < b && c > d"


def test_an_approved_question_is_tagged_as_reviewed() -> None:
    root = ElementTree.fromstring(export_questions([_question()]))
    tags = {tag.text for tag in root.iter("text")}
    assert "Revisado" in tags
    assert "Gerado por IA" in tags
    assert "Nao revisado" not in tags


# ── Only an approved question becomes XML (G3-4) ──────────────────────────────


@pytest.mark.parametrize("state", [s for s in QuestionState if s is not QuestionState.APROVADA])
def test_a_question_that_is_not_approved_is_refused(state: QuestionState) -> None:
    with pytest.raises(NotApprovedError) as refused:
        export_questions([_question("Pendente", state=state)])

    assert str(refused.value) == (
        f"Only APROVADA questions can be exported; not approved: 'run-Pendente' ({state}). "
        "Approve them or remove them from the selection."
    )
    assert refused.value.run_id == "run-Pendente"


def test_the_refusal_names_every_unapproved_question_and_renders_none() -> None:
    questions = [
        _question("A"),
        _question("B", state=QuestionState.GERADA),
        _question("C", state=QuestionState.REJEITADA),
    ]

    with pytest.raises(NotApprovedError, match=r"'run-B' \(GERADA\), 'run-C' \(REJEITADA\)\."):
        export_questions(questions)


def test_states_are_judged_before_any_artefact_is_read(workspace: RunWorkspace) -> None:
    """A question still generating is not approved; that it lacks test cases is beside the point."""
    with pytest.raises(NotApprovedError, match=r"\(GERANDO\)"):
        read_questions([workspace])


# ── Visibility of the test cases (G1-4) ───────────────────────────────────────


def test_public_cases_are_examples_and_private_ones_are_hidden() -> None:
    cases = (
        Case(input="1", output="1", visibility=PRIVATE),
        Case(input="2", output="2", visibility=PUBLIC),
        Case(input="3", output="3", visibility=PRIVATE),
    )
    xml = export_questions([_question(cases=cases)])

    assert _cases(xml) == [("1", "0", "HIDE"), ("2", "1", "SHOW"), ("3", "0", "HIDE")]


def test_cases_stored_without_visibility_keep_the_old_first_three_examples(
    workspace: RunWorkspace,
) -> None:
    """Questions saved before G1-4 export as they did, except the last case is never shown."""
    _populate(workspace)
    legacy = [{"input": str(n), "output": str(n)} for n in range(5)]
    workspace.write_json(TESTCASES, {"testcases": legacy})

    xml = export_run(workspace).xml

    assert [example for _, example, _ in _cases(xml)] == ["1", "1", "1", "0", "0"]


# ── Numbering is the position in the list ─────────────────────────────────────


def test_questions_keep_the_order_given_and_are_numbered_by_position() -> None:
    xml = export_questions([_question("Primeira"), _question("Segunda"), _question("Terceira")])

    assert _names(xml) == ["Primeira", "Segunda", "Terceira"]
    assert _numbers(xml) == ["1", "2", "3"]


def test_the_same_list_gives_the_same_xml() -> None:
    questions = [_question("A"), _question("B")]
    assert export_questions(questions) == export_questions(list(questions))


def test_reordering_the_list_renumbers_the_questions() -> None:
    xml = export_questions([_question("B"), _question("A")])
    assert _names(xml) == ["B", "A"]
    assert _numbers(xml) == ["1", "2"]


def test_an_empty_list_is_refused() -> None:
    with pytest.raises(ValueError, match="at least one question"):
        export_questions([])


# ── No shared file ────────────────────────────────────────────────────────────


def test_a_preexisting_questionnaire_is_neither_read_nor_changed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The old exporter numbered by counting questions already in this file, then rewrote it."""
    monkeypatch.chdir(tmp_path)
    shared = tmp_path / "var" / "questions" / "Moodle_Questionnaire.xml"
    shared.parent.mkdir(parents=True)
    shared.write_text(export_questions([_question(f"Velha {n}") for n in range(5)]))
    before = _files_under(tmp_path)

    xml = export_questions([_question("Nova")])

    assert _numbers(xml) == ["1"]
    assert _names(xml) == ["Nova"]
    assert _files_under(tmp_path) == before


def test_exporting_a_run_writes_nothing_outside_the_run(
    workspace: RunWorkspace, isolated_settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.chdir(tmp_path)
    _populate(workspace)
    run_dir = isolated_settings.workspace_root / workspace.run_id
    outside = {
        path: content
        for path, content in _files_under(tmp_path).items()
        if not path.is_relative_to(run_dir)
    }

    result = export_run(workspace)

    assert _names(result.xml) == ["Soma"]
    assert result.question_count == 1
    assert {
        path: content
        for path, content in _files_under(tmp_path).items()
        if not path.is_relative_to(run_dir)
    } == outside
    assert not (tmp_path / "var").exists()


def test_concurrent_exports_of_distinct_sets_are_both_complete() -> None:
    """The bug G1-8 fixes: two exports at once used to lose one question, silently."""
    sets = {
        "a": [_question(f"A{n}") for n in range(20)],
        "b": [_question(f"B{n}") for n in range(30)],
    }
    start = threading.Barrier(len(sets))

    def export(key: str) -> str:
        start.wait()
        return export_questions(sets[key])

    with ThreadPoolExecutor(max_workers=len(sets)) as pool:
        results = dict(zip(sets, pool.map(export, sets), strict=True))

    for key, questions in sets.items():
        assert _names(results[key]) == [q.statement.name for q in questions]
        assert _numbers(results[key]) == [str(n) for n in range(1, len(questions) + 1)]


def test_concurrent_runs_exported_at_once_do_not_see_each_other(isolated_settings) -> None:
    store = LocalFilesystemStore(isolated_settings.workspace_root)
    workspaces = [RunWorkspace.create(store) for _ in range(8)]
    for index, workspace in enumerate(workspaces):
        _populate(workspace, name=f"Questao {index}")
    start = threading.Barrier(len(workspaces))

    def export(workspace: RunWorkspace) -> str:
        start.wait()
        return export_run(workspace).xml

    with ThreadPoolExecutor(max_workers=len(workspaces)) as pool:
        results = list(pool.map(export, workspaces))

    for index, (workspace, xml) in enumerate(zip(workspaces, results, strict=True)):
        assert _names(xml) == [f"Questao {index}"]
        assert _numbers(xml) == ["1"]
        assert workspace.is_complete()


# ── Step 5 over a run ─────────────────────────────────────────────────────────


def test_exporting_a_run_twice_gives_the_same_xml(workspace: RunWorkspace) -> None:
    """It used to append the question to the file a second time."""
    _populate(workspace)
    assert export_run(workspace).xml == export_run(workspace).xml


def test_read_question_matches_what_the_run_holds(workspace: RunWorkspace) -> None:
    _populate(workspace, name="Lida")
    question = read_question(workspace)

    assert question.statement.name == "Lida"
    assert question.testcases == (
        Case(input="1\n2\n", output="3\n", visibility=PUBLIC),
        Case(input="5\n5\n", output="10\n", visibility=PRIVATE),
    )
    assert question.metadata.run_id == workspace.run_id
    assert question.state is QuestionState.APROVADA


def test_step_5_completes_a_fresh_run_and_then_refuses_its_xml(workspace: RunWorkspace) -> None:
    """Completing is step 5's job; rendering waits for a teacher's approval."""
    _populate(workspace, approve=False)

    with pytest.raises(NotApprovedError, match=r"\(GERADA\)"):
        export_run(workspace)

    assert workspace.is_complete()
    assert workspace.state is QuestionState.GERADA


def test_a_run_without_testcases_is_not_exported_nor_completed(workspace: RunWorkspace) -> None:
    workspace.write_json(STATEMENT, {"name": "Incompleta", "statement": "..."})
    workspace.write_text(SOLUTION, "int main(void) { return 0; }")

    with pytest.raises(MissingArtefactError, match=r"testcases\.json"):
        export_run(workspace)
    assert not workspace.is_complete()
