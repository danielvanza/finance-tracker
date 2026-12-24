"""The production entry: what a browser may keep, and what is sent compressed."""

import importlib
from http import HTTPStatus
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

SCRIPT = "console.log('one line of a built script');\n" * 50


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-a1b2.js").write_text(SCRIPT)
    (tmp_path / "index.html").write_text("<!doctype html>" + "<p>page</p>" * 100)
    (tmp_path / "favicon.svg").write_text("<svg></svg>")
    monkeypatch.setenv("FRONTEND_DIST", str(tmp_path))
    return TestClient(importlib.reload(importlib.import_module("serve")).app)


def test_a_built_file_is_compressed_and_kept(client: TestClient) -> None:
    built = client.get("/assets/index-a1b2.js", headers={"Accept-Encoding": "gzip"})
    assert built.text == SCRIPT
    assert built.headers["content-encoding"] == "gzip"
    assert built.headers["cache-control"] == "public, max-age=31536000, immutable"
    assert (
        "content-encoding" not in client.get("/assets/index-a1b2.js", headers={"Accept-Encoding": "identity"}).headers
    )


def test_a_built_file_that_is_gone_is_not_the_page(client: TestClient) -> None:
    gone = client.get("/assets/index-old.js")
    assert gone.status_code == HTTPStatus.NOT_FOUND
    assert "cache-control" not in gone.headers


@pytest.mark.parametrize("path", ["/", "/trends", "/transactions?review=1"])
def test_the_page_itself_is_asked_for_again_each_time(client: TestClient, path: str) -> None:
    page = client.get(path, headers={"Accept-Encoding": "gzip"})
    assert page.headers["cache-control"] == "no-cache"
    assert "content-encoding" not in page.headers


def test_the_api_is_sent_as_it_was(client: TestClient) -> None:
    answer = client.get("/api/openapi.json", headers={"Accept-Encoding": "gzip"})
    assert answer.status_code == HTTPStatus.OK
    assert "content-encoding" not in answer.headers
    assert "cache-control" not in answer.headers
