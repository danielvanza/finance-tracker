from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from db import get_db
from main import app


@pytest.fixture
def client(db: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


def who(name: str) -> dict[str, str]:
    return {"X-Finances-User": name}


def test_a_new_person_has_not_seen_the_tour(client: TestClient) -> None:
    assert client.get("/tour", headers=who("daniel")).json() == {"seen": False}


def test_seen_is_kept_for_that_person_only(client: TestClient) -> None:
    assert client.put("/tour", headers=who("daniel")).json() == {"seen": True}
    assert client.get("/tour", headers=who("daniel")).json() == {"seen": True}
    assert client.get("/tour", headers=who("alina")).json() == {"seen": False}


def test_marking_twice_is_fine_and_names_are_not_case_sensitive(client: TestClient) -> None:
    client.put("/tour", headers=who("Daniel"))
    assert client.put("/tour", headers=who(" daniel ")).json() == {"seen": True}
    assert client.get("/tour", headers=who("DANIEL")).json() == {"seen": True}


def test_without_a_name_everyone_is_one_person(client: TestClient) -> None:
    client.put("/tour")
    assert client.get("/tour").json() == {"seen": True}
    assert client.get("/tour", headers=who("alina")).json() == {"seen": False}
