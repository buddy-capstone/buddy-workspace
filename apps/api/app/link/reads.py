"""Link layer, read side (interfaces R1-R8 and the change feed E1-E4).

This module is the only place where BUDDY's features reach portal data. It
stands for the interface the university's computing centre would have to
open: read-only, limited to the columns a task needs, and logged. Nothing
here writes to a ``portal_*`` table.

Every read records who asked, through which interface and how many rows went
out. The rows themselves are never logged.
"""
from __future__ import annotations

import json
import sqlite3
from datetime import UTC, datetime

READ_ROLES = {"SCHOLARSHIP_OFFICER", "NATIONAL_AID_OFFICER", "TEAM_MANAGER"}

INTERFACES = {
    "R1": "학생 기본·학적", "R2": "등록금·기수혜·국가장학금 구간", "R3": "계좌 미입력", "R4": "신입생 고교 성적 원자료",
    "R5": "장학금 명칭 코드·예산", "R6": "지출결의 상태", "R7": "받은 전자문서와 첨부 명단",
    "R8": "일괄 등록된 장학생과 근거 공문 목록",
    "R9": "기금 배정 통보 공문의 본문",
}


def log(db: sqlite3.Connection, interface: str, actor: str, rows: int) -> None:
    db.execute("INSERT INTO link_sync_log (interface, actor, row_count, at) VALUES (?, ?, ?, ?)",
               (interface, actor, rows, datetime.now(UTC).isoformat(timespec="seconds")))
    db.commit()


def current_term(db: sqlite3.Connection) -> str:
    return db.execute("SELECT id FROM portal_terms WHERE is_current = 1").fetchone()[0]


def students(db: sqlite3.Connection, actor: str, *, admission_year: int | None = None,
             student_nos: list[str] | None = None) -> list[dict]:
    """R1. Name, department, year and enrollment status. No contact details."""
    where, args = [], []
    if admission_year is not None:
        where.append("s.admission_year = ?")
        args.append(admission_year)
    if student_nos is not None:
        where.append(f"s.student_no IN ({', '.join('?' * len(student_nos))})")
        args += student_nos
    rows = [dict(row) for row in db.execute(
        "SELECT s.student_no, s.name, d.name AS dept, s.year_level, s.status FROM portal_students s "
        f"JOIN portal_departments d ON d.id = s.dept_id {'WHERE ' + ' AND '.join(where) if where else ''} ORDER BY s.student_no",
        args)]
    log(db, "R1", actor, len(rows))
    return rows


def tuition_aid(db: sqlite3.Connection, actor: str, *, term: str | None = None, admission_year: int | None = None) -> list[dict]:
    """R2. Tuition, tuition-type aid already on the ledger, national aid application and income bracket."""
    term = term or current_term(db)
    where, args = ["s.status = 'ENROLLED'"], [term, term]
    if admission_year is not None:
        where.append("s.admission_year = ?")
        args.append(admission_year)
    rows = [dict(row) for row in db.execute(f"""
        SELECT s.student_no, d.tuition,
               COALESCE((SELECT SUM(a.amount) FROM portal_awards a
                         JOIN portal_scholarship_codes c ON c.code = a.scholarship_code AND c.tuition_bound = 1
                         WHERE a.student_no = s.student_no AND a.term_id = ?), 0) AS bound_aid,
               COALESCE(p.applied, 0) AS applied, p.bracket
        FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id
        LEFT JOIN portal_aid_applications p ON p.student_no = s.student_no AND p.term_id = ?
        WHERE {' AND '.join(where)} ORDER BY s.student_no""", args)]
    log(db, "R2", actor, len(rows))
    return rows


def awarded(db: sqlite3.Connection, actor: str, *, code: str, term: str | None = None) -> set[str]:
    """R2. Who already has this scholarship on the ledger this term."""
    rows = {row[0] for row in db.execute("SELECT student_no FROM portal_awards WHERE term_id = ? AND scholarship_code = ?",
                                         (term or current_term(db), code))}
    log(db, "R2", actor, len(rows))
    return rows


def aid_detail(db: sqlite3.Connection, actor: str, *, student_nos: list[str], term: str | None = None) -> list[dict]:
    """R2. Tuition and this term's ledger rows of the given students: code, amount, payment type. No account."""
    if not student_nos:
        return []
    term, marks = term or current_term(db), ", ".join("?" * len(student_nos))
    people = {row["student_no"]: {**dict(row), "awards": []} for row in db.execute(
        f"SELECT s.student_no, d.tuition FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id "
        f"WHERE s.student_no IN ({marks}) ORDER BY s.student_no", student_nos)}
    for row in db.execute(
            f"SELECT a.student_no, a.scholarship_code AS code, c.name, c.origin, c.tuition_bound, a.amount, a.pay_type, a.status "
            f"FROM portal_awards a JOIN portal_scholarship_codes c ON c.code = a.scholarship_code "
            f"WHERE a.term_id = ? AND a.student_no IN ({marks}) ORDER BY a.scholarship_code", (term, *student_nos)):
        people[row["student_no"]]["awards"].append({key: row[key] for key in row.keys() if key != "student_no"})  # noqa: SIM118
    log(db, "R2", actor, len(people))
    return list(people.values())


def loans(db: sqlite3.Connection, actor: str, *, term: str | None = None) -> list[dict]:
    """R2. Who has a student loan to repay this term and whether the repayment account is on file. Never the account."""
    rows = [dict(row) for row in db.execute(
        "SELECT student_no, lender, amount, virtual_account_masked IS NOT NULL AS has_virtual_account FROM portal_loans "
        "WHERE term_id = ? ORDER BY student_no", (term or current_term(db),))]
    log(db, "R2", actor, len(rows))
    return rows


def missing_accounts(db: sqlite3.Connection, actor: str) -> list[dict]:
    """R3. Who has no account on the portal. Account numbers never leave the portal."""
    rows = [dict(row) for row in db.execute("""
        SELECT s.student_no, s.name, d.name AS dept, s.year_level,
               EXISTS (SELECT 1 FROM portal_foundation_accounts f WHERE f.student_no = s.student_no) AS has_foundation_account
        FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id
        WHERE s.status = 'ENROLLED' AND NOT EXISTS (SELECT 1 FROM portal_bank_accounts b WHERE b.student_no = s.student_no)
        ORDER BY d.name, s.student_no""")]
    log(db, "R3", actor, len(rows))
    return rows


def highschool_grades(db: sqlite3.Connection, actor: str, *, admission_year: int, student_no: str | None = None) -> dict:
    """R4. Raw high-school records of one admission year: school code and region, subject, rank."""
    where, args = ["s.admission_year = ?"], [admission_year]
    if student_no:
        where.append("s.student_no = ?")
        args.append(student_no)
    condition = " AND ".join(where)
    people = [dict(row) for row in db.execute(f"""
        SELECT s.student_no, s.name, d.name AS dept, h.code AS school_code, h.name AS school_name, h.region, h.is_metro
        FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id
        LEFT JOIN portal_highschools h ON h.code = s.highschool_code WHERE {condition} ORDER BY s.student_no""", args)]
    grades = [tuple(row) for row in db.execute(f"""
        SELECT g.student_no, g.hs_year, g.hs_semester, g.subject, g.subject_type, g.grade_rank, g.achievement
        FROM portal_highschool_grades g JOIN portal_students s ON s.student_no = g.student_no
        WHERE {condition} ORDER BY g.student_no, g.hs_year, g.hs_semester, g.id""", args)]
    log(db, "R4", actor, len(grades))
    return {"students": people, "grades": grades}


def scholarship_codes(db: sqlite3.Connection, actor: str) -> list[dict]:
    """R5. Scholarship codes and their attributes."""
    rows = [dict(row) for row in db.execute(
        "SELECT code, name, origin, category, tuition_bound, unit_id FROM portal_scholarship_codes ORDER BY code")]
    log(db, "R5", actor, len(rows))
    return rows


def budgets(db: sqlite3.Connection, actor: str, *, fiscal_year: int) -> list[dict]:
    """R5. Budget lines with what is already on the ledger for the same year."""
    rows = [dict(row) for row in db.execute("""
        SELECT b.unit_id, u.name AS unit, b.scholarship_code, b.amount,
               (SELECT COALESCE(SUM(a.amount), 0) FROM portal_awards a JOIN portal_terms t ON t.id = a.term_id
                WHERE t.year = b.fiscal_year AND a.source_unit_id = b.unit_id
                  AND (u.kind = 'PARTNER' OR a.scholarship_code = b.scholarship_code)) AS used
        FROM portal_budgets b JOIN portal_units u ON u.id = b.unit_id WHERE b.fiscal_year = ? ORDER BY b.id""", (fiscal_year,))]
    log(db, "R5", actor, len(rows))
    return rows


def resolutions(db: sqlite3.Connection, actor: str, *, term: str | None = None) -> list[dict]:
    """R6. Payment resolutions: status, funds date, headcount, total, basis document number."""
    rows = [dict(row) for row in db.execute("""
        SELECT r.id, r.title, r.scholarship_code, c.name AS scholarship, r.status, r.edoc_no, r.funds_received_on, r.drafted_on, r.paid_on,
               r.headcount, r.total_amount,
               (SELECT e.status FROM portal_edocs e WHERE e.doc_no = r.edoc_no) AS edoc_status,
               (SELECT COUNT(*) FROM portal_awards a WHERE a.resolution_id = r.id AND a.pay_type = 'CASH'
                  AND NOT EXISTS (SELECT 1 FROM portal_bank_accounts b WHERE b.student_no = a.student_no)) AS no_account,
               (SELECT COUNT(*) FROM portal_awards a WHERE a.resolution_id = r.id AND a.pay_type = 'LOAN_REPAY'
                  AND NOT EXISTS (SELECT 1 FROM portal_loans l WHERE l.student_no = a.student_no AND l.term_id = a.term_id
                                  AND l.virtual_account_masked IS NOT NULL)) AS no_virtual_account
        FROM portal_resolutions r JOIN portal_scholarship_codes c ON c.code = r.scholarship_code
        WHERE r.term_id = ? ORDER BY r.id""", (term or current_term(db),))]
    log(db, "R6", actor, len(rows))
    return rows


def received_documents(db: sqlite3.Connection, actor: str, *, unit_id: str) -> list[dict]:
    """R7. Documents the caller's unit received: number, title, kind, sender. Never the body."""
    rows = [dict(row) for row in db.execute(
        "SELECT e.doc_no, e.title, e.kind, u.name AS sender, e.sender_unit_id, e.dated_on, e.attachment_name, e.scholarship_hint "
        "FROM portal_edocs e JOIN portal_units u ON u.id = e.sender_unit_id WHERE e.receiver_unit_id = ? "
        "ORDER BY e.dated_on DESC, e.doc_no", (unit_id,))]
    log(db, "R7", actor, len(rows))
    return rows


def fund_notices(db: sqlite3.Connection, actor: str, *, unit_id: str) -> list[dict]:
    """R9. Fund notices the caller's unit received, with their text. The only kind of document whose body is read:
    it tells the office how much to hand out by when, and names no student."""
    rows = [dict(row) for row in db.execute(
        "SELECT e.doc_no, e.title, u.name AS sender, e.sender_unit_id, e.dated_on, e.scholarship_hint, e.body "
        "FROM portal_edocs e JOIN portal_units u ON u.id = e.sender_unit_id "
        "WHERE e.receiver_unit_id = ? AND e.kind = 'FUND_NOTICE' AND e.body IS NOT NULL ORDER BY e.dated_on DESC, e.doc_no", (unit_id,))]
    log(db, "R9", actor, len(rows))
    return rows


def awards_by_code(db: sqlite3.Connection, actor: str, *, term: str | None = None) -> dict[str, list[str]]:
    """R2. For each student, the scholarship codes on the ledger this term. Codes only: no amounts, no accounts."""
    found: dict[str, list[str]] = {}
    for row in db.execute("SELECT student_no, scholarship_code FROM portal_awards WHERE term_id = ? ORDER BY student_no, scholarship_code",
                          (term or current_term(db),)):
        found.setdefault(row[0], []).append(row[1])
    log(db, "R2", actor, len(found))
    return found


def document_rows(db: sqlite3.Connection, actor: str, *, unit_id: str, doc_no: str) -> list[dict] | None:
    """R7. Rows of a list attached to a document the caller's unit received."""
    if db.execute("SELECT 1 FROM portal_edocs WHERE doc_no = ? AND receiver_unit_id = ?", (doc_no, unit_id)).fetchone() is None:
        return None
    rows = [dict(row) for row in db.execute(
        "SELECT line_no, student_no, name, dept_name, amount, note FROM portal_edoc_rows WHERE doc_no = ? ORDER BY line_no", (doc_no,))]
    log(db, "R7", actor, len(rows))
    return rows


READY = """CASE a.pay_type
    WHEN 'CASH' THEN EXISTS (SELECT 1 FROM portal_bank_accounts b WHERE b.student_no = a.student_no)
    WHEN 'LOAN_REPAY' THEN EXISTS (SELECT 1 FROM portal_loans l WHERE l.student_no = a.student_no AND l.term_id = a.term_id
                                   AND l.virtual_account_masked IS NOT NULL)
    ELSE 1 END"""


def registered_awards(db: sqlite3.Connection, actor: str, *, unit_id: str, term: str | None = None,
                      award_ids: list[int] | None = None) -> list[dict]:
    """R8. Rows the caller's unit registered that no voucher covers yet. ``ready`` says whether the
    payment detail exists (account, repayment account); the account itself never leaves the portal."""
    where, args = ["a.term_id = ?", "a.source_unit_id = ?", "a.status = 'REGISTERED'", "a.resolution_id IS NULL"], [term or current_term(db), unit_id]
    if award_ids is not None:
        where.append(f"a.id IN ({', '.join('?' * len(award_ids))})")
        args += award_ids
    rows = [dict(row) for row in db.execute(f"""
        SELECT a.id, a.student_no, s.name, d.name AS dept, a.scholarship_code, c.name AS scholarship, c.origin,
               a.amount, a.pay_type, {READY} AS ready
        FROM portal_awards a JOIN portal_students s ON s.student_no = a.student_no JOIN portal_departments d ON d.id = s.dept_id
        JOIN portal_scholarship_codes c ON c.code = a.scholarship_code
        WHERE {' AND '.join(where)} ORDER BY a.scholarship_code, a.pay_type, a.student_no""", args)]
    log(db, "R8", actor, len(rows))
    return rows


def basis_documents(db: sqlite3.Connection, actor: str, *, unit_id: str) -> list[dict]:
    """R8. Payment proposals of the caller's unit that no voucher uses yet: number, title, approval state. Never the body."""
    rows = [dict(row) for row in db.execute("""
        SELECT e.doc_no, e.title, e.dated_on, COALESCE(e.scholarship_hint, '') AS hint, e.status = 'APPROVED' AS approved
        FROM portal_edocs e WHERE e.kind = 'PAYMENT_BASIS' AND e.sender_unit_id = ?
          AND NOT EXISTS (SELECT 1 FROM portal_resolutions r WHERE r.edoc_no = e.doc_no)
        ORDER BY e.dated_on DESC, e.doc_no""", (unit_id,))]
    log(db, "R8", actor, len(rows))
    return rows


def selections(db: sqlite3.Connection, actor: sqlite3.Row, *, take: int | None = None) -> list[dict]:
    """Rows a person picked on a portal screen and sent to BUDDY. Taking one marks it as picked up."""
    if take is not None:
        db.execute("UPDATE link_outbox SET status = 'TAKEN' WHERE id = ? AND status = 'NEW'", (take,))
        db.commit()
    where = "o.id = ?" if take is not None else "o.status = 'NEW'"
    return [{"id": row["id"], "title": row["title"], "row_count": row["row_count"], "total_amount": row["total_amount"],
             "created_at": row["created_at"], "sender": row["sender"], "award_ids": json.loads(row["payload"])["award_ids"]}
            for row in db.execute(
                f"SELECT o.*, u.name AS sender FROM link_outbox o JOIN portal_users u ON u.id = o.created_by "
                f"WHERE u.unit_id = ? AND {where} ORDER BY o.id DESC", (actor["unit_id"], *([take] if take is not None else [])))]


def settings(db: sqlite3.Connection, actor: str) -> dict:
    """R5. What the term's basic settings rest on: department reorganisations, who is still enrolled under an old
    department name, the mappings typed in for this and the last term, and how much completion data is in."""
    term = current_term(db)
    previous = db.execute("SELECT MAX(id) FROM portal_terms WHERE id < ?", (term,)).fetchone()[0]
    reorgs = [dict(row) for row in db.execute(
        "SELECT r.old_dept_id, o.name AS old_dept, r.new_dept_id, n.name AS new_dept, r.from_admission_year FROM portal_dept_reorgs r "
        "JOIN portal_departments o ON o.id = r.old_dept_id JOIN portal_departments n ON n.id = r.new_dept_id ORDER BY r.id")]
    remaining = [dict(row) for row in db.execute(
        "SELECT s.dept_id, s.year_level, COUNT(*) AS students FROM portal_students s WHERE s.status <> 'WITHDRAWN' "
        "AND s.dept_id IN (SELECT old_dept_id FROM portal_dept_reorgs) GROUP BY 1, 2 ORDER BY 1, 2")]
    mapped = {key: [dict(row) for row in db.execute(
        "SELECT dept_id, year_level, mapped_dept_id FROM portal_dept_mappings WHERE term_id = ? ORDER BY 1, 2", (value,))]
        for key, value in (("current", term), ("previous", previous))}
    exempt = [row[0] for row in db.execute("SELECT name FROM portal_departments WHERE career_lecture_exempt = 1 ORDER BY name")]
    entered = db.execute("SELECT COUNT(*) FROM portal_external_completions WHERE term_id = ?", (term,)).fetchone()[0]
    log(db, "R5", actor, len(reorgs) + len(remaining) + len(mapped["current"]) + len(mapped["previous"]))
    return {"term": term, "previous_term": previous, "reorgs": reorgs, "remaining": remaining, "mappings": mapped,
            "exempt_depts": exempt, "completions_entered": entered}


EVENTS = {"ACCOUNT_REGISTERED": "E1", "AID_AMOUNT_CHANGED": "E2", "ENROLLMENT_CHANGED": "E3", "RESOLUTION_STATUS_CHANGED": "E4"}


def events(db: sqlite3.Connection, actor: str, *, after: int = 0, kind: str | None = None) -> list[dict]:
    """E1-E4. What changed in the portal since ``after``: the kind, whom or what it concerns and when.
    An empty answer is not logged; it took nothing out."""
    where, args = ["id > ?"], [after]
    if kind:
        where.append("kind = ?")
        args.append(kind)
    rows = [{**dict(row), "interface": EVENTS[row["kind"]]} for row in db.execute(
        f"SELECT id, kind, ref, detail, occurred_at FROM link_events WHERE {' AND '.join(where)} ORDER BY id LIMIT 500", args)]
    if rows:
        log(db, "E", actor, len(rows))
    return rows


def status(db: sqlite3.Connection) -> list[dict]:
    """Last read per interface, for the "what BUDDY took from the portal" line."""
    last = {row["interface"]: dict(row) for row in db.execute(
        "SELECT l.interface, l.row_count, l.at, u.name AS actor FROM link_sync_log l JOIN portal_users u ON u.id = l.actor "
        "WHERE l.id IN (SELECT MAX(id) FROM link_sync_log GROUP BY interface)")}
    counts = dict(db.execute("SELECT interface, COUNT(*) FROM link_sync_log GROUP BY interface"))
    return [{"interface": key, "label": label, "reads": counts.get(key, 0), "last_rows": last.get(key, {}).get("row_count"),
             "last_at": last.get(key, {}).get("at"), "last_actor": last.get(key, {}).get("actor")}
            for key, label in INTERFACES.items()]
