"""Which structures a C source uses, read from its syntax tree (G2-2, docs/adr/0022).

The adversarial set comes first: the issue's acceptance criterion is zero false
positives when a keyword appears where it is not a structure. Then one case per
detected structure, so a change in the grammar that renames a node fails here.
"""

import pytest

from codeexpert.analysis import detect_structures
from codeexpert.domain import CStructure

S = CStructure


def _main(body: str, before: str = "") -> str:
    return f"#include <stdio.h>\n{before}\nint main(void) {{\n{body}\n    return 0;\n}}\n"


def _found(source: str) -> set[CStructure]:
    return set(detect_structures(source).found)


# ── Adversarial: words that look like structures and are not ─────────────────

ADVERSARIAL = {
    "for in a line comment": _main("    int x = 1; // for each value, while it lasts"),
    "for in a block comment": _main("    /* for (i = 0; i < n; i++) do { } while (1); */"),
    "for in a multi-line comment": _main("    /*\n     * for\n     * while\n     */"),
    "for in a string literal": _main('    printf("for while do if else switch goto break");'),
    "for in a char literal": _main("    char c = 'f'; putchar(c);"),
    "for inside identifiers": _main(
        "    int format = 1, before = 2, forward = 3;\n"
        "    int done = 0, whilst = 0, iffy = 0, elsewhere = 0, breaker = 0;\n"
        '    printf("%d\\n", format + before + forward + done + whilst + iffy + elsewhere + breaker);'
    ),
    "keywords in a printf format": _main('    printf("for=%d while=%d\\n", 1, 2);'),
    "for in an escaped string": _main('    printf("\\"for (;;)\\" e \\"while (1)\\"\\n");'),
    "address-of in scanf is not a pointer": _main('    int n; scanf("%d", &n); printf("%d", n);'),
    "main is not a helper function": _main('    int n = 0; printf("%d", n);'),
    "string literal is not a string variable": _main('    puts("texto");'),
}


@pytest.mark.parametrize("source", ADVERSARIAL.values(), ids=ADVERSARIAL.keys())
def test_a_keyword_that_is_not_a_structure_is_not_detected(source: str) -> None:
    assert _found(source) == set()


def test_the_adversarial_sources_are_valid_c() -> None:
    # A test that passes because the parser gave up would prove nothing.
    for source in ADVERSARIAL.values():
        assert detect_structures(source).syntax_errors is False


def test_a_loop_next_to_its_decoys_is_found_once_on_its_line() -> None:
    source = _main(
        '    /* for */ printf("for");\n'
        "    int format = 0;\n"
        "    for (int i = 0; i < 3; i++) format += i;"
    )

    # Line 1 the include, 2 the empty `before`, 3 `main`, 4 the decoys, 5 `format`.
    assert detect_structures(source).found == {S.FOR: [6]}


def test_a_loop_inside_a_macro_body_is_not_seen() -> None:
    """A known blind spot, pinned so nobody relies on the opposite.

    The parser treats a `#define` body as opaque text: a false negative, never
    a false positive. Documented in docs/adr/0022.
    """
    source = _main("    LOOP_FOREVER", before="#define LOOP_FOREVER for (;;) { break; }")

    assert _found(source) == set()


# ── Control flow ──────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        ("    int x = 1; if (x) x = 2;", {S.IF}),
        ("    int x = 1; if (x) x = 2; else x = 3;", {S.IF, S.ELSE}),
        ("    int x = 1; if (x) x = 2; else if (x > 1) x = 3;", {S.IF, S.ELSE}),
        ("    int x = 1; x = x ? 2 : 3;", {S.TERNARY}),
        ("    int x = 1; switch (x) { case 1: break; default: x = 0; }", {S.SWITCH, S.BREAK}),
        ("    for (int i = 0; i < 3; i++) { }", {S.FOR}),
        ("    int i = 0; while (i < 3) i++;", {S.WHILE}),
        ("    int i = 0; do { i++; } while (i < 3);", {S.DO_WHILE}),
        ("    for (;;) { break; }", {S.FOR, S.BREAK}),
        ("    for (int i = 0; i < 3; i++) { if (i) continue; }", {S.FOR, S.IF, S.CONTINUE}),
        ("    goto fim;\nfim:\n    ;", {S.GOTO}),
    ],
)
def test_control_flow(body: str, expected: set[CStructure]) -> None:
    assert _found(_main(body)) == expected


def test_do_while_is_not_also_a_while() -> None:
    assert _found(_main("    int i = 0; do i++; while (i < 3);")) == {S.DO_WHILE}


def test_lines_are_one_based_and_listed_once_each() -> None:
    source = "int main(void) {\n    int i = 0;\n    while (i < 2) i++;\n    while (i) i--;\n}\n"

    assert detect_structures(source).found[S.WHILE] == [3, 4]


# ── Data ──────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("declaration", "expected"),
    [
        ("int v[10];", {S.ARRAY_1D}),
        ("int m[3][3];", {S.ARRAY_2D}),
        ("char nome[50];", {S.STRING}),
        ("char nomes[5][50];", {S.ARRAY_1D, S.STRING}),
        ("char *nomes[5];", {S.ARRAY_1D, S.POINTER}),
        ("int *p;", {S.POINTER}),
        ("int v[] = {1, 2, 3};", {S.ARRAY_1D}),
    ],
)
def test_arrays_strings_and_pointers(declaration: str, expected: set[CStructure]) -> None:
    assert _found(_main(f"    {declaration}")) == expected


def test_struct_typedef_and_enum() -> None:
    before = "typedef struct { int x; } Ponto;\nenum Cor { VERMELHO, AZUL };"

    assert _found(_main("    Ponto p; p.x = VERMELHO;", before=before)) == {
        S.STRUCT,
        S.TYPEDEF,
        S.ENUM,
    }


def test_dynamic_allocation() -> None:
    source = _main(
        "    int *v = malloc(3 * sizeof(int));\n    free(v);", before="#include <stdlib.h>"
    )

    assert _found(source) == {S.POINTER, S.DYNAMIC_ALLOC, S.STDLIB}


def test_file_io() -> None:
    source = _main('    FILE *f = fopen("dados.txt", "r");\n    fclose(f);')

    assert _found(source) == {S.POINTER, S.FILE_IO}


@pytest.mark.parametrize(
    ("include", "expected"),
    [
        ("#include <math.h>", S.MATH_LIB),
        ("#include <string.h>", S.STRING_LIB),
        ("#include <stdlib.h>", S.STDLIB),
        ('#include "math.h"', S.MATH_LIB),
    ],
)
def test_library_headers(include: str, expected: CStructure) -> None:
    assert _found(_main("", before=include)) == {expected}


# ── Functions ─────────────────────────────────────────────────────────────────


def test_a_helper_function_is_a_function() -> None:
    source = "int dobro(int x) {\n    return 2 * x;\n}\nint main(void) {\n    return dobro(1);\n}\n"

    assert detect_structures(source).found == {S.FUNCTION: [1]}


def test_a_pointer_parameter_is_pass_by_reference() -> None:
    source = (
        "void troca(int *a, int *b) { int t = *a; *a = *b; *b = t; }\n"
        "int main(void) { int x = 1, y = 2; troca(&x, &y); return 0; }\n"
    )

    assert _found(source) == {S.FUNCTION, S.POINTER, S.PASS_BY_REFERENCE}


def test_main_with_argv_is_not_pass_by_reference() -> None:
    source = "int main(int argc, char *argv[]) { return argc; }\n"

    assert S.PASS_BY_REFERENCE not in _found(source)
    assert S.FUNCTION not in _found(source)


def test_direct_recursion() -> None:
    source = (
        "int fat(int n) {\n    if (n <= 1) return 1;\n    return n * fat(n - 1);\n}\n"
        "int main(void) { return fat(3); }\n"
    )

    found = detect_structures(source).found
    assert found[S.RECURSION] == [3]
    assert S.FUNCTION in found


def test_mutual_recursion() -> None:
    source = (
        "int impar(int n);\n"
        "int par(int n) { return n == 0 ? 1 : impar(n - 1); }\n"
        "int impar(int n) { return n == 0 ? 0 : par(n - 1); }\n"
        "int main(void) { return par(4); }\n"
    )

    assert detect_structures(source).found[S.RECURSION] == [2, 3]


def test_calling_another_function_is_not_recursion() -> None:
    source = (
        "int dobro(int x) { return 2 * x; }\n"
        "int quadruplo(int x) { return dobro(dobro(x)); }\n"
        "int main(void) { return quadruplo(1); }\n"
    )

    assert S.RECURSION not in _found(source)


# ── The scan itself ───────────────────────────────────────────────────────────


def test_found_is_in_vocabulary_order() -> None:
    source = _main("    int v[2]; for (int i = 0; i < 2; i++) if (i) v[i] = i;")

    assert list(detect_structures(source).found) == [S.IF, S.FOR, S.ARRAY_1D]


def test_a_syntax_error_is_reported_and_the_rest_still_read() -> None:
    source = _main("    int x = ;\n    for (int i = 0; i < 2; i++) x++;")

    scan = detect_structures(source)
    assert scan.syntax_errors is True
    assert S.FOR in scan.found


def test_the_analyzer_names_the_grammar_version() -> None:
    assert detect_structures("").analyzer.startswith("tree-sitter-c ")
