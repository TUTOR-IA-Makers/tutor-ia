"""Static analysis of the generated C solution. Reads source text; never compiles or runs it."""

from codeexpert.analysis.c_structures import StructureScan, detect_structures
from codeexpert.analysis.scope import verify_scope

__all__ = ["StructureScan", "detect_structures", "verify_scope"]
