#!/usr/bin/env bash
# Stop hook: runs `make check` when files that are not documentation changed since the check last passed.
#
# Run by Claude Code (.claude/settings.json), which gives the hook's JSON on stdin (`stop_hook_active`).
# By hand:  echo '{}' | .claude/hooks/check-on-stop.sh
#
# Documentation is *.md, docs/, thoughts/, design/ and .impeccable/. The state of everything else is one
# fingerprint: HEAD, the diff against it, and the untracked files. The fingerprint of the last passing run and of
# the last failing run are kept in the git directory (`git rev-parse --git-path claude-check-passed`,
# `claude-check-failed`), never in the working tree.
#
# Exit 0 without running anything when: the fingerprint is the one that last passed; or nothing but documentation
# differs from origin/main; or Claude is already continuing because of this hook (`stop_hook_active`) and the
# fingerprint is the one that last failed, so the same failure is not reported twice in a row.
# Otherwise runs `make check`: exit 0 when it passes, exit 2 with the last 40 lines of its output on stderr when
# it fails, which hands them back to Claude.
set -u

input="$(cat)"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
cd "$root" || exit 0

code=(. ':(exclude)*.md' ':(exclude)docs' ':(exclude)thoughts' ':(exclude)design' ':(exclude).impeccable')
passed="$(git rev-parse --git-path claude-check-passed)"
failed="$(git rev-parse --git-path claude-check-failed)"

untracked="$(git ls-files --others --exclude-standard -- "${code[@]}")"
fingerprint="$({
  git rev-parse HEAD
  git diff HEAD -- "${code[@]}"
  [ -z "$untracked" ] || git hash-object --stdin-paths <<<"$untracked"
  printf '%s\n' "$untracked"
} | sha256sum | cut -d' ' -f1)"

[ "$fingerprint" = "$(cat "$passed" 2>/dev/null)" ] && exit 0
if [ -z "$untracked" ] && git diff --quiet origin/main -- "${code[@]}" 2>/dev/null; then
  exit 0
fi
if [ "$(jq -r '.stop_hook_active // false' <<<"$input")" = "true" ] && [ "$fingerprint" = "$(cat "$failed" 2>/dev/null)" ]; then
  exit 0
fi

if out="$(make check 2>&1)"; then
  printf '%s\n' "$fingerprint" >"$passed"
  rm -f "$failed"
  exit 0
fi
printf '%s\n' "$fingerprint" >"$failed"
tail -n 40 <<<"$out" >&2
printf 'Violation: `make check` fails. Fix: read the output above, correct the code and run `make check` until it passes. See AGENTS.md "Checks".\n' >&2
exit 2
