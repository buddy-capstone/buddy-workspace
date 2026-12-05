"""Read-only screens of the mock portal.

Every screen follows the portal's one pattern: a row of search conditions, a
table, a totals line. A screen is a function that turns the chosen conditions
into rows; the web renders all of them with the same grid.

What a person may see is decided here, on the server: the menu grant comes
from ``portal_role_menus`` and each screen narrows rows to the caller's unit
where the real portal would.
"""
from __future__ import annotations

import sqlite3
from collections.abc import Callable
from datetime import date, datetime, timedelta

from app.link import reads
from app.portal import writes

PAGE_SIZE = 50
MAX_PAGE_SIZE = 5000

ROLE_LABELS = {
    "SCHOLARSHIP_OFFICER": "장학 담당", "NATIONAL_AID_OFFICER": "국가장학 담당", "TEAM_MANAGER": "팀장",
    "UNIT_STAFF": "부서 담당", "FINANCE": "재무 담당", "IT_ADMIN": "전산 관리자", "STUDENT": "학생",
}
PAY_TYPES = {"CASH": "개인계좌지급", "TUITION_WAIVER": "고지서감면", "LOAN_REPAY": "대출상환"}
AWARD_STATUS = {"CREATED": "생성", "REGISTERED": "일괄등록", "RESOLVED": "결의", "PAID": "지급완료"}
RESOLUTION_STATUS = {"DRAFT": "작성중", "SUBMITTED": "결재중", "APPROVED": "결재완료", "PAID": "지급", "CONFIRMED": "확정"}
EDOC_KINDS = {"PAYMENT_BASIS": "지급 품의", "ROSTER": "장학생 추천", "COMPLETION_LIST": "이수 명단",
              "NEW_SCHOLARSHIP": "장학금 신설", "REORG_NOTICE": "학과 개편", "BUDGET_NOTICE": "예산 통보", "RAW_DATA": "자료 송부", "FUND_NOTICE": "기금 배정"}
PREVIEW_ROWS = 300
EDOC_STATUS = {"IN_PROGRESS": "결재중", "APPROVED": "결재완료"}
STUDENT_STATUS = {"ENROLLED": "재학", "LEAVE": "휴학", "WITHDRAWN": "자퇴"}
OFFICE_ROLES = {"SCHOLARSHIP_OFFICER", "NATIONAL_AID_OFFICER", "TEAM_MANAGER"}

Params = dict[str, str]
Screen = Callable[[sqlite3.Connection, sqlite3.Row, Params, int, int], dict]
SCREENS: dict[str, Screen] = {}


def screen(label: str) -> Callable[[Screen], Screen]:
    def register(function: Screen) -> Screen:
        SCREENS[label] = function
        return function
    return register


def column(key: str, label: str, kind: str = "text") -> dict:
    return {"key": key, "label": label, "kind": kind}


def options(db: sqlite3.Connection, sql: str, *args, empty: str | None = "전체") -> list[dict]:
    rows = [{"value": str(row[0]), "label": str(row[1])} for row in db.execute(sql, args)]
    return ([{"value": "", "label": empty}] if empty else []) + rows


def choose(params: Params, key: str, choices: list[dict], default: str = "") -> str:
    """A condition is only accepted when it is one of the offered options."""
    value = params.get(key, default)
    return value if any(choice["value"] == value for choice in choices) else default


def select_filter(key: str, label: str, choices: list[dict], value: str) -> dict:
    return {"key": key, "label": label, "type": "select", "options": choices, "value": value}


def current_term(db: sqlite3.Connection) -> str:
    return db.execute("SELECT id FROM portal_terms WHERE is_current = 1").fetchone()[0]


def terms(db: sqlite3.Connection) -> list[dict]:
    return options(db, "SELECT id, year || '학년도 ' || semester || '학기' FROM portal_terms ORDER BY id DESC", empty=None)


def paged(db: sqlite3.Connection, select: str, source: str, args: list, order: str, page: int, size: int,
          total_of: str | None = None) -> tuple[list[dict], int, int | None]:
    total, amount = db.execute(f"SELECT COUNT(*), {total_of or 'NULL'} {source}", args).fetchone()
    rows = db.execute(f"SELECT {select} {source} ORDER BY {order} LIMIT ? OFFSET ?", [*args, size, (page - 1) * size])
    return [dict(row) for row in rows], total, amount


def relabel(rows: list[dict], **maps: dict[str, str]) -> list[dict]:
    for row in rows:
        for key, labels in maps.items():
            row[key] = labels.get(row[key], row[key])
    return rows


def result(filters: list[dict], columns: list[dict], rows: list[dict], total: int, summary: list[dict] | None = None,
           **extra) -> dict:
    return {"filters": filters, "columns": columns, "rows": rows, "total": total, "summary": summary or [], **extra}


def count_summary(total: int, amount: int | None = None, unit: str = "건") -> list[dict]:
    summary = [{"label": "조회 건수", "value": f"{total:,}{unit}"}]
    if amount is not None:
        summary.append({"label": "합계", "value": f"{amount:,}원"})
    return summary


# ------------------------------------------------------------------ 장학 조회
@screen("학기별 지급 내역")
def awards(db, user, params, page, size):
    term_choices = terms(db)
    dept_choices = options(db, "SELECT id, name FROM portal_departments ORDER BY name")
    code_choices = options(db, "SELECT code, name FROM portal_scholarship_codes ORDER BY code")
    term = choose(params, "term", term_choices, current_term(db))
    dept, code = choose(params, "dept", dept_choices), choose(params, "code", code_choices)
    student_no = "".join(char for char in params.get("student_no", "") if char.isdigit())[:8]
    where, args = ["a.term_id = ?"], [term]
    if dept:
        where.append("s.dept_id = ?")
        args.append(dept)
    if code:
        where.append("a.scholarship_code = ?")
        args.append(code)
    if student_no:
        where.append("a.student_no LIKE ?")
        args.append(student_no + "%")
    # Other units see the scholarships they manage; the scholarship office and finance see all.
    if user["role"] == "UNIT_STAFF":
        where.append("a.source_unit_id = ?")
        args.append(user["unit_id"])
    source = f"""FROM portal_awards a
        JOIN portal_students s ON s.student_no = a.student_no
        JOIN portal_departments d ON d.id = s.dept_id
        JOIN portal_scholarship_codes c ON c.code = a.scholarship_code
        WHERE {' AND '.join(where)}"""
    rows, total, amount = paged(
        db, "a.student_no, s.name, d.name AS dept, s.year_level, c.name AS scholarship, a.amount, "
            "a.pay_type, a.status, COALESCE(a.resolution_id, '') AS resolution",
        source, args, "d.name, a.student_no, a.scholarship_code", page, size, "COALESCE(SUM(a.amount), 0)")
    return result(
        [select_filter("term", "학년도/학기", term_choices, term), select_filter("dept", "학과", dept_choices, dept),
         select_filter("code", "장학금", code_choices, code),
         {"key": "student_no", "label": "학번", "type": "text", "value": student_no}],
        [column("student_no", "학번"), column("name", "성명"), column("dept", "학과"), column("year_level", "학년", "number"),
         column("scholarship", "장학금명"), column("amount", "금액", "money"), column("pay_type", "지급구분"),
         column("status", "상태"), column("resolution", "결의번호")],
        relabel(rows, pay_type=PAY_TYPES, status=AWARD_STATUS), total, count_summary(total, amount),
        writable=user["role"] in writes.OFFICERS, form={
            "action": "amend", "title": "국가장학금 금액 수정", "submit": "금액 수정",
            "confirm": "이 학생의 국가장학금 금액을 고칩니다. 원장에 기록되고 변경 이력이 남습니다.",
            "note": "재단이 금액을 바꿨을 때 장학 담당자가 다시 입력합니다(이번 학기). 다른 장학금은 자동으로 바뀌지 않습니다. 입력 위치는 가정입니다.",
            "fields": [{"key": "student_no", "label": "학번", "type": "text"},
                       {"key": "code", "label": "장학금", "type": "select", "options": [
                           {"value": row[0], "label": row[1]} for row in db.execute(
                               f"SELECT code, name FROM portal_scholarship_codes WHERE code IN ({', '.join('?' * len(writes.AMENDABLE))}) ORDER BY code",
                               writes.AMENDABLE)]},
                       {"key": "amount", "label": "바뀐 금액(원)", "type": "text"},
                       {"key": "reason", "label": "변경 사유", "type": "select",
                        "options": [{"value": reason, "label": reason} for reason in writes.AMEND_REASONS]}]}
        if user["role"] in writes.OFFICERS else None)


@screen("국가장학금 신청 현황")
def aid_applications(db, user, params, page, size):
    year_choices = [{"value": "", "label": "전체"}] + [{"value": str(level), "label": f"{level}학년"} for level in (1, 2, 3, 4)]
    dept_choices = options(db, "SELECT id, name FROM portal_departments ORDER BY name")
    level, dept = choose(params, "year_level", year_choices, "1"), choose(params, "dept", dept_choices)
    where, args = ["s.status = 'ENROLLED'"], []
    if level:
        where.append("s.year_level = ?")
        args.append(int(level))
    if dept:
        where.append("s.dept_id = ?")
        args.append(dept)
    source = f"""FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id
        LEFT JOIN portal_aid_applications p ON p.student_no = s.student_no
          AND p.term_id = (SELECT id FROM portal_terms WHERE is_current = 1)
        WHERE {' AND '.join(where)}"""
    bound = """COALESCE((SELECT SUM(a.amount) FROM portal_awards a JOIN portal_scholarship_codes c
                         ON c.code = a.scholarship_code AND c.tuition_bound = 1
                         WHERE a.student_no = s.student_no
                           AND a.term_id = (SELECT id FROM portal_terms WHERE is_current = 1)), 0)"""
    rows, total, _ = paged(
        db, f"s.student_no, s.name, d.name AS dept, s.year_level, d.tuition, {bound} AS bound_aid, "
            "CASE COALESCE(p.applied, 0) WHEN 1 THEN '신청' ELSE '미신청' END AS applied, "
            "CASE WHEN p.bracket IS NULL THEN '' WHEN p.bracket = 0 THEN '기초·차상위' ELSE p.bracket || '구간' END AS bracket",
        source, args, "s.student_no", page, size)
    return result(
        [select_filter("year_level", "학년", year_choices, level), select_filter("dept", "학과", dept_choices, dept)],
        [column("student_no", "학번"), column("name", "성명"), column("dept", "학과"), column("year_level", "학년", "number"),
         column("tuition", "등록금", "money"), column("bound_aid", "등록금성 수혜", "money"), column("applied", "국가장학금 신청", "center"),
         column("bracket", "소득구간", "center")],
        rows, total, count_summary(total, unit="명"))


@screen("장학금 수혜 내역")
def my_awards(db, user, params, page, size):
    source = """FROM portal_awards a JOIN portal_scholarship_codes c ON c.code = a.scholarship_code
        JOIN portal_terms t ON t.id = a.term_id WHERE a.student_no = ?"""
    rows, total, amount = paged(
        db, "t.year || '-' || t.semester AS term, c.name AS scholarship, a.amount, a.pay_type, a.status",
        source, [user["student_no"]], "a.term_id DESC", page, size, "COALESCE(SUM(a.amount), 0)")
    return result([], [column("term", "학년도/학기"), column("scholarship", "장학금명"), column("amount", "금액", "money"),
                       column("pay_type", "지급구분"), column("status", "상태")],
                  relabel(rows, pay_type=PAY_TYPES, status=AWARD_STATUS), total, count_summary(total, amount))


# ------------------------------------------------------------------ 장학생 관리
@screen("계좌 미입력자 조회")
def missing_accounts(db, user, params, page, size):
    dept_choices = options(db, "SELECT id, name FROM portal_departments WHERE status = 'ACTIVE' ORDER BY name")
    scope_choices = [{"value": "all", "label": "재학생 전체"}, {"value": "awarded", "label": "이번 학기 장학생"}]
    dept = choose(params, "dept", dept_choices)
    scope = choose(params, "scope", scope_choices, "all")
    term = current_term(db)
    where = ["s.status = 'ENROLLED'",
             "NOT EXISTS (SELECT 1 FROM portal_bank_accounts b WHERE b.student_no = s.student_no)"]
    args: list = [term]
    if scope == "awarded":
        where.append("EXISTS (SELECT 1 FROM portal_awards x WHERE x.student_no = s.student_no AND x.term_id = ?)")
        args.append(term)
    if dept:
        where.append("s.dept_id = ?")
        args.append(dept)
    source = f"""FROM portal_students s JOIN portal_departments d ON d.id = s.dept_id
        LEFT JOIN (SELECT student_no, COUNT(*) AS awards, SUM(amount) AS amount FROM portal_awards
                   WHERE term_id = ? GROUP BY student_no) a ON a.student_no = s.student_no
        WHERE {' AND '.join(where)}"""
    rows, total, _ = paged(db, "s.student_no, s.name, d.name AS dept, s.year_level, COALESCE(a.awards, 0) AS awards, "
                               "COALESCE(a.amount, 0) AS amount", source, args, "d.name, s.student_no", page, size)
    return result(
        [select_filter("scope", "조회 대상", scope_choices, scope), select_filter("dept", "학과", dept_choices, dept)],
        [column("student_no", "학번"), column("name", "성명"), column("dept", "학과"), column("year_level", "학년", "number"),
         column("awards", "이번 학기 장학 건수", "number"), column("amount", "장학 금액", "money")],
        rows, total, count_summary(total, unit="명"))


# ------------------------------------------------------------------ 기초 설정
@screen("부서별 예산 배정")
def budgets(db, user, params, page, size):
    year_choices = options(db, "SELECT DISTINCT fiscal_year, fiscal_year || '회계연도' FROM portal_budgets ORDER BY 1 DESC", empty=None)
    year = choose(params, "year", year_choices, year_choices[0]["value"])
    # A partner unit's budget covers everything it registers; the office's lines are per scholarship.
    source = """FROM portal_budgets b JOIN portal_units u ON u.id = b.unit_id
        LEFT JOIN portal_scholarship_codes c ON c.code = b.scholarship_code WHERE b.fiscal_year = ?"""
    used = """(SELECT COALESCE(SUM(a.amount), 0) FROM portal_awards a JOIN portal_terms t ON t.id = a.term_id
               WHERE t.year = b.fiscal_year AND a.source_unit_id = b.unit_id
                 AND (u.kind = 'PARTNER' OR a.scholarship_code = b.scholarship_code))"""
    rows, total, amount = paged(
        db, f"u.name AS unit, COALESCE(c.name, '') AS scholarship, b.amount AS budget, {used} AS used, b.amount - {used} AS remaining",
        source, [int(year)], "u.kind DESC, u.name, c.code", page, size, "COALESCE(SUM(b.amount), 0)")
    return result([select_filter("year", "회계연도", year_choices, year)],
                  [column("unit", "부서"), column("scholarship", "장학금"), column("budget", "배정액", "money"),
                   column("used", "등재액", "money"), column("remaining", "잔액", "money")],
                  rows, total, count_summary(total, amount))


@screen("장학금 명칭(코드) 관리")
def codes(db, user, params, page, size):
    origin_choices = [{"value": "", "label": "전체"}, {"value": "INTERNAL", "label": "교내"}, {"value": "EXTERNAL", "label": "교외"}]
    origin = choose(params, "origin", origin_choices)
    where, args = ("WHERE c.origin = ?", [origin]) if origin else ("", [])
    rows, total, _ = paged(
        db, "c.code, c.name, c.origin, c.category, CASE c.tuition_bound WHEN 1 THEN 'Y' ELSE 'N' END AS tuition_bound, "
            "COALESCE(u.name, '') AS unit, '등록됨' AS state",
        f"FROM portal_scholarship_codes c LEFT JOIN portal_units u ON u.id = c.unit_id {where}", args, "c.code", page, size)
    # Names BUDDY drafted from received documents: on the screen, not registered until the officer fills in the attributes.
    waiting = [row for row in writes.setting_drafts(db, "CODES", current_term(db)) if not row["problem"]]
    pending = [{"code": "", "name": row["name"], "origin": "", "category": "", "tuition_bound": "", "unit": row["unit"],
                "state": "가져옴 · 등록 전"} for row in waiting] if page == 1 and not origin else []
    can = user["role"] in writes.OFFICERS
    units = [dict(row) for row in db.execute("SELECT id, name FROM portal_units WHERE kind IN ('SCHOLARSHIP', 'PARTNER') ORDER BY rowid")]
    form = {"action": "create", "title": "장학금 명칭 등록", "submit": "등록",
            "confirm": "이 명칭과 속성으로 장학금 코드를 등록합니다.",
            "note": "교내/교외, 통계 분류, 등록금 범위 내 여부는 담당자가 정합니다. BUDDY는 명칭만 가져옵니다.",
            "fields": [
                {"key": "name", "label": "장학금 명칭", **({"type": "select", "options": [{"value": row["name"], "label": row["name"]} for row in waiting]}
                                                     if waiting else {"type": "text"})},
                {"key": "code", "label": "코드", "type": "text"},
                {"key": "origin", "label": "교내/교외", "type": "select", "options": [{"value": key, "label": label} for key, label in writes.CODE_ORIGINS.items()]},
                {"key": "category", "label": "통계 분류", "type": "select", "options": [
                    {"value": row[0], "label": row[0]} for row in db.execute("SELECT DISTINCT category FROM portal_scholarship_codes ORDER BY 1")]},
                {"key": "tuition_bound", "label": "등록금 범위 내", "type": "select", "options": [{"value": "Y", "label": "Y (등록금성)"}, {"value": "N", "label": "N"}]},
                {"key": "unit", "label": "담당 부서", "type": "select", "options": [{"value": unit["id"], "label": unit["name"]} for unit in units]}]}
    return result([select_filter("origin", "교내/교외", origin_choices, origin)],
                  [column("code", "코드"), column("name", "장학금 명칭"), column("origin", "교내/교외"),
                   column("category", "통계 분류"), column("tuition_bound", "등록금 범위 내", "center"), column("unit", "담당 부서"),
                   column("state", "상태", "center")],
                  pending + relabel(rows, origin={"INTERNAL": "교내", "EXTERNAL": "교외"}), total + len(pending),
                  [*count_summary(total), *([{"label": "등록 전", "value": f"{len(waiting):,}건"}] if waiting else [])],
                  writable=can, form=form if can else None)


@screen("학기 일정 등록")
def schedules(db, user, params, page, size):
    term_choices = terms(db)
    term = choose(params, "term", term_choices, current_term(db))
    rows, total, _ = paged(db, "name, starts_on, ends_on", "FROM portal_term_schedules WHERE term_id = ?", [term],
                           "starts_on", page, size)
    return result([select_filter("term", "학년도/학기", term_choices, term)],
                  [column("name", "일정"), column("starts_on", "시작일"), column("ends_on", "종료일")],
                  rows, total, count_summary(total))


@screen("학과명 매핑")
def mappings(db, user, params, page, size):
    term_choices = terms(db)
    term = choose(params, "term", term_choices, current_term(db))
    saved = [dict(row) for row in db.execute(
        "SELECT o.name AS old_dept, m.year_level, n.name AS new_dept, '저장됨' AS state FROM portal_dept_mappings m "
        "JOIN portal_departments o ON o.id = m.dept_id JOIN portal_departments n ON n.id = m.mapped_dept_id "
        "WHERE m.term_id = ? ORDER BY o.name, m.year_level", (term,))]
    waiting = writes.setting_drafts(db, "MAPPING", term)
    rows = [{"old_dept": row["old_dept"], "year_level": row["year_level"], "new_dept": row["new_dept"],
             "state": row["problem"] or "가져옴 · 저장 전"} for row in waiting] + saved
    good = sum(1 for row in waiting if not row["problem"])
    can = user["role"] in writes.OFFICERS and bool(waiting)
    return result([select_filter("term", "학년도/학기", term_choices, term)],
                  [column("old_dept", "학과(개편 전)"), column("year_level", "학년", "number"), column("new_dept", "묶을 학과"),
                   column("state", "상태", "center")],
                  rows[(page - 1) * size:page * size], len(rows),
                  [{"label": "저장된 줄", "value": f"{len(saved):,}건"}, *([{"label": "저장 전", "value": f"{len(waiting):,}건"}] if waiting else [])],
                  writable=user["role"] in writes.OFFICERS,
                  actions=[action("save", "저장", f"가져온 {good:,}줄을 이 학기의 학과명 매핑으로 저장합니다.", True),
                           action("clear", "가져온 줄 지우기", "저장하지 않은 줄을 지웁니다. 저장된 매핑은 바뀌지 않습니다.")] if can else [])


@screen("외부 자료 입력")
def completions(db, user, params, page, size):
    term_choices = terms(db)
    dept_choices = options(db, "SELECT id, name FROM portal_departments ORDER BY name")
    term, dept = choose(params, "term", term_choices, current_term(db)), choose(params, "dept", dept_choices)
    where, args = ["e.term_id = ?"], [term]
    if dept:
        where.append("s.dept_id = ?")
        args.append(dept)
    saved = [dict(row) for row in db.execute(
        "SELECT e.student_no, s.name, d.name AS dept, CASE e.completed WHEN 1 THEN '이수' ELSE '미이수' END AS done, '저장됨' AS state "
        "FROM portal_external_completions e JOIN portal_students s ON s.student_no = e.student_no JOIN portal_departments d ON d.id = s.dept_id "
        f"WHERE {' AND '.join(where)} ORDER BY d.name, e.student_no", args)]
    name = next((choice["label"] for choice in dept_choices if choice["value"] == dept), "")
    waiting = [row for row in writes.setting_drafts(db, "COMPLETIONS", term) if not dept or row["dept"] == name]
    rows = [{"student_no": row["student_no"], "name": row["name"], "dept": row["dept"], "done": row["done"],
             "state": row["problem"] or "가져옴 · 저장 전"} for row in waiting] + saved
    good = sum(1 for row in waiting if not row["problem"])
    can = user["role"] in writes.OFFICERS and bool(waiting) and not dept
    return result([select_filter("term", "학년도/학기", term_choices, term), select_filter("dept", "학과", dept_choices, dept)],
                  [column("student_no", "학번"), column("name", "성명"), column("dept", "학과"), column("done", "취업특강 이수", "center"),
                   column("state", "상태", "center")],
                  rows[(page - 1) * size:page * size], len(rows),
                  [{"label": "저장된 행", "value": f"{len(saved):,}건"}, *([{"label": "저장 전", "value": f"{len(waiting):,}건"}] if waiting else [])],
                  writable=user["role"] in writes.OFFICERS,
                  actions=[action("save", "저장", f"가져온 {good:,}행을 이 학기의 취업특강 이수 자료로 저장합니다.", True),
                           action("clear", "가져온 행 지우기", "저장하지 않은 행을 지웁니다. 저장된 자료는 바뀌지 않습니다.")] if can else [])


@screen("성적장학 선발 기준")
def merit_criteria(db, user, params, page, size):
    term_choices = terms(db)
    term = choose(params, "term", term_choices, current_term(db))
    rows, total, _ = paged(db, "tier, quota, '등록금의 ' || rate || '%' AS amount",
                           "FROM portal_merit_criteria WHERE term_id = ?", [term], "rate DESC", page, size)
    return result([select_filter("term", "학년도/학기", term_choices, term)],
                  [column("tier", "등급"), column("quota", "배정 인원", "number"), column("amount", "지급 기준", "center")],
                  rows, total, count_summary(total))


# ------------------------------------------------------------------ 지급
@screen("지출결의")
def resolutions(db, user, params, page, size):
    term_choices = terms(db)
    status_choices = [{"value": "", "label": "전체"}] + [{"value": key, "label": label} for key, label in RESOLUTION_STATUS.items()]
    term = choose(params, "term", term_choices, current_term(db))
    status = choose(params, "status", status_choices)
    where, args = ["r.term_id = ?"], [term]
    if status:
        where.append("r.status = ?")
        args.append(status)
    if user["role"] == "UNIT_STAFF":
        where.append("c.unit_id = ?")
        args.append(user["unit_id"])
    rows, total, amount = paged(
        db, "r.id, r.title, CASE c.origin WHEN 'INTERNAL' THEN '교내장학금' ELSE '교외장학금' END AS account, "
            "c.name AS scholarship, r.headcount, r.total_amount, COALESCE(r.edoc_no, '') AS edoc_no, "
            "COALESCE(r.funds_received_on, '') AS funds_received_on, r.drafted_on, r.status",
        f"FROM portal_resolutions r JOIN portal_scholarship_codes c ON c.code = r.scholarship_code WHERE {' AND '.join(where)}",
        args, "r.id", page, size, "COALESCE(SUM(r.total_amount), 0)")
    return result(
        [select_filter("term", "학년도/학기", term_choices, term), select_filter("status", "상태", status_choices, status)],
        [column("id", "결의번호"), column("title", "적요"), column("account", "계정과목"), column("scholarship", "장학금"),
         column("headcount", "인원", "number"), column("total_amount", "결의 금액", "money"), column("edoc_no", "근거 공문"), column("funds_received_on", "입금일"),
         column("drafted_on", "작성일"), column("status", "상태")],
        relabel([{**row, "_detail": row["id"]} for row in rows], status=RESOLUTION_STATUS), total,
        count_summary(total, amount), detail_label="결의서", detail_kind="resolution", writable=user["role"] in writes.OFFICERS)


@screen("결의 확정")
def confirmations(db, user, params, page, size):
    term_choices = terms(db)
    term = choose(params, "term", term_choices, current_term(db))
    rows, total, amount = paged(
        db, "id, title, headcount, total_amount, COALESCE(paid_on, '') AS paid_on, status",
        "FROM portal_resolutions WHERE term_id = ? AND status IN ('PAID', 'CONFIRMED')", [term], "id", page, size,
        "COALESCE(SUM(total_amount), 0)")
    return result([select_filter("term", "학년도/학기", term_choices, term)],
                  [column("id", "결의번호"), column("title", "제목"), column("headcount", "인원", "number"),
                   column("total_amount", "지급 금액", "money"), column("paid_on", "지급일"), column("status", "상태")],
                  relabel(rows, status=RESOLUTION_STATUS), total, count_summary(total, amount))


@screen("대출 상환 계좌")
def loans(db, user, params, page, size):
    rows, total, amount = paged(
        db, "l.student_no, s.name, d.name AS dept, l.lender, l.amount, COALESCE(l.virtual_account_masked, '미등록') AS account",
        "FROM portal_loans l JOIN portal_students s ON s.student_no = l.student_no "
        "JOIN portal_departments d ON d.id = s.dept_id WHERE l.term_id = ?", [current_term(db)], "l.student_no", page, size,
        "COALESCE(SUM(l.amount), 0)")
    return result([], [column("student_no", "학번"), column("name", "성명"), column("dept", "학과"), column("lender", "대출 기관"),
                       column("amount", "상환 금액", "money"), column("account", "가상계좌")],
                  rows, total, count_summary(total, amount))


# ------------------------------------------------------------------ 전자문서
@screen("받은 문서함")
def received_documents(db, user, params, page, size):
    kind_choices = [{"value": "", "label": "전체"}] + [{"value": key, "label": label} for key, label in EDOC_KINDS.items()]
    kind = choose(params, "kind", kind_choices)
    where, args = ["e.receiver_unit_id = ?"], [user["unit_id"]]
    if kind:
        where.append("e.kind = ?")
        args.append(kind)
    rows, total, _ = paged(
        db, "e.doc_no, e.kind, e.title, u.name AS sender, e.dated_on, COALESCE(e.attachment_name, '') AS attachment, e.status",
        f"FROM portal_edocs e JOIN portal_units u ON u.id = e.sender_unit_id WHERE {' AND '.join(where)}", args,
        "e.dated_on DESC, e.doc_no", page, size)
    for row in rows:
        row["_detail"] = row["doc_no"] if row["attachment"] else None
    return result([select_filter("kind", "문서 종류", kind_choices, kind)],
                  [column("doc_no", "문서번호"), column("kind", "종류"), column("title", "제목"), column("sender", "보낸 부서"),
                   column("dated_on", "시행일"), column("attachment", "첨부"), column("status", "상태")],
                  relabel(rows, kind=EDOC_KINDS, status=EDOC_STATUS), total, count_summary(total),
                  detail_label="첨부 열기", detail_kind="attachment")


def raw_grades(db: sqlite3.Connection, doc: sqlite3.Row, everything: bool) -> dict:
    """The freshmen's high-school records as the computing centre hands them over: one row per subject."""
    year = int(doc["dated_on"][:4])
    total = db.execute("SELECT COUNT(*) FROM portal_highschool_grades g JOIN portal_students s ON s.student_no = g.student_no "
                       "WHERE s.admission_year = ?", (year,)).fetchone()[0]
    rows = [dict(row) for row in db.execute(f"""
        SELECT g.student_no, s.name, d.name AS dept, h.code AS school_code, h.name AS school_name, h.region,
               g.hs_year, g.hs_semester, g.subject, CASE g.subject_type WHEN 'CAREER' THEN '진로선택' ELSE '일반' END AS subject_type,
               g.grade_rank, COALESCE(g.achievement, '') AS achievement
        FROM portal_highschool_grades g JOIN portal_students s ON s.student_no = g.student_no
        JOIN portal_departments d ON d.id = s.dept_id JOIN portal_highschools h ON h.code = s.highschool_code
        WHERE s.admission_year = ? ORDER BY g.student_no, g.hs_year, g.hs_semester, g.id
        {'' if everything else f'LIMIT {PREVIEW_ROWS}'}""", (year,))]
    columns = [column("student_no", "학번"), column("name", "성명"), column("dept", "학과"), column("school_code", "고교코드"),
               column("school_name", "고교명"), column("region", "소재지"), column("hs_year", "학년", "number"),
               column("hs_semester", "학기", "number"), column("subject", "과목"), column("subject_type", "과목구분"),
               column("grade_rank", "등급", "number"), column("achievement", "성취도", "center")]
    return {"doc_no": doc["doc_no"], "title": doc["title"], "sender": doc["sender"], "file_name": doc["attachment_name"],
            "hint": "", "columns": columns, "rows": rows, "total": total, "truncated": total > len(rows),
            "summary": count_summary(total, None, "행")}


def attachment(db: sqlite3.Connection, user: sqlite3.Row, doc_no: str, everything: bool = False) -> dict | None:
    """Rows of a list attached to a document the caller's unit sent or received."""
    doc = db.execute(
        "SELECT e.doc_no, e.title, e.kind, e.dated_on, e.attachment_name, COALESCE(e.scholarship_hint, '') AS hint, u.name AS sender, e.body "
        "FROM portal_edocs e JOIN portal_units u ON u.id = e.sender_unit_id "
        "WHERE e.doc_no = ? AND ? IN (e.receiver_unit_id, e.sender_unit_id)", (doc_no, user["unit_id"])).fetchone()
    if doc is None or not doc["attachment_name"]:
        return None
    if doc["kind"] == "RAW_DATA":
        return raw_grades(db, doc, everything)
    if doc["kind"] == "FUND_NOTICE":
        # The document itself, one line per row, so it opens in the same grid as a list.
        lines = [{"text": line} for line in (doc["body"] or "").splitlines()]
        return {"doc_no": doc["doc_no"], "title": doc["title"], "sender": doc["sender"], "file_name": doc["attachment_name"],
                "hint": doc["hint"], "columns": [column("text", "본문")], "rows": lines, "total": len(lines), "truncated": False,
                "summary": count_summary(len(lines), None, "줄")}
    rows = [dict(row) for row in db.execute(
        "SELECT line_no, student_no, name, dept_name, amount, note FROM portal_edoc_rows WHERE doc_no = ? ORDER BY line_no",
        (doc_no,))]
    roster = doc["kind"] == "ROSTER"
    columns = [column("line_no", "번호", "number"), column("student_no", "학번"), column("name", "성명"), column("dept_name", "학과")]
    columns += [column("amount", "금액", "money")] if roster else []
    columns.append(column("note", "비고"))
    amounts = [row["amount"] for row in rows if row["amount"]]
    return {"doc_no": doc["doc_no"], "title": doc["title"], "sender": doc["sender"], "file_name": doc["attachment_name"],
            "hint": doc["hint"], "columns": columns, "rows": rows, "total": len(rows), "truncated": False,
            "summary": count_summary(len(rows), sum(amounts) if roster else None, "행")}


# ------------------------------------------------------------------ 연계 · 장학생 관리 (입력·저장)
INBOX_STATUS = {"PENDING": "대기", "IMPORTED": "가져옴", "RETURNED": "돌려보냄"}
INBOX_KINDS = {"AWARD_ROSTER": "장학생 명단", "RESOLUTION_DRAFT": "지출결의서 초안", "SETTINGS_DRAFT": "기초 설정 초안"}
LINK_LABELS = {**reads.INTERFACES, "W1": "장학생 명단 올리기", "W2": "기초 설정 초안 올리기", "W3": "지출결의서 초안 올리기",
               "E": "변동 알림 가져가기"}


def local(at: str | None) -> str:
    """Stored UTC timestamp as Korean local time."""
    return (datetime.fromisoformat(at) + timedelta(hours=9)).strftime("%Y-%m-%d %H:%M") if at else ""


def action(key: str, label: str, confirm: str = "", primary: bool = False) -> dict:
    return {"key": key, "label": label, "confirm": confirm, "primary": primary}


@screen("BUDDY 연계함")
def link_inbox(db, user, params, page, size):
    status_choices = [{"value": "", "label": "전체"}] + [{"value": key, "label": label} for key, label in INBOX_STATUS.items()]
    status = choose(params, "status", status_choices)
    where, args = ("WHERE i.status = ?", [status]) if status else ("", [])
    rows, total, _ = paged(
        db, "i.id, i.title, i.kind, i.row_count, i.total_amount, u.name AS sender, i.created_at, i.status, "
            "COALESCE(h.name, '') AS handler, i.handled_at, i.note",
        f"FROM link_inbox i JOIN portal_users u ON u.id = i.created_by LEFT JOIN portal_users h ON h.id = i.handled_by {where}",
        args, "i.id DESC", page, size)
    for row in rows:
        row["_detail"] = row["id"]
        row["created_at"], row["handled_at"] = local(row["created_at"]), local(row["handled_at"])
    log = [dict(row) for row in db.execute(
        "SELECT l.at, u.name AS actor, l.interface, l.row_count FROM link_sync_log l JOIN portal_users u ON u.id = l.actor "
        "ORDER BY l.id DESC LIMIT 30")]
    for row in log:
        row["at"], row["label"] = local(row["at"]), LINK_LABELS.get(row["interface"], "")
    waiting = db.execute("SELECT COUNT(*) FROM link_inbox WHERE status = 'PENDING'").fetchone()[0]
    sent = [dict(row) for row in db.execute(
        "SELECT o.created_at, o.title, o.row_count, o.total_amount, u.name AS sender, o.status FROM link_outbox o "
        "JOIN portal_users u ON u.id = o.created_by ORDER BY o.id DESC LIMIT 30")]
    for row in sent:
        row["created_at"], row["status"] = local(row["created_at"]), {"NEW": "BUDDY에서 대기", "TAKEN": "BUDDY가 받음"}[row["status"]]
    return result(
        [select_filter("status", "상태", status_choices, status)],
        [column("id", "번호", "number"), column("title", "제목"), column("kind", "종류"), column("row_count", "건수", "number"),
         column("total_amount", "합계", "money"), column("sender", "보낸 사람"), column("created_at", "받은 시각"),
         column("status", "상태", "center"), column("handler", "처리자"), column("handled_at", "처리 시각"), column("note", "돌려보낸 사유")],
        relabel(rows, kind=INBOX_KINDS, status=INBOX_STATUS), total,
        [*count_summary(total), {"label": "대기", "value": f"{waiting:,}건"}],
        detail_label="열어 보기", detail_kind="inbox", writable=user["role"] in writes.OFFICERS,
        list_title="BUDDY에서 받은 것",
        guide="BUDDY와 주고받는 자료가 모이는 곳입니다. BUDDY가 만든 장학생 명단과 지출결의서 초안이 '받은 것'에 들어오고, [열기]로 확인한 뒤 "
              "[가져오기]를 눌러야 포털 화면에 반영됩니다. 포털에서 [BUDDY로 보내기]한 것은 '보낸 것'에 남습니다.",
        subs=[{"title": "BUDDY로 보낸 것 (일괄 등록 화면의 [BUDDY로 보내기])",
               "columns": [column("created_at", "보낸 시각"), column("title", "제목"), column("row_count", "건수", "number"),
                           column("total_amount", "합계", "money"), column("sender", "보낸 사람"), column("status", "상태", "center")],
               "rows": sent},
              {"title": "BUDDY 연계 기록 (최근 30건 · 내용은 남기지 않고 건수만 남깁니다)",
               "columns": [column("at", "시각"), column("actor", "계정"), column("interface", "인터페이스", "center"),
                           column("label", "내용"), column("row_count", "건수", "number")], "rows": log}])


def draft_screen(db, user, params, page, size, *, partner: bool):
    """Rows brought in from the inbox, waiting for [저장]: the office's own nominees, or other units' rosters."""
    term_choices = terms(db)
    code_choices = options(
        db, f"SELECT c.code, c.name FROM portal_scholarship_codes c WHERE EXISTS (SELECT 1 FROM portal_award_drafts d "
            f"WHERE d.scholarship_code = c.code AND d.source_unit_id {'<>' if partner else '='} ?) ORDER BY c.code",
        user["unit_id"], empty="가져온 명단 전체")
    term = choose(params, "term", term_choices, current_term(db))
    code = choose(params, "code", code_choices, code_choices[1]["value"] if len(code_choices) == 2 else "")
    rows = writes.drafts(db, term, code, unit_id=user["unit_id"], partner=partner)
    good = [row for row in rows if not row["problem"]]
    summary = count_summary(len(rows), sum(row["amount"] for row in rows))
    summary.append({"label": "저장 가능", "value": f"{len(good):,}건 {sum(row['amount'] for row in good):,}원"})
    units = list(dict.fromkeys(row["source_unit_id"] for row in rows))
    line = writes.budget_line(db, term, units[0], code) if code and len(units) == 1 else None
    if line:
        summary.append({"label": "부서 예산 잔액" if partner else "예산 잔액", "value": f"{line['remaining']:,}원"})
    shown = [{**row, "pay_type": PAY_TYPES[row["pay_type"]], "problem": row["problem"] or "정상"}
             for row in rows[(page - 1) * size:page * size]]
    can = user["role"] in writes.OFFICERS and bool(rows) and bool(code)
    done = "등재합니다. 등재하면 해당 부서가 지출결의를 할 수 있습니다" if partner else "장학생으로 생성합니다. 원장에 기록됩니다"
    return result(
        [select_filter("term", "학년도/학기", term_choices, term), select_filter("code", "장학금", code_choices, code)],
        [*([column("unit", "추천 부서")] if partner else []), column("student_no", "학번"), column("name", "성명"), column("dept", "학과"),
         column("scholarship", "장학금명"), column("amount", "금액", "money"), column("pay_type", "지급구분"), column("problem", "확인 결과")],
        shown, len(rows), summary, writable=user["role"] in writes.OFFICERS,
        actions=[action("save", "저장", f"확인 결과가 정상인 {len(good):,}건을 {done}.", True),
                 action("clear_rejected", "거부 행 지우기", "확인 결과가 정상이 아닌 행을 이 화면에서 지웁니다."),
                 action("clear", "전체 비우기", "가져온 명단을 모두 지웁니다. 원장은 바뀌지 않습니다.")] if can else [])


@screen("장학생 생성")
def award_drafts(db, user, params, page, size):
    return draft_screen(db, user, params, page, size, partner=False)


@screen("기타 장학생 등재")
def partner_listing(db, user, params, page, size):
    return draft_screen(db, user, params, page, size, partner=True)


@screen("일괄 등록")
def bulk_register(db, user, params, page, size):
    term_choices = terms(db)
    code_choices = options(
        db, "SELECT c.code, c.name FROM portal_scholarship_codes c WHERE EXISTS (SELECT 1 FROM portal_awards a "
            "WHERE a.scholarship_code = c.code AND a.status IN ('CREATED', 'REGISTERED')) ORDER BY c.code", empty="전체")
    status_choices = [{"value": "CREATED", "label": "생성 (등록 전)"}, {"value": "REGISTERED", "label": "일괄등록"}]
    term = choose(params, "term", term_choices, current_term(db))
    # Opens on what there is to do: rows waiting for registration if any, otherwise the registered ones,
    # with a scholarship already chosen so the buttons are there.
    waiting = db.execute("SELECT 1 FROM portal_awards WHERE term_id = ? AND status = 'CREATED'", (term,)).fetchone()
    status = choose(params, "status", status_choices, "CREATED" if waiting else "REGISTERED")
    first = db.execute("SELECT scholarship_code FROM portal_awards WHERE term_id = ? AND status = ? AND resolution_id IS NULL "
                       "ORDER BY scholarship_code LIMIT 1", (term, status)).fetchone()
    code = choose(params, "code", code_choices, first[0] if first and "code" not in params else "")
    where, args = ["a.term_id = ?", "a.status = ?"], [term, status]
    if code:
        where.append("a.scholarship_code = ?")
        args.append(code)
    rows, total, amount = paged(
        db, "a.id AS _id, a.student_no, s.name, d.name AS dept, c.name AS scholarship, a.amount, a.pay_type, a.status, "
            "COALESCE(a.resolution_id, '') AS resolution",
        f"""FROM portal_awards a JOIN portal_students s ON s.student_no = a.student_no JOIN portal_departments d ON d.id = s.dept_id
            JOIN portal_scholarship_codes c ON c.code = a.scholarship_code WHERE {' AND '.join(where)}""",
        args, "a.resolution_id IS NOT NULL, a.scholarship_code, a.student_no", page, size, "COALESCE(SUM(a.amount), 0)")
    can = user["role"] in writes.OFFICERS and bool(code) and total > 0
    buttons = []
    if can and status == "CREATED":
        buttons = [action("register", "일괄 등록", "장학생을 일괄 등록합니다. 등록한 장학생은 지출결의 대상이 됩니다.", True)]
    elif can:
        buttons = [action("send", "BUDDY로 보내기", "아직 결의하지 않은 장학생을 BUDDY로 보내 지출결의서 초안을 준비합니다. 원장은 바뀌지 않습니다.")]
    return result(
        [select_filter("term", "학년도/학기", term_choices, term), select_filter("code", "장학금", code_choices, code),
         select_filter("status", "상태", status_choices, status)],
        [column("student_no", "학번"), column("name", "성명"), column("dept", "학과"), column("scholarship", "장학금명"),
         column("amount", "금액", "money"), column("pay_type", "지급구분"), column("status", "상태", "center"),
         column("resolution", "결의번호")],
        relabel(rows, pay_type=PAY_TYPES, status=AWARD_STATUS), total, count_summary(total, amount),
        writable=user["role"] in writes.OFFICERS, selectable=bool(buttons), actions=buttons)


# ------------------------------------------------------------------ 시스템 · 학생
@screen("계정·권한 관리")
def accounts(db, user, params, page, size):
    rows, total, _ = paged(db, "p.id, p.name, COALESCE(u.name, '') AS unit, p.role, "
                               "CASE WHEN p.created_at IS NULL THEN '기본' ELSE '추가' END AS origin, p.created_at",
                           "FROM portal_users p LEFT JOIN portal_units u ON u.id = p.unit_id", [], "p.rowid", page, size)
    for row in rows:
        row["created_at"] = local(row["created_at"])
        row["buddy"] = "" if row["role"] == "STUDENT" else "사용"
    units = [dict(row) for row in db.execute("SELECT id, name, kind FROM portal_units ORDER BY rowid")]
    form = {"action": "create", "title": "교직원 계정 추가", "submit": "계정 생성",
            "note": "시연용 계정입니다. 비밀번호가 없으며 실제 인증이 아닙니다. 만든 계정은 포털과 BUDDY 로그인 화면에 바로 나옵니다.",
            "fields": [
                {"key": "name", "label": "성명", "type": "text"},
                {"key": "unit", "label": "부서", "type": "select", "options": [{"value": unit["id"], "label": unit["name"]} for unit in units]},
                {"key": "role", "label": "역할", "type": "select", "depends_on": "unit",
                 "options": [{"value": role, "label": ROLE_LABELS[role], "when": unit["id"]}
                             for unit in units for role in writes.allowed_roles(unit)]}]}
    return result([], [column("id", "계정"), column("name", "성명"), column("unit", "부서"), column("role", "역할"),
                       column("buddy", "BUDDY", "center"), column("origin", "구분", "center"), column("created_at", "생성 시각")],
                  relabel(rows, role=ROLE_LABELS), total, count_summary(total),
                  writable=user["role"] == "IT_ADMIN", form=form if user["role"] == "IT_ADMIN" else None)


@screen("계좌 등록")
def my_account(db, user, params, page, size):
    rows = [dict(row) for row in db.execute(
        "SELECT bank, account_masked, registered_on FROM portal_bank_accounts WHERE student_no = ?", (user["student_no"],))]
    return result([], [column("bank", "은행"), column("account_masked", "계좌번호"), column("registered_on", "등록일")],
                  rows, len(rows), [{"label": "등록 상태", "value": "등록됨" if rows else "미등록"}], writable=True,
                  form={"action": "save", "title": "계좌 변경" if rows else "계좌 등록", "submit": "저장",
                        "confirm": "이 계좌를 장학금 지급 계좌로 등록합니다.",
                        "note": "본인 명의 계좌만 등록할 수 있습니다. 모의 시스템이므로 실제 계좌번호를 넣지 마세요. 끝 4자리만 남기고 가려서 저장합니다.",
                        "fields": [{"key": "bank", "label": "은행", "type": "select",
                                    "options": [{"value": bank, "label": bank} for bank in writes.banks(db)]},
                                   {"key": "account", "label": "계좌번호", "type": "text"}]})


# ------------------------------------------------------------------ 지출결의서
DIGITS = "영일이삼사오육칠팔구"
PAY_TARGETS = {"CASH": "개인계좌", "TUITION_WAIVER": "등록금 감면", "LOAN_REPAY": "대출상환 가상계좌"}
# The other side of the entry, by how the money leaves. The office's real chart of accounts is not known; these are assumptions.
CREDIT_ITEMS = {"CASH": "보통예금", "TUITION_WAIVER": "등록금수입", "LOAN_REPAY": "보통예금"}


def korean_amount(amount: int) -> str:
    """12,345,000 -> 금 일천이백삼십사만오천원정, as written on a payment voucher."""
    if amount == 0:
        return "금 영원정"
    words, sign = "", "△" if amount < 0 else ""
    for power, unit in ((8, "억"), (4, "만"), (0, "")):
        chunk = abs(amount) // 10 ** power % 10_000
        if chunk:
            part = "".join(DIGITS[chunk // 10 ** place % 10] + name for place, name in ((3, "천"), (2, "백"), (1, "십"), (0, ""))
                           if chunk // 10 ** place % 10)
            words += part + unit
    return f"금 {sign}{words}원정"


def resolution_form(db: sqlite3.Connection, user: sqlite3.Row, resolution_id: str) -> dict | None:
    """The payment voucher (지출결의서) of one resolution with its list of payees."""
    row = db.execute("""
        SELECT r.*, c.name AS scholarship, c.origin, c.category, c.unit_id, u.name AS unit, t.year, t.semester,
               e.title AS edoc_title, e.status AS edoc_status, e.dated_on AS edoc_dated_on
        FROM portal_resolutions r JOIN portal_scholarship_codes c ON c.code = r.scholarship_code
        JOIN portal_units u ON u.id = c.unit_id JOIN portal_terms t ON t.id = r.term_id
        LEFT JOIN portal_edocs e ON e.doc_no = r.edoc_no WHERE r.id = ?""", (resolution_id,)).fetchone()
    if row is None or (user["role"] == "UNIT_STAFF" and row["unit_id"] != user["unit_id"]):
        return None
    # Where each payment goes. Account numbers are the masked ones the portal keeps; a full number exists nowhere.
    payees = [dict(item) for item in db.execute("""
        SELECT a.id, a.student_no, s.name, d.name AS dept, a.amount, a.pay_type,
               CASE a.pay_type WHEN 'CASH' THEN COALESCE(b.bank, '') WHEN 'LOAN_REPAY' THEN COALESCE(l.lender, '') ELSE '' END AS bank,
               CASE a.pay_type WHEN 'CASH' THEN COALESCE(b.account_masked, '미등록')
                               WHEN 'LOAN_REPAY' THEN COALESCE(l.virtual_account_masked, '미등록') ELSE '-' END AS account,
               CASE a.pay_type WHEN 'CASH' THEN s.name WHEN 'LOAN_REPAY' THEN COALESCE(l.lender, '') ELSE '머전대학교' END AS holder
        FROM portal_awards a JOIN portal_students s ON s.student_no = a.student_no JOIN portal_departments d ON d.id = s.dept_id
        LEFT JOIN portal_bank_accounts b ON b.student_no = a.student_no
        LEFT JOIN portal_loans l ON l.student_no = a.student_no AND l.term_id = a.term_id
        WHERE a.resolution_id = ? ORDER BY d.name, a.student_no""", (resolution_id,))]
    for payee in payees:
        payee["target"] = PAY_TARGETS[payee["pay_type"]]
        payee["memo"] = f"{payee['student_no']} {payee['dept']}"
        payee["used_on"] = row["paid_on"] or ""
    by_type: dict[str, list[int]] = {}
    for payee in payees:
        entry = by_type.setdefault(payee["pay_type"], [0, 0])
        entry[0] += 1
        entry[1] += payee["amount"]
    drafter = db.execute("SELECT name FROM portal_users WHERE id = ?", (row["drafted_by"],)).fetchone() \
        or db.execute("SELECT name FROM portal_users WHERE unit_id = ? ORDER BY rowid", (row["unit_id"],)).fetchone()
    editable = row["status"] == "DRAFT" and user["role"] in writes.OFFICERS and row["unit_id"] == user["unit_id"]
    options = [dict(item) for item in db.execute("""
        SELECT e.doc_no, e.title, e.dated_on, e.status FROM portal_edocs e WHERE e.kind = 'PAYMENT_BASIS' AND e.sender_unit_id = ?
          AND NOT EXISTS (SELECT 1 FROM portal_resolutions r WHERE r.edoc_no = e.doc_no AND r.id <> ?)
        ORDER BY e.dated_on DESC, e.doc_no""", (row["unit_id"], resolution_id))] if editable else []
    summary = row["summary"] or f"{row['year']}학년도 {row['semester']}학기 {row['title']} 지급 ({row['headcount']:,}명)"
    deadline = (date.fromisoformat(row["funds_received_on"]) + timedelta(days=21)).isoformat() if row["funds_received_on"] else ""
    manager = db.execute("SELECT name FROM portal_users WHERE role = 'TEAM_MANAGER'").fetchone()
    finance = db.execute("SELECT name FROM portal_users WHERE role = 'FINANCE'").fetchone()
    done = {"DRAFT": 0, "SUBMITTED": 1, "APPROVED": 3, "PAID": 3, "CONFIRMED": 3}[row["status"]]
    signers = [("담당", drafter["name"] if drafter else ""), ("팀장", manager["name"] if manager else ""),
               ("재무팀", finance["name"] if finance else ""), ("결재권자", "")]
    internal = row["origin"] == "INTERNAL"
    # Budget of the unit for this scholarship in the fiscal year, and what vouchers have drawn on it so far.
    budget = db.execute("SELECT SUM(amount) FROM portal_budgets WHERE fiscal_year = ? AND unit_id = ? AND (scholarship_code = ? OR scholarship_code IS NULL)",
                        (row["year"], row["unit_id"], row["scholarship_code"])).fetchone()[0]
    spent = db.execute("SELECT COALESCE(SUM(r.total_amount), 0) FROM portal_resolutions r JOIN portal_terms t ON t.id = r.term_id "
                       "WHERE t.year = ? AND r.scholarship_code = ? AND r.status <> 'DRAFT' AND r.id <> ?",
                       (row["year"], row["scholarship_code"], resolution_id)).fetchone()[0] + row["total_amount"]
    account_name = "교내장학금" if internal else "교외장학금"
    return {
        "program": f"{row['year']}학년도 장학사업", "category": row["category"],
        "budget": {"unit": row["unit"], "account": account_name, "item": row["scholarship"], "amount": budget,
                   "this": row["total_amount"], "spent": spent, "left": budget - spent if budget is not None else None},
        "entries": {"debit": [{"item": account_name, "amount": row["total_amount"], "note": row["scholarship"]}],
                    "credit": [{"item": CREDIT_ITEMS[key], "amount": amount, "note": PAY_TYPES[key]} for key, (_, amount) in sorted(by_type.items())]},
        "id": row["id"], "status": RESOLUTION_STATUS[row["status"]],
        "fiscal_year": row["year"], "term": f"{row['year']}학년도 {row['semester']}학기",
        "accounting": "교비회계", "fund": "등록금회계" if internal else "비등록금회계",
        "account": {"hang": "학생경비", "mok": "교내장학금" if internal else "교외장학금"},
        "unit": row["unit"], "drafter": drafter["name"] if drafter else "", "drafted_on": row["drafted_on"],
        "title": row["title"], "scholarship": row["scholarship"],
        "summary": summary, "note": row["note"], "edoc_no": row["edoc_no"] or "", "deadline": deadline,
        "editable": editable, "cancellable": editable and row["drafted_by"] is not None,
        "from_buddy": row["drafted_by"] is not None,
        "basis_options": [{"value": item["doc_no"], "label": f"{item['doc_no']}  {item['title']} ({EDOC_STATUS[item['status']]})"} for item in options],
        "checks": writes.submit_checks(db, resolution_id) if row["status"] == "DRAFT" else [],
        "amount": row["total_amount"], "amount_korean": korean_amount(row["total_amount"]), "headcount": row["headcount"],
        "funds_received_on": row["funds_received_on"] or "", "paid_on": row["paid_on"] or "",
        "basis": {"doc_no": row["edoc_no"] or "", "title": row["edoc_title"] or "", "dated_on": row["edoc_dated_on"] or "",
                  "status": EDOC_STATUS.get(row["edoc_status"], "") if row["edoc_no"] else "미첨부"},
        "pay_types": [{"label": PAY_TYPES[key], "count": count, "amount": amount} for key, (count, amount) in sorted(by_type.items())],
        "approvals": [{"role": role, "name": name, "state": "결재" if index < done else "대기" if index == done and row["status"] != "DRAFT" else ""}
                      for index, (role, name) in enumerate(signers)],
        "attachments": ["지급 대상자 명단", *([f"근거 공문 {row['edoc_no']}"] if row["edoc_no"] else [])],
        "payees": relabel(payees, pay_type=PAY_TYPES),
    }
