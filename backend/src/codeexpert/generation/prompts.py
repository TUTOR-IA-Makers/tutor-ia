"""Every prompt in the project, in one reviewable file.

Prompts are the transferable asset of this prototype: changing one changes the
output in a way no type checker catches. Two rules, enforced by review (see
CODEOWNERS) and by `.agents/rules/prompts.md`:

1.  Bump the matching entry in `PROMPT_VERSIONS` in the same commit. The version
    is written into each run's `meta.json`, so a bad batch of questions can be
    traced back to the prompt that produced it.
2.  If you change the *shape* of the answer you ask for, update the parser that
    reads it. `parse_statement` depends on the `[block]` convention; `parse_inputs`
    depends on the answer being a JSON array. Mismatches fail silently, not loudly.
"""

from codeexpert.domain import Constraints, CStructure, Difficulty

PROMPT_VERSIONS = {
    "statement": "2026-12-03.1",
    "code": "2026-12-03.1",
    "inputs": "2026-12-07.1",
}

STATEMENT_SYSTEM = (
    "You are a problem statement generator for programming exercises. "
    "Do not use any markdown formatting in your responses. Use plain text only."
)

CODE_SYSTEM = (
    "You are a C code generator for programming exercises. "
    "Do not use any markdown formatting in your responses. "
    "Return only the raw C code without backticks or language indicators."
)

INPUTS_SYSTEM = (
    "You are a test input generator that creates diverse and valid inputs based on code analysis."
)

_DIFFICULTY_LINE = {
    Difficulty.MUITO_FACIL: "A questão deve ser de nivel MUITO FÁCIL",
    Difficulty.FACIL: "A questão deve ser de nivel FÁCIL",
    Difficulty.MEDIO: "A questão deve ser de nivel MEDIO",
    Difficulty.DIFICIL: "A questão deve ser de nivel DIFICIL",
    Difficulty.MUITO_DIFICIL: "A questão deve ser de nivel MUITO DIFICIL",
}

# What each structure means in C. The ids are what the scope check
# (analysis/c_structures.py) reports; this only makes the model read each id the
# way the check counts it. Every CStructure has a line:
# tests/unit/test_code_prompt.py fails when a new one is added without it.
STRUCTURE_MEANING: dict[CStructure, str] = {
    CStructure.IF: "comando if",
    CStructure.ELSE: "ramo else",
    CStructure.TERNARY: "operador ternário (?:)",
    CStructure.SWITCH: "comando switch",
    CStructure.FOR: "laço for",
    CStructure.WHILE: "laço while",
    CStructure.DO_WHILE: "laço do-while",
    CStructure.BREAK: "break",
    CStructure.CONTINUE: "continue",
    CStructure.GOTO: "goto",
    CStructure.ARRAY_1D: "vetores (arrays de uma dimensão), inclusive como parâmetro",
    CStructure.ARRAY_2D: "matrizes (arrays de duas dimensões)",
    CStructure.STRING: "strings (vetores de char usados como texto)",
    CStructure.STRUCT: "struct",
    CStructure.TYPEDEF: "typedef",
    CStructure.ENUM: "enum",
    CStructure.POINTER: "ponteiros",
    CStructure.DYNAMIC_ALLOC: "alocação dinâmica (malloc, calloc, realloc, free)",
    CStructure.FUNCTION: "funções além da main",
    CStructure.PASS_BY_REFERENCE: "passagem de parâmetro por referência (ponteiro)",
    CStructure.RECURSION: "recursão",
    CStructure.FILE_IO: "leitura ou escrita de arquivos (fopen...)",
    CStructure.MATH_LIB: "a biblioteca math.h",
    CStructure.STRING_LIB: "a biblioteca string.h",
    CStructure.STDLIB: "a biblioteca stdlib.h",
}


def describe_structures(constraints: Constraints) -> list[str]:
    """The structure rules, straight from the three lists the scope check applies.

    One function for both prompts, so the statement asks for exactly what the
    solution is told and then checked against. A structure in no list is free,
    and no line mentions it. Empty when the request names no structure.
    """

    def names(items: list[CStructure]) -> str:
        return "; ".join(f"{item.value} ({STRUCTURE_MEANING[item]})" for item in items)

    lines: list[str] = []
    if constraints.required:
        lines.append(f"DEVE usar cada uma destas estruturas: {names(constraints.required)}")
    if constraints.forbidden:
        lines.append(f"NÃO PODE usar nenhuma destas estruturas: {names(constraints.forbidden)}")
    if constraints.allowed:
        lines.append(f"PODE usar, se ajudar: {names(constraints.allowed)}")
    return lines


def describe_constraints(constraints: Constraints) -> list[str]:
    """The statement prompt's requirement lines: the structures, then the level.

    Until 2026-12-03.1 this spoke in the five flags, which can only say "DEVE" or
    "NÃO deve": an allowed structure became a requirement, and every group the
    teacher left out was forbidden. See docs/adr/0025.
    """
    return [*describe_structures(constraints), _DIFFICULTY_LINE[constraints.difficulty]]


def build_statement_prompt(constraints: Constraints) -> str:
    requirements = "\n".join(f"- {line}" for line in describe_constraints(constraints))
    return f"""Gere um enunciado de problema de programação para alunos que estão tendo seu primeiro contato com a programação em português seguindo estas regras:

Requisitos da solução:
{requirements}
- Estruturas que não aparecem acima podem ser usadas ou não, como o problema pedir

Gere um título curto e descritivo para o exercício que reflita os requisitos acima.

O enunciado deve seguir este formato:

[Título do problema]

[Descrição do problema]

[Descrição das entradas]

[Descrição das saídas]

IMPORTANTE:
1. NÃO inclua exemplos de entrada e saída no enunciado
2. NÃO use formatação markdown (como #, *, _, >, `) no texto
3. Use apenas texto puro sem formatação especial
4. O título deve ser gerado de acordo com o problema
5. O problema deve ser resolvível seguindo EXATAMENTE os requisitos de solução acima
6. NÃO COLOQUE ACENTOS, para evitar problemas com a linguagem C
"""


def build_code_prompt(statement: str, constraints: Constraints) -> str:
    """The solution prompt, with the same structure rules as the statement.

    Before 2026-12-03.1 it had no constraints at all and told the model to "use
    function for input", which the scope check rejected every time functions
    were forbidden.
    """
    rules = describe_structures(constraints) or ["nenhuma estrutura é exigida nem proibida"]
    structures = "\n".join(f"- {line}" for line in rules)
    return f"""Write C code that solves this problem:

{statement}

Structure rules, in Portuguese (the code is checked automatically and rejected if it breaks any
of them; a structure not listed is free to use):
{structures}

Rules:
1. Read inputs directly without printing any messages or instructions
2. Do not use any markdown formatting (no backticks, no language indicators)
3. Use meaningful variable names
4. Add comments explaining the code
5. Follow good programming practices

Respond with ONLY the C code, no explanations or formatting."""


def build_inputs_prompt(statement: str, solution_code: str, quantity: int) -> str:
    return f"""Analyze this C code and problem statement to generate {quantity} valid test inputs labeled by category.

Problem Statement:
{statement}

C Code:
{solution_code}

Categories (closed vocabulary — use ONLY one of these exact strings in "categoria"):
- "tipico": representative normal case within standard bounds
- "limite": boundary value at the minimum or maximum allowed range
- "borda": corner/degenerate edge case (e.g., zero, single element, empty/immediate sentinel)
- "invalido": out-of-range or invalid input expected to be rejected/handled by the program

Rules:
1. Each "entrada" must match exactly what the code expects to read from stdin
2. Follow the scanf patterns in the code to determine input format
3. Generate {quantity} different valid test items covering normal and edge/boundary cases
4. If the code has no input instructions (scanf/gets), return an empty array []
5. Return ONLY a JSON array of objects with keys "entrada" and "categoria"
6. For multi-line inputs in "entrada", use \\n between lines
7. Do not use markdown formatting (no ```json or backticks)
8. Each number must be on a separate line (no space-separated numbers)

Respond with ONLY a JSON array of objects. Example:
[{{"entrada": "3\\n10\\n20\\n30\\n-1\\n", "categoria": "tipico"}}, {{"entrada": "-1\\n", "categoria": "borda"}}]"""
