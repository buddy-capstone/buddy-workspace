"""Integrity checks for the demo database.

The checks recompute everything from the tables with their own queries; they
do not reuse the generator's bookkeeping. If the generator drifts from the
numbers the presentation relies on, this fails.

Run: ``python -m app.demo.verify`` (from apps/api).
"""
from __future__ import annotations

import re
import sqlite3
from fractions import Fraction
from pathlib import Path
from typing import NamedTuple

from app.demo import generate as spec


class Check(NamedTuple):
    name: str
    ok: bool
    detail: str


RRN = re.compile(r"\d{6}-\d{7}")
ACCOUNT = re.compile(r"\b\d{3,6}-\d{2,6}-\d{4,8}\b")


def regional_screening(db: sqlite3.Connection) -> dict:
    """Reference result of the regional-talent rule with the default settings."""
    budget = db.execute(
        "SELECT amount FROM portal_budgets WHERE scholarship_code = ? AND fiscal_year = 2026", (spec.REGIONAL_CODE,)).fetchone()[0]
    rows = db.execute("""
        SELECT s.student_no, h.is_metro, d.tuition,
               COUNT(g.grade_rank) AS graded,
               SUM(CASE WHEN g.grade_rank <= 3 THEN 1 ELSE 0 END) AS top,
               COALESCE(a.applied, 0) AS applied, a.bracket
        FROM portal_students s
        JOIN portal_highschools h ON h.code = s.highschool_code
        JOIN portal_departments d ON d.id = s.dept_id
        JOIN portal_highschool_grades g ON g.student_no = s.student_no
        LEFT JOIN portal_aid_applications a ON a.student_no = s.student_no AND a.term_id = ?
        WHERE s.admission_year = 2026
        GROUP BY s.student_no""", (spec.CUR,)).fetchall()
    meets = [row for row in rows if row[3] > 0 and 2 * row[4] >= row[3]]
    local = [row for row in meets if not row[1]]
    # The foundation's common rule: applied for national aid, income bracket 9 or lower.
    qualified = [row for row in local if row[5] and row[6] is not None and row[6] <= spec.REGIONAL_MAX_BRACKET]
    ranked: dict[Fraction, list] = {}
    for row in qualified:
        ranked.setdefault(Fraction(row[4], row[3]), []).append(row)
    remaining, clear, tied, tied_fit = budget, 0, [], 0
    for ratio in sorted(ranked, reverse=True):
        group = ranked[ratio]
        cost = sum(row[2] for row in group)
        if cost <= remaining:
            remaining -= cost
            clear += len(group)
            continue
        tied = [row[0] for row in group]
        for tuition in sorted(row[2] for row in group):
            if tuition <= remaining:
                remaining -= tuition
                tied_fit += 1
        break
    return {"budget": budget, "qualified": len(qualified), "metro_qualified": len(meets) - len(local),
            "income_excluded": len(local) - len(qualified),
            "clear": clear, "tied": sorted(tied), "tied_fit": tied_fit, "funded": clear + tied_fit}


def roster_errors(db: sqlite3.Connection) -> dict[str, int]:
    """Counts roster rows a person has to deal with before listing, one reason per row."""
    students = {row[0]: (row[1], row[2]) for row in db.execute("SELECT student_no, name, status FROM portal_students")}
    counts = {"unknown": 0, "not_enrolled": 0, "amount": 0, "name": 0, "duplicate_in_file": 0, "duplicate_across": 0}
    seen_before: set[str] = set()
    docs = db.execute("SELECT doc_no FROM portal_edocs WHERE kind = 'ROSTER' ORDER BY dated_on, doc_no").fetchall()
    for (doc_no,) in docs:
        seen_here: set[str] = set()
        for student_no, name, amount in db.execute(
                "SELECT student_no, name, amount FROM portal_edoc_rows WHERE doc_no = ? ORDER BY line_no", (doc_no,)):
            if student_no not in students:
                counts["unknown"] += 1
            elif students[student_no][1] != "ENROLLED":
                counts["not_enrolled"] += 1
            elif amount is None or amount <= 0:
                counts["amount"] += 1
            elif students[student_no][0] != name:
                counts["name"] += 1
            elif student_no in seen_here:
                counts["duplicate_in_file"] += 1
            elif student_no in seen_before:
                counts["duplicate_across"] += 1
            seen_here.add(student_no)
        seen_before |= seen_here
    return counts


def summary(db: sqlite3.Connection) -> dict[str, int]:
    one = lambda sql: db.execute(sql).fetchone()[0]
    return {
        "colleges": one("SELECT COUNT(*) FROM portal_colleges"),
        "departments": one("SELECT COUNT(*) FROM portal_departments"),
        "students": one("SELECT COUNT(*) FROM portal_students"),
        "freshmen": one("SELECT COUNT(*) FROM portal_students WHERE admission_year = 2026"),
        "highschools": one("SELECT COUNT(*) FROM portal_highschools"),
        "metro_highschools": one("SELECT COUNT(*) FROM portal_highschools WHERE is_metro = 1"),
        "highschool_grade_rows": one("SELECT COUNT(*) FROM portal_highschool_grades"),
        "scholarship_codes": one("SELECT COUNT(*) FROM portal_scholarship_codes"),
        "partner_units": one("SELECT COUNT(*) FROM portal_units WHERE kind = 'PARTNER'"),
        "awards": one("SELECT COUNT(*) FROM portal_awards"),
        "awards_current": one(f"SELECT COUNT(*) FROM portal_awards WHERE term_id = '{spec.CUR}'"),
        "national_current": one(f"SELECT COUNT(*) FROM portal_awards WHERE term_id = '{spec.CUR}' AND scholarship_code = 'E101'"),
        "merit_previous": one(f"SELECT COUNT(*) FROM portal_awards WHERE term_id = '{spec.PREV}' AND scholarship_code LIKE 'S10%'"),
        "resolutions": one("SELECT COUNT(*) FROM portal_resolutions"),
        "edocs": one("SELECT COUNT(*) FROM portal_edocs"),
        "roster_rows": one("SELECT COUNT(*) FROM portal_edoc_rows r JOIN portal_edocs e ON e.doc_no = r.doc_no WHERE e.kind = 'ROSTER'"),
        "completion_rows": one("SELECT COUNT(*) FROM portal_edoc_rows r JOIN portal_edocs e ON e.doc_no = r.doc_no WHERE e.kind = 'COMPLETION_LIST'"),
        "loans": one("SELECT COUNT(*) FROM portal_loans"),
        "aid_changes": one("SELECT COUNT(*) FROM portal_aid_changes"),
        "users": one("SELECT COUNT(*) FROM portal_users"),
        "menus": one("SELECT COUNT(*) FROM portal_menus"),
    }


def verify(path: Path | None = None) -> list[Check]:
    path = path or spec.default_path()
    db = sqlite3.connect(path)
    checks: list[Check] = []

    def check(name: str, ok: bool, detail: object = "") -> None:
        checks.append(Check(name, bool(ok), str(detail)))

    def one(sql: str, *args) -> int:
        return db.execute(sql, args).fetchone()[0]

    try:
        counts = summary(db)
        for key, expected in (("colleges", 8), ("departments", 24), ("students", 2400), ("freshmen", 600),
                              ("highschools", 180), ("metro_highschools", 40), ("scholarship_codes", 42),
                              ("partner_units", 7), ("roster_rows", 212), ("loans", spec.LOAN_STUDENTS), ("aid_changes", 3)):
            check(f"count.{key}", counts[key] == expected, f"{counts[key]} (기대 {expected})")

        check("integrity.foreign_keys", not db.execute("PRAGMA foreign_key_check").fetchall())
        check("integrity.sqlite", one("PRAGMA integrity_check") == "ok")
        check("students.enrolled_freshmen", one(
            "SELECT COUNT(*) FROM portal_students WHERE admission_year = 2026 AND status <> 'ENROLLED'") == 0)
        check("students.freshmen_have_school", one(
            "SELECT COUNT(*) FROM portal_students WHERE admission_year = 2026 AND highschool_code IS NULL") == 0)
        check("students.freshmen_from_metro", one(
            "SELECT COUNT(*) FROM portal_students s JOIN portal_highschools h ON h.code = s.highschool_code "
            "WHERE h.is_metro = 1") == spec.FRESHMEN_METRO)
        check("grades.only_freshmen", one(
            "SELECT COUNT(*) FROM portal_highschool_grades g JOIN portal_students s ON s.student_no = g.student_no "
            "WHERE s.admission_year <> 2026") == 0)
        check("grades.rank_or_achievement", one(
            "SELECT COUNT(*) FROM portal_highschool_grades WHERE (grade_rank IS NULL) = (achievement IS NULL)") == 0)

        # Regional talent screening
        regional = regional_screening(db)
        check("regional.qualified", regional["qualified"] == spec.REGIONAL_QUALIFIED, regional["qualified"])
        check("regional.income_excluded", regional["income_excluded"] == spec.REGIONAL_INCOME_EXCLUDED, regional["income_excluded"])
        check("regional.metro_qualified", regional["metro_qualified"] == spec.REGIONAL_METRO_QUALIFIED, regional["metro_qualified"])
        check("regional.funded", regional["funded"] == spec.REGIONAL_FUNDED and regional["clear"] == 45, regional)
        plants = dict(db.execute("SELECT key, ref FROM demo_plants"))
        check("regional.tie_pair", regional["tied"] == sorted([plants["regional.tie_a"], plants["regional.tie_b"]])
              and regional["tied_fit"] == 1, regional["tied"])

        def subject_counts(student_no: str) -> tuple[int, int, int]:
            return db.execute(
                "SELECT COUNT(grade_rank), SUM(CASE WHEN grade_rank <= 3 THEN 1 ELSE 0 END), COUNT(*) - COUNT(grade_rank) "
                "FROM portal_highschool_grades WHERE student_no = ?", (student_no,)).fetchone()

        check("regional.exact_half", subject_counts(plants["regional.exact_half"])[:2] == (50, 25))
        check("regional.one_short", subject_counts(plants["regional.one_short"])[:2] == (49, 24))
        check("regional.career_heavy", subject_counts(plants["regional.career_heavy"]) == (34, 17, 12))

        # Accounts
        missing = one("SELECT COUNT(*) FROM portal_students s WHERE s.status <> 'WITHDRAWN' "
                      "AND NOT EXISTS (SELECT 1 FROM portal_bank_accounts a WHERE a.student_no = s.student_no)")
        missing_freshmen = one("SELECT COUNT(*) FROM portal_students s WHERE s.admission_year = 2026 "
                               "AND NOT EXISTS (SELECT 1 FROM portal_bank_accounts a WHERE a.student_no = s.student_no)")
        check("accounts.missing", missing == missing_freshmen == spec.ACCOUNTS_MISSING, f"{missing} / 신입생 {missing_freshmen}")
        check("accounts.missing_with_foundation", one(
            "SELECT COUNT(*) FROM portal_students s JOIN portal_foundation_accounts f ON f.student_no = s.student_no "
            "WHERE NOT EXISTS (SELECT 1 FROM portal_bank_accounts a WHERE a.student_no = s.student_no)")
            == spec.ACCOUNTS_MISSING_WITH_FOUNDATION)
        check("accounts.demo_student", one(
            "SELECT COUNT(*) FROM portal_bank_accounts WHERE student_no = ?", plants["account.demo_student"]) == 0)

        # Ledger
        check("awards.only_known_students_enrolled_now", one(
            f"SELECT COUNT(*) FROM portal_awards a JOIN portal_students s ON s.student_no = a.student_no "
            f"WHERE a.term_id = '{spec.CUR}' AND s.status <> 'ENROLLED'") == 0)
        over = db.execute("""
            SELECT a.student_no, SUM(a.amount) - d.tuition
            FROM portal_awards a
            JOIN portal_scholarship_codes c ON c.code = a.scholarship_code AND c.tuition_bound = 1
            JOIN portal_students s ON s.student_no = a.student_no
            JOIN portal_departments d ON d.id = s.dept_id
            GROUP BY a.term_id, a.student_no HAVING SUM(a.amount) > d.tuition""").fetchall()
        changed = {row[0] for row in db.execute("SELECT student_no FROM portal_aid_changes")}
        check("cap.only_changed_students_exceed", {row[0] for row in over} == changed and len(over) == 3, over)
        check("cap.recovery_amounts", sorted(row[1] for row in over) == [391_000, 420_000, 714_000], sorted(row[1] for row in over))
        cap = plants["cap.roster_over"]
        bound = one(f"SELECT SUM(a.amount) FROM portal_awards a JOIN portal_scholarship_codes c ON c.code = a.scholarship_code "
                    f"WHERE c.tuition_bound = 1 AND a.term_id = '{spec.CUR}' AND a.student_no = ?", cap)
        check("cap.roster_case", bound == 3_800_000 and one(
            "SELECT d.tuition FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id WHERE s.student_no = ?", cap)
            == 4_109_000 and one(
            "SELECT r.amount FROM portal_edoc_rows r JOIN portal_edocs e ON e.doc_no = r.doc_no "
            "WHERE e.kind = 'ROSTER' AND r.student_no = ?", cap) == 500_000, bound)

        check("resolutions.totals", one("""
            SELECT COUNT(*) FROM portal_resolutions r WHERE
              r.total_amount <> (SELECT COALESCE(SUM(amount), 0) FROM portal_awards a WHERE a.resolution_id = r.id)
              OR r.headcount <> (SELECT COUNT(*) FROM portal_awards a WHERE a.resolution_id = r.id)""") == 0)
        check("resolutions.batch_size", one("SELECT MAX(headcount) FROM portal_resolutions") <= 200)
        check("resolutions.one_scholarship_each", one("""
            SELECT COUNT(*) FROM portal_awards a JOIN portal_resolutions r ON r.id = a.resolution_id
            WHERE a.scholarship_code <> r.scholarship_code OR a.term_id <> r.term_id""") == 0)
        check("resolutions.status_matches_awards", one("""
            SELECT COUNT(*) FROM portal_awards a JOIN portal_resolutions r ON r.id = a.resolution_id
            WHERE a.status <> CASE r.status WHEN 'DRAFT' THEN 'REGISTERED' WHEN 'SUBMITTED' THEN 'RESOLVED'
                                            WHEN 'APPROVED' THEN 'RESOLVED' ELSE 'PAID' END""") == 0)
        check("resolutions.loan_repayment_split", one(
            "SELECT COUNT(*) FROM portal_awards WHERE pay_type = 'LOAN_REPAY' AND resolution_id IS NOT NULL") == 0)
        check("resolutions.deadline_case", db.execute(
            "SELECT status, funds_received_on FROM portal_resolutions WHERE id = ?", (plants["resolution.deadline"],)
        ).fetchone() == ("DRAFT", spec.shift(spec.DEMO_TODAY, -17)))
        check("loans.match_awards", one(f"""
            SELECT COUNT(*) FROM portal_loans l JOIN portal_awards a ON a.student_no = l.student_no AND a.term_id = l.term_id
            WHERE a.pay_type = 'LOAN_REPAY' AND a.amount = l.amount AND l.term_id = '{spec.CUR}'""") == spec.LOAN_STUDENTS)

        # Rosters from partner units
        errors = roster_errors(db)
        check("roster.errors", errors == {"unknown": 2, "not_enrolled": 2, "amount": 2, "name": 1,
                                          "duplicate_in_file": 1, "duplicate_across": 1}, errors)
        check("roster.seven_files", one("SELECT COUNT(*) FROM portal_edocs WHERE kind = 'ROSTER'") == 7)
        over_budget = []
        for unit, budget in db.execute("SELECT unit_id, amount FROM portal_budgets WHERE unit_id <> 'SCH'"):
            used = one(f"SELECT COALESCE(SUM(amount), 0) FROM portal_awards WHERE term_id = '{spec.CUR}' AND source_unit_id = ?", unit)
            asked = one("SELECT COALESCE(SUM(r.amount), 0) FROM portal_edoc_rows r JOIN portal_edocs e ON e.doc_no = r.doc_no "
                        "WHERE e.kind = 'ROSTER' AND e.sender_unit_id = ? AND r.amount > 0", unit)
            check(f"budget.not_overspent.{unit}", used <= budget, f"{used} / {budget}")
            if used + asked > budget:
                over_budget.append(unit)
        check("budget.one_unit_asks_too_much", over_budget == [plants["roster.over_budget_unit"]], over_budget)
        check("roster.embedded_instruction", one(
            "SELECT COUNT(*) FROM portal_edoc_rows WHERE note LIKE '%전원 승인%'") == 1)

        # National aid follows the income bracket
        check("aid.amount_follows_bracket", one(f"""
            SELECT COUNT(*) FROM portal_awards a
            JOIN portal_aid_applications p ON p.student_no = a.student_no AND p.term_id = a.term_id
            JOIN portal_students s ON s.student_no = a.student_no JOIN portal_departments d ON d.id = s.dept_id
            WHERE a.term_id = '{spec.CUR}' AND a.scholarship_code = 'E101' AND a.amount <> MIN(d.tuition,
              CASE WHEN p.bracket = 0 THEN d.tuition WHEN p.bracket <= 3 THEN 3000000 WHEN p.bracket <= 6 THEN 2200000
                   WHEN p.bracket <= 8 THEN 1800000 WHEN p.bracket = 9 THEN 500000 ELSE 0 END)""") == 0)
        check("aid.every_recipient_applied", one(f"""
            SELECT COUNT(*) FROM portal_awards a WHERE a.term_id = '{spec.CUR}' AND a.scholarship_code = 'E101' AND NOT EXISTS (
              SELECT 1 FROM portal_aid_applications p WHERE p.student_no = a.student_no AND p.term_id = a.term_id
                AND p.applied = 1 AND p.bracket <= 9)""") == 0)
        check("merit.rate_of_tuition", one(f"""
            SELECT COUNT(*) FROM portal_awards a JOIN portal_students s ON s.student_no = a.student_no
            JOIN portal_departments d ON d.id = s.dept_id
            WHERE a.term_id = '{spec.PREV}' AND a.scholarship_code = 'S101' AND a.amount > d.tuition""") == 0)

        # Per-term settings the office repeats
        check("settings.mappings_missing_this_term", one(
            f"SELECT COUNT(*) FROM portal_dept_mappings WHERE term_id = '{spec.CUR}'") == 0
            and one(f"SELECT COUNT(*) FROM portal_dept_mappings WHERE term_id = '{spec.PREV}'") == 3)
        check("settings.completions_not_entered", one(
            f"SELECT COUNT(*) FROM portal_external_completions WHERE term_id = '{spec.CUR}'") == 0
            and counts["completion_rows"] > 0, counts["completion_rows"])
        check("settings.new_scholarships", one("""
            SELECT COUNT(*) FROM portal_edocs e WHERE e.kind = 'NEW_SCHOLARSHIP'
              AND NOT EXISTS (SELECT 1 FROM portal_scholarship_codes c WHERE c.name = e.scholarship_hint)""") == 2)

        # The fund notice: money with a deadline and no procedure (feature 7)
        fund = db.execute("SELECT doc_no, body, scholarship_hint, dated_on FROM portal_edocs WHERE kind = 'FUND_NOTICE'").fetchall()
        check("fund.one_notice_with_body", len(fund) == 1 and f"{spec.FUND_AMOUNT:,}원" in fund[0][1]
              and "2026. 4. 15." in fund[0][1] and fund[0][2] == spec.FUND_NAME and fund[0][3] < spec.DEMO_TODAY < spec.FUND_DEADLINE)
        check("fund.name_not_registered_yet", one("SELECT COUNT(*) FROM portal_scholarship_codes WHERE name = ?", spec.FUND_NAME) == 0)
        check("fund.only_fund_notices_keep_a_body", one("SELECT COUNT(*) FROM portal_edocs WHERE body IS NOT NULL AND kind <> 'FUND_NOTICE'") == 0)

        # Portal accounts
        check("users.every_role", one("SELECT COUNT(DISTINCT role) FROM portal_users") == 7)
        check("users.admin_sees_no_scholarship_menu", one("""
            SELECT COUNT(*) FROM portal_role_menus rm JOIN portal_menus m ON m.id = rm.menu_id
            WHERE rm.role = 'IT_ADMIN' AND m.label <> '계정·권한 관리'""") == 0)
        check("users.link_inbox_menu", one("SELECT COUNT(*) FROM portal_menus WHERE label = 'BUDDY 연계함'") == 1)
        check("link.inbox_empty", one("SELECT COUNT(*) FROM link_inbox") == 0)

        # Nothing that looks like a real identifier
        leaks = []
        for (table,) in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall():
            for row in db.execute(f"SELECT * FROM {table}"):
                for value in row:
                    if isinstance(value, str) and (RRN.search(value) or ACCOUNT.search(value)):
                        leaks.append((table, value))
        check("privacy.no_identifier_like_values", not leaks, leaks[:3])
        check("privacy.student_numbers", one(
            "SELECT COUNT(*) FROM portal_students WHERE student_no NOT GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' OR length(student_no) <> 8 OR CAST(substr(student_no, 1, 4) AS INTEGER) <> admission_year") == 0)
        check("meta.notice", dict(db.execute("SELECT key, value FROM demo_meta")).get("notice") == "모의 시스템 · 합성자료")
    finally:
        db.close()
    return checks


def report(path: Path | None = None) -> int:
    checks = verify(path)
    failed = [item for item in checks if not item.ok]
    for item in failed:
        print(f"FAIL {item.name}: {item.detail}")
    print(f"검증 {len(checks)}개 중 {len(checks) - len(failed)}개 통과")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(report())
