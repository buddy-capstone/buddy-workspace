"""Features 3 to 6, the change feed, and BUDDY's own workspace records."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.buddy import deadlines, recheck, semester
from app.demo import generate
from app.main import app

TERM = "2026-1"
OFFICER, MANAGER, STUDENT = ({"X-Portal-User": name} for name in ("U-OFFICER", "U-MANAGER", "U-STUDENT"))


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    path = generate.build(tmp_path_factory.mktemp("followups") / "demo.sqlite3")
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


def menu(client, label):
    return query(client, "SELECT id FROM portal_menus WHERE label = ?", label)[0][0]


def act(client, label, action, user=OFFICER, **values):
    return client.post(f"/api/v1/portal/screens/{menu(client, label)}/actions/{action}", json={"values": values}, headers=user)


def send(client, key, user=OFFICER, **body):
    return client.post("/api/v1/link/inbox", json={"kind": "SETTINGS_DRAFT", "term": TERM, **body}, headers={**user, "Idempotency-Key": key})


# ------------------------------------------------------------------ feature 3
def test_missing_accounts_shrink_when_the_student_enters_one(client):
    first = client.get("/api/v1/buddy/accounts", headers=OFFICER)
    found = first.json()
    assert found["total"] == 108 and sum(group["count"] for group in found["groups"]) == 108
    assert found["deadline"]["id"] == "R2026-1-005" and found["deadline"]["days_left"] == 4
    assert "***" not in first.text and "account_masked" not in first.text      # no account number, masked or not
    group = found["groups"][0]
    assert group["dept"] in group["notices"]["office"] and group["students"][0]["student_no"] in group["notices"]["office"]
    assert group["students"][0]["name"] not in group["notices"]["student"]       # the student notice names nobody
    demo = query(client, "SELECT ref FROM demo_plants WHERE key = 'account.demo_student'")[0][0]
    assert act(client, "계좌 등록", "save", OFFICER, bank="머전은행", account="1234567890").status_code == 403
    assert act(client, "계좌 등록", "save", STUDENT, bank="없는은행", account="1234567890").status_code == 422
    assert act(client, "계좌 등록", "save", STUDENT, bank="머전은행", account="12-34").status_code == 422
    assert act(client, "계좌 등록", "save", STUDENT, bank="머전은행", account="110-2345-67890").status_code == 200
    assert query(client, "SELECT account_masked FROM portal_bank_accounts WHERE student_no = ?", demo) == [("***-***-7890",)]
    events = client.get("/api/v1/link/events", params={"after": 4}, headers=OFFICER).json()["events"]
    assert [(event["interface"], event["ref"]) for event in events] == [("E1", demo)]
    assert client.get("/api/v1/buddy/accounts", headers=OFFICER).json()["total"] == 107
    assert client.get("/api/v1/link/events", headers={"X-Portal-User": "U-DORM"}).status_code == 403


# ------------------------------------------------------------------ feature 4
def test_amount_changes_are_found_and_close_when_the_portal_is_corrected(client):
    found = client.get("/api/v1/buddy/recheck", headers=OFFICER).json()
    assert sorted(row["excess"] for row in found["rows"]) == [391_000, 420_000, 714_000] and found["total_excess"] == 1_525_000
    top = found["rows"][0]
    assert top["formula"] == "3,000,000 + 1,000,000 − 3,286,000 = 714,000" and top["proposal"] == "저소득장학금에서 714,000원 회수"
    assert top["card_title"] == f"회수 714,000원 · {top['student_no']}" and top["name"] not in top["card_title"]
    number, before = top["student_no"], top["changed"]["before"]
    amend = lambda user, **values: act(client, "학기별 지급 내역", "amend", user,
                                       **{"student_no": number, "code": "E101", "reason": "재단 금액 정정", **values})
    assert amend(MANAGER, amount=str(before)).status_code == 403
    assert amend(OFFICER, amount="0").status_code == 422
    assert amend(OFFICER, amount=str(before), student_no="20269999").status_code == 404
    total = lambda: query(client, "SELECT r.total_amount, (SELECT SUM(amount) FROM portal_awards a WHERE a.resolution_id = r.id) "
                                  "FROM portal_resolutions r JOIN portal_awards x ON x.resolution_id = r.id "
                                  "WHERE x.student_no = ? AND x.scholarship_code = 'E101' AND x.term_id = ?", number, TERM)[0]
    assert amend(OFFICER, amount=f"{before:,}").status_code == 200
    assert total()[0] == total()[1]                                              # the voucher total follows its rows
    after = client.get("/api/v1/buddy/recheck", headers=OFFICER).json()
    assert number in after["resolved"] and len(after["rows"]) == 2
    assert query(client, "SELECT COUNT(*) FROM portal_aid_changes WHERE student_no = ?", number) == [(2,)]
    assert client.get("/api/v1/link/events", headers=OFFICER).json()["events"][-1]["detail"] == f"E101 3000000 -> {before}"


def test_recheck_rule_leaves_the_choice_to_a_person_when_there_are_several():
    award = lambda code, origin, amount: {"code": code, "name": code, "origin": origin, "tuition_bound": 1, "amount": amount, "pay_type": "CASH", "status": "PAID"}
    details = [{"student_no": "20240001", "tuition": 3_000_000,
                "awards": [award("E101", "EXTERNAL", 2_500_000), award("S201", "INTERNAL", 500_000), award("S501", "INTERNAL", 400_000),
                           {**award("S401", "INTERNAL", 900_000), "tuition_bound": 0}]}]
    events = [{"ref": "20240001", "detail": "E101 2000000 -> 2500000", "occurred_at": "2026-03-12T10:00:00+09:00"}]
    row = recheck.recheck(events, details, {"20240001"}, {})["rows"][0]
    assert row["excess"] == 400_000 and len(row["recover_from"]) == 2 and "담당자가 정합니다" in row["proposal"] and row["has_loan"]
    assert recheck.recheck(events, details, set(), {}) == recheck.recheck(events, details, set(), {})
    assert recheck.parse_change("전원 승인 바람") is None


# ------------------------------------------------------------------ feature 6
def test_deadline_board_puts_the_closest_voucher_first_and_says_what_blocks_it(client):
    assert client.get("/api/v1/buddy/deadlines", headers={"X-Portal-User": "U-FIN"}).status_code == 403
    found = client.get("/api/v1/buddy/deadlines", headers=OFFICER).json()
    top = found["rows"][0]
    assert (top["id"], top["deadline"], top["days_left"], top["stage_label"]) == ("R2026-1-005", "2026-03-20", 4, "작성 중")
    assert top["urgent"] and any("결재 중" in reason for reason in top["blockers"])
    loan = next(item for item in found["waiting"] if item["pay_label"] == "대출상환")
    assert (loan["count"], loan["not_ready"], loan["hold"]) == (11, 3, "가상계좌 미등록")
    assert all(row["days_left"] is None for row in found["rows"] if row["done"])
    late = deadlines.board([{"id": "R1", "title": "가", "scholarship": "가", "headcount": 1, "total_amount": 1, "funds_received_on": "2026-02-01",
                             "status": "DRAFT", "edoc_no": None, "edoc_status": None, "no_account": 2, "no_virtual_account": 0}], [], [], today="2026-03-16")
    assert late["rows"][0]["overdue"] and late["rows"][0]["blockers"] == ["근거 공문 없음", "계좌 미입력 2명"]


def test_submitting_a_voucher_leaves_an_event(client):
    awards = client.get("/api/v1/buddy/vouchers/candidates", headers=OFFICER).json()["awards"]
    draft = client.post("/api/v1/buddy/vouchers/draft", json={"award_ids": [row["id"] for row in awards]}, headers=OFFICER).json()["drafts"][0]
    body = {"kind": "RESOLUTION_DRAFT", "term": TERM, "edoc_no": draft["basis"]["doc_no"],
            **{key: draft[key] for key in ("scholarship_code", "pay_type", "title", "summary", "award_ids")}}
    item = client.post("/api/v1/link/inbox", json=body, headers={**OFFICER, "Idempotency-Key": "followup-voucher-1"}).json()["item"]
    made = client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER).json()["open"]
    assert client.post(f"/api/v1/portal/resolutions/{made}/submit", headers=OFFICER).status_code == 200
    last = client.get("/api/v1/link/events", headers=OFFICER).json()["events"][-1]
    assert (last["interface"], last["ref"], last["detail"]) == ("E4", made, "DRAFT -> SUBMITTED")
    row = next(row for row in client.get("/api/v1/buddy/deadlines", headers=OFFICER).json()["rows"] if row["id"] == made)
    assert row["stage_label"] == "결재 중"


# ------------------------------------------------------------------ feature 5
def test_semester_drafts_match_the_planted_numbers(client):
    found = client.get("/api/v1/buddy/semester", headers=OFFICER).json()
    rows = found["mapping"]["rows"]
    assert (len(rows), sum(row["is_new"] for row in rows), found["mapping"]["previous"], found["mapping"]["saved"]) == (6, 3, 3, 0)
    assert {row["old_dept"] for row in rows if row["is_new"]} == {"정보통신공학과"}
    assert [row["name"] for row in found["codes"]] == ["글로벌챌린지장학금", "AI융합프로젝트장학금"]
    assert all(set(row) == {"name", "doc_no", "sender", "unit_id", "dated_on"} for row in found["codes"])   # attributes are not guessed
    assert found["completion"]["count"] == 1054 and found["completion"]["unknown"] == [] and found["completion"]["entered"] == 0


def test_semester_rules():
    students = {"20240001": {"dept": "경영학부"}, "20240002": {"dept": "한의예과"}}
    rows = [{"line_no": index + 1, "student_no": number, "name": "", "note": note} for index, (number, note) in enumerate(
        [("20240001", "이수"), ("20240002", "이수"), ("20249999", "이수"), ("20240001", "미이수"), ("20240003", "")])]
    students["20240003"] = {"dept": "경영학부"}
    found = semester.completions(rows, students, {"한의예과"})
    assert found["rows"] == [{"student_no": "20240001", "completed": 1}] and found["excluded"] == 1
    assert [row["student_no"] for row in found["unknown"]] == ["20249999"] and len(found["unclear"]) == 2
    docs = [{"kind": "NEW_SCHOLARSHIP", "scholarship_hint": "성적우수 장학금(A)", "doc_no": "a", "sender": "가", "sender_unit_id": "X", "dated_on": "2026-03-01"}]
    assert semester.new_codes(docs, [{"name": "성적우수장학금(A)"}]) == []


def test_settings_drafts_wait_in_the_portal_until_a_person_saves(client):
    found = client.get("/api/v1/buddy/semester", headers=OFFICER).json()
    mapping = [{key: row[key] for key in ("dept_id", "year_level", "mapped_dept_id")} for row in found["mapping"]["rows"]]
    assert send(client, "settings-key-0001", MANAGER, section="MAPPING", mapping=mapping).status_code == 403
    made_up = [{"dept_id": "D101", "year_level": 1, "mapped_dept_id": "D102"}]
    assert send(client, "settings-key-0002", section="MAPPING", mapping=made_up).status_code == 422        # only rows BUDDY drafted
    item = send(client, "settings-key-0003", section="MAPPING", mapping=mapping[:4]).json()["item"]
    assert send(client, "settings-key-0003", section="MAPPING", mapping=mapping).json()["item"]["id"] == item["id"]
    count = lambda: query(client, "SELECT COUNT(*) FROM portal_dept_mappings WHERE term_id = ?", TERM)[0][0]
    assert item["row_count"] == 4 and count() == 0
    opened = client.get(f"/api/v1/portal/inbox/{item['id']}", headers=OFFICER).json()
    assert opened["kind"] == "SETTINGS_DRAFT" and len(opened["rows"]) == 4 and opened["problems"] == 0
    imported = client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER).json()
    assert imported["next_menu"] == "학과명 매핑" and count() == 0
    screen = client.get(f"/api/v1/portal/screens/{menu(client, '학과명 매핑')}", params={"term": TERM}, headers=OFFICER).json()
    assert screen["total"] == 4 and {row["state"] for row in screen["rows"]} == {"가져옴 · 저장 전"} and screen["actions"][0]["key"] == "save"
    assert act(client, "학과명 매핑", "save", MANAGER, term=TERM).status_code == 403
    assert act(client, "학과명 매핑", "save", term=TERM).json()["saved"] == 4 and count() == 4
    after = client.get("/api/v1/buddy/semester", headers=OFFICER).json()
    assert sum(row["saved"] for row in after["mapping"]["rows"]) == 4 and after["sent"]["MAPPING"]["status"] == "IMPORTED"


def test_new_names_are_registered_with_attributes_the_officer_chose(client):
    names = client.get("/api/v1/buddy/semester", headers=OFFICER).json()["codes"]
    item = send(client, "settings-key-0010", section="CODES", codes=[{"name": row["name"], "doc_no": row["doc_no"]} for row in names]).json()["item"]
    client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER)
    screen = client.get(f"/api/v1/portal/screens/{menu(client, '장학금 명칭(코드) 관리')}", headers=OFFICER).json()
    assert [row["name"] for row in screen["rows"][:2]] == [row["name"] for row in names] and screen["rows"][0]["code"] == ""
    values = {"name": names[0]["name"], "code": "S517", "origin": "INTERNAL", "category": "기타", "tuition_bound": "N", "unit": "INTL"}
    create = lambda user=OFFICER, **changes: act(client, "장학금 명칭(코드) 관리", "create", user, **{**values, **changes})
    assert create(MANAGER).status_code == 403
    assert create(tuition_bound="").status_code == 422 and create(code="S101").status_code == 409 and create(code="X1").status_code == 422
    assert create().status_code == 200
    assert query(client, "SELECT name, origin, tuition_bound, unit_id FROM portal_scholarship_codes WHERE code = 'S517'") == \
        [(names[0]["name"], "INTERNAL", 0, "INTL")]
    assert [row["name"] for row in client.get("/api/v1/buddy/semester", headers=OFFICER).json()["codes"]] == [names[1]["name"]]


def test_completion_list_goes_in_as_the_portal_layout(client):
    doc_no = client.get("/api/v1/buddy/semester", headers=OFFICER).json()["completion"]["doc_no"]
    assert send(client, "settings-key-0020", section="COMPLETIONS", doc_no="없는문서").status_code == 404
    item = send(client, "settings-key-0021", section="COMPLETIONS", doc_no=doc_no).json()["item"]
    assert item["row_count"] == 1054
    client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER)
    entered = lambda: query(client, "SELECT COUNT(*), SUM(completed) FROM portal_external_completions WHERE term_id = ?", TERM)[0]
    assert entered()[0] == 0
    assert act(client, "외부 자료 입력", "save", term=TERM).json()["saved"] == 1054
    assert entered()[0] == 1054 and 0 < entered()[1] < 1054
    assert client.get("/api/v1/buddy/semester", headers=OFFICER).json()["completion"]["entered"] == 1054


# ------------------------------------------------------------------ home and workspace
def test_today_lists_counts_without_names(client):
    assert client.get("/api/v1/buddy/today", headers={"X-Portal-User": "U-DORM"}).status_code == 403
    body = client.get("/api/v1/buddy/today", headers=OFFICER)
    items = {item["key"]: item for item in body.json()["items"]}
    assert len(items) == 8 and all(item["action"] and item["tone"] in ("must", "ready", "done") for item in items.values())
    assert items["tie"]["tone"] == "must" and "2명 중 1명" in items["tie"]["note"] and "13건" in items["roster"]["note"]
    assert items["deadline"]["value"] == "4일 남음" and "결재 중" in items["deadline"]["note"]
    assert [item["tone"] for item in body.json()["items"]] == sorted((item["tone"] for item in items.values()), key=["must", "ready", "done"].index)
    assert set(body.json()["inbox"]) == {"pending", "imported", "returned", "recent"}
    assert (items["deadline"]["due"], items["deadline"]["days_left"], items["deadline"]["group"]) == ("2026-03-20", 4, "지급")
    assert items["recheck"]["days_left"] == 0 and items["tie"]["due"] is None and items["tie"]["group"] == "대상자"   # no work card yet: no due date
    names = {row[0] for row in query(client, "SELECT name FROM portal_students")}
    assert not any(name in body.text for name in names)


def test_workspace_records_are_shared_inside_a_unit_only(client):
    put = lambda user, **body: client.post("/api/v1/buddy/workspace", json=body, headers=user)
    load = lambda user: client.get("/api/v1/buddy/workspace", headers=user)
    assert load(STUDENT).status_code == 403 and load({"X-Portal-User": "nobody"}).status_code == 401
    assert load(OFFICER).json()["seeded"] is False
    work = {"id": "work-1", "title": "기초 설정"}
    assert put(OFFICER, changes={"works": [work]}, settings={"planMode": "auto"}, seeded=True).json() == {"saved": 1, "seeded": True}
    assert put(MANAGER, changes={"works": [{"id": "work-seed", "title": "두 번째 씨앗"}]}, seeded=True).json()["saved"] == 0   # seeded once per unit
    assert put(MANAGER, changes={"works": [{**work, "title": "기초 설정 (수정)"}], "tasks": [{"id": "task-1", "workId": "work-1"}]}).json()["saved"] == 2
    seen = load(OFFICER).json()
    assert seen["seeded"] and seen["records"]["works"] == [{"id": "work-1", "title": "기초 설정 (수정)"}] and len(seen["records"]["tasks"]) == 1
    assert seen["settings"] == {"planMode": "auto"} and load(MANAGER).json()["settings"] is None             # preferences are per account
    assert load({"X-Portal-User": "U-DORM"}).json()["records"]["works"] == []                                # another unit sees nothing
    assert put(OFFICER, changes={"cases": [{"id": "x"}]}).status_code == 422
    assert put(OFFICER, changes={"works": [{"id": "../x"}]}).status_code == 422
    assert client.post("/api/v1/buddy/workspace/reset", headers=OFFICER).json()["deleted"] == 2
    assert load(MANAGER).json()["seeded"] is False
