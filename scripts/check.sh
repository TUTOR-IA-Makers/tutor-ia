#!/usr/bin/env bash
# The gate. One command, identical for every person and every agent, and the
# same one CI runs. If this passes locally it passes in CI; if it fails, the
# work is not ready for review — no exceptions and no agent-specific variants.
#
#   ./scripts/check.sh           full run
#   ./scripts/check.sh --fast    skip the documentation build
set -euo pipefail

cd "$(dirname "$0")/.."

FAST=0
[[ "${1:-}" == "--fast" ]] && FAST=1

# Python tooling runs from backend/: pyproject.toml, .env and var/ live there.
PY="python3"
[[ -x backend/.venv/bin/python ]] && PY="$PWD/backend/.venv/bin/python"

failures=()
step() {
  local name="$1"; shift
  printf '\n\033[1m▸ %s\033[0m\n' "$name"
  if "$@"; then
    printf '\033[32m  ✓ %s\033[0m\n' "$name"
  else
    printf '\033[31m  ✗ %s\033[0m\n' "$name"
    failures+=("$name")
  fi
}

# ── 1. Nothing that should never be committed ────────────────────────────────
guard_artifacts() {
  local tracked
  tracked=$(git ls-files -- '*/var/*' 'var/*' '*/cache/*' 'cache/*' '*/Questions/*' 'Questions/*' '.env' '*/.env' '*/config/LLM_Config.txt' 'config/LLM_Config.txt' 2>/dev/null || true)
  if [[ -n "$tracked" ]]; then
    echo "Runtime artefacts or secrets are tracked by git:"
    echo "$tracked" | sed 's/^/    /'
    echo "  Fix: git rm --cached <file>"
    return 1
  fi
}

guard_secrets() {
  # Deliberately narrow: real provider key shapes, not a generic entropy scan.
  local hits
  hits=$(git grep -nIE '(sk-[A-Za-z0-9]{32,}|AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----)' \
    -- . ':!*.example' ':!scripts/check.sh' 2>/dev/null || true)
  if [[ -n "$hits" ]]; then
    echo "Possible credential committed:"
    echo "$hits" | sed 's/^/    /'
    return 1
  fi
}

# ── 2. Style, correctness, docs ──────────────────────────────────────────────
run_format() { (cd backend && "$PY" -m ruff format --check src tests main.py); }
run_lint()   { (cd backend && "$PY" -m ruff check src tests main.py); }
run_tests()  { (cd backend && "$PY" -m pytest -q); }
run_docs() {
  if ! "$PY" -c "import mkdocs" 2>/dev/null; then
    echo "  mkdocs not installed — skipping (pip install -e 'backend[docs]')"
    return 0
  fi
  # Not --quiet: it hides the warnings that --strict is there to turn into
  # failures. Only the INFO lines are filtered; pipefail keeps mkdocs' status.
  "$PY" -m mkdocs build --strict 2>&1 | { grep -v '^INFO' || true; }
}

# The reference catalog (data/catalog/): schema, coverage, and every expected
# output re-checked by compiling and running its solution (AGENTS.md rule 4).
run_catalog() {
  if ! command -v gcc >/dev/null 2>&1; then
    # Locally a missing compiler is a skip, like the front-end; in CI it must not
    # be, or the check would pass by never running.
    if [[ -n "${CI:-}" ]]; then
      echo "  gcc not found in CI — the catalog cannot be checked"
      return 1
    fi
    echo "  gcc not installed — skipping (CI checks the catalog)"
    return 0
  fi
  "$PY" scripts/validate_catalog.py
}

run_front() {
  if ! command -v npm >/dev/null 2>&1 || [[ ! -d frontend/node_modules ]]; then
    echo "  front-end not installed — skipping (make front-install)"
    return 0
  fi
  ./scripts/front-check.sh
}

run_extension() {
  if ! command -v node >/dev/null 2>&1; then
    echo "  node not installed — skipping (see frontend/README.md)"
    return 0
  fi
  node --test 'extension/test/*.test.*'
}

step "no runtime artefacts or secrets tracked" guard_artifacts
step "no credentials in the working tree"      guard_secrets
step "formatting"                              run_format
step "lint"                                    run_lint
step "tests"                                   run_tests
step "reference catalog"                       run_catalog
step "front-end"                               run_front
step "browser extension"                       run_extension
[[ $FAST -eq 1 ]] || step "documentation builds in strict mode" run_docs

printf '\n'
if [[ ${#failures[@]} -eq 0 ]]; then
  printf '\033[32m✓ all checks passed\033[0m\n'
  exit 0
fi
printf '\033[31m✗ %d check(s) failed:\033[0m\n' "${#failures[@]}"
printf '    - %s\n' "${failures[@]}"
exit 1
