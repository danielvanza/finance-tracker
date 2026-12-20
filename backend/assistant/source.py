"""The app's own source, read-only, for the chat to explain how something works."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCES = {"backend": (".py",), "frontend/src": (".ts", ".tsx")}
SKIPPED = {".venv", "tests", "__pycache__", "node_modules"}
MAX_MATCHES = 60
MAX_LINES = 250
MAX_LINE = 200


def files() -> dict[str, Path]:
    """Every readable file by its path in the repository: app code only, never data, settings or secrets."""
    found = {}
    for top, suffixes in SOURCES.items():
        for path in sorted((ROOT / top).rglob("*")):
            name = path.relative_to(ROOT)
            # safety: the chat reads no data or secrets, only code files that are not links out (docs/adr/0001-safety-rules.md, rule 6)
            if path.suffix in suffixes and not SKIPPED & set(name.parts) and path.resolve() == path and path.is_file():
                found[name.as_posix()] = path
    return found


def search(text: str) -> str:
    """Lines holding the text, ignoring case, as `path:line: code`; with no text, the list of files."""
    needle = text.strip().lower()
    if not needle:
        return "\n".join(files())
    matches = [
        f"{name}:{number}: {line.strip()[:MAX_LINE]}"
        for name, path in files().items()
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if needle in line.lower()
    ]
    if not matches:
        return "Nothing in the code holds that text. Try another word."
    more = len(matches) - MAX_MATCHES
    return "\n".join(
        matches[:MAX_MATCHES] + ([f"({more} more matches: search for something narrower)"] if more > 0 else [])
    )


def read(name: str, start: int = 1) -> str:
    """Up to MAX_LINES numbered lines of one file from `start`. Raises KeyError for a file that is not app code."""
    lines = files()[name].read_text(encoding="utf-8").splitlines()
    start = max(start, 1)
    end = min(start + MAX_LINES - 1, len(lines))
    body = "\n".join(f"{number}: {lines[number - 1]}" for number in range(start, end + 1))
    return f"{name}, lines {start}-{end} of {len(lines)}\n{body}"
