"""BUDDY features and the link layer's HTTP surface.

BUDDY reaches portal data only through ``app.link.reads``. The files in
``app/buddy`` never name a ``portal_*`` table; a test keeps it that way.
"""
import base64
import binascii
import sqlite3
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import BaseModel, ConfigDict, Field

from app.buddy import (
    accounts,
    deadlines,
    drafts,
    files,
    recheck,
    regional,
    roster,
    semester,
    voucher,
    workspace,
)
from app.core.db import get_db
from app.core.errors import ApiError
from app.link import inbox, reads
from app.routers.portal import User

Db = Annotated[sqlite3.Connection, Depends(get_db)]
link_router = APIRouter(prefix="/api/v1/link", tags=["link"])
buddy_router = APIRouter(prefix="/api/v1/buddy", tags=["buddy"])
REGIONAL_CODE = "E104"


def office(user: User) -> sqlite3.Row:
    """Linked reads follow the caller's portal rights: the scholarship office only."""
    if user["role"] not in reads.READ_ROLES:
        raise ApiError(403, "LINK_NOT_ALLOWED", "장학 담당 부서 계정만 포털 자료를 가져올 수 있습니다.")
    return user


Office = Annotated[sqlite3.Row, Depends(office)]


def demo_today(db: sqlite3.Connection) -> str:
    return db.execute("SELECT value FROM demo_meta WHERE key = 'demo_today'").fetchone()[0]


def demo_year(db: sqlite3.Connection) -> int:
    return int(demo_today(db)[:4])


def term_label(term: str) -> str:
    return f"{term[:4]}학년도 {term[5:]}학기"


# ------------------------------------------------------------------ link: reads
@link_router.get("/status")
def link_status(db: Db, user: Office):
    return {"interfaces": reads.status(db)}


@link_router.get("/students")
def link_students(db: Db, user: Office, admission_year: Annotated[int | None, Query(ge=2000, le=2100)] = None,
                  student_nos: Annotated[str | None, Query(max_length=4000)] = None):
    numbers = [item for item in (student_nos or "").split(",") if item] or None
    if admission_year is None and numbers is None:
        raise ApiError(400, "CONDITION_REQUIRED", "입학연도나 학번을 지정해 주세요.")
    return {"rows": reads.students(db, user["id"], admission_year=admission_year, student_nos=numbers)}


@link_router.get("/tuition-aid")
def link_tuition_aid(db: Db, user: Office, admission_year: Annotated[int | None, Query(ge=2000, le=2100)] = None):
    return {"rows": reads.tuition_aid(db, user["id"], admission_year=admission_year)}


@link_router.get("/accounts/missing")
def link_missing_accounts(db: Db, user: Office):
    return {"rows": reads.missing_accounts(db, user["id"])}


@link_router.get("/highschool-grades")
def link_grades(db: Db, user: Office, admission_year: Annotated[int, Query(ge=2000, le=2100)],
                student_no: Annotated[str | None, Query(pattern=r"^\d{8}$")] = None):
    return reads.highschool_grades(db, user["id"], admission_year=admission_year, student_no=student_no)


@link_router.get("/scholarship-codes")
def link_codes(db: Db, user: Office):
    return {"rows": reads.scholarship_codes(db, user["id"])}


@link_router.get("/budgets")
def link_budgets(db: Db, user: Office, year: Annotated[int | None, Query(ge=2000, le=2100)] = None):
    return {"rows": reads.budgets(db, user["id"], fiscal_year=year or demo_year(db))}


@link_router.get("/resolutions")
def link_resolutions(db: Db, user: Office):
    return {"rows": reads.resolutions(db, user["id"])}


@link_router.get("/edocs/received")
def link_documents(db: Db, user: Office):
    return {"rows": reads.received_documents(db, user["id"], unit_id=user["unit_id"])}


@link_router.get("/edocs/{doc_no}/rows")
def link_document_rows(doc_no: str, db: Db, user: Office):
    rows = reads.document_rows(db, user["id"], unit_id=user["unit_id"], doc_no=doc_no)
    if rows is None:
        raise ApiError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.")
    return {"rows": rows}


@link_router.get("/settings")
def link_settings(db: Db, user: Office):
    return reads.settings(db, user["id"])


@link_router.get("/events")
def link_events(db: Db, user: Office, after: Annotated[int, Query(ge=0, le=10_000_000_000)] = 0):
    """E1-E4: what changed in the portal since the event with id ``after``."""
    return {"events": reads.events(db, user["id"], after=after)}


# ------------------------------------------------------------------ link: upload drafts (W1, W2, W3)
class RosterRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_no: str = Field(pattern=r"^\d{8}$")
    amount: int = Field(gt=0, le=100_000_000)
    pay_type: Literal["CASH", "TUITION_WAIVER", "LOAN_REPAY"]


class RosterDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["AWARD_ROSTER"]
    term: str = Field(pattern=r"^\d{4}-[12]$")
    scholarship_code: str = Field(pattern=r"^[A-Z]\d{3}$")
    rows: list[RosterRow] = Field(min_length=1, max_length=inbox.MAX_ROWS)
    doc_no: str | None = Field(default=None, max_length=60)


class VoucherDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["RESOLUTION_DRAFT"]
    term: str = Field(pattern=r"^\d{4}-[12]$")
    scholarship_code: str = Field(pattern=r"^[A-Z]\d{3}$")
    pay_type: Literal["CASH", "TUITION_WAIVER", "LOAN_REPAY"]
    title: str = Field(min_length=1, max_length=60)
    summary: str = Field(min_length=1, max_length=120)
    note: str = Field(default="", max_length=300)
    edoc_no: str | None = Field(default=None, max_length=60)
    award_ids: list[int] = Field(min_length=1, max_length=voucher.BATCH)


class MappingRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dept_id: str = Field(pattern=r"^D\d{3}$")
    year_level: int = Field(ge=1, le=4)
    mapped_dept_id: str = Field(pattern=r"^D\d{3}$")


class CodeRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=40)
    doc_no: str = Field(min_length=1, max_length=60)


class SettingsDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["SETTINGS_DRAFT"]
    term: str = Field(pattern=r"^\d{4}-[12]$")
    section: Literal["MAPPING", "CODES", "COMPLETIONS"]
    mapping: list[MappingRow] = Field(default_factory=list, max_length=200)
    codes: list[CodeRow] = Field(default_factory=list, max_length=50)
    doc_no: str | None = Field(default=None, max_length=60)


def settings_rows(db: sqlite3.Connection, user: sqlite3.Row, body: SettingsDraft) -> list[dict]:
    """The rows of a settings draft. Only rows BUDDY itself would draft are let through, so a request cannot slip in others."""
    if body.section == "MAPPING":
        drafted = {(row["dept_id"], row["year_level"], row["mapped_dept_id"]) for row in semester.mapping_draft(reads.settings(db, user["id"]))}
        rows = [row.model_dump() for row in body.mapping if (row.dept_id, row.year_level, row.mapped_dept_id) in drafted]
    elif body.section == "CODES":
        documents = reads.received_documents(db, user["id"], unit_id=user["unit_id"])
        drafted = {(row["name"], row["doc_no"]): row for row in semester.new_codes(documents, reads.scholarship_codes(db, user["id"]))}
        rows = [{"name": row.name, "doc_no": row.doc_no, "unit_id": drafted[(row.name, row.doc_no)]["unit_id"]}
                for row in body.codes if (row.name, row.doc_no) in drafted]
    else:
        rows = completion_draft(db, user, body.doc_no or "")["rows"]
    if not rows:
        raise ApiError(422, "NOTHING_TO_SEND", "보낼 수 있는 초안 행이 없습니다. 화면을 새로 고친 뒤 다시 골라 주세요.")
    return rows


@link_router.post("/inbox")
def link_put_draft(body: Annotated[RosterDraft | VoucherDraft | SettingsDraft, Field(discriminator="kind")], response: Response, db: Db,
                   user: Office, idempotency_key: Annotated[str, Header(pattern=r"^[A-Za-z0-9-]{8,64}$")]):
    """Puts a draft in the portal's inbox. The ledger does not change until a person imports and saves it there."""
    if isinstance(body, RosterDraft):
        item, created = inbox.put_roster(db, user, key=idempotency_key, term=body.term, code=body.scholarship_code,
                                         rows=[row.model_dump() for row in body.rows], doc_no=body.doc_no)
    elif isinstance(body, SettingsDraft):
        found = inbox.existing(db, user, idempotency_key)
        item, created = (found, False) if found else inbox.put_settings(
            db, user, key=idempotency_key, term=body.term, section=body.section, rows=settings_rows(db, user, body),
            doc_no=body.doc_no if body.section == "COMPLETIONS" else None)
    else:
        item, created = inbox.put_voucher(db, user, key=idempotency_key, draft=body.model_dump(exclude={"kind"}))
    response.status_code = 201 if created else 200
    return {"item": item, "created": created}


@link_router.get("/inbox")
def link_my_inbox(db: Db, user: Office):
    return {"items": inbox.mine(db, user)}


# ------------------------------------------------------------------ feature 2: rosters from other units
def checked_roster(db: sqlite3.Connection, user: sqlite3.Row, doc: dict, documents: list[dict], codes: list[dict],
                   budgets: list[dict], code: str | None) -> dict:
    """One received roster, checked against the portal's data for the chosen (or proposed) scholarship code."""
    rows = reads.document_rows(db, user["id"], unit_id=user["unit_id"], doc_no=doc["doc_no"]) or []
    suggestion = roster.suggest_code(doc["scholarship_hint"] or "", codes, doc["sender_unit_id"])
    chosen = next((item for item in codes if item["code"] == (code or (suggestion["code"] if suggestion else ""))), None)
    numbers = sorted({row["student_no"] for row in rows})
    students = {row["student_no"]: row for row in reads.students(db, user["id"], student_nos=numbers)} if numbers else {}
    aid = {row["student_no"]: row for row in reads.tuition_aid(db, user["id"])}
    # Rosters that arrived earlier: a student named there too needs a person's look.
    earlier = [item for item in documents if (item["dated_on"], item["doc_no"]) < (doc["dated_on"], doc["doc_no"])]
    elsewhere = {row["student_no"]: item["sender"] for item in earlier
                 for row in reads.document_rows(db, user["id"], unit_id=user["unit_id"], doc_no=item["doc_no"]) or []}
    already = reads.awarded(db, user["id"], code=chosen["code"]) if chosen else set()
    checked = roster.check(rows, students=students, aid=aid, tuition_bound=bool(chosen and chosen["tuition_bound"]),
                           already=already, elsewhere=elsewhere, dept_names=dept_names(db, user))
    budget = next((line for line in budgets if line["unit_id"] == doc["sender_unit_id"]), None)
    summary = roster.summarize(checked, budget)
    return {"doc_no": doc["doc_no"], "title": doc["title"], "sender": doc["sender"], "dated_on": doc["dated_on"],
            "hint": doc["scholarship_hint"] or "", "file_name": doc["attachment_name"],
            "suggested_code": suggestion["code"] if suggestion else None,
            "code": chosen["code"] if chosen else None, "scholarship": chosen["name"] if chosen else None,
            "summary": summary, "rows": checked,
            "return_note": roster.return_note(doc["sender"], doc["title"], checked, remaining=summary["remaining"])}


def dept_names(db: sqlite3.Connection, user: sqlite3.Row) -> dict[str, set[str]]:
    """Every name a department may be written under: its own and the one before or after a reorganisation."""
    names: dict[str, set[str]] = {}
    for reorg in reads.settings(db, user["id"])["reorgs"]:
        pair = {reorg["old_dept"], reorg["new_dept"]}
        for name in pair:
            names.setdefault(name, {name}).update(pair)
    return names


@buddy_router.get("/rosters")
def rosters(db: Db, user: Office):
    """Rosters other units sent in, each with its row counts, proposed code and where it stands in the portal."""
    documents = [doc for doc in reads.received_documents(db, user["id"], unit_id=user["unit_id"]) if doc["kind"] == "ROSTER"]
    codes, budgets = reads.scholarship_codes(db, user["id"]), reads.budgets(db, user["id"], fiscal_year=demo_year(db))
    sent = {item["doc_no"]: item for item in reversed(inbox.mine(db, user)) if item["doc_no"]}
    items = []
    for doc in sorted(documents, key=lambda item: (item["dated_on"], item["doc_no"])):
        found = checked_roster(db, user, doc, documents, codes, budgets, None)
        items.append({key: found[key] for key in ("doc_no", "title", "sender", "dated_on", "hint", "code", "scholarship", "summary")}
                     | {"sent": sent.get(doc["doc_no"])})
    return {"term": reads.current_term(db), "rosters": items}


@buddy_router.get("/rosters/{doc_no}")
def roster_detail(doc_no: str, db: Db, user: Office, code: Annotated[str | None, Query(pattern=r"^[A-Z]\d{3}$")] = None):
    documents = [doc for doc in reads.received_documents(db, user["id"], unit_id=user["unit_id"]) if doc["kind"] == "ROSTER"]
    doc = next((item for item in documents if item["doc_no"] == doc_no), None)
    if doc is None:
        raise ApiError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.")
    codes = reads.scholarship_codes(db, user["id"])
    found = checked_roster(db, user, doc, documents, codes, reads.budgets(db, user["id"], fiscal_year=demo_year(db)), code)
    mine = [item for item in codes if item["unit_id"] == doc["sender_unit_id"]]
    return {**found, "term": reads.current_term(db),
            "codes": [{"code": item["code"], "name": item["name"]} for item in (mine or codes)]}


# ------------------------------------------------------------------ feature 3: students without an account
def deadline_board(db: sqlite3.Connection, user: sqlite3.Row) -> dict:
    return deadlines.board(reads.resolutions(db, user["id"]), reads.registered_awards(db, user["id"], unit_id=user["unit_id"]),
                           reads.basis_documents(db, user["id"], unit_id=user["unit_id"]), today=demo_today(db))


@buddy_router.get("/accounts")
def missing_accounts(db: Db, user: Office):
    """Students the portal has no account for, by department, with a notice draft for each. No account number anywhere."""
    missing = reads.missing_accounts(db, user["id"])
    detail = reads.aid_detail(db, user["id"], student_nos=[row["student_no"] for row in missing])
    payees = {row["student_no"]: sum(award["amount"] for award in row["awards"] if award["pay_type"] == "CASH") for row in detail}
    nearest = deadline_board(db, user)["nearest"]
    term = reads.current_term(db)
    tracked = accounts.track(missing, payees)
    until = nearest["deadline"] if nearest else None
    for group in tracked["groups"]:
        group["notices"] = {"office": drafts.account_office(group, term_label=term_label(term), deadline=until),
                            "student": drafts.account_student(group, term_label=term_label(term), deadline=until)}
    return {**tracked, "term": term, "deadline": {"id": nearest["id"], "date": nearest["deadline"], "days_left": nearest["days_left"]} if nearest else None}


# ------------------------------------------------------------------ drafts made from live portal data
DraftKind = Literal["roster-return", "account-office", "account-student", "recheck-student", "deadline-request", "allocation-brief"]
DraftRef = Annotated[str, Query(min_length=1, max_length=80)]


def make_draft(db: sqlite3.Connection, user: sqlite3.Row, kind: str, ref: str, *, code: str | None = None,
               keep: set[int] | None = None) -> dict:
    """The draft as the portal's data stands now. Each kind reads what it needs through the link layer."""
    term = reads.current_term(db)
    if kind == "allocation-brief":
        from app.routers.allocation import brief_draft  # that module builds on this one
        return brief_draft(db, user, ref)
    if kind == "roster-return":
        documents = [doc for doc in reads.received_documents(db, user["id"], unit_id=user["unit_id"]) if doc["kind"] == "ROSTER"]
        doc = next((item for item in documents if item["doc_no"] == ref), None)
        if doc is None:
            raise ApiError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.")
        found = checked_roster(db, user, doc, documents, reads.scholarship_codes(db, user["id"]),
                               reads.budgets(db, user["id"], fiscal_year=demo_year(db)), code)
        remaining = found["summary"]["remaining"]
        body = roster.return_note(doc["sender"], doc["title"], found["rows"], keep=keep, remaining=remaining)
        back = roster.returned(found["rows"], keep)
        facts = [[(row["line_no"], row["status"], row["reason"]) for row in found["rows"]], sorted(keep) if keep is not None else None, remaining]
        return drafts.made(kind, ref, title=f"{doc['sender']} 회신 · {len(back)}명", to=doc["sender"], body=body, facts=facts,
                           sources=["R1", "R2", "R5", "R7"], checks=[] if body else ["돌려보낼 행이 없습니다"])
    if kind in ("account-office", "account-student"):
        group = next((item for item in missing_accounts(db, user)["groups"] if item["dept"] == ref), None)
        if group is None:
            group = {"dept": ref, "count": 0, "payees": 0, "with_foundation": 0, "students": []}
        nearest = deadline_board(db, user)["nearest"]
        return drafts.account_draft(kind, group, term_label=term_label(term), deadline=nearest["deadline"] if nearest else None)
    if kind == "recheck-student":
        row = next((item for item in rechecked(db, user)["rows"] if item["student_no"] == ref), None)
        if row is None:
            raise ApiError(404, "NOTHING_TO_RECOVER", "회수할 금액이 없습니다. 포털에서 이미 고쳤을 수 있습니다.")
        return drafts.recheck_draft(row, term_label=term_label(term))
    row = next((item for item in deadline_board(db, user)["rows"] if item["id"] == ref), None)
    if row is None:
        raise ApiError(404, "RESOLUTION_NOT_FOUND", "결의를 찾을 수 없습니다.")
    return drafts.deadline_draft(row, today=demo_today(db))


def keep_lines(value: str | None) -> set[int] | None:
    if value is None:
        return None
    return {int(item) for item in value.split(",") if item}


@buddy_router.get("/drafts/{kind}")
def draft_now(kind: DraftKind, ref: DraftRef, db: Db, user: Office, code: Annotated[str | None, Query(pattern=r"^[A-Z]\d{3}$")] = None,
              keep: Annotated[str | None, Query(max_length=4000, pattern=r"^[0-9,]*$")] = None):
    """A draft made now from the portal's data, with the edit a person kept for it (if any) and whether that edit is older."""
    return drafts.with_kept(db, user, make_draft(db, user, kind, ref, code=code, keep=keep_lines(keep)))


class DraftEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ref: str = Field(min_length=1, max_length=80)
    body: str = Field(max_length=drafts.MAX_BODY)
    fingerprint: str = Field(pattern=r"^[0-9a-f]{16}$")


class DraftRefBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ref: str = Field(min_length=1, max_length=80)


@buddy_router.post("/drafts/{kind}/save")
def draft_save(kind: DraftKind, body: DraftEdit, db: Db, user: Office):
    return {"saved": drafts.keep(db, user, kind, body.ref, body=body.body, made_from=body.fingerprint)}


@buddy_router.post("/drafts/{kind}/reset")
def draft_reset(kind: DraftKind, body: DraftRefBody, db: Db, user: Office):
    drafts.forget(db, user, kind, body.ref)
    return {"saved": None}


# ------------------------------------------------------------------ feature 4: amounts that changed after payment
def rechecked(db: sqlite3.Connection, user: sqlite3.Row) -> dict:
    changes = reads.events(db, user["id"], kind="AID_AMOUNT_CHANGED")
    numbers = sorted({event["ref"] for event in changes})
    names = {row["student_no"]: row for row in reads.students(db, user["id"], student_nos=numbers)} if numbers else {}
    loans = {row["student_no"] for row in reads.loans(db, user["id"])}
    return recheck.recheck(changes, reads.aid_detail(db, user["id"], student_nos=numbers), loans, names)


@buddy_router.get("/recheck")
def recheck_amounts(db: Db, user: Office):
    """Students whose tuition-type aid now adds up to more than tuition, with the sum and where to take it back from."""
    return {**rechecked(db, user), "term": reads.current_term(db)}


# ------------------------------------------------------------------ feature 6: the three-week deadline
@buddy_router.get("/deadlines")
def payment_deadlines(db: Db, user: Office):
    return {**deadline_board(db, user), "today": demo_today(db), "term": reads.current_term(db)}


# ------------------------------------------------------------------ feature 5: start-of-term settings
def completion_draft(db: sqlite3.Connection, user: sqlite3.Row, doc_no: str) -> dict:
    rows = reads.document_rows(db, user["id"], unit_id=user["unit_id"], doc_no=doc_no)
    if rows is None:
        raise ApiError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.")
    numbers = sorted({row["student_no"] for row in rows})
    students = {row["student_no"]: row for row in reads.students(db, user["id"], student_nos=numbers)} if numbers else {}
    return semester.completions(rows, students, set(reads.settings(db, user["id"])["exempt_depts"]))


@buddy_router.get("/semester")
def semester_settings(db: Db, user: Office):
    """Drafts of the three settings the office re-enters each term, and where each stands in the portal."""
    settings = reads.settings(db, user["id"])
    documents = reads.received_documents(db, user["id"], unit_id=user["unit_id"])
    lists = [doc for doc in documents if doc["kind"] == "COMPLETION_LIST"]
    completion = None
    if lists:
        found = completion_draft(db, user, lists[0]["doc_no"])
        completion = {"doc_no": lists[0]["doc_no"], "title": lists[0]["title"], "sender": lists[0]["sender"], "count": len(found["rows"]),
                      "done": found["done"], "unknown": found["unknown"], "unclear": found["unclear"], "excluded": found["excluded"],
                      "sample": found["rows"][:5], "entered": settings["completions_entered"]}
    sent: dict[str, dict] = {}
    for item in reversed(inbox.mine(db, user)):
        if item["kind"] == "SETTINGS_DRAFT" and item["section"]:
            sent[item["section"]] = item
    return {"term": settings["term"], "previous_term": settings["previous_term"],
            "mapping": {"rows": semester.mapping_draft(settings), "previous": len(settings["mappings"]["previous"]),
                        "saved": len(settings["mappings"]["current"])},
            "codes": semester.new_codes(documents, reads.scholarship_codes(db, user["id"])), "completion": completion, "sent": sent}


# ------------------------------------------------------------------ home: what there is to do today
TONES = {"must": 0, "ready": 1, "done": 2}


@buddy_router.get("/today")
def today(db: Db, user: Office):
    """The scholarship office's to-do list: one line per job with a number, what to press and how much it matters.
    ``must`` needs a person's decision or is close to a deadline, ``ready`` can go ahead as prepared, ``done`` has
    nothing left. A line never carries a student's name, a grade or a reason."""
    year, items = demo_year(db), []

    # When each job is due: the unit's own work cards say so (BUDDY's records, not the university's).
    works = {work.get("id"): work.get("dueDate") for work in workspace.load(db, user)["records"]["works"]}
    now = date.fromisoformat(demo_today(db))

    def add(key: str, label: str, value: str, note: str, tone: str, action: str, due: str | None = None) -> None:
        due = due or works.get(WORKS.get(key, ""))
        items.append({"key": key, "view": VIEWS[key], "label": label, "value": value, "note": note, "tone": tone, "action": action,
                      "group": GROUPS[key], "due": due, "days_left": (date.fromisoformat(due) - now).days if due else None})

    sent = inbox.mine(db, user)
    board = deadline_board(db, user)
    nearest = board["nearest"]
    if nearest and board["urgent"]:
        add("deadline", f"{nearest['title']} 지급 기한", f"{nearest['days_left']}일 남음",
            nearest["blockers"][0] if nearest["blockers"] else f"{nearest['id']} · {nearest['stage_label']}", "must", "확인하기", nearest["deadline"])
    else:
        add("deadline", "지급 기한", "여유 있음", "7일 안 기한 없음", "done", "보기")

    regional_sent = next((item for item in sent if item["kind"] == "AWARD_ROSTER" and item["code"] == REGIONAL_CODE and not item["doc_no"]
                          and item["status"] != "RETURNED"), None)
    if regional_sent:
        add("tie", "지역인재 대상자 선별", f"{regional_sent['row_count']}명", "보냄", "done", "보기")
    else:
        raw = reads.highschool_grades(db, user["id"], admission_year=year)
        aid = {row["student_no"]: row for row in reads.tuition_aid(db, user["id"], admission_year=year)}
        line = next((row for row in reads.budgets(db, user["id"], fiscal_year=year) if row["scholarship_code"] == REGIONAL_CODE), None)
        result = regional.screen(raw["students"], [(row[0], row[5]) for row in raw["grades"]], aid,
                                 line["amount"] - line["used"] if line else None, regional.Settings())["summary"]
        if result["tie"]:
            add("tie", "지역인재 대상자 선별", f"{result['payable']}명", f"동률 {result['tie']}명 중 {result['tie_slots']}명 선택", "must", "고르기")
        else:
            add("tie", "지역인재 대상자 선별", f"{result['payable']}명", "준비됨", "ready", "포털로 보내기")

    documents = [doc for doc in reads.received_documents(db, user["id"], unit_id=user["unit_id"]) if doc["kind"] == "ROSTER"]
    codes, budgets = reads.scholarship_codes(db, user["id"]), reads.budgets(db, user["id"], fiscal_year=year)
    done = {item["doc_no"] for item in sent if item["doc_no"] and item["status"] != "RETURNED"}
    waiting = [checked_roster(db, user, doc, documents, codes, budgets, None)["summary"] for doc in documents if doc["doc_no"] not in done]
    rows = sum(summary["errors"] + summary["review"] for summary in waiting)
    ready = sum(summary["ok"] for summary in waiting)
    if not waiting:
        add("roster", "부서 추천 명단", f"{len(documents)}개", "보냄", "done", "보기")
    elif rows:
        add("roster", "부서 추천 명단", f"{ready}명", f"확인할 행 {rows}건 · 명단 {len(waiting)}개", "must", "확인하고 보내기")
    else:
        add("roster", "부서 추천 명단", f"{ready}명", f"명단 {len(waiting)}개", "ready", "포털로 보내기")

    changed = rechecked(db, user)
    if changed["rows"]:
        add("recheck", "장학금 회수", f"{changed['total_excess']:,}원", f"{len(changed['rows'])}명 · 등록금 범위 초과", "must", "확인하기", demo_today(db))
    else:
        add("recheck", "장학금 회수", "없음", "초과 없음", "done", "보기")

    awards = reads.registered_awards(db, user["id"], unit_id=user["unit_id"])
    held = sum(1 for award in awards if not award["ready"])
    drafts_waiting = sum(1 for item in sent if item["kind"] == "RESOLUTION_DRAFT" and item["status"] == "PENDING")
    if drafts_waiting:
        add("voucher", "지출결의서 초안", f"{drafts_waiting}건", "포털 대기", "done", "보기")
    elif awards:
        add("voucher", "지출결의서 초안", f"{len(awards)}명", f"{held}명 제외 · 지급 정보 없음" if held else "준비됨",
            "ready", "초안 만들기")
    else:
        add("voucher", "지출결의서 초안", "없음", "대상 없음", "done", "보기")

    settings = reads.settings(db, user["id"])
    all_documents = reads.received_documents(db, user["id"], unit_id=user["unit_id"])
    left = sum(1 for row in semester.mapping_draft(settings) if not row["saved"]) + len(semester.new_codes(all_documents, codes)) \
        + (1 if not settings["completions_entered"] and any(doc["kind"] == "COMPLETION_LIST" for doc in all_documents) else 0)
    settings_waiting = sum(1 for item in sent if item["kind"] == "SETTINGS_DRAFT" and item["status"] == "PENDING")
    if left and settings_waiting:
        add("semester", "학기 초 설정", f"{settings_waiting}묶음", "포털 대기", "done", "보기")
    elif left:
        add("semester", "학기 초 설정", f"초안 {left}건", "매핑·새 장학금 명칭·이수 자료", "ready", "포털로 보내기")
    else:
        add("semester", "학기 초 설정", "끝", "완료", "done", "보기")

    missing = reads.missing_accounts(db, user["id"])
    if missing:
        add("accounts", "계좌 미입력", f"{len(missing)}명", "안내 문안 준비됨", "ready", "안내 문안 보기")
    else:
        add("accounts", "계좌 미입력", "없음", "없음", "done", "보기")

    from app.routers.allocation import today_lines  # that module builds on this one
    for fund in today_lines(db, user):
        add("allocation", fund["label"], fund["value"], fund["note"], fund["tone"], fund["action"], fund["due"])
        items[-1]["ref"] = fund["ref"]

    items.sort(key=lambda item: TONES[item["tone"]])
    states = [item["status"] for item in sent]
    return {"today": demo_today(db), "term": reads.current_term(db), "items": items,
            "inbox": {"pending": states.count("PENDING"), "imported": states.count("IMPORTED"), "returned": states.count("RETURNED"),
                      "recent": [{"title": item["title"], "status": item["status"], "row_count": item["row_count"]} for item in sent[:6]]}}


GROUPS = {"deadline": "지급", "voucher": "지급", "recheck": "지급", "accounts": "지급", "tie": "대상자", "roster": "대상자", "semester": "설정",
          "allocation": "대상자"}
WORKS = {"tie": "work-seed-regional", "roster": "work-seed-roster", "voucher": "work-seed-voucher", "accounts": "work-seed-accounts",
         "semester": "work-seed-semester"}
VIEWS = {"deadline": "deadlines", "tie": "regional", "roster": "roster", "recheck": "recheck", "voucher": "voucher",
         "semester": "semester", "accounts": "accounts", "allocation": "allocation"}


# ------------------------------------------------------------------ BUDDY's own workspace records
class WorkspaceChanges(BaseModel):
    model_config = ConfigDict(extra="forbid")
    changes: dict[str, list[dict[str, Any]]] = Field(default_factory=dict, max_length=10)
    settings: dict[str, Any] | None = None
    seeded: bool = False


@buddy_router.get("/workspace")
def workspace_load(db: Db, user: User):
    return workspace.load(db, user)


@buddy_router.post("/workspace")
def workspace_save(body: WorkspaceChanges, db: Db, user: User):
    if sum(len(records) for records in body.changes.values()) > 2000:
        raise ApiError(413, "TOO_MANY_RECORDS", "한 번에 저장할 수 있는 양을 넘었습니다.")
    return workspace.save(db, user, body.changes, settings=body.settings, seeded=body.seeded)


@buddy_router.post("/workspace/reset")
def workspace_reset(db: Db, user: User):
    return workspace.reset(db, user)


# ------------------------------------------------------------------ payment voucher drafts
class VoucherRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    award_ids: list[int] = Field(min_length=1, max_length=2000)


@buddy_router.get("/vouchers/candidates")
def voucher_candidates(db: Db, user: Office, selection: Annotated[int | None, Query(ge=1)] = None):
    """Registered rows waiting for a voucher, the proposals they can be based on, and what the portal sent over.
    ``selection`` picks up one set of rows a person sent from the portal."""
    picked = reads.selections(db, user, take=selection) if selection is not None else []
    return {"term": reads.current_term(db), "awards": reads.registered_awards(db, user["id"], unit_id=user["unit_id"]),
            "documents": reads.basis_documents(db, user["id"], unit_id=user["unit_id"]),
            "selections": reads.selections(db, user), "picked": picked[0]["award_ids"] if picked else []}


@buddy_router.post("/vouchers/draft")
def voucher_draft(body: VoucherRequest, db: Db, user: Office):
    """Writes the voucher drafts for the chosen rows. Nothing is saved anywhere."""
    awards = reads.registered_awards(db, user["id"], unit_id=user["unit_id"], award_ids=body.award_ids)
    year, semester = reads.current_term(db).split("-")
    drafts = voucher.draft(awards, reads.basis_documents(db, user["id"], unit_id=user["unit_id"]), year=int(year), semester=int(semester))
    return {"term": reads.current_term(db), "drafts": drafts, "missing": len(set(body.award_ids)) - len(awards)}


# ------------------------------------------------------------------ feature 1: regional talent
class SettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ungraded: Literal["exclude", "include"] = "exclude"
    income_rule: bool = True
    priority: Literal["ratio", "bracket"] = "ratio"


class Upload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200)
    content_base64: str = Field(min_length=1, max_length=17_000_000)


class RegionalRun(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: Literal["link", "file"]
    settings: SettingsBody = SettingsBody()
    budget: int | None = Field(default=None, ge=0, le=100_000_000_000)
    grades_file: Upload | None = None
    info_file: Upload | None = None
    exclude_codes: str = Field(default="", max_length=20_000)


def decode(upload: Upload) -> bytes:
    try:
        return base64.b64decode(upload.content_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ApiError(400, "INVALID_FILE", "파일을 읽지 못했습니다.") from exc


@buddy_router.post("/regional/run")
def regional_run(body: RegionalRun, db: Db, user: Office):
    settings = regional.Settings(ungraded=body.settings.ungraded, income_rule=body.settings.income_rule, priority=body.settings.priority)
    year = demo_year(db)
    if body.source == "link":
        raw = reads.highschool_grades(db, user["id"], admission_year=year)
        aid = {row["student_no"]: row for row in reads.tuition_aid(db, user["id"], admission_year=year)}
        line = next((row for row in reads.budgets(db, user["id"], fiscal_year=year) if row["scholarship_code"] == REGIONAL_CODE), None)
        budget = body.budget if body.budget is not None else (line["amount"] - line["used"] if line else None)
        result = regional.screen(raw["students"], [(row[0], row[5]) for row in raw["grades"]], aid, budget, settings)
        source = {"mode": "link", "interfaces": [item for item in reads.status(db) if item["interface"] in ("R2", "R4", "R5")]}
    else:
        if body.grades_file is None:
            raise ApiError(400, "FILE_REQUIRED", "고교 성적 파일을 올려 주세요.")
        codes = {code.strip() for code in body.exclude_codes.replace(",", "\n").split() if code.strip()}
        try:
            parsed = files.parse_grades(body.grades_file.name, decode(body.grades_file), codes)
            aid = files.parse_info(body.info_file.name, decode(body.info_file)) if body.info_file else None
        except files.FileError as exc:
            raise ApiError(422, "FILE_NOT_READABLE", str(exc)) from exc
        result = regional.screen(parsed["students"], parsed["grades"], aid, body.budget, settings)
        source = {"mode": "file", "grades_file": body.grades_file.name, "layout": parsed["layout"], "file_rows": parsed["rows"],
                  "columns": parsed["columns"], "info_file": body.info_file.name if body.info_file else None,
                  "info_students": len(aid) if aid is not None else None}
    code = db.execute("SELECT code, name FROM portal_scholarship_codes WHERE code = ?", (REGIONAL_CODE,)).fetchone() \
        if body.source == "link" else None
    return {**result, "source": source, "term": reads.current_term(db), "admission_year": year,
            "scholarship": {"code": REGIONAL_CODE, "name": code["name"] if code else "지역인재장학금"}}


@buddy_router.get("/regional/students/{student_no}/grades")
def regional_evidence(student_no: Annotated[str, Field(pattern=r"^\d{8}$")], db: Db, user: Office):
    """The subject rows behind one student's result (linked mode)."""
    raw = reads.highschool_grades(db, user["id"], admission_year=demo_year(db), student_no=student_no)
    if not raw["students"]:
        raise ApiError(404, "STUDENT_NOT_FOUND", "학생을 찾을 수 없습니다.")
    return {"student": raw["students"][0], "grades": [
        {"hs_year": row[1], "hs_semester": row[2], "subject": row[3], "subject_type": "진로선택" if row[4] == "CAREER" else "일반",
         "rank": row[5], "achievement": row[6]} for row in raw["grades"]]}
