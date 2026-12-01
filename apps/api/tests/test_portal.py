import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.demo import generate
from app.main import app


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    path = generate.build(tmp_path_factory.mktemp("portal") / "demo.sqlite3")
    patch = pytest.MonkeyPatch()
    patch.setenv("BUDDY_DEMO_DB", str(path))
    with TestClient(app) as test_client:
        test_client.db_path = path
        yield test_client
    patch.undo()


def get(client, path, user=None, **params):
    return client.get(f"/api/v1/portal{path}", params=params, headers={"X-Portal-User": user} if user else {})


def menu_id(client, user, label):
    menus = get(client, "/me", user).json()["menus"]
    return next(item["id"] for group in menus for item in group["items"] if item["label"] == label)


def all_menu_ids(client):
    db = sqlite3.connect(client.db_path)
    try:
        return dict(db.execute("SELECT label, id FROM portal_menus WHERE parent_id IS NOT NULL"))
    finally:
        db.close()


def test_accounts_to_pick_from(client):
    accounts = get(client, "/accounts").json()["accounts"]
    assert len(accounts) == 13
    assert {account["role_label"] for account in accounts} >= {"장학 담당", "전산 관리자", "학생"}


def test_no_account_is_rejected_in_the_common_error_shape(client):
    response = get(client, "/me")
    assert response.status_code == 401
    assert set(response.json()["error"]) == {"code", "message", "details", "request_id"}
    assert get(client, "/me", "U-NOBODY").status_code == 401


def test_menus_follow_the_role(client):
    officer = get(client, "/me", "U-OFFICER").json()
    assert officer["service"] == "행정서비스" and officer["university"] == "머전대학교"
    assert officer["notice"] == "모의 시스템 · 합성자료" and officer["today"] == "2026-03-16"
    labels = {item["label"] for group in officer["menus"] for item in group["items"]}
    assert {"학기별 지급 내역", "BUDDY 연계함", "받은 문서함"} <= labels and "계정·권한 관리" not in labels
    admin = {item["label"] for group in get(client, "/me", "U-IT").json()["menus"] for item in group["items"]}
    assert admin == {"계정·권한 관리"}
    student = get(client, "/me", "U-STUDENT").json()
    assert student["service"] == "학생서비스"
    assert {item["label"] for group in student["menus"] for item in group["items"]} == {"계좌 등록", "장학금 수혜 내역"}


def test_a_menu_outside_the_role_is_refused_by_the_server(client):
    ids = all_menu_ids(client)
    for user in ("U-IT", "U-STUDENT"):
        assert get(client, f"/screens/{ids['학기별 지급 내역']}", user).status_code == 403
        assert get(client, f"/screens/{ids['계좌 미입력자 조회']}", user).status_code == 403
        assert get(client, f"/screens/{ids['받은 문서함']}", user).status_code == 403
    assert get(client, f"/screens/{ids['계좌 등록']}", "U-OFFICER").status_code == 403
    assert get(client, "/screens/NOPE", "U-OFFICER").status_code == 403


def test_payment_ledger_screen(client):
    ledger = menu_id(client, "U-OFFICER", "학기별 지급 내역")
    body = get(client, f"/screens/{ledger}", "U-OFFICER").json()
    assert body["implemented"] and len(body["rows"]) == 50 and body["total"] > 50
    assert [column["label"] for column in body["columns"]][:3] == ["학번", "성명", "학과"]
    current_total = body["total"]
    previous = get(client, f"/screens/{ledger}", "U-OFFICER", term="2025-2").json()
    assert previous["total"] != current_total and {row["status"] for row in previous["rows"]} == {"지급완료"}
    national = get(client, f"/screens/{ledger}", "U-OFFICER", code="E101", size=5000).json()
    assert national["total"] == len(national["rows"]) > 0
    assert sum(row["amount"] for row in national["rows"]) == int(national["summary"][1]["value"].replace(",", "").rstrip("원"))
    # A condition that is not one of the offered options falls back instead of reaching the query.
    assert get(client, f"/screens/{ledger}", "U-OFFICER", term="2025-2' OR 1=1 --").json()["total"] == current_total


def test_other_units_only_see_their_own_scholarships(client):
    ledger = menu_id(client, "U-DORM", "학기별 지급 내역")
    everything = get(client, f"/screens/{ledger}", "U-FIN").json()["total"]
    rows = get(client, f"/screens/{ledger}", "U-DORM", size=5000).json()
    assert 0 < rows["total"] < everything
    db = sqlite3.connect(client.db_path)
    try:
        own = db.execute("SELECT COUNT(*) FROM portal_awards WHERE term_id = '2026-1' AND source_unit_id = 'DORM'").fetchone()[0]
    finally:
        db.close()
    assert rows["total"] == own


def test_missing_accounts_screen_never_shows_account_numbers(client):
    screen = menu_id(client, "U-OFFICER", "계좌 미입력자 조회")
    body = get(client, f"/screens/{screen}", "U-OFFICER", size=5000).json()
    assert body["total"] == generate.ACCOUNTS_MISSING and all(row["year_level"] == 1 for row in body["rows"])
    assert "***" not in str(body) and not any("account" in column["key"] for column in body["columns"])


def test_received_documents_and_roster_attachment(client):
    inbox = menu_id(client, "U-OFFICER", "받은 문서함")
    body = get(client, f"/screens/{inbox}", "U-OFFICER", kind="ROSTER").json()
    assert body["total"] == 7 and body["detail_label"] == "첨부 열기"
    doc_no = next(row["doc_no"] for row in body["rows"] if row["sender"] == "국제교류팀")
    roster = get(client, f"/edocs/{doc_no}/rows", "U-OFFICER").json()
    assert roster["total"] == len(roster["rows"]) > 0 and roster["hint"] and roster["file_name"].endswith(".xlsx")
    # The sending unit can open its own list; another unit and finance cannot.
    assert get(client, f"/edocs/{doc_no}/rows", "U-INTL").status_code == 200
    assert get(client, f"/edocs/{doc_no}/rows", "U-DORM").status_code == 404
    assert get(client, f"/edocs/{doc_no}/rows", "U-FIN").status_code == 403
    assert get(client, "/edocs/없는문서/rows", "U-OFFICER").status_code == 404
    assert get(client, f"/screens/{menu_id(client, 'U-DORM', '받은 문서함')}", "U-DORM").json()["total"] == 0


def test_budget_screen_adds_up(client):
    body = get(client, f"/screens/{menu_id(client, 'U-OFFICER', '부서별 예산 배정')}", "U-OFFICER").json()
    assert body["total"] == len(body["rows"]) >= 8
    assert all(row["budget"] - row["used"] == row["remaining"] and row["remaining"] >= 0 for row in body["rows"])


def test_resolution_and_loan_screens(client):
    body = get(client, f"/screens/{menu_id(client, 'U-OFFICER', '지출결의')}", "U-OFFICER").json()
    assert {row["status"] for row in body["rows"]} >= {"작성중", "결재중", "결재완료", "지급", "확정"}
    loans = get(client, f"/screens/{menu_id(client, 'U-OFFICER', '대출 상환 계좌')}", "U-OFFICER").json()
    assert loans["total"] == generate.LOAN_STUDENTS and sum(row["account"] == "미등록" for row in loans["rows"]) == 3


def test_student_sees_only_their_own_records(client):
    body = get(client, f"/screens/{menu_id(client, 'U-STUDENT', '계좌 등록')}", "U-STUDENT").json()
    assert body["rows"] == [] and body["summary"][0]["value"] == "미등록"
    own = get(client, f"/screens/{menu_id(client, 'U-STUDENT', '장학금 수혜 내역')}", "U-STUDENT").json()
    other = get(client, f"/screens/{menu_id(client, 'U-STUDENT', '장학금 수혜 내역')}", "U-STUDENT", student_no="20240010").json()
    assert other["total"] == own["total"]


def test_menus_not_built_yet_say_so(client):
    body = get(client, f"/screens/{menu_id(client, 'U-OFFICER', '선발 실행·결과')}", "U-OFFICER").json()
    assert body["implemented"] is False and body["rows"] == []


def test_missing_database_is_reported(client, monkeypatch, tmp_path):
    monkeypatch.setenv("BUDDY_DEMO_DB", str(tmp_path / "none.sqlite3"))
    response = get(client, "/accounts")
    assert response.status_code == 503 and response.json()["error"]["code"] == "DEMO_DB_MISSING"
