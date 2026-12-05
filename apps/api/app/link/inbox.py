"""Link layer, write side (W1 roster, W2 settings draft, W3 voucher draft): BUDDY puts a draft in front of the portal.

A draft is a roster in the layout the portal's bulk upload already takes, or
the fields of a payment voucher. It lands in ``link_inbox`` as PENDING and
changes nothing on the ledger: a person has to open it in the portal, bring it
in, check it and press save or submit there. This module
never writes to a ``portal_*`` table.
"""
from __future__ import annotations

import json
import sqlite3
from datetime import UTC, datetime

from app.core.errors import ApiError
from app.link.reads import log

WRITE_ROLES = {"SCHOLARSHIP_OFFICER", "NATIONAL_AID_OFFICER"}
PAY_TYPES = {"CASH", "TUITION_WAIVER", "LOAN_REPAY"}
MAX_ROWS = 5000


def summary(item: sqlite3.Row) -> dict:
    return {"id": item["id"], "kind": item["kind"], "title": item["title"], "file_name": item["file_name"],
            "doc_no": json.loads(item["payload"]).get("doc_no"), "section": json.loads(item["payload"]).get("section"),
            "code": json.loads(item["payload"]).get("scholarship_code"),
            "row_count": item["row_count"], "total_amount": item["total_amount"], "status": item["status"],
            "created_at": item["created_at"], "note": item["note"]}


def put_roster(db: sqlite3.Connection, user: sqlite3.Row, *, key: str, term: str, code: str, rows: list[dict],
               doc_no: str | None = None) -> tuple[dict, bool]:
    """W1. Returns the inbox item and whether this call created it. With ``doc_no`` the roster is one a unit
    sent in: it is listed under that unit, against that unit's budget."""
    if user["role"] not in WRITE_ROLES:
        raise ApiError(403, "INBOX_NOT_ALLOWED", "연계함에 올리기는 장학 담당자만 할 수 있습니다.")
    found = db.execute("SELECT * FROM link_inbox WHERE idem_key = ?", (key,)).fetchone()
    if found is not None:
        if found["created_by"] != user["id"]:
            raise ApiError(409, "KEY_IN_USE", "다른 계정이 이미 쓴 요청 키입니다.")
        return summary(found), False
    scholarship = db.execute("SELECT name FROM portal_scholarship_codes WHERE code = ?", (code,)).fetchone()
    if scholarship is None or db.execute("SELECT 1 FROM portal_terms WHERE id = ?", (term,)).fetchone() is None:
        raise ApiError(422, "UNKNOWN_TERM_OR_CODE", "학기나 장학금 코드를 확인해 주세요.")
    if not rows or len(rows) > MAX_ROWS:
        raise ApiError(422, "ROWS_OUT_OF_RANGE", f"명단은 1행 이상 {MAX_ROWS:,}행 이하여야 합니다.")
    seen: set[str] = set()
    for row in rows:
        if row["student_no"] in seen:
            raise ApiError(422, "DUPLICATE_STUDENT", "명단에 같은 학번이 두 번 있습니다.", [row["student_no"]])
        seen.add(row["student_no"])
    total = sum(row["amount"] for row in rows)
    source, label = user["unit_id"], scholarship["name"]
    if doc_no is not None:
        doc = db.execute("SELECT e.sender_unit_id, u.name FROM portal_edocs e JOIN portal_units u ON u.id = e.sender_unit_id "
                         "WHERE e.doc_no = ? AND e.kind = 'ROSTER' AND e.receiver_unit_id = ?", (doc_no, user["unit_id"])).fetchone()
        if doc is None:
            raise ApiError(422, "UNKNOWN_DOCUMENT", "받은 추천 명단 공문이 아닙니다.")
        source, label = doc["sender_unit_id"], f"{doc['name']} {scholarship['name']}"
    payload = json.dumps({"term": term, "scholarship_code": code, "source_unit_id": source, "doc_no": doc_no, "rows": rows}, ensure_ascii=False)
    cursor = db.execute(
        "INSERT INTO link_inbox (kind, title, file_name, payload, row_count, total_amount, status, created_by, created_at, idem_key) "
        "VALUES ('AWARD_ROSTER', ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)",
        (f"{label} 대상자 명단 ({term})", f"모의_{label}_대상자_{term}.csv".replace(" ", "_"), payload, len(rows), total,
         user["id"], datetime.now(UTC).isoformat(timespec="seconds"), key))
    log(db, "W1", user["id"], len(rows))  # commits
    return summary(db.execute("SELECT * FROM link_inbox WHERE id = ?", (cursor.lastrowid,)).fetchone()), True


def existing(db: sqlite3.Connection, user: sqlite3.Row, key: str) -> dict | None:
    if user["role"] not in WRITE_ROLES:
        raise ApiError(403, "INBOX_NOT_ALLOWED", "연계함에 올리기는 장학 담당자만 할 수 있습니다.")
    found = db.execute("SELECT * FROM link_inbox WHERE idem_key = ?", (key,)).fetchone()
    if found is not None and found["created_by"] != user["id"]:
        raise ApiError(409, "KEY_IN_USE", "다른 계정이 이미 쓴 요청 키입니다.")
    return summary(found) if found else None


def put_voucher(db: sqlite3.Connection, user: sqlite3.Row, *, key: str, draft: dict) -> tuple[dict, bool]:
    """W3. A payment voucher draft: which registered rows, the summary line, the proposed basis document."""
    found = existing(db, user, key)
    if found:
        return found, False
    ids = draft["award_ids"]
    if len(set(ids)) != len(ids):
        raise ApiError(422, "DUPLICATE_ROW", "같은 장학생이 두 번 들어 있습니다.")
    rows = db.execute(
        f"SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM portal_awards WHERE id IN ({', '.join('?' * len(ids))}) "
        "AND term_id = ? AND scholarship_code = ? AND pay_type = ? AND source_unit_id = ? AND status = 'REGISTERED' AND resolution_id IS NULL",
        (*ids, draft["term"], draft["scholarship_code"], draft["pay_type"], user["unit_id"])).fetchone()
    if rows[0] != len(ids):
        raise ApiError(409, "ROWS_CHANGED", "포털의 장학생 상태가 바뀌었습니다. 포털에서 다시 가져온 뒤 초안을 만들어 주세요.")
    payload = json.dumps({**draft, "source_unit_id": user["unit_id"]}, ensure_ascii=False)
    cursor = db.execute(
        "INSERT INTO link_inbox (kind, title, file_name, payload, row_count, total_amount, status, created_by, created_at, idem_key) "
        "VALUES ('RESOLUTION_DRAFT', ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)",
        (f"지출결의서 초안 · {draft['title']}", f"모의_지출결의_초안_{draft['title']}.csv", payload, len(ids), rows[1],
         user["id"], datetime.now(UTC).isoformat(timespec="seconds"), key))
    log(db, "W3", user["id"], len(ids))  # commits
    return summary(db.execute("SELECT * FROM link_inbox WHERE id = ?", (cursor.lastrowid,)).fetchone()), True


SECTIONS = {"MAPPING": "학과명 매핑", "CODES": "장학금 명칭 등록", "COMPLETIONS": "취업특강 이수 자료"}


def put_settings(db: sqlite3.Connection, user: sqlite3.Row, *, key: str, term: str, section: str, rows: list[dict],
                 doc_no: str | None = None) -> tuple[dict, bool]:
    """W2. Rows for one basic-settings screen. They wait there, unsaved, until a person checks and saves them."""
    found = existing(db, user, key)
    if found:
        return found, False
    if section not in SECTIONS or db.execute("SELECT 1 FROM portal_terms WHERE id = ?", (term,)).fetchone() is None:
        raise ApiError(422, "UNKNOWN_TERM_OR_SECTION", "학기나 설정 종류를 확인해 주세요.")
    if not rows or len(rows) > MAX_ROWS:
        raise ApiError(422, "ROWS_OUT_OF_RANGE", f"초안은 1행 이상 {MAX_ROWS:,}행 이하여야 합니다.")
    label = f"{SECTIONS[section]} 초안"
    payload = json.dumps({"term": term, "section": section, "doc_no": doc_no, "source_unit_id": user["unit_id"], "rows": rows}, ensure_ascii=False)
    cursor = db.execute(
        "INSERT INTO link_inbox (kind, title, file_name, payload, row_count, total_amount, status, created_by, created_at, idem_key) "
        "VALUES ('SETTINGS_DRAFT', ?, ?, ?, ?, 0, 'PENDING', ?, ?, ?)",
        (f"{label} ({term})", f"모의_{label}_{term}.csv".replace(" ", "_"), payload, len(rows), user["id"],
         datetime.now(UTC).isoformat(timespec="seconds"), key))
    log(db, "W2", user["id"], len(rows))  # commits
    return summary(db.execute("SELECT * FROM link_inbox WHERE id = ?", (cursor.lastrowid,)).fetchone()), True


def mine(db: sqlite3.Connection, user: sqlite3.Row) -> list[dict]:
    """What the caller's unit has put in the inbox and where each item stands in the portal."""
    return [summary(row) for row in db.execute(
        "SELECT i.* FROM link_inbox i JOIN portal_users u ON u.id = i.created_by WHERE u.unit_id = ? ORDER BY i.id DESC LIMIT 40",
        (user["unit_id"],))]
