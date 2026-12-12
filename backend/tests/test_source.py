import pytest

from assistant import source


def test_only_app_code_can_be_read() -> None:
    names = source.files()
    assert "backend/routers/dashboard.py" in names
    assert "frontend/src/App.tsx" in names
    assert not [n for n in names if "/tests/" in n or ".venv" in n or "data/" in n or ".env" in n]
    for outside in (".env", "backend/data/finance.db", "backend/../.env", "/etc/passwd"):
        with pytest.raises(KeyError):
            source.read(outside)


def test_search_leads_to_the_lines_to_read() -> None:
    assert "backend/routers/dashboard.py:" in source.search("def _free_to_spend")
    assert "def _free_to_spend" in source.read("backend/routers/dashboard.py", 255)
