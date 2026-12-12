#!/usr/bin/env bash
# PostToolUse hook for Edit, Write and MultiEdit: formats, then lints, the one file that was just written.
#
# Run by Claude Code (.claude/settings.json), which gives the hook's JSON on stdin; the file is `tool_input.file_path`.
# By hand:  echo '{"tool_input":{"file_path":"/abs/path/to/file.py"}}' | .claude/hooks/lint-file.sh
#
# backend/**/*.py              ruff format, import order, then ruff check
# frontend/**/*.{ts,tsx,js}    oxfmt, then oxlint
# frontend/**/*.{css,html}     oxfmt only
# Anything else, a file outside this repository, or a linter that is not installed: nothing happens.
#
# Exit 0 when the file is clean. Exit 2 with the linter's output on stderr when it is not, which hands the
# output back to Claude. Writes only to the file it was given.
set -u

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
file="$(jq -r '.tool_input.file_path // empty')"
[ -n "$file" ] && [ -f "$file" ] || exit 0
file="$(realpath "$file")"

fail() {
  printf '%s\n' "$1" >&2
  printf 'Violation: %s fails %s. Fix: change the code until this passes; do not add a noqa or disable comment or a baseline entry. See AGENTS.md "Lint and format".\n' "${file#"$root"/}" "$2" >&2
  exit 2
}

case "$file" in
  "$root"/backend/.venv/* | "$root"/frontend/node_modules/* | "$root"/frontend/dist/*) exit 0 ;;
  "$root"/backend/*.py)
    ruff="$root/backend/.venv/bin/ruff"
    [ -x "$ruff" ] || exit 0
    cd "$root/backend" || exit 0
    "$ruff" format --quiet "$file" 2>/dev/null
    "$ruff" check --quiet --select I --fix "$file" >/dev/null 2>&1
    out="$("$ruff" check --quiet --output-format concise "$file" 2>&1)" || fail "$out" "ruff check"
    ;;
  "$root"/frontend/*.ts | "$root"/frontend/*.tsx | "$root"/frontend/*.js)
    bin="$root/frontend/node_modules/.bin"
    [ -x "$bin/oxlint" ] || exit 0
    cd "$root/frontend" || exit 0
    "$bin/oxfmt" "${file#"$root"/frontend/}" >/dev/null 2>&1
    out="$("$bin/oxlint" --format unix "${file#"$root"/frontend/}" 2>&1)" || fail "$out" "oxlint"
    ;;
  "$root"/frontend/*.css | "$root"/frontend/*.html)
    bin="$root/frontend/node_modules/.bin"
    [ -x "$bin/oxfmt" ] || exit 0
    cd "$root/frontend" || exit 0
    "$bin/oxfmt" "${file#"$root"/frontend/}" >/dev/null 2>&1
    ;;
esac
exit 0
