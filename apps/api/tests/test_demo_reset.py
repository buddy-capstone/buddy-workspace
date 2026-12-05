"""One press puts the whole demo back: the portal's ledger, its inbox, and every BUDDY workspace."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.demo import generate
from app.main import app

OFFICER, DORM, STUDENT = ({"X-Portal-User": name} for name in ("U-OFFICER", "U-DORM", "U-STUDENT"))
RESET, STATE = "/api/v1/buddy/demo/reset", "/api/v1/buddy/demo/state"
NOTICE = """제목: 「새싹 생활지원장학금」 기탁금 배정 통보
가. 장학금 명칭: 새싹 생활지원장학금
나. 배정 금액: 금 30,000,000원
다. 집행 기한: 2026. 4. 30.(목)까지 지급 완료
2. 1인당 지급액은 500,000원을 넘지 않을 것."""


@pytest.fixture()
def client(tmp_path, monkeypatch):
    path = generate.build(tmp_path / "demo.sqlite3")
    monkeypatch.setenv("BUDDY_DEMO_DB", str(path))
    with TestClient(app) as test_client:
        test_client.db_path = path
        yield test_client


def count(path, sql):
    db = sqlite3.connect(path)
    try:
        return db.execute(sql).fetchone()[0]
    finally:
        db.close()


def test_reset_puts_back_the_portal_the_inbox_and_every_workspace(client):
    before = {name: count(client.db_path, f"SELECT COUNT(*) FROM {name}") for name in ("portal_awards", "link_inbox", "link_events", "buddy_records", "buddy_meta")}
    assert client.get(STATE).json() == {"reset_at": ""}

    # a rehearsal leaves things behind: a workspace record, a pasted notice, a ledger row gone, an account added
    assert client.post("/api/v1/buddy/workspace", headers=OFFICER, json={"changes": {"works": [{"id": "work-x", "title": "연습"}]}}).status_code == 200
    assert client.post("/api/v1/buddy/intake", headers=OFFICER, json={"text": NOTICE}).json()["local"] is True
    db = sqlite3.connect(client.db_path)
    db.execute("DELETE FROM portal_awards WHERE id IN (SELECT id FROM portal_awards LIMIT 5)")
    db.commit()
    db.close()
    assert count(client.db_path, "SELECT COUNT(*) FROM buddy_records") == before["buddy_records"] + 1
    assert len(client.get("/api/v1/buddy/intake/notices", headers=OFFICER).json()["items"]) == 2

    assert client.post(RESET, headers=STUDENT).status_code == 403
    assert client.post(RESET).status_code == 403
    done = client.post(RESET, headers=DORM)                       # any staff account may
    assert done.status_code == 200 and done.json()["reset_at"]
    after = {name: count(client.db_path, f"SELECT COUNT(*) FROM {name}") for name in before}
    assert after == before | {"buddy_meta": before["buddy_meta"] + 1}        # the one extra row is the reset stamp
    assert len(client.get("/api/v1/buddy/intake/notices", headers=OFFICER).json()["items"]) == 1
    assert client.get(STATE).json()["reset_at"] == done.json()["reset_at"]
    assert not client.db_path.with_name("demo.sqlite3.new").exists()
    # the server keeps working on the new file
    assert client.get("/api/v1/buddy/today", headers=OFFICER).status_code == 200
