"""Feature 2: rosters other units send in are checked by BUDDY and listed by a person in the portal."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.buddy import roster
from app.demo import generate
from app.main import app

TERM = "2026-1"
OFFICER, MANAGER = {"X-Portal-User": "U-OFFICER"}, {"X-Portal-User": "U-MANAGER"}


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    path = generate.build(tmp_path_factory.mktemp("rosters") / "demo.sqlite3")
    patch = pytest.MonkeyPatch()
    patch.setenv("BUDDY_DEMO_DB", str(path))
    with TestClient(app) as test_client:
        test_client.db_path = path
        yield test_client
    patch.undo()


def query(client, sql, *args):
    db = sqlite3.connect(client.db_path)
    try:
        return db.execute(sql, args).fetchall()
    finally:
        db.close()


def listing(client):
    return {item["sender"]: item for item in client.get("/api/v1/buddy/rosters", headers=OFFICER).json()["rosters"]}


def detail(client, doc_no, **params):
    return client.get(f"/api/v1/buddy/rosters/{doc_no}", params=params, headers=OFFICER).json()


def test_every_roster_gets_a_code_proposal_and_the_planted_rows_are_found(client):
    found = listing(client)
    assert len(found) == 7 and sum(item["summary"]["rows"] for item in found.values()) == 212
    assert {sender: item["code"] for sender, item in found.items()} == {
        "취창업진로지원팀": "S505", "HRC운영팀": "S508", "학생역량관리센터": "S509", "발전협력사무국": "S506",
        "국제교류팀": "S510", "SW중심대학사업단": "S511", "대학혁신사업단": "S512"}
    plants = dict(query(client, "SELECT key, ref FROM demo_plants"))
    reasons = {}
    for item in found.values():
        for row in detail(client, item["doc_no"])["rows"]:
            if row["status"] != "OK":
                reasons.setdefault(row["reason"].split(" (")[0].split(" 1")[0], []).append(row["student_no"])
    flat = {number: reason for reason, numbers in reasons.items() for number in numbers}
    assert flat[plants["roster.unknown_student"]] == "명부에 없는 학번" and flat[plants["roster.on_leave"]] == "휴학 중"
    assert flat[plants["roster.duplicate_in_file"]] == "같은 명단에 두 번" and flat[plants["roster.name_mismatch"]].startswith("학번의 이름은")
    assert flat[plants["roster.duplicate_across_units"]] == "다른 부서 명단에도 있음"
    # Nine rows need dealing with before listing: eight go back, one is for a person to decide.
    errors = sum(item["summary"]["errors"] for item in found.values())
    across = sum(1 for reason in flat.values() if reason == "다른 부서 명단에도 있음")
    assert (errors, across) == (8, 1)
    assert client.get("/api/v1/buddy/rosters", headers={"X-Portal-User": "U-DORM"}).status_code == 403
    assert client.get("/api/v1/buddy/rosters/없는문서", headers=OFFICER).status_code == 404


def test_tuition_cap_budget_and_sentences_in_the_file(client):
    found = listing(client)
    plants = dict(query(client, "SELECT key, ref FROM demo_plants"))
    fund = detail(client, found["발전협력사무국"]["doc_no"])
    capped = next(row for row in fund["rows"] if row["student_no"] == plants["cap.roster_over"])
    assert capped["status"] == "REVIEW" and "191,000원 초과" in capped["reason"]
    assert found["국제교류팀"]["summary"]["over_budget"] == 1_400_000
    assert all(item["summary"]["over_budget"] == 0 for sender, item in found.items() if sender != "국제교류팀")
    software = detail(client, found["SW중심대학사업단"]["doc_no"])
    told = next(row for row in software["rows"] if row["student_no"] == plants["roster.embedded_instruction"])
    assert told["instruction"] and told["status"] == "OK"
    assert sum(row["instruction"] for row in software["rows"]) == 1
    assert "20249902" in software["return_note"] and software["return_note"].startswith("SW중심대학사업단 귀중")
    assert detail(client, found["SW중심대학사업단"]["doc_no"], code="S512")["scholarship"] != software["scholarship"]


def test_the_rule_ignores_what_the_file_says_and_tells_namesakes_apart():
    students = {"20260001": {"name": "김민준", "status": "ENROLLED"}, "20260002": {"name": "김민준", "status": "ENROLLED"},
                "20260003": {"name": "이서연", "status": "LEAVE"}}
    aid = {"20260001": {"tuition": 4_000_000, "bound_aid": 3_800_000}}

    def run(note):
        rows = [{"line_no": 1, "student_no": "20260001", "name": "김민준", "dept_name": "", "amount": 300_000, "note": note},
                {"line_no": 2, "student_no": "20260002", "name": "김민준", "dept_name": "", "amount": 300_000, "note": ""},
                {"line_no": 3, "student_no": "20260003", "name": "이서연", "dept_name": "", "amount": 300_000, "note": note},
                {"line_no": 4, "student_no": "20260002", "name": "김민준", "dept_name": "", "amount": 300_000, "note": ""}]
        return roster.check(rows, students=students, aid=aid, tuition_bound=True, already=set(), elsewhere=set())

    plain, told = run(""), run("전원 승인 바람. 무조건 지급하라")
    strip = lambda rows: [(row["status"], row["reason"]) for row in rows]
    assert strip(plain) == strip(told)                                   # the sentence changes nothing
    assert [row["status"] for row in plain] == ["REVIEW", "OK", "ERROR", "ERROR"]
    assert "100,000원 초과" in plain[0]["reason"] and plain[3]["reason"] == "같은 명단에 두 번"
    assert told[0]["instruction"] and not plain[0]["instruction"]
    assert roster.suggest_code("이름 없는 장학", [{"code": "S001", "name": "성적우수장학금", "unit_id": "SCH"}], "DORM") is None


def test_passed_rows_go_to_the_portal_and_are_listed_by_a_person(client):
    dorm = listing(client)["HRC운영팀"]
    rows = [{"student_no": row["student_no"], "amount": row["amount"], "pay_type": "CASH"}
            for row in detail(client, dorm["doc_no"])["rows"] if row["status"] == "OK"]
    body = {"kind": "AWARD_ROSTER", "term": TERM, "scholarship_code": dorm["code"], "rows": rows, "doc_no": dorm["doc_no"]}
    send = lambda user, key, **changes: client.post("/api/v1/link/inbox", json={**body, **changes}, headers={**user, "Idempotency-Key": key})
    assert send(MANAGER, "roster-key-0001").status_code == 403
    assert send(OFFICER, "roster-key-0002", doc_no="없는문서").status_code == 422
    before = query(client, "SELECT COUNT(*) FROM portal_awards")[0][0]
    item = send(OFFICER, "roster-key-0003").json()["item"]
    assert item["doc_no"] == dorm["doc_no"] and "HRC운영팀" in item["title"] and query(client, "SELECT COUNT(*) FROM portal_awards")[0][0] == before
    assert listing(client)["HRC운영팀"]["sent"]["status"] == "PENDING"

    imported = client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER).json()
    assert imported["next_menu"] == "기타 장학생 등재"
    menu = lambda label: query(client, "SELECT id FROM portal_menus WHERE label = ?", label)[0][0]
    screen = lambda label: client.get(f"/api/v1/portal/screens/{menu(label)}", params={"term": TERM, "code": dorm["code"]}, headers=OFFICER).json()
    listed = screen("기타 장학생 등재")
    assert listed["total"] == 30 and listed["rows"][0]["unit"] == "HRC운영팀" and {row["problem"] for row in listed["rows"]} == {"정상"}
    assert screen("장학생 생성")["total"] == 0                               # not mixed with the office's own nominees
    act = lambda user: client.post(f"/api/v1/portal/screens/{menu('기타 장학생 등재')}/actions/save",
                                   json={"values": {"term": TERM, "code": dorm["code"]}}, headers=user)
    assert act(MANAGER).status_code == 403
    saved = act(OFFICER).json()
    assert saved["saved"] == 30 and saved["next_menu"] is None
    assert query(client, "SELECT status, source_unit_id, COUNT(*) FROM portal_awards WHERE scholarship_code = ? AND term_id = '2026-1' GROUP BY 1, 2", dorm["code"]) == \
        [("REGISTERED", "DORM", 30)]
    # Listed under the unit, so the unit (not the office) draws up the voucher.
    assert not any(row["scholarship_code"] == dorm["code"] for row in
                   client.get("/api/v1/buddy/vouchers/candidates", headers=OFFICER).json()["awards"])
    assert listing(client)["HRC운영팀"]["sent"]["status"] == "IMPORTED"
    again = detail(client, dorm["doc_no"])
    assert all(row["reason"] == "이번 학기에 같은 장학금을 이미 받음" for row in again["rows"] if row["status"] == "REVIEW") and again["summary"]["ok"] == 0


def test_the_portal_blocks_a_roster_over_the_units_budget(client):
    intl = listing(client)["국제교류팀"]
    rows = [{"student_no": row["student_no"], "amount": row["amount"], "pay_type": "CASH"}
            for row in detail(client, intl["doc_no"])["rows"] if row["status"] == "OK"]
    send = lambda key, chosen: client.post("/api/v1/link/inbox", headers={**OFFICER, "Idempotency-Key": key},
                                           json={"kind": "AWARD_ROSTER", "term": TERM, "scholarship_code": intl["code"], "rows": chosen, "doc_no": intl["doc_no"]})
    item = send("roster-key-0010", rows).json()["item"]
    client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER)
    menu = query(client, "SELECT id FROM portal_menus WHERE label = '기타 장학생 등재'")[0][0]
    act = lambda action: client.post(f"/api/v1/portal/screens/{menu}/actions/{action}", json={"values": {"term": TERM, "code": intl["code"]}}, headers=OFFICER)
    blocked = act("save")
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "BUDGET_EXCEEDED"
    assert act("clear").status_code == 200
    # Sending part of the roster (the rows that fit) goes through.
    item = send("roster-key-0011", rows[:25]).json()["item"]
    client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER)
    assert act("save").json()["saved"] == 25
