"""What a person saves inside the mock portal.

These are the steps that stay with people: bringing a BUDDY draft in or sending
it back, saving nominees to the ledger, bulk registration, and adding staff
accounts. Each one is started by a button on a portal screen and checked here
against the caller's role. BUDDY never calls this module.
"""
from __future__ import annotations

import json
import sqlite3
from collections.abc import Callable
from datetime import UTC, date, datetime

from app.core.errors import ApiError

OFFICERS = {"SCHOLARSHIP_OFFICER", "NATIONAL_AID_OFFICER"}
PAY_TYPES = {"CASH": "개인계좌지급", "TUITION_WAIVER": "고지서감면", "LOAN_REPAY": "대출상환"}
STUDENT_STATUS = {"LEAVE": "휴학", "WITHDRAWN": "자퇴"}
# Which roles an account in a unit may be given.
UNIT_ROLES = {"SCHOLARSHIP": ["SCHOLARSHIP_OFFICER", "NATIONAL_AID_OFFICER", "TEAM_MANAGER"], "PARTNER": ["UNIT_STAFF"]}
SUPPORT_ROLES = {"FIN": ["FINANCE"], "IT": ["IT_ADMIN"]}


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def emit(db: sqlite3.Connection, kind: str, ref: str, detail: str) -> None:
    """Leaves a note in the change feed BUDDY reads (E1-E4). The caller commits."""
    db.execute("INSERT INTO link_events (kind, ref, detail, occurred_at) VALUES (?, ?, ?, ?)", (kind, ref, detail, now()))


def officer(user: sqlite3.Row) -> None:
    if user["role"] not in OFFICERS:
        raise ApiError(403, "OFFICER_ONLY", "장학 담당자만 할 수 있는 작업입니다.")


# ------------------------------------------------------------------ checks shared by preview and save
def check_rows(db: sqlite3.Connection, term: str, code: str, rows: list[dict]) -> list[dict]:
    """Adds name, department and the ledger's verdict to each row. ``problem`` is empty when the row can be saved."""
    scholarship = db.execute("SELECT tuition_bound FROM portal_scholarship_codes WHERE code = ?", (code,)).fetchone()
    seen: set[str] = set()
    checked = []
    for row in rows:
        student = db.execute(
            "SELECT s.name, s.status, d.name AS dept, d.tuition FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id "
            "WHERE s.student_no = ?", (row["student_no"],)).fetchone()
        problem = ""
        if student is None:
            problem = "학번 없음"
        elif student["status"] != "ENROLLED":
            problem = f"{STUDENT_STATUS[student['status']]} 학생"
        elif row["student_no"] in seen:
            problem = "명단 안에서 중복"
        elif row["amount"] <= 0:
            problem = "금액 오류"
        elif db.execute("SELECT 1 FROM portal_awards WHERE term_id = ? AND student_no = ? AND scholarship_code = ?",
                        (term, row["student_no"], code)).fetchone():
            problem = "이미 등재된 장학금"
        elif scholarship and scholarship["tuition_bound"]:
            bound = db.execute(
                "SELECT COALESCE(SUM(a.amount), 0) FROM portal_awards a JOIN portal_scholarship_codes c ON c.code = a.scholarship_code "
                "WHERE c.tuition_bound = 1 AND a.term_id = ? AND a.student_no = ?", (term, row["student_no"])).fetchone()[0]
            if bound + row["amount"] > student["tuition"]:
                problem = f"등록금 범위 초과 ({bound + row['amount'] - student['tuition']:,}원)"
        seen.add(row["student_no"])
        checked.append({**row, "name": student["name"] if student else "", "dept": student["dept"] if student else "", "problem": problem})
    return checked


def budget_line(db: sqlite3.Connection, term: str, unit_id: str, code: str) -> dict | None:
    """The budget the rows count against: the unit's line for this scholarship, or a partner unit's single line."""
    row = db.execute("""
        SELECT b.amount,
               (SELECT COALESCE(SUM(a.amount), 0) FROM portal_awards a JOIN portal_terms t ON t.id = a.term_id
                WHERE t.year = b.fiscal_year AND a.source_unit_id = b.unit_id
                  AND (u.kind = 'PARTNER' OR b.scholarship_code IS NULL OR a.scholarship_code = b.scholarship_code)) AS used
        FROM portal_budgets b JOIN portal_terms t ON t.year = b.fiscal_year JOIN portal_units u ON u.id = b.unit_id
        WHERE t.id = ? AND b.unit_id = ? AND (b.scholarship_code = ? OR b.scholarship_code IS NULL OR u.kind = 'PARTNER')
        ORDER BY b.scholarship_code IS NULL LIMIT 1""", (term, unit_id, code)).fetchone()
    return {"amount": row["amount"], "used": row["used"], "remaining": row["amount"] - row["used"]} if row else None


# ------------------------------------------------------------------ BUDDY 연계함
def inbox_item(db: sqlite3.Connection, item_id: int) -> dict:
    item = db.execute(
        "SELECT i.*, u.name AS sender, c.name AS unit FROM link_inbox i JOIN portal_users u ON u.id = i.created_by "
        "LEFT JOIN portal_units c ON c.id = u.unit_id WHERE i.id = ?", (item_id,)).fetchone()
    if item is None:
        raise ApiError(404, "INBOX_ITEM_NOT_FOUND", "연계함 항목을 찾을 수 없습니다.")
    payload = json.loads(item["payload"])
    if item["kind"] == "SETTINGS_DRAFT":
        columns, rows = settings_preview(db, payload)
        return {"id": item["id"], "title": item["title"], "file_name": item["file_name"], "status": item["status"], "sender": item["sender"],
                "unit": item["unit"] or "", "created_at": item["created_at"], "note": item["note"], "term": payload["term"],
                "scholarship": SECTION_MENUS[payload["section"]], "scholarship_code": "", "row_count": item["row_count"], "total_amount": 0,
                "problems": sum(1 for row in rows if row["problem"]) if item["status"] == "PENDING" else 0, "kind": item["kind"],
                "summary": "", "edoc_no": payload.get("doc_no") or "", "columns": columns,
                "rows": [{**row, "problem": row["problem"] if item["status"] == "PENDING" else ""} for row in rows]}
    scholarship = db.execute("SELECT name FROM portal_scholarship_codes WHERE code = ?", (payload["scholarship_code"],)).fetchone()
    if item["kind"] == "RESOLUTION_DRAFT":
        rows = voucher_rows(db, payload, user_unit=payload["source_unit_id"])
    else:
        rows = check_rows(db, payload["term"], payload["scholarship_code"], payload["rows"]) if item["kind"] == "AWARD_ROSTER" else []
    for row in rows:
        row["pay_type"] = PAY_TYPES[row["pay_type"]]
        # Once it is on the ledger, "already listed" is the expected state, not a warning.
        row["problem"] = row["problem"] if item["status"] == "PENDING" else ""
    return {"id": item["id"], "title": item["title"], "file_name": item["file_name"], "status": item["status"], "sender": item["sender"],
            "unit": item["unit"] or "", "created_at": item["created_at"], "note": item["note"], "term": payload["term"],
            "scholarship": scholarship["name"] if scholarship else payload["scholarship_code"], "scholarship_code": payload["scholarship_code"],
            "row_count": item["row_count"], "total_amount": item["total_amount"], "problems": sum(1 for row in rows if row["problem"]),
            "kind": item["kind"], "summary": payload.get("summary", ""), "edoc_no": payload.get("edoc_no") or "", "rows": rows}


def pending(db: sqlite3.Connection, item_id: int) -> sqlite3.Row:
    item = db.execute("SELECT * FROM link_inbox WHERE id = ?", (item_id,)).fetchone()
    if item is None:
        raise ApiError(404, "INBOX_ITEM_NOT_FOUND", "연계함 항목을 찾을 수 없습니다.")
    if item["status"] != "PENDING":
        raise ApiError(409, "ALREADY_HANDLED", "이미 처리한 항목입니다.")
    return item


def import_item(db: sqlite3.Connection, user: sqlite3.Row, item_id: int) -> dict:
    """[가져오기]: the draft's rows move to the "장학생 생성" screen. The ledger is still untouched."""
    officer(user)
    item = pending(db, item_id)
    payload, at = json.loads(item["payload"]), now()
    if item["kind"] == "RESOLUTION_DRAFT":
        resolution_id = create_resolution(db, user, payload)
        db.execute("UPDATE link_inbox SET status = 'IMPORTED', handled_by = ?, handled_at = ? WHERE id = ?", (user["id"], at, item_id))
        db.commit()
        return {"message": f"지출결의서 {resolution_id}를 '작성중'으로 만들었습니다. 내용을 확인·수정한 뒤 [상신]해야 결재와 재무팀으로 넘어갑니다.",
                "next_menu": "지출결의", "values": {"term": payload["term"], "status": "DRAFT"}, "open": resolution_id}
    if item["kind"] == "SETTINGS_DRAFT":
        # The newest draft of a section replaces rows of an earlier one that nobody saved.
        db.execute("DELETE FROM portal_setting_drafts WHERE section = ? AND term_id = ?", (payload["section"], payload["term"]))
        db.executemany("INSERT INTO portal_setting_drafts (inbox_id, section, term_id, payload, imported_by, imported_at) VALUES (?, ?, ?, ?, ?, ?)",
                       [(item_id, payload["section"], payload["term"], json.dumps(row, ensure_ascii=False), user["id"], at) for row in payload["rows"]])
        db.execute("UPDATE link_inbox SET status = 'IMPORTED', handled_by = ?, handled_at = ? WHERE id = ?", (user["id"], at, item_id))
        db.commit()
        menu = SECTION_MENUS[payload["section"]]
        return {"message": f"{item['row_count']:,}줄을 {menu} 화면으로 가져왔습니다. 확인한 뒤 그 화면에서 저장해야 반영됩니다.",
                "next_menu": menu, "values": {"term": payload["term"]}}
    if item["kind"] != "AWARD_ROSTER":
        raise ApiError(409, "KIND_NOT_SUPPORTED", "이 종류는 아직 가져올 수 없습니다.")
    db.executemany(
        "INSERT INTO portal_award_drafts (inbox_id, term_id, student_no, scholarship_code, amount, pay_type, source_unit_id, imported_by, imported_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [(item_id, payload["term"], row["student_no"], payload["scholarship_code"], row["amount"], row["pay_type"],
          payload["source_unit_id"], user["id"], at) for row in payload["rows"]])
    db.execute("UPDATE link_inbox SET status = 'IMPORTED', handled_by = ?, handled_at = ? WHERE id = ?", (user["id"], at, item_id))
    db.commit()
    # A roster another unit sent in goes to the listing screen for other units' students.
    menu = "장학생 생성" if payload["source_unit_id"] == user["unit_id"] else "기타 장학생 등재"
    return {"message": f"{item['row_count']:,}건을 {menu} 화면으로 가져왔습니다. 확인한 뒤 [저장]을 눌러야 원장에 반영됩니다.",
            "next_menu": menu, "values": {"term": payload["term"], "code": payload["scholarship_code"]}}


def return_item(db: sqlite3.Connection, user: sqlite3.Row, item_id: int, reason: str) -> dict:
    officer(user)
    pending(db, item_id)
    db.execute("UPDATE link_inbox SET status = 'RETURNED', handled_by = ?, handled_at = ?, note = ? WHERE id = ?",
               (user["id"], now(), reason.strip()[:200], item_id))
    db.commit()
    return {"message": "돌려보냈습니다. 원장은 바뀌지 않았습니다."}


# ------------------------------------------------------------------ 장학생 생성 · 일괄 등록
def drafts(db: sqlite3.Connection, term: str, code: str, *, unit_id: str, partner: bool) -> list[dict]:
    """Rows waiting to be saved: the office's own (장학생 생성) or the ones other units sent in (기타 장학생 등재)."""
    where, args = ["d.term_id = ?", f"d.source_unit_id {'<>' if partner else '='} ?"], [term, unit_id]
    if code:
        where.append("d.scholarship_code = ?")
        args.append(code)
    rows = [dict(row) for row in db.execute(
        "SELECT d.id, d.student_no, d.scholarship_code, c.name AS scholarship, d.amount, d.pay_type, d.source_unit_id, u.name AS unit "
        "FROM portal_award_drafts d JOIN portal_units u ON u.id = d.source_unit_id "
        f"JOIN portal_scholarship_codes c ON c.code = d.scholarship_code WHERE {' AND '.join(where)} ORDER BY d.scholarship_code, d.id", args)]
    checked: list[dict] = []
    for scholarship_code in dict.fromkeys(row["scholarship_code"] for row in rows):
        checked += check_rows(db, term, scholarship_code, [row for row in rows if row["scholarship_code"] == scholarship_code])
    return checked


def selected(db: sqlite3.Connection, values: dict[str, str]) -> tuple[str, str]:
    term, code = values.get("term", ""), values.get("code", "")
    if db.execute("SELECT 1 FROM portal_terms WHERE id = ?", (term,)).fetchone() is None \
            or db.execute("SELECT 1 FROM portal_scholarship_codes WHERE code = ?", (code,)).fetchone() is None:
        raise ApiError(422, "CONDITION_REQUIRED", "학년도/학기와 장학금을 고른 뒤 실행해 주세요.")
    return term, code


def save_drafts(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str], *, partner: bool = False) -> dict:
    """[저장]: rows that pass go on the ledger. The office's own nominees start as 생성 and are registered next;
    another unit's roster is listed as 일괄등록 at once, which is what lets that unit draw up its own voucher.
    Rejected rows stay on the screen with their reason."""
    officer(user)
    term, code = selected(db, values)
    rows = drafts(db, term, code, unit_id=user["unit_id"], partner=partner)
    good = [row for row in rows if not row["problem"]]
    if not good:
        raise ApiError(409, "NOTHING_TO_SAVE", "저장할 수 있는 행이 없습니다.")
    for unit in dict.fromkeys(row["source_unit_id"] for row in good):
        line = budget_line(db, term, unit, code)
        amount = sum(row["amount"] for row in good if row["source_unit_id"] == unit)
        if line and amount > line["remaining"]:
            raise ApiError(409, "BUDGET_EXCEEDED", f"예산 잔액을 {amount - line['remaining']:,}원 넘어 저장할 수 없습니다. "
                           f"(잔액 {line['remaining']:,}원, 저장하려는 금액 {amount:,}원)")
    db.executemany(
        "INSERT INTO portal_awards (term_id, student_no, scholarship_code, amount, pay_type, status, source_unit_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [(term, row["student_no"], code, row["amount"], row["pay_type"], "REGISTERED" if partner else "CREATED", row["source_unit_id"]) for row in good])
    db.executemany("DELETE FROM portal_award_drafts WHERE id = ?", [(row["id"],) for row in good])
    db.commit()
    rejected = len(rows) - len(good)
    done = "등재했습니다. 해당 부서가 지출결의를 할 수 있습니다." if partner else "장학생으로 생성했습니다."
    return {"message": f"{len(good):,}건 {sum(row['amount'] for row in good):,}원을 {done}"
                       + (f" 거부된 {rejected:,}건은 사유와 함께 남아 있습니다." if rejected else "" if partner else " 일괄 등록 화면에서 등록해 주세요."),
            "saved": len(good), "rejected": rejected, "next_menu": None if rejected or partner else "일괄 등록",
            "values": {"term": term, "code": code}}


def clear_drafts(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str], *, only_rejected: bool, partner: bool = False) -> dict:
    officer(user)
    term, code = selected(db, values)
    ids = [(row["id"],) for row in drafts(db, term, code, unit_id=user["unit_id"], partner=partner) if row["problem"] or not only_rejected]
    db.executemany("DELETE FROM portal_award_drafts WHERE id = ?", ids)
    db.commit()
    return {"message": f"{len(ids):,}행을 지웠습니다. 원장은 바뀌지 않았습니다."}


def picked(values: dict[str, str]) -> list[int]:
    """Row ids ticked on the grid. Empty means "all rows of the query"."""
    try:
        return [int(part) for part in values.get("_selected", "").split(",") if part][:5000]
    except ValueError as exc:
        raise ApiError(422, "INVALID_SELECTION", "선택한 행을 확인해 주세요.") from exc


def register(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str]) -> dict:
    """[일괄 등록]: 생성 → 일괄등록, which is what makes the rows eligible for a payment resolution.
    With rows ticked only those are registered; with none, every row of the chosen scholarship."""
    officer(user)
    term, code = selected(db, values)
    ids = picked(values)
    only = f" AND id IN ({', '.join('?' * len(ids))})" if ids else ""
    count = db.execute("UPDATE portal_awards SET status = 'REGISTERED' WHERE term_id = ? AND scholarship_code = ? AND status = 'CREATED'" + only,
                       (term, code, *ids)).rowcount
    if not count:
        raise ApiError(409, "NOTHING_TO_REGISTER", "생성 상태의 장학생이 없습니다.")
    db.commit()
    return {"message": f"{count:,}건을 일괄 등록했습니다. 이제 지출결의 대상으로 올릴 수 있습니다.", "registered": count,
            "values": {"term": term, "code": code, "status": "REGISTERED"}, "next_menu": "일괄 등록"}


def send_to_buddy(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str]) -> dict:
    """[BUDDY로 보내기]: hands registered rows (the ticked ones, or all of the query) to BUDDY to prepare the voucher."""
    officer(user)
    term, code = selected(db, values)
    ids = picked(values)
    only = f" AND a.id IN ({', '.join('?' * len(ids))})" if ids else ""
    rows = db.execute(
        "SELECT a.id, a.amount, c.name FROM portal_awards a JOIN portal_scholarship_codes c ON c.code = a.scholarship_code "
        "WHERE a.term_id = ? AND a.scholarship_code = ? AND a.status = 'REGISTERED' AND a.resolution_id IS NULL AND a.source_unit_id = ?" + only,
        (term, code, user["unit_id"], *ids)).fetchall()
    if not rows:
        raise ApiError(409, "NOTHING_TO_SEND", "보낼 수 있는 장학생이 없습니다. 일괄등록 상태이고 아직 결의하지 않은 우리 부서의 장학생만 보낼 수 있습니다.")
    db.execute(
        "INSERT INTO link_outbox (kind, title, payload, row_count, total_amount, status, created_by, created_at) VALUES ('AWARD_SELECTION', ?, ?, ?, ?, 'NEW', ?, ?)",
        (f"{rows[0]['name']} 지출결의 준비", json.dumps({"term": term, "scholarship_code": code, "award_ids": [row["id"] for row in rows]}),
         len(rows), sum(row["amount"] for row in rows), user["id"], now()))
    db.commit()
    return {"message": f"{len(rows):,}건을 BUDDY로 보냈습니다. BUDDY의 '지출결의 준비' 맨 위 \"포털에서 보낸 선택\"에 있습니다. 원장은 바뀌지 않았습니다.",
            "link": {"label": "BUDDY 지출결의 준비 열기", "href": "/#/voucher"}}


# ------------------------------------------------------------------ 지출결의
READY = """CASE a.pay_type
    WHEN 'CASH' THEN EXISTS (SELECT 1 FROM portal_bank_accounts b WHERE b.student_no = a.student_no)
    WHEN 'LOAN_REPAY' THEN EXISTS (SELECT 1 FROM portal_loans l WHERE l.student_no = a.student_no AND l.term_id = a.term_id
                                   AND l.virtual_account_masked IS NOT NULL)
    ELSE 1 END"""
NOT_READY = {"CASH": "계좌 미등록", "LOAN_REPAY": "가상계좌 미등록"}
BATCH = 200


def voucher_rows(db: sqlite3.Connection, payload: dict, *, user_unit: str) -> list[dict]:
    """The rows a voucher draft names, each with the ledger's verdict."""
    ids = payload["award_ids"]
    found = {row["id"]: row for row in db.execute(f"""
        SELECT a.id, a.student_no, s.name, d.name AS dept, a.amount, a.pay_type, a.status, a.resolution_id, a.term_id,
               a.scholarship_code, a.source_unit_id, {READY} AS ready
        FROM portal_awards a JOIN portal_students s ON s.student_no = a.student_no JOIN portal_departments d ON d.id = s.dept_id
        WHERE a.id IN ({', '.join('?' * len(ids))})""", ids)}
    rows = []
    for award_id in ids:
        row = found.get(award_id)
        if row is None:
            rows.append({"id": award_id, "student_no": "", "name": "", "dept": "", "amount": 0, "pay_type": payload["pay_type"], "problem": "원장에 없음"})
            continue
        problem = ""
        if (row["term_id"], row["scholarship_code"], row["pay_type"]) != (payload["term"], payload["scholarship_code"], payload["pay_type"]):
            problem = "학기·장학금·지급구분 불일치"
        elif row["source_unit_id"] != user_unit:
            problem = "다른 부서의 장학생"
        elif row["resolution_id"]:
            problem = f"이미 결의됨 ({row['resolution_id']})"
        elif row["status"] != "REGISTERED":
            problem = "일괄 등록 전"
        elif not row["ready"]:
            problem = NOT_READY[row["pay_type"]]
        rows.append({"id": row["id"], "student_no": row["student_no"], "name": row["name"], "dept": row["dept"], "amount": row["amount"],
                     "pay_type": row["pay_type"], "problem": problem})
    return rows


def demo_today(db: sqlite3.Connection) -> str:
    return db.execute("SELECT value FROM demo_meta WHERE key = 'demo_today'").fetchone()[0]


def usable_basis(db: sqlite3.Connection, unit_id: str, doc_no: str | None, resolution_id: str | None = None) -> sqlite3.Row | None:
    """A payment proposal of this unit that no other voucher uses."""
    if not doc_no:
        return None
    return db.execute(
        "SELECT e.doc_no, e.status FROM portal_edocs e WHERE e.doc_no = ? AND e.kind = 'PAYMENT_BASIS' AND e.sender_unit_id = ? "
        "AND NOT EXISTS (SELECT 1 FROM portal_resolutions r WHERE r.edoc_no = e.doc_no AND r.id IS NOT ?)", (doc_no, unit_id, resolution_id)).fetchone()


def create_resolution(db: sqlite3.Connection, user: sqlite3.Row, payload: dict) -> str:
    """A voucher in 작성중 from a BUDDY draft. Refused as a whole when the ledger no longer matches the draft."""
    rows = voucher_rows(db, payload, user_unit=user["unit_id"])
    wrong = [row for row in rows if row["problem"]]
    if wrong:
        raise ApiError(409, "DRAFT_OUT_OF_DATE", f"초안의 {len(wrong):,}명이 지금 원장과 맞지 않습니다 ({wrong[0]['problem']}). "
                       "돌려보내고 BUDDY에서 초안을 다시 만들어 주세요.")
    number = db.execute("SELECT COUNT(*) FROM portal_resolutions WHERE term_id = ?", (payload["term"],)).fetchone()[0] + 1
    resolution_id = f"R{payload['term']}-{number:03d}"
    while db.execute("SELECT 1 FROM portal_resolutions WHERE id = ?", (resolution_id,)).fetchone():
        number += 1
        resolution_id = f"R{payload['term']}-{number:03d}"
    basis = usable_basis(db, user["unit_id"], payload.get("edoc_no"))
    db.execute(
        "INSERT INTO portal_resolutions (id, term_id, title, scholarship_code, status, edoc_no, funds_received_on, drafted_on, paid_on, "
        "headcount, total_amount, summary, note, drafted_by) VALUES (?, ?, ?, ?, 'DRAFT', ?, NULL, ?, NULL, ?, ?, ?, ?, ?)",
        (resolution_id, payload["term"], payload["title"], payload["scholarship_code"], basis["doc_no"] if basis else None, demo_today(db),
         len(rows), sum(row["amount"] for row in rows), payload["summary"], payload.get("note", ""), user["id"]))
    db.executemany("UPDATE portal_awards SET resolution_id = ? WHERE id = ?", [(resolution_id, row["id"]) for row in rows])
    return resolution_id


def own_draft(db: sqlite3.Connection, user: sqlite3.Row, resolution_id: str) -> sqlite3.Row:
    officer(user)
    row = db.execute("SELECT r.*, c.unit_id FROM portal_resolutions r JOIN portal_scholarship_codes c ON c.code = r.scholarship_code "
                     "WHERE r.id = ?", (resolution_id,)).fetchone()
    if row is None or row["unit_id"] != user["unit_id"]:
        raise ApiError(404, "RESOLUTION_NOT_FOUND", "지출결의를 찾을 수 없습니다.")
    if row["status"] != "DRAFT":
        raise ApiError(409, "NOT_A_DRAFT", "작성중인 결의서만 고칠 수 있습니다. 상신한 뒤에는 결재선에서 처리합니다.")
    return row


def valid_date(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError as exc:
        raise ApiError(422, "INVALID_DATE", "날짜는 YYYY-MM-DD로 입력해 주세요.") from exc


def save_resolution(db: sqlite3.Connection, user: sqlite3.Row, resolution_id: str, body: dict) -> dict:
    """[저장]: the officer's edits to a voucher in 작성중. Payees left unticked go back to "registered, no voucher"."""
    own_draft(db, user, resolution_id)
    current = [row["id"] for row in db.execute("SELECT id FROM portal_awards WHERE resolution_id = ?", (resolution_id,))]
    keep = [award_id for award_id in current if award_id in set(body["award_ids"])]
    if not keep:
        raise ApiError(422, "NO_PAYEES", "지급 대상자가 한 명은 있어야 합니다. 결의서를 없애려면 [작성 취소]를 눌러 주세요.")
    edoc_no = body.get("edoc_no") or None
    if edoc_no and usable_basis(db, user["unit_id"], edoc_no, resolution_id) is None:
        raise ApiError(422, "BASIS_NOT_USABLE", "고른 공문은 근거로 쓸 수 없습니다. 우리 부서가 올린 지급 품의 중 다른 결의에 쓰지 않은 것을 골라 주세요.")
    title, summary = " ".join(body["title"].split()), " ".join(body["summary"].split())
    if not title or not summary:
        raise ApiError(422, "TEXT_REQUIRED", "결의 제목과 적요를 입력해 주세요.")
    dropped = [award_id for award_id in current if award_id not in keep]
    db.executemany("UPDATE portal_awards SET resolution_id = NULL WHERE id = ?", [(award_id,) for award_id in dropped])
    count, total = db.execute("SELECT COUNT(*), SUM(amount) FROM portal_awards WHERE resolution_id = ?", (resolution_id,)).fetchone()
    db.execute("UPDATE portal_resolutions SET title = ?, summary = ?, note = ?, edoc_no = ?, funds_received_on = ?, headcount = ?, total_amount = ? WHERE id = ?",
               (title, summary, body.get("note", "").strip(), edoc_no, valid_date(body.get("funds_received_on")), count, total, resolution_id))
    db.commit()
    return {"message": f"{resolution_id}를 저장했습니다." + (f" 대상자 {len(dropped):,}명을 뺐습니다." if dropped else ""), "id": resolution_id}


def submit_checks(db: sqlite3.Connection, resolution_id: str) -> list[str]:
    """What still stands between a voucher and approval. Empty when it can go up."""
    row = db.execute("SELECT r.edoc_no, r.headcount, e.status AS edoc_status FROM portal_resolutions r "
                     "LEFT JOIN portal_edocs e ON e.doc_no = r.edoc_no WHERE r.id = ?", (resolution_id,)).fetchone()
    checks = []
    if not row["edoc_no"]:
        checks.append("근거 공문이 첨부되지 않았습니다")
    elif row["edoc_status"] != "APPROVED":
        checks.append(f"근거 공문 {row['edoc_no']}이 아직 결재 중입니다")
    for pay_type, count in db.execute(f"SELECT a.pay_type, COUNT(*) FROM portal_awards a WHERE a.resolution_id = ? AND NOT {READY} GROUP BY 1",
                                      (resolution_id,)):
        checks.append(f"{NOT_READY[pay_type]} {count:,}명 (대상에서 빼거나 등록 후 상신)")
    if row["headcount"] > BATCH:
        checks.append(f"한 결의는 {BATCH}명까지입니다")
    return checks


def submit_resolution(db: sqlite3.Connection, user: sqlite3.Row, resolution_id: str) -> dict:
    """[상신]: the voucher goes up for approval and on to the finance team. From here BUDDY and this screen only watch."""
    own_draft(db, user, resolution_id)
    checks = submit_checks(db, resolution_id)
    if checks:
        raise ApiError(409, "NOT_READY_TO_SUBMIT", "상신할 수 없습니다: " + " / ".join(checks), checks)
    db.execute("UPDATE portal_resolutions SET status = 'SUBMITTED', submitted_by = ?, submitted_at = ? WHERE id = ?", (user["id"], now(), resolution_id))
    emit(db, "RESOLUTION_STATUS_CHANGED", resolution_id, "DRAFT -> SUBMITTED")
    db.execute("UPDATE portal_awards SET status = 'RESOLVED' WHERE resolution_id = ?", (resolution_id,))
    db.commit()
    return {"message": f"{resolution_id}를 상신했습니다. 팀장 결재 후 재무팀에서 확인하고 지급합니다.", "id": resolution_id}


def cancel_resolution(db: sqlite3.Connection, user: sqlite3.Row, resolution_id: str) -> dict:
    """[작성 취소]: removes a voucher that was started from a BUDDY draft; its payees stay registered."""
    row = own_draft(db, user, resolution_id)
    if row["drafted_by"] is None:
        raise ApiError(409, "NOT_CANCELLABLE", "BUDDY 초안으로 만든 결의서만 여기서 취소할 수 있습니다.")
    db.execute("UPDATE portal_awards SET resolution_id = NULL WHERE resolution_id = ?", (resolution_id,))
    db.execute("DELETE FROM portal_resolutions WHERE id = ?", (resolution_id,))
    db.commit()
    return {"message": f"{resolution_id} 작성을 취소했습니다. 대상자는 일괄등록 상태로 남아 있습니다.", "id": None}


# ------------------------------------------------------------------ 기초 설정 (BUDDY 초안을 확인하고 저장)
SECTION_MENUS = {"MAPPING": "학과명 매핑", "CODES": "장학금 명칭(코드) 관리", "COMPLETIONS": "외부 자료 입력"}
CODE_ORIGINS = {"INTERNAL": "교내", "EXTERNAL": "교외"}
PREVIEW = 300


def col(key: str, label: str, kind: str = "text") -> dict:
    return {"key": key, "label": label, "kind": kind}


def checked_settings(db: sqlite3.Connection, section: str, term: str, rows: list[dict]) -> list[dict]:
    """Display values and the screen's verdict for settings rows. ``problem`` is empty when the row can be saved."""
    depts = dict(db.execute("SELECT id, name FROM portal_departments"))
    checked = []
    if section == "MAPPING":
        saved = {(row[0], row[1]) for row in db.execute("SELECT dept_id, year_level FROM portal_dept_mappings WHERE term_id = ?", (term,))}
        for row in rows:
            problem = "" if row["dept_id"] in depts and row["mapped_dept_id"] in depts else "없는 학과"
            problem = problem or ("이미 저장된 줄" if (row["dept_id"], row["year_level"]) in saved else "")
            checked.append({**row, "old_dept": depts.get(row["dept_id"], row["dept_id"]), "new_dept": depts.get(row["mapped_dept_id"], row["mapped_dept_id"]),
                            "problem": problem})
    elif section == "CODES":
        names = {row[0] for row in db.execute("SELECT name FROM portal_scholarship_codes")}
        units = dict(db.execute("SELECT id, name FROM portal_units"))
        for row in rows:
            checked.append({**row, "unit": units.get(row["unit_id"], ""), "problem": "같은 이름의 코드가 있음" if row["name"] in names else ""})
    else:
        people = {row["student_no"]: row for row in db.execute(
            "SELECT s.student_no, s.name, d.name AS dept, d.career_lecture_exempt FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id")}
        for row in rows:
            person = people.get(row["student_no"])
            problem = "학번 없음" if person is None else "이수 대상이 아닌 학과" if person["career_lecture_exempt"] else ""
            checked.append({**row, "name": person["name"] if person else "", "dept": person["dept"] if person else "",
                            "done": "이수" if row["completed"] else "미이수", "problem": problem})
    return checked


def settings_preview(db: sqlite3.Connection, payload: dict) -> tuple[list[dict], list[dict]]:
    rows = checked_settings(db, payload["section"], payload["term"], payload["rows"][:PREVIEW])
    columns = {"MAPPING": [col("old_dept", "학과(개편 전)"), col("year_level", "학년", "number"), col("new_dept", "묶을 학과")],
               "CODES": [col("name", "장학금 명칭"), col("unit", "신설 부서"), col("doc_no", "근거 공문")],
               "COMPLETIONS": [col("student_no", "학번"), col("name", "성명"), col("dept", "학과"), col("done", "취업특강 이수", "center")]}[payload["section"]]
    return [*columns, col("problem", "확인 결과")], rows


def setting_drafts(db: sqlite3.Connection, section: str, term: str) -> list[dict]:
    """Rows brought in from the inbox that are waiting on a settings screen."""
    rows = [{"id": row["id"], **json.loads(row["payload"])} for row in db.execute(
        "SELECT id, payload FROM portal_setting_drafts WHERE section = ? AND term_id = ? ORDER BY id", (section, term))]
    return checked_settings(db, section, term, rows)


def chosen_term(db: sqlite3.Connection, values: dict[str, str]) -> str:
    term = values.get("term", "")
    if db.execute("SELECT 1 FROM portal_terms WHERE id = ?", (term,)).fetchone() is None:
        raise ApiError(422, "CONDITION_REQUIRED", "학년도/학기를 고른 뒤 실행해 주세요.")
    return term


def save_settings(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str], *, section: str) -> dict:
    """[저장] on a settings screen: the rows that pass are written, the rest stay with their reason."""
    officer(user)
    term = chosen_term(db, values)
    rows = setting_drafts(db, section, term)
    good = [row for row in rows if not row["problem"]]
    if not good:
        raise ApiError(409, "NOTHING_TO_SAVE", "저장할 수 있는 행이 없습니다.")
    if section == "MAPPING":
        db.executemany("INSERT OR REPLACE INTO portal_dept_mappings (term_id, dept_id, year_level, mapped_dept_id) VALUES (?, ?, ?, ?)",
                       [(term, row["dept_id"], row["year_level"], row["mapped_dept_id"]) for row in good])
    else:
        db.executemany("INSERT OR REPLACE INTO portal_external_completions (term_id, student_no, kind, completed) VALUES (?, ?, 'CAREER_LECTURE', ?)",
                       [(term, row["student_no"], int(bool(row["completed"]))) for row in good])
    db.executemany("DELETE FROM portal_setting_drafts WHERE id = ?", [(row["id"],) for row in good])
    db.commit()
    left = len(rows) - len(good)
    return {"message": f"{len(good):,}줄을 저장했습니다." + (f" 저장하지 못한 {left:,}줄은 사유와 함께 남아 있습니다." if left else ""),
            "saved": len(good), "rejected": left, "values": {"term": term}}


def clear_settings(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str], *, section: str) -> dict:
    officer(user)
    count = db.execute("DELETE FROM portal_setting_drafts WHERE section = ? AND term_id = ?", (section, chosen_term(db, values))).rowcount
    db.commit()
    return {"message": f"가져온 {count:,}줄을 지웠습니다. 저장된 설정은 바뀌지 않았습니다."}


def create_code(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str]) -> dict:
    """[등록]: a new scholarship name with the attributes the officer chose. BUDDY proposes the name only."""
    officer(user)
    name, code = " ".join(values.get("name", "").split()), values.get("code", "").strip().upper()
    if not 2 <= len(name) <= 40:
        raise ApiError(422, "INVALID_NAME", "장학금 명칭을 확인해 주세요.")
    if len(code) != 4 or code[0] not in "SE" or not code[1:].isdigit():
        raise ApiError(422, "INVALID_CODE", "코드는 S 또는 E와 숫자 3자리입니다. 예: S517")
    if values.get("origin") not in CODE_ORIGINS or values.get("tuition_bound") not in ("Y", "N"):
        raise ApiError(422, "ATTRIBUTES_REQUIRED", "교내/교외와 등록금 범위 내 여부를 골라 주세요.")
    category = values.get("category", "")
    if db.execute("SELECT 1 FROM portal_scholarship_codes WHERE category = ?", (category,)).fetchone() is None:
        raise ApiError(422, "INVALID_CATEGORY", "통계 분류를 골라 주세요.")
    unit = db.execute("SELECT id FROM portal_units WHERE id = ? AND kind IN ('SCHOLARSHIP', 'PARTNER')", (values.get("unit", ""),)).fetchone()
    if unit is None:
        raise ApiError(422, "INVALID_UNIT", "담당 부서를 골라 주세요.")
    if db.execute("SELECT 1 FROM portal_scholarship_codes WHERE code = ? OR name = ?", (code, name)).fetchone():
        raise ApiError(409, "CODE_EXISTS", "같은 코드나 명칭이 이미 있습니다.")
    db.execute("INSERT INTO portal_scholarship_codes (code, name, origin, category, tuition_bound, unit_id) VALUES (?, ?, ?, ?, ?, ?)",
               (code, name, values["origin"], category, int(values["tuition_bound"] == "Y"), unit["id"]))
    for row in db.execute("SELECT id, payload FROM portal_setting_drafts WHERE section = 'CODES'").fetchall():
        if json.loads(row["payload"])["name"] == name:
            db.execute("DELETE FROM portal_setting_drafts WHERE id = ?", (row["id"],))
    db.commit()
    return {"message": f"{code} {name}을(를) 등록했습니다.", "code": code}


# ------------------------------------------------------------------ 학생: 계좌 등록 · 장학 담당: 국가장학금 금액 수정
AMENDABLE = ("E101", "E102", "E103")
AMEND_REASONS = ["학자금 지원구간 재산정", "재단 금액 정정", "입력 오류 정정"]


def banks(db: sqlite3.Connection) -> list[str]:
    return [row[0] for row in db.execute("SELECT DISTINCT bank FROM portal_bank_accounts ORDER BY bank")]


def save_account(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str]) -> dict:
    """A student enters their own account. Only the last four digits are kept, masked; the full number is never stored."""
    if user["role"] != "STUDENT" or not user["student_no"]:
        raise ApiError(403, "STUDENT_ONLY", "본인 계좌는 학생 계정으로만 등록할 수 있습니다.")
    digits = "".join(char for char in values.get("account", "") if char.isdigit())
    if values.get("bank") not in banks(db):
        raise ApiError(422, "INVALID_BANK", "은행을 골라 주세요.")
    if not 10 <= len(digits) <= 14 or any(char not in "0123456789- " for char in values.get("account", "")):
        raise ApiError(422, "INVALID_ACCOUNT", "계좌번호는 숫자 10~14자리로 입력해 주세요.")
    db.execute("INSERT OR REPLACE INTO portal_bank_accounts (student_no, bank, account_masked, registered_on) VALUES (?, ?, ?, ?)",
               (user["student_no"], values["bank"], f"***-***-{digits[-4:]}", demo_today(db)))
    emit(db, "ACCOUNT_REGISTERED", user["student_no"], "계좌 등록")
    db.commit()
    return {"message": "계좌를 등록했습니다. 계좌번호는 끝 4자리만 남기고 가려서 저장했습니다."}


def amend_aid(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str]) -> dict:
    """The officer re-enters a national-aid amount the foundation changed. Other scholarships are not touched here;
    whether the sum now passes tuition is for a person to settle with a negative voucher."""
    officer(user)
    term = db.execute("SELECT id FROM portal_terms WHERE is_current = 1").fetchone()[0]
    number, code, text = values.get("student_no", "").strip(), values.get("code", ""), values.get("amount", "").replace(",", "").strip()
    if code not in AMENDABLE or values.get("reason") not in AMEND_REASONS:
        raise ApiError(422, "CONDITION_REQUIRED", "장학금과 변경 사유를 골라 주세요.")
    if not text.isdigit() or not 0 < int(text) <= 10_000_000:
        raise ApiError(422, "INVALID_AMOUNT", "금액은 1원 이상 10,000,000원 이하의 숫자로 입력해 주세요.")
    award = db.execute("SELECT id, amount, resolution_id FROM portal_awards WHERE term_id = ? AND student_no = ? AND scholarship_code = ?",
                       (term, number, code)).fetchone()
    if award is None:
        raise ApiError(404, "AWARD_NOT_FOUND", "이번 학기에 그 학생의 해당 국가장학금이 없습니다.")
    amount = int(text)
    if amount == award["amount"]:
        raise ApiError(409, "SAME_AMOUNT", "지금 금액과 같습니다.")
    db.execute("UPDATE portal_awards SET amount = ? WHERE id = ?", (amount, award["id"]))
    if award["resolution_id"]:
        db.execute("UPDATE portal_resolutions SET total_amount = total_amount + ? WHERE id = ?", (amount - award["amount"], award["resolution_id"]))
    db.execute("INSERT INTO portal_aid_changes (term_id, student_no, scholarship_code, old_amount, new_amount, changed_on, reason) VALUES (?, ?, ?, ?, ?, ?, ?)",
               (term, number, code, award["amount"], amount, demo_today(db), values["reason"]))
    emit(db, "AID_AMOUNT_CHANGED", number, f"{code} {award['amount']} -> {amount}")
    db.commit()
    return {"message": f"{number}의 금액을 {award['amount']:,}원에서 {amount:,}원으로 고쳤습니다. 다른 장학금은 바뀌지 않았습니다.",
            "values": {"term": term, "student_no": number}}


# ------------------------------------------------------------------ 계정·권한 관리
def allowed_roles(unit: sqlite3.Row) -> list[str]:
    return UNIT_ROLES.get(unit["kind"]) or SUPPORT_ROLES.get(unit["id"], ["UNIT_STAFF"])


def create_account(db: sqlite3.Connection, user: sqlite3.Row, values: dict[str, str]) -> dict:
    if user["role"] != "IT_ADMIN":
        raise ApiError(403, "ADMIN_ONLY", "전산 관리자만 계정을 만들 수 있습니다.")
    name = " ".join(values.get("name", "").split())
    unit = db.execute("SELECT id, name, kind FROM portal_units WHERE id = ?", (values.get("unit", ""),)).fetchone()
    if not 2 <= len(name) <= 20 or not all(char.isalpha() or char == " " for char in name):
        raise ApiError(422, "INVALID_NAME", "성명은 글자 2~20자로 입력해 주세요.")
    if unit is None:
        raise ApiError(422, "INVALID_UNIT", "부서를 골라 주세요.")
    role = values.get("role", "")
    if role not in allowed_roles(unit):
        raise ApiError(422, "ROLE_NOT_FOR_UNIT", f"{unit['name']}에는 줄 수 없는 역할입니다.")
    count = db.execute("SELECT COUNT(*) FROM portal_users WHERE created_at IS NOT NULL").fetchone()[0]
    if count >= 50:
        raise ApiError(409, "TOO_MANY_ACCOUNTS", "시연용 계정은 50개까지 추가할 수 있습니다.")
    account = f"U-N{count + 1:03d}"
    db.execute("INSERT INTO portal_users (id, name, unit_id, role, student_no, created_by, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?)",
               (account, name, unit["id"], role, user["id"], now()))
    db.commit()
    return {"message": f"{account} {name} 계정을 만들었습니다. 포털과 BUDDY에서 바로 쓸 수 있습니다.", "account": account}


Action = Callable[[sqlite3.Connection, sqlite3.Row, dict[str, str]], dict]
# (menu label, action key) -> what the button does.
ACTIONS: dict[tuple[str, str], Action] = {
    ("장학생 생성", "save"): save_drafts,
    ("장학생 생성", "clear_rejected"): lambda db, user, values: clear_drafts(db, user, values, only_rejected=True),
    ("장학생 생성", "clear"): lambda db, user, values: clear_drafts(db, user, values, only_rejected=False),
    ("기타 장학생 등재", "save"): lambda db, user, values: save_drafts(db, user, values, partner=True),
    ("기타 장학생 등재", "clear_rejected"): lambda db, user, values: clear_drafts(db, user, values, only_rejected=True, partner=True),
    ("기타 장학생 등재", "clear"): lambda db, user, values: clear_drafts(db, user, values, only_rejected=False, partner=True),
    ("일괄 등록", "register"): register,
    ("일괄 등록", "send"): send_to_buddy,
    ("계정·권한 관리", "create"): create_account,
    ("학과명 매핑", "save"): lambda db, user, values: save_settings(db, user, values, section="MAPPING"),
    ("학과명 매핑", "clear"): lambda db, user, values: clear_settings(db, user, values, section="MAPPING"),
    ("외부 자료 입력", "save"): lambda db, user, values: save_settings(db, user, values, section="COMPLETIONS"),
    ("외부 자료 입력", "clear"): lambda db, user, values: clear_settings(db, user, values, section="COMPLETIONS"),
    ("장학금 명칭(코드) 관리", "create"): create_code,
    ("계좌 등록", "save"): save_account,
    ("학기별 지급 내역", "amend"): amend_aid,
}
