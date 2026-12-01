"""Payment vouchers: BUDDY writes the draft, a person checks, edits and submits it in the portal."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.buddy import voucher
from app.demo import generate
from app.main import app

TERM = "2026-1"
OFFICER, MANAGER = {"X-Portal-User": "U-OFFICER"}, {"X-Portal-User": "U-MANAGER"}


@pytest.fixture()
def client(tmp_path):
    path = generate.build(tmp_path / "demo.sqlite3")
    patch = pytest.MonkeyPatch()
    patch.setenv("BUDDY_DEMO_DB", str(path))
    with TestClient(app) as test_client:
        test_client.db_path = path
        yield test_client
    patch.undo()


def one(client, sql, *args):
    db = sqlite3.connect(client.db_path)
    try:
        return db.execute(sql, args).fetchone()[0]
    finally:
        db.close()


def drafts(client, ids=None):
    awards = client.get("/api/v1/buddy/vouchers/candidates", headers=OFFICER).json()["awards"]
    body = {"award_ids": ids or [award["id"] for award in awards]}
    return client.post("/api/v1/buddy/vouchers/draft", json=body, headers=OFFICER).json()["drafts"]


def send(client, draft, key="voucher-key-0001", user=OFFICER, **changes):
    body = {"kind": "RESOLUTION_DRAFT", "term": TERM, "scholarship_code": draft["scholarship_code"], "pay_type": draft["pay_type"],
            "title": draft["title"], "summary": draft["summary"], "note": "", "edoc_no": draft["basis"]["doc_no"] if draft["basis"] else None,
            "award_ids": draft["award_ids"], **changes}
    return client.post("/api/v1/link/inbox", json=body, headers={**user, "Idempotency-Key": key})


def bring_in(client, draft, **changes):
    item = send(client, draft, **changes).json()["item"]
    return client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER)


def form(client, resolution_id, user=OFFICER):
    return client.get(f"/api/v1/portal/resolutions/{resolution_id}", headers=user).json()


def edit_body(voucher_form, **changes):
    return {"title": voucher_form["title"], "summary": voucher_form["summary"], "note": voucher_form["note"],
            "edoc_no": voucher_form["edoc_no"] or None, "funds_received_on": voucher_form["funds_received_on"] or None,
            "award_ids": [payee["id"] for payee in voucher_form["payees"]], **changes}


# ------------------------------------------------------------------ the draft rule
def award(index, **changes):
    return {"id": index, "student_no": f"2026{index:04d}", "name": "가나다", "scholarship_code": "E104", "scholarship": "지역인재장학금",
            "origin": "EXTERNAL", "amount": 1_000_000, "pay_type": "TUITION_WAIVER", "ready": 1, **changes}


def test_drafts_split_by_scholarship_and_payment_type_and_never_drop_rows_silently():
    docs = [{"doc_no": "D-1", "title": "지역인재장학금 지급 품의", "hint": "지역인재장학금", "approved": 1},
            {"doc_no": "D-2", "title": "지역인재장학금 지급 품의(결재 중)", "hint": "지역인재장학금", "approved": 0}]
    rows = [award(1), award(2), award(3, pay_type="CASH"), award(4, pay_type="CASH", ready=0),
            award(5, scholarship_code="S201", scholarship="희망장학금", origin="INTERNAL")]
    made = voucher.draft(rows, docs, year=2026, semester=1)
    assert [(item["scholarship_code"], item["pay_type"], item["headcount"], item["total_amount"]) for item in made] == \
        [("E104", "CASH", 1, 1_000_000), ("E104", "TUITION_WAIVER", 2, 2_000_000), ("S201", "TUITION_WAIVER", 1, 1_000_000)]
    cash, waiver, hope = made
    assert cash["held"] == [{"student_no": "20260004", "name": "가나다", "amount": 1_000_000, "reason": "포털에 계좌 미등록"}]
    assert cash["award_ids"] == [3] and any("1명은 초안에서 뺐습니다" in check for check in cash["checks"])
    assert waiver["basis"] == {"doc_no": "D-1", "title": "지역인재장학금 지급 품의"} and waiver["account"] == "교외장학금"
    assert waiver["summary"] == "2026학년도 1학기 지역인재장학금 지급 (고지서감면 2명)" and waiver["checks"] == []
    assert hope["basis"] is None and hope["account"] == "교내장학금" and any("근거 공문" in check for check in hope["checks"])
    assert voucher.draft(list(reversed(rows)), docs, year=2026, semester=1) == made      # same input, same drafts
    many = voucher.draft([award(index) for index in range(1, 252)], docs, year=2026, semester=1)
    assert [item["headcount"] for item in many] == [200, 51] and many[1]["title"].endswith("2차")


def test_buddy_drafts_the_loan_repayment_voucher_from_portal_data(client):
    made = drafts(client)
    assert len(made) == 1
    draft = made[0]
    assert (draft["scholarship_code"], draft["pay_type"], draft["headcount"]) == ("E101", "LOAN_REPAY", 8)
    assert len(draft["held"]) == 3 and draft["held"][0]["reason"] == "대출 상환 가상계좌 미등록"
    assert draft["basis"]["title"].endswith("대출상환분 지급 품의")
    assert client.post("/api/v1/buddy/vouchers/draft", json={"award_ids": [1]}, headers={"X-Portal-User": "U-DORM"}).status_code == 403
    assert one(client, "SELECT COUNT(*) FROM portal_resolutions") == 24 and one(client, "SELECT COUNT(*) FROM link_inbox") == 0


# ------------------------------------------------------------------ inbox -> voucher in the portal
def test_a_draft_becomes_a_voucher_only_when_a_person_imports_it(client):
    draft = drafts(client)[0]
    assert send(client, draft, user=MANAGER).status_code == 403
    sent = send(client, draft)
    assert sent.status_code == 201 and sent.json()["item"]["kind"] == "RESOLUTION_DRAFT"
    assert send(client, draft).json()["created"] is False
    assert one(client, "SELECT COUNT(*) FROM portal_resolutions") == 24
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE resolution_id IS NOT NULL AND pay_type = 'LOAN_REPAY'") == 0
    item = sent.json()["item"]
    preview = client.get(f"/api/v1/portal/inbox/{item['id']}", headers=OFFICER).json()
    assert preview["kind"] == "RESOLUTION_DRAFT" and preview["problems"] == 0 and len(preview["rows"]) == 8
    assert client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=MANAGER).status_code == 403
    imported = client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER).json()
    assert imported["next_menu"] == "지출결의" and imported["open"] == "R2026-1-007"
    made = form(client, "R2026-1-007")
    assert made["status"] == "작성중" and made["editable"] and made["from_buddy"] and made["headcount"] == 8
    assert made["summary"] == draft["summary"] and made["basis"]["doc_no"] == draft["basis"]["doc_no"] and made["checks"] == []
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE resolution_id = 'R2026-1-007' AND status = 'REGISTERED'") == 8
    # The same rows cannot be drafted or sent twice.
    assert all(row["id"] not in draft["award_ids"] for row in client.get("/api/v1/buddy/vouchers/candidates", headers=OFFICER).json()["awards"])
    assert send(client, draft, key="voucher-key-0002").status_code == 409


def test_a_stale_or_foreign_draft_is_refused_as_a_whole(client):
    draft = drafts(client)[0]
    held = one(client, "SELECT a.id FROM portal_awards a JOIN portal_loans l ON l.student_no = a.student_no "
                       "WHERE a.pay_type = 'LOAN_REPAY' AND l.virtual_account_masked IS NULL")
    dorm = one(client, "SELECT id FROM portal_awards WHERE scholarship_code = 'S515'")
    assert send(client, draft, key="voucher-key-0003", award_ids=[*draft["award_ids"], dorm]).status_code == 409
    item = send(client, draft, key="voucher-key-0004", award_ids=[*draft["award_ids"], held]).json()["item"]
    assert client.get(f"/api/v1/portal/inbox/{item['id']}", headers=OFFICER).json()["problems"] == 1
    refused = client.post(f"/api/v1/portal/inbox/{item['id']}/import", headers=OFFICER)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "DRAFT_OUT_OF_DATE"
    assert one(client, "SELECT COUNT(*) FROM portal_resolutions") == 24
    assert one(client, "SELECT status FROM link_inbox WHERE id = ?", item["id"]) == "PENDING"


def test_the_officer_edits_saves_and_submits_in_the_portal(client):
    draft = drafts(client)[0]
    resolution = bring_in(client, draft, edoc_no=None).json()["open"]
    made = form(client, resolution)
    assert made["checks"] == ["근거 공문이 첨부되지 않았습니다"] and len(made["basis_options"]) == 3
    blocked = client.post(f"/api/v1/portal/resolutions/{resolution}/submit", headers=OFFICER)
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "NOT_READY_TO_SUBMIT"

    waiting = next(option["value"] for option in made["basis_options"] if "결재중" in option["label"])
    ready = draft["basis"]["doc_no"]
    save = lambda **changes: client.post(f"/api/v1/portal/resolutions/{resolution}/save", json=edit_body(form(client, resolution), **changes), headers=OFFICER)
    assert save(edoc_no=waiting).status_code == 200
    assert "결재 중" in form(client, resolution)["checks"][0]
    assert save(edoc_no="학생지원팀-2026-0001").status_code == 422                 # already used by another voucher
    assert save(funds_received_on="3월 2일").status_code == 422
    keep = [payee["id"] for payee in made["payees"]][:6]
    saved = save(edoc_no=ready, summary="2026학년도 1학기 국가장학금 I유형 대출상환 처리 (6명)", note="한국장학재단 상환분",
                 funds_received_on="2026-03-09", award_ids=keep)
    assert saved.status_code == 200
    edited = form(client, resolution)
    assert (edited["headcount"], edited["note"], edited["deadline"], edited["checks"]) == (6, "한국장학재단 상환분", "2026-03-30", [])
    assert edited["amount"] == sum(payee["amount"] for payee in edited["payees"])
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE pay_type = 'LOAN_REPAY' AND resolution_id IS NULL AND status = 'REGISTERED'") == 5
    assert save(award_ids=[999_999]).status_code == 422

    assert client.post(f"/api/v1/portal/resolutions/{resolution}/save", json=edit_body(edited), headers=MANAGER).status_code == 403
    assert client.post(f"/api/v1/portal/resolutions/{resolution}/submit", headers=MANAGER).status_code == 403
    assert client.post(f"/api/v1/portal/resolutions/{resolution}/submit", headers={"X-Portal-User": "U-FIN"}).status_code == 403
    submitted = client.post(f"/api/v1/portal/resolutions/{resolution}/submit", headers=OFFICER)
    assert submitted.status_code == 200
    done = form(client, resolution)
    assert done["status"] == "결재중" and not done["editable"] and done["approvals"][0]["state"] == "결재"
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE resolution_id = ? AND status = 'RESOLVED'", resolution) == 6
    assert form(client, resolution, {"X-Portal-User": "U-FIN"})["status"] == "결재중"   # the finance team sees it on its own screen
    assert save().status_code == 409 and client.post(f"/api/v1/portal/resolutions/{resolution}/submit", headers=OFFICER).status_code == 409
    assert client.post(f"/api/v1/portal/resolutions/{resolution}/cancel", headers=OFFICER).status_code == 409
    assert one(client, "SELECT COUNT(*) FROM portal_resolutions r WHERE r.total_amount <> "
                       "(SELECT SUM(amount) FROM portal_awards a WHERE a.resolution_id = r.id)") == 0


def test_a_voucher_with_unpayable_rows_cannot_go_up_and_can_be_cancelled(client):
    draft = drafts(client)[0]
    resolution = bring_in(client, draft).json()["open"]
    db = sqlite3.connect(client.db_path)
    db.execute("UPDATE portal_loans SET virtual_account_masked = NULL WHERE student_no = (SELECT student_no FROM portal_awards WHERE id = ?)",
               (draft["award_ids"][0],))
    db.commit()
    db.close()
    blocked = client.post(f"/api/v1/portal/resolutions/{resolution}/submit", headers=OFFICER)
    assert blocked.status_code == 409 and "가상계좌 미등록 1명" in blocked.json()["error"]["message"]
    assert client.post(f"/api/v1/portal/resolutions/{resolution}/cancel", headers=OFFICER).status_code == 200
    assert one(client, "SELECT COUNT(*) FROM portal_resolutions") == 24
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE pay_type = 'LOAN_REPAY' AND status = 'REGISTERED' AND resolution_id IS NULL") == 11
    # The generated voucher that waits for its proposal is editable but not removable here.
    planted = one(client, "SELECT ref FROM demo_plants WHERE key = 'resolution.deadline'")
    assert form(client, planted)["editable"] and not form(client, planted)["cancellable"]
    assert client.post(f"/api/v1/portal/resolutions/{planted}/cancel", headers=OFFICER).status_code == 409
    assert client.post(f"/api/v1/portal/resolutions/{planted}/submit", headers=OFFICER).status_code == 409


# ------------------------------------------------------------------ choosing rows on the portal
def test_rows_are_registered_and_sent_to_buddy_all_at_once_or_by_selection(client):
    menu = one(client, "SELECT id FROM portal_menus WHERE label = '일괄 등록'")
    act = lambda action, user=OFFICER, **values: client.post(f"/api/v1/portal/screens/{menu}/actions/{action}", json={"values": values}, headers=user)
    screen = lambda **params: client.get(f"/api/v1/portal/screens/{menu}", params=params, headers=OFFICER).json()
    db = sqlite3.connect(client.db_path)
    db.execute("UPDATE portal_awards SET status = 'CREATED' WHERE scholarship_code = 'E101' AND pay_type = 'LOAN_REPAY'")
    db.commit()
    db.close()
    waiting = screen(term=TERM, code="E101", status="CREATED")
    assert waiting["selectable"] and waiting["total"] == 11 and waiting["actions"][0]["key"] == "register"
    two = ",".join(str(row["_id"]) for row in waiting["rows"][:2])
    assert act("register", term=TERM, code="E101", _selected=two).json()["registered"] == 2          # part
    assert act("register", term=TERM, code="E101", _selected="x").status_code == 422
    assert act("register", term=TERM, code="E101").json()["registered"] == 9                          # the rest, all at once
    listed = screen(term=TERM, code="E101", status="REGISTERED")
    assert [entry["key"] for entry in listed["actions"]] == ["send"]
    loans = [row["_id"] for row in listed["rows"] if not row["resolution"]]
    assert act("send", MANAGER, term=TERM, code="E101").status_code == 403
    sent = act("send", term=TERM, code="E101", _selected=",".join(map(str, loans[:4])))
    assert sent.status_code == 200 and sent.json()["link"]["href"] == "/#/voucher"
    inbox_menu = one(client, "SELECT id FROM portal_menus WHERE label = 'BUDDY 연계함'")
    outgoing = client.get(f"/api/v1/portal/screens/{inbox_menu}", headers=OFFICER).json()["subs"][0]["rows"]
    assert len(outgoing) == 1 and outgoing[0]["row_count"] == 4 and outgoing[0]["status"] == "BUDDY에서 대기"
    assert one(client, "SELECT COUNT(*) FROM portal_awards WHERE status = 'REGISTERED' AND pay_type = 'LOAN_REPAY' AND resolution_id IS NULL") == 11

    candidates = client.get("/api/v1/buddy/vouchers/candidates", headers=OFFICER).json()
    assert len(candidates["selections"]) == 1 and candidates["selections"][0]["row_count"] == 4 and candidates["picked"] == []
    taken = client.get("/api/v1/buddy/vouchers/candidates", params={"selection": candidates["selections"][0]["id"]}, headers=OFFICER).json()
    assert sorted(taken["picked"]) == sorted(loans[:4]) and taken["selections"] == []
    assert sum(item["headcount"] + len(item["held"]) for item in drafts(client, taken["picked"])) == 4
