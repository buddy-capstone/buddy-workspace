"""Roster rules beyond the planted cases, and drafts made from live portal data that a person can edit and keep."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.buddy import drafts, roster
from app.demo import generate
from app.main import app

OFFICER, MANAGER = {"X-Portal-User": "U-OFFICER"}, {"X-Portal-User": "U-MANAGER"}
STUDENTS = {
    "20260001": {"name": "김민준", "status": "ENROLLED", "dept": "컴퓨터공학과"},
    "20260002": {"name": "이서연", "status": "WITHDRAWN", "dept": "경영학과"},
    "20260003": {"name": "박지호", "status": "ENROLLED", "dept": "AI융합학과"},
    "20260004": {"name": "최유나", "status": "ENROLLED", "dept": "경영학과"},
    "20260005": {"name": "정하린", "status": "ENROLLED", "dept": "AI융합학과"},
    **{f"2026010{index}": {"name": f"학생{index}", "status": "ENROLLED", "dept": "경영학과"} for index in range(1, 5)},
}


def row(line, number, name, amount, dept="", note=""):
    return {"line_no": line, "student_no": number, "name": name, "dept_name": dept, "amount": amount, "note": note}


def test_every_kind_of_row_gets_one_short_reason():
    rows = [
        row(1, "2026001", "김민준", 300_000),                       # seven digits
        row(2, "20269999", "없는이", 300_000),
        row(3, "20260002", "이서연", 300_000),                       # withdrawn
        row(4, "20260101", "학생1", None, note="금액 추후 통보"),
        row(5, "20260102", "학생2", None),
        row(6, "20260103", "학생3", -5),
        row(7, "20260104", "", 300_000),
        row(8, "20260001", "김 민준", 300_000),                      # a space is not another person
        row(9, "20260001", "김민준", 300_000),                       # same student again
        row(10, "20260003", "박지호", 300_000, dept="컴퓨터공학과"),
        row(11, "20260005", "정하린", 300_000, dept="소프트웨어학과"),  # the department's name before the reorganisation
        row(12, "20260004", "최유나", 300_500),
    ]
    checked = roster.check(rows, students=STUDENTS, aid={}, tuition_bound=False, already=set(), elsewhere={},
                           dept_names={"AI융합학과": {"AI융합학과", "소프트웨어학과"}})
    assert [(item["status"], item["reason"]) for item in checked] == [
        ("ERROR", "학번 오류"), ("ERROR", "없는 학번"), ("ERROR", "자퇴"), ("ERROR", "금액 미정"), ("ERROR", "금액 없음"),
        ("ERROR", "금액 오류"), ("ERROR", "이름 없음"), ("OK", ""), ("ERROR", "명단 중복"), ("REVIEW", "학과 다름"),
        ("OK", ""), ("REVIEW", "원 단위")]
    assert all(len(item["reason"]) <= 6 for item in checked)       # short labels; the rest is in detail
    assert checked[9]["detail"] == "명부: AI융합학과" and all(item["fix"] for item in checked if item["status"] != "OK")


def test_the_return_note_follows_what_the_officer_ticks():
    rows = [row(1, "20260001", "김민준", 300_000), row(2, "20269999", "없는이", 300_000), row(3, "20260004", "최유나", 300_500)]
    checked = roster.check(rows, students=STUDENTS, aid={}, tuition_bound=False, already=set(), elsewhere={"20260001": "국제교류팀"})
    by_default = roster.return_note("국제교류팀", "명단", checked)
    assert "■ 학번 확인 1명" in by_default and "■ 부서 간 조정 1명" in by_default and "■ 금액 확인 1명" in by_default
    ticked = roster.return_note("국제교류팀", "명단", checked, keep={1, 3})
    assert "부서 간 조정" not in ticked and "금액 확인" not in ticked and "나머지 2명은 등재를 진행합니다." in ticked
    over = roster.return_note("국제교류팀", "명단", checked, keep={1, 3}, remaining=100_000)
    assert "■ 예산 조정" in over and "500,500원" in over
    assert roster.return_note("국제교류팀", "명단", checked[:1], keep={1}) == ""


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    path = generate.build(tmp_path_factory.mktemp("drafts") / "demo.sqlite3")
    patch = pytest.MonkeyPatch()
    patch.setenv("BUDDY_DEMO_DB", str(path))
    with TestClient(app) as test_client:
        test_client.db_path = path
        yield test_client
    patch.undo()


def get(client, kind, ref, user=OFFICER, **params):
    return client.get(f"/api/v1/buddy/drafts/{kind}", params={"ref": ref, **params}, headers=user)


def test_drafts_are_made_from_the_portal_and_kept_edits_go_stale(client):
    rosters = client.get("/api/v1/buddy/rosters", headers=OFFICER).json()["rosters"]
    doc = next(item for item in rosters if item["summary"]["errors"])
    first = get(client, "roster-return", doc["doc_no"]).json()
    assert first["body"].startswith(f"{doc['sender']} 귀중") and first["saved"] is None and first["can_edit"]
    lines = [item["line_no"] for item in client.get(f"/api/v1/buddy/rosters/{doc['doc_no']}", headers=OFFICER).json()["rows"]]
    fewer = get(client, "roster-return", doc["doc_no"], keep=",".join(map(str, lines[1:]))).json()
    assert fewer["fingerprint"] != first["fingerprint"]          # unticking a row makes a different draft

    edit = {"ref": doc["doc_no"], "body": first["body"] + "\n추신", "fingerprint": first["fingerprint"]}
    assert client.post("/api/v1/buddy/drafts/roster-return/save", json=edit, headers=MANAGER).status_code == 403
    assert client.post("/api/v1/buddy/drafts/roster-return/save", json=edit, headers=OFFICER).status_code == 200
    kept = get(client, "roster-return", doc["doc_no"]).json()["saved"]
    assert kept["body"].endswith("추신") and not kept["stale"]
    assert get(client, "roster-return", doc["doc_no"], keep=",".join(map(str, lines[1:]))).json()["saved"]["stale"]
    client.post("/api/v1/buddy/drafts/roster-return/reset", json={"ref": doc["doc_no"]}, headers=OFFICER)
    assert get(client, "roster-return", doc["doc_no"]).json()["saved"] is None


def test_account_recheck_and_deadline_drafts(client):
    groups = client.get("/api/v1/buddy/accounts", headers=OFFICER).json()["groups"]
    office = get(client, "account-office", groups[0]["dept"]).json()
    student = get(client, "account-student", groups[0]["dept"]).json()
    assert groups[0]["students"][0]["student_no"] in office["body"]
    assert all(item["name"] not in student["body"] and item["student_no"] not in student["body"] for item in groups[0]["students"])

    rows = client.get("/api/v1/buddy/recheck", headers=OFFICER).json()["rows"]
    notice = get(client, "recheck-student", rows[0]["student_no"]).json()
    assert f"{rows[0]['excess']:,}원" in notice["body"] and rows[0]["name"] in notice["body"]
    assert get(client, "recheck-student", "20990000").status_code == 404

    board = client.get("/api/v1/buddy/deadlines", headers=OFFICER).json()
    stuck = next(item for item in board["rows"] if item["blockers"])
    request = get(client, "deadline-request", stuck["id"]).json()
    assert stuck["id"] in request["body"] and "결재" in request["body"]
    assert get(client, "nothing", "x").status_code == 422


def test_drafts_name_no_grades_income_or_accounts():
    group = {"dept": "경영학과", "count": 1, "payees": 1, "with_foundation": 1,
             "students": [{"student_no": "20260004", "name": "최유나", "year_level": 1, "awarded": 500_000, "has_foundation_account": True}]}
    for kind in ("account-office", "account-student"):
        body = drafts.account_draft(kind, group, term_label="2026학년도 1학기", deadline="2026-03-20")["body"]
        assert "500,000" not in body and "구간" not in body and "3월 20일까지" in body


def test_a_rebuilt_database_starts_without_kept_drafts(client):
    db = sqlite3.connect(client.db_path)
    try:
        assert db.execute("SELECT COUNT(*) FROM buddy_meta WHERE key LIKE 'draft:%'").fetchone()[0] == 0
    finally:
        db.close()
