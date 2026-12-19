#!/usr/bin/env python3
"""Compare two batch regression reports side by side (G7-2)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_SRC = ROOT_DIR / "backend" / "src"
if str(BACKEND_SRC) not in sys.path:
    sys.path.insert(0, str(BACKEND_SRC))

from codeexpert.regression.report import (  # noqa: E402
    compare_batch_reports,
    render_comparison_markdown,
)


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if len(args) < 2:
        print(
            "Uso: python scripts/compare_lotes.py <relatorio_baseline.json> <relatorio_candidato.json> [--json]",
            file=sys.stderr,
        )
        return 2

    baseline = json.loads(Path(args[0]).read_text(encoding="utf-8"))
    candidate = json.loads(Path(args[1]).read_text(encoding="utf-8"))
    diff = compare_batch_reports(baseline, candidate)

    if "--json" in args[2:]:
        print(json.dumps(diff, ensure_ascii=False, indent=2))
    else:
        print(render_comparison_markdown(diff))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())