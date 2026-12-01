"""Which structures of the controlled vocabulary a C source uses, read from its syntax tree.

tree-sitter-c, not regex and not pycparser (docs/adr/0022). In the tree a
comment, a string literal and an identifier are nodes of their own, so the `for`
in `/* for */`, in `"for"` or in `format` is never a `for_statement`: the check
is free of those false positives by construction, not by a list of exceptions.
pycparser would need preprocessed code and stops at the first syntax error;
tree-sitter recovers and still builds a tree.

What this cannot see: a macro body is opaque text to the parser, so a `for`
hidden in a `#define` is not found.
"""

from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass
from functools import cache
from importlib.metadata import version

import tree_sitter_c
from tree_sitter import Language, Node, Parser

from codeexpert.domain import CStructure

# Structures that are exactly one kind of node.
_BY_NODE_TYPE: dict[str, CStructure] = {
    "if_statement": CStructure.IF,
    "else_clause": CStructure.ELSE,
    "conditional_expression": CStructure.TERNARY,
    "switch_statement": CStructure.SWITCH,
    "for_statement": CStructure.FOR,
    "while_statement": CStructure.WHILE,
    # `do … while` is its own node, so it never also counts as a `while`.
    "do_statement": CStructure.DO_WHILE,
    "break_statement": CStructure.BREAK,
    "continue_statement": CStructure.CONTINUE,
    "goto_statement": CStructure.GOTO,
    "struct_specifier": CStructure.STRUCT,
    "type_definition": CStructure.TYPEDEF,
    "enum_specifier": CStructure.ENUM,
    # Declared pointers only. `&x` in a `scanf` is an address, not a pointer the
    # student has to understand, and counting it would flag nearly every solution.
    "pointer_declarator": CStructure.POINTER,
    "abstract_pointer_declarator": CStructure.POINTER,
}

_HEADERS: dict[str, CStructure] = {
    "math.h": CStructure.MATH_LIB,
    "string.h": CStructure.STRING_LIB,
    "stdlib.h": CStructure.STDLIB,
}

_ALLOCATORS = frozenset({"malloc", "calloc", "realloc", "free"})
_FILE_OPENERS = frozenset({"fopen", "freopen", "tmpfile"})
_ARRAYS = frozenset({"array_declarator", "abstract_array_declarator"})
_DECLARATIONS = frozenset({"declaration", "field_declaration", "parameter_declaration"})


@dataclass(frozen=True)
class StructureScan:
    """The structures found, each with the 1-based lines it appears on, in vocabulary order."""

    found: dict[CStructure, list[int]]
    syntax_errors: bool
    analyzer: str


@cache
def _parser() -> Parser:
    return Parser(Language(tree_sitter_c.language()))


@cache
def analyzer_version() -> str:
    return f"tree-sitter-c {version('tree-sitter-c')}"


def _line(node: Node) -> int:
    return node.start_point.row + 1


def _walk(root: Node) -> Iterator[Node]:
    # Iterative: a deeply nested expression must not hit the recursion limit.
    stack = [root]
    while stack:
        current = stack.pop()
        yield current
        stack.extend(reversed(current.children))


def _text(node: Node | None) -> str:
    return node.text.decode("utf-8", "replace") if node is not None and node.text else ""


def _function_declarator(definition: Node) -> Node | None:
    """The `function_declarator` of a definition, through `int *f(...)` wrappers."""
    declarator = definition.child_by_field_name("declarator")
    while declarator is not None and declarator.type != "function_declarator":
        declarator = declarator.child_by_field_name("declarator")
    return declarator


def _function_name(definition: Node) -> str:
    declarator = _function_declarator(definition)
    return _text(declarator.child_by_field_name("declarator")) if declarator else ""


def _called_name(call: Node) -> str:
    function = call.child_by_field_name("function")
    return _text(function) if function is not None and function.type == "identifier" else ""


def _array_structures(array: Node) -> set[CStructure]:
    """`vetor`, `matriz` or `string` for the outermost array declarator of a declaration.

    A `char` array is a string, not a vector; a 2-D `char` array is a vector of
    strings. A pointer between the array and its type (`char *nomes[3]`) makes
    the elements pointers, not characters.
    """
    dimensions, inner = 1, array.child_by_field_name("declarator")
    while inner is not None and inner.type in _ARRAYS:
        dimensions += 1
        inner = inner.child_by_field_name("declarator")

    of_char = False
    parent = array.parent
    while parent is not None and parent.type not in _DECLARATIONS:
        if parent.type in ("pointer_declarator", "abstract_pointer_declarator"):
            break
        parent = parent.parent
    else:
        if parent is not None:
            base = _text(parent.child_by_field_name("type")).split()
            of_char = bool(base) and base[-1] == "char"

    if not of_char:
        return {CStructure.ARRAY_1D if dimensions == 1 else CStructure.ARRAY_2D}
    structures = {CStructure.STRING}
    if dimensions == 2:
        structures.add(CStructure.ARRAY_1D)
    elif dimensions > 2:
        structures.add(CStructure.ARRAY_2D)
    return structures


def _recursive_calls(calls: dict[str, list[tuple[str, int]]]) -> list[int]:
    """Lines of the calls that close a cycle among the functions defined here, mutual ones too."""

    def reaches(start: str, target: str) -> bool:
        seen, pending = set(), [start]
        while pending:
            current = pending.pop()
            if current == target:
                return True
            if current in seen:
                continue
            seen.add(current)
            pending.extend(callee for callee, _ in calls.get(current, []))
        return False

    return [
        line
        for caller, outgoing in calls.items()
        for callee, line in outgoing
        if callee in calls and reaches(callee, caller)
    ]


def detect_structures(source: str) -> StructureScan:
    """Parse `source` and report every `CStructure` it uses, with where.

    A source with syntax errors is still analysed: tree-sitter marks the broken
    region and keeps the rest, and `syntax_errors` says so.
    """
    tree = _parser().parse(source.encode("utf-8"))
    root = tree.root_node
    found: defaultdict[CStructure, set[int]] = defaultdict(set)

    definitions = [node for node in root.children if node.type == "function_definition"]
    defined = {_function_name(node) for node in definitions}
    # Calls made inside each defined function, to the functions defined here only.
    calls: dict[str, list[tuple[str, int]]] = {}

    for definition in definitions:
        name = _function_name(definition)
        calls[name] = [
            (callee, _line(node))
            for node in _walk(definition)
            if node.type == "call_expression" and (callee := _called_name(node)) in defined
        ]
        if name == "main":
            # `main` is the program, not a function the student was asked to write,
            # and `char *argv[]` is not passing anything by reference.
            continue
        found[CStructure.FUNCTION].add(_line(definition))
        declarator = _function_declarator(definition)
        parameters = declarator.child_by_field_name("parameters") if declarator else None
        for parameter in parameters.named_children if parameters else []:
            declared = parameter.child_by_field_name("declarator")
            if declared is not None and declared.type == "pointer_declarator":
                found[CStructure.PASS_BY_REFERENCE].add(_line(parameter))

    for node in _walk(root):
        structure = _BY_NODE_TYPE.get(node.type)
        if structure is not None:
            found[structure].add(_line(node))
        elif node.type in _ARRAYS and (node.parent is None or node.parent.type not in _ARRAYS):
            for item in _array_structures(node):
                found[item].add(_line(node))
        elif node.type == "call_expression":
            name = _called_name(node)
            if name in _ALLOCATORS:
                found[CStructure.DYNAMIC_ALLOC].add(_line(node))
            elif name in _FILE_OPENERS:
                found[CStructure.FILE_IO].add(_line(node))
        elif node.type == "type_identifier" and _text(node) == "FILE":
            found[CStructure.FILE_IO].add(_line(node))
        elif node.type == "preproc_include":
            header = _text(node.child_by_field_name("path")).strip('<>"')
            if header in _HEADERS:
                found[_HEADERS[header]].add(_line(node))

    for line in _recursive_calls(calls):
        found[CStructure.RECURSION].add(line)

    return StructureScan(
        found={item: sorted(found[item]) for item in CStructure if found.get(item)},
        syntax_errors=root.has_error,
        analyzer=analyzer_version(),
    )
