"""Step 5: BUDDY puts a roster in the inbox; people import, save and register it inside the portal."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.demo import generate
from app.main import app

TERM, CODE = "2026-1", "E104"


@pytest.fixture()
def client(tmp_path):
    path = generate.build(tmp_path / "demo.sqlite3")
    patch = pytest.MonkeyPatch()
    patch.setenv("BUDDY_DEMO_DB", str(path))
    with TestClient(app) as test_client:
        test_client.db_path = path
        yield test_client
    patch.undo()


def as_user(user):
    return {"X-Portal-User": user}


def one(client, sql, *args):
    db = sqlite3.connect(client.db_path)
    try:
        return db.execute(sql, args).fetchone()[0]
    finally:
        db.close()


def roster(client):
    """The roster BUDDY would send: funded students plus the first of the tied ones."""
    result = client.post("/api/v1/buddy/regional/run", json={"source": "link"}, headers=as_user("U-OFFICER")).json()
    tie = [row for row in result["rows"] if row["status"] == "TIE"][:result["summary"]["tie_slots"]]
    return [{"student_no": row["student_no"], "amount": row["amount"], "pay_type": "TUITION_WAIVER"}
            for row in result["rows"] if row["status"] == "FUNDED"] + \
           [{"student_no": row["student_no"], "amount": row["amount"], "pay_type": "TUITION_WAIVER"} for row in tie]


def send(client, rows, user="U-OFFICER", key="demo-key-0001", code=CODE):
    return client.post("/api/v1/link/inbox", json={"kind": "AWARD_ROSTER", "term": TERM, "scholarship_code": code, "rows": rows},
                       headers={**as_user(user), "Idempotency-Key": key})


def menu(client, label):
    return one(client, "SELECT id FROM portal_menus WHERE label = ?", label)


def act(client, label, action, user="U-OFFICER", **values):
    return client.post(f"/api/v1/portal/screens/{menu(client, label)}/actions/{action}", json={"values": values}, headers=as_user(user))


def screen(client, label, user="U-OFFICER", **params):
    return client.get(f"/api/v1/portal/screens/{menu(client, label)}", params=params, headers=as_user(user)).json()


def test_sending_a_roster_changes_nothing_on_the_ledger(client):
    rows = roster(client)
    assert len(rows) == 46
    before = one(client, "SELECT COUNT(*) FROM portal_awards")
    sent = send(client, rows)
    assert sent.status_code == 201 and sent.json()["created"] is True
    item = sent.json()["item"]
    assert item["status"] == "PENDING" and item["row_count"] == 46 and item["total_amount"] == sum(row["amount"] for row in rows)
    assert one(client, "SELECT COUNT(*) FROM portal_awards") == before
    assert one(client, "SELECT COUNT(*) FROM portal_award_drafts") == 0
    assert one(client, "SELECT COUNT(*) FROM link_sync_log WHERE interface = 'W1' AND row_count = 46") == 1


def test_the_same_key_never_makes_a_second_draft(client):
    rows = roster(client)
    first = send(client, rows).json()["item"]
    again = send(client, rows)
    assert again.status_code == 200 and again.json() == {"item": first, "created": False}
    assert one(client, "SELECT COUNT(*) FROM link_inbox") == 1
    assert send(client, rows, user="U-NATIONAL").status_code == 409
    assert send(client, rows, key="demo-key-0002").status_code == 201


def test_who_may_send_and_what_is_refused(client):
    rows = roster(client)
    assert send(client, rows, user="U-MANAGER").status_code == 403          # reads, but does not send
    for user in ("U-DORM", "U-FIN", "U-IT", "U-STUDENT"):
        assert send(client, rows, user=user).status_code == 403
    assert client.post("/api/v1/link/inbox", json={"kind": "AWARD_ROSTER", "term": TERM, "scholarship_code": CODE, "rows": rows},
                       headers=as_user("U-OFFICER")).status_code == 422       # no key
    assert send(client, rows + rows[:1], key="demo-key-0003").status_code == 422
    assert send(client, rows, key="demo-key-0004", code="Z999").status_code == 422
    assert send(client, [{**rows[0], "amount": 0}], key="demo-key-0005").status_code == 422
    assert one(client, "SELECT COUNT(*) FROM link_inbox") == 0


def test_import_save_register_is_done_by_a_person_in_the_portal(client):
    rows = roster(client)
    item = send(client, rows).json()["item"]
    before = one(client, "SELECT COUNT(*) FROM portal_awards")
    listed = screen(client, "BUDDY 연계함")
    assert listed["total"] == 1 and listed["rows"][0]["status"] == "대기" and listed["subs"][1]["rows"] and listed["guide"]
    detail = client.get(f"/api/v1/portal/inbox/{item['id']}", headers=as_user("U-OFFICER")).json()
    assert detail["problems"] == 0 and len(detail["rows"]) == 46 and detail["rows"][0]["name"]

    # The manager can look but not act; other units cannot even open the menu.
    assert client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=as_user("U-MANAGER")).status_code == 403
    assert client.get(f"/api/v1/portal/inbox/{item['id']}", headers=as_user("U-DORM")).status_code == 403

    imported = client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=as_user("U-OFFICER"))
    assert imported.status_code == 200 and imported.json()["next_menu"] == "장학생 생성"
    assert one(client, "SELECT status FROM link_inbox WHERE id = ?", item["id"]) == "IMPORTED"
    assert one(client, "SELECT COUNT(*) FROM portal_awards") == before        # still not on the ledger
    assert client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=as_user("U-OFFICER")).status_code == 409

    drafts = screen(client, "장학생 생성", term=TERM, code=CODE)
    assert drafts["total"] == 46 and {row["problem"] for row in drafts["rows"]} == {"정상"}
    assert [entry["key"] for entry in drafts["actions"]] == ["save", "clear_rejected", "clear"]
    assert screen(client, "장학생 생성", user="U-MANAGER", term=TERM, code=CODE)["actions"] == []
    assert act(client, "장학생 생성", "save", user="U-MANAGER", term=TERM, code=CODE).status_code == 403
    assert act(client, "장학생 생성", "save", term=TERM).status_code == 422   # a scholarship must be chosen

    saved = act(client, "장학생 생성", "save", term=TERM, code=CODE)
    assert saved.status_code == 200 and saved.json()["saved"] == 46 and saved.json()["rejected"] == 0
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE scholarship_code = ? AND status = 'CREATED'", CODE) == 46
    assert one(client, "SELECT COUNT(*) FROM portal_award_drafts") == 0
    budget = one(client, "SELECT amount FROM portal_budgets WHERE scholarship_code = ?", CODE)
    assert one(client, "SELECT SUM(amount) FROM portal_awards WHERE scholarship_code = ?", CODE) <= budget

    waiting = screen(client, "일괄 등록", term=TERM, code=CODE)
    assert waiting["total"] == 46 and waiting["actions"][0]["key"] == "register"
    assert act(client, "일괄 등록", "register", user="U-MANAGER", term=TERM, code=CODE).status_code == 403
    registered = act(client, "일괄 등록", "register", term=TERM, code=CODE)
    assert registered.status_code == 200 and registered.json()["registered"] == 46
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE scholarship_code = ? AND status = 'REGISTERED'", CODE) == 46
    assert act(client, "일괄 등록", "register", term=TERM, code=CODE).status_code == 409
    # BUDDY sees where its draft stands.
    mine = client.get("/api/v1/link/inbox", headers=as_user("U-OFFICER")).json()["items"]
    assert mine[0]["status"] == "IMPORTED"


def test_the_ledger_refuses_duplicates_and_keeps_the_reason(client):
    rows = roster(client)
    first = send(client, rows).json()["item"]
    client.post(f"/api/v1/portal/inbox/{first['id']}/import", headers=as_user("U-OFFICER"))
    assert act(client, "장학생 생성", "save", term=TERM, code=CODE).status_code == 200

    second = send(client, rows[:3], key="demo-key-0002").json()["item"]
    preview = client.get(f"/api/v1/portal/inbox/{second['id']}", headers=as_user("U-OFFICER")).json()
    assert preview["problems"] == 3 and {row["problem"] for row in preview["rows"]} == {"이미 등재된 장학금"}
    client.post(f"/api/v1/portal/inbox/{second['id']}/import", headers=as_user("U-OFFICER"))
    refused = act(client, "장학생 생성", "save", term=TERM, code=CODE)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "NOTHING_TO_SAVE"
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE scholarship_code = ?", CODE) == 46
    assert {row["problem"] for row in screen(client, "장학생 생성", term=TERM, code=CODE)["rows"]} == {"이미 등재된 장학금"}
    assert act(client, "장학생 생성", "clear_rejected", term=TERM, code=CODE).status_code == 200
    assert one(client, "SELECT COUNT(*) FROM portal_award_drafts") == 0


def test_saving_over_the_budget_is_blocked_as_a_whole(client):
    rows = roster(client)
    extra = [row["student_no"] for row in client.post("/api/v1/buddy/regional/run", json={"source": "link"},
                                                      headers=as_user("U-OFFICER")).json()["rows"] if row["status"] == "WAITLIST"][:1]
    over = rows + [{"student_no": extra[0], "amount": rows[0]["amount"], "pay_type": "TUITION_WAIVER"}]
    # Both tied students plus the first on the waiting list cannot fit.
    tied = [row["student_no"] for row in client.post("/api/v1/buddy/regional/run", json={"source": "link"},
                                                     headers=as_user("U-OFFICER")).json()["rows"] if row["status"] == "TIE"]
    other = next(number for number in tied if number not in {row["student_no"] for row in rows})
    over.append({"student_no": other, "amount": rows[-1]["amount"], "pay_type": "TUITION_WAIVER"})
    item = send(client, over).json()["item"]
    client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=as_user("U-OFFICER"))
    blocked = act(client, "장학생 생성", "save", term=TERM, code=CODE)
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "BUDGET_EXCEEDED"
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE scholarship_code = ?", CODE) == 0
    assert one(client, "SELECT COUNT(*) FROM portal_award_drafts") == 48


def test_a_draft_can_be_sent_back_with_a_reason(client):
    item = send(client, roster(client)).json()["item"]
    assert client.post(f"/api/v1/portal/inbox/{item['id']}/return", json={"reason": ""}, headers=as_user("U-OFFICER")).status_code == 422
    returned = client.post(f"/api/v1/portal/inbox/{item['id']}/return", json={"reason": "동률 학생 다시 확인"}, headers=as_user("U-OFFICER"))
    assert returned.status_code == 200
    assert one(client, "SELECT status || ':' || note FROM link_inbox WHERE id = ?", item["id"]) == "RETURNED:동률 학생 다시 확인"
    assert client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=as_user("U-OFFICER")).status_code == 409
    assert one(client, "SELECT COUNT(*) FROM portal_award_drafts") == 0


def test_the_computing_centre_adds_staff_accounts_that_work_at_once(client):
    form = screen(client, "계정·권한 관리", user="U-IT")["form"]
    assert form["action"] == "create" and [field["key"] for field in form["fields"]] == ["name", "unit", "role"]
    made = act(client, "계정·권한 관리", "create", user="U-IT", name="강다온", unit="SCH", role="SCHOLARSHIP_OFFICER")
    assert made.status_code == 200
    account = made.json()["account"]
    listed = {entry["id"]: entry for entry in client.get("/api/v1/portal/accounts").json()["accounts"]}
    assert listed[account]["staff"] is True and listed[account]["unit"] == "학생지원팀" and listed["U-STUDENT"]["staff"] is False
    me = client.get("/api/v1/portal/me", headers=as_user(account)).json()
    assert me["user"]["name"] == "강다온" and any(item["label"] == "BUDDY 연계함" for group in me["menus"] for item in group["items"])
    assert client.get("/api/v1/link/status", headers=as_user(account)).status_code == 200   # BUDDY's link reads follow at once

    assert act(client, "계정·권한 관리", "create", user="U-IT", name="강다온", unit="DORM", role="SCHOLARSHIP_OFFICER").status_code == 422
    assert act(client, "계정·권한 관리", "create", user="U-IT", name="x", unit="SCH", role="TEAM_MANAGER").status_code == 422
    assert act(client, "계정·권한 관리", "create", user="U-IT", name="학생", unit="SCH", role="STUDENT").status_code == 422
    assert act(client, "계정·권한 관리", "create", user="U-OFFICER", name="강다온", unit="SCH", role="TEAM_MANAGER").status_code == 403
    assert act(client, "장학생 생성", "nope").status_code == 404
