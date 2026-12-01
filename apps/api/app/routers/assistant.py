"""BUDDY AI over HTTP: one chat turn, the send a person confirms from the chat, and the assistant's status.

A turn goes to the language model when a key is configured, otherwise to the
keyword rules; both end in the same functions below. A function returns two
things: ``model`` (counts and totals, the only part a model ever sees) and
``blocks`` (tables, buttons and cards drawn on the user's screen, where the
names are). Nothing here changes the university system's ledger.
"""
import json
import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from app.ai import openai
from app.buddy import assistant, regional, semester, voucher
from app.core.config import Settings
from app.core.db import get_db
from app.core.errors import ApiError
from app.link import inbox, reads
from app.routers import buddy
from app.routers.portal import User

Db = Annotated[sqlite3.Connection, Depends(get_db)]
router = APIRouter(prefix="/api/v1/buddy/assistant", tags=["assistant"])
ROLE_LABELS = {"SCHOLARSHIP_OFFICER": "장학 담당", "NATIONAL_AID_OFFICER": "국가장학 담당", "TEAM_MANAGER": "팀장",
               "UNIT_STAFF": "부서 담당", "FINANCE": "재무 담당", "IT_ADMIN": "전산 관리자"}
TABLE_ROWS = 300
MAX_ROUNDS = 4

OFFICE_PROMPTS = ["지금 남은 처리 알려줘", "가장 급한 업무가 뭐야?", "등록금 범위 넘은 사람 조회", "계좌 없는 학생 학과별로 정리해줘",
                  "국가장학금 1유형 중 가상계좌 없는 사람", "부서 명단에서 확인할 행 보여줘", "지출결의서 초안 포털로 보내줘", "학기 설정 초안 포털로 보내줘"]
COMMON_PROMPTS = ["오늘 할 일 알려줘", "이번 주 마감 뭐 있어?", "새 업무 카드 만들어줘"]
CARD_PROMPTS = ["교내 경진대회 수상 장학금 업무가 새로 들어왔어. 4월 10일까지야", "성적우수장학금 선발 업무 카드 짜줘"]


def won(amount: int) -> str:
    return f"{amount:,}원"


def open_button(view: str, label: str) -> dict:
    return {"type": "action", "kind": "open", "view": view, "label": label}


def table(title: str, columns: list[str], rows: list[list], *, money: int | None = None) -> dict:
    return {"type": "table", "title": title, "columns": columns, "rows": rows[:TABLE_ROWS], "total": len(rows), "money_column": money}


# ------------------------------------------------------------------ functions the assistant can use
def get_todo(db: sqlite3.Connection, user: sqlite3.Row, args: dict) -> dict:
    items = buddy.today(db, user)["items"]
    left = [item for item in items if item["tone"] != "done"]
    must = [item for item in left if item["tone"] == "must"]
    first = must[0] if must else (left[0] if left else None)
    say = "지금 남은 처리가 없어요." if not left else \
        f"남은 처리 {len(left)}건, 확인 필요 {len(must)}건. 가장 급한 건 {first['label']}({first['value']})이에요."
    return {"model": {"left": len(left), "need_person": len(must),
                      "items": [{key: item[key] for key in ("label", "value", "note", "tone", "action")} for item in left]},
            "blocks": [{"type": "todo", "items": left}], "say": say, "suggest": ["가장 급한 업무가 뭐야?", "등록금 범위 넘은 사람 조회"]}


def get_deadlines(db: sqlite3.Connection, user: sqlite3.Row, args: dict) -> dict:
    board = buddy.deadline_board(db, user)
    rows = [row for row in board["rows"] if not row["done"]]
    nearest = board["nearest"]
    say = "기한이 걸린 결의가 없어요." if not nearest else \
        f"가장 가까운 기한은 {nearest['title']}({nearest['id']})이고 {nearest['days_left']}일 남았어요. 지금 {nearest['stage_label']}이에요." \
        + (f" 막힌 이유: {nearest['blockers'][0]}." if nearest["blockers"] else "")
    return {"model": {"open": [{key: row[key] for key in ("id", "title", "days_left", "deadline", "stage_label", "blockers", "headcount")} for row in rows],
                      "not_yet_vouchered": board["waiting"]},
            "blocks": [table("진행 중인 결의", ["결의", "기한", "남은 날", "단계"],
                             [[f"{row['id']} {row['title']}", row["deadline"] or "-", "-" if row["days_left"] is None else f"{row['days_left']}일", row["stage_label"]] for row in rows]),
                       open_button("deadlines", "지급 기한 열기")],
            "say": say, "suggest": ["지출결의서 초안 포털로 보내줘", "지금 남은 처리 알려줘"]}


def find_students(db: sqlite3.Connection, user: sqlite3.Row, args: dict) -> dict:
    condition = args.get("condition")
    if condition not in assistant.CONDITIONS:
        raise ApiError(422, "UNKNOWN_CONDITION", "찾을 조건을 알 수 없습니다.")
    codes = reads.scholarship_codes(db, user["id"])
    scholarship = assistant.match_scholarship(str(args.get("scholarship") or ""), codes)
    dept = "".join(str(args.get("dept") or "").split())
    by_dept: dict[str, int] = {}
    total_amount: int | None = None
    where = (f"{scholarship['name']} " if scholarship else "") + (f"{dept} " if dept else "")

    if condition == "over_tuition":
        found = [row for row in buddy.rechecked(db, user)["rows"]
                 if (not scholarship or any(award["code"] == scholarship["code"] for award in row["awards"])) and dept in row["dept"]]
        rows = [[row["name"], row["student_no"], row["dept"], row["excess"]] for row in found]
        total_amount = sum(row["excess"] for row in found)
        block, view, label = table("등록금 범위를 넘은 학생", ["성명", "학번", "학과", "초과액"], rows, money=3), "recheck", "재처리 열기"
        for row in found:
            by_dept[row["dept"]] = by_dept.get(row["dept"], 0) + 1
        say = f"{where}등록금 범위를 넘은 학생은 {len(found)}명이고, 회수할 금액은 {won(total_amount)}이에요." if found else f"{where}등록금 범위를 넘은 학생이 없어요."
    elif condition == "no_account":
        missing = reads.missing_accounts(db, user["id"])
        if scholarship:
            holders = {row["student_no"] for row in reads.aid_detail(db, user["id"], student_nos=[row["student_no"] for row in missing])
                       if any(award["code"] == scholarship["code"] for award in row["awards"])}
            missing = [row for row in missing if row["student_no"] in holders]
        missing = [row for row in missing if dept in row["dept"]]
        rows = [[row["name"], row["student_no"], row["dept"], f"{row['year_level']}학년"] for row in missing]
        block, view, label = table("포털에 계좌가 없는 학생", ["성명", "학번", "학과", "학년"], rows), "accounts", "안내 문안 보기"
        for row in missing:
            by_dept[row["dept"]] = by_dept.get(row["dept"], 0) + 1
        say = f"{where}계좌가 없는 학생은 {len(missing)}명이에요. 학과 {len(by_dept)}곳." if missing else f"{where}계좌가 없는 학생이 없어요."
    elif condition == "no_virtual_account":
        awards = [row for row in reads.registered_awards(db, user["id"], unit_id=user["unit_id"])
                  if row["pay_type"] == "LOAN_REPAY" and not row["ready"]
                  and (not scholarship or row["scholarship_code"] == scholarship["code"]) and dept in row["dept"]]
        rows = [[row["name"], row["student_no"], row["dept"], row["scholarship"], row["amount"]] for row in awards]
        total_amount = sum(row["amount"] for row in awards)
        block, view, label = table("대출 상환 가상계좌가 없는 학생", ["성명", "학번", "학과", "장학금", "금액"], rows, money=4), "deadlines", "지급 기한 열기"
        for row in awards:
            by_dept[row["dept"]] = by_dept.get(row["dept"], 0) + 1
        say = f"{where}가상계좌가 등록되지 않은 학생은 {len(awards)}명({won(total_amount)})이에요." if awards \
            else f"{where}가상계좌가 없는 대출 상환 대상자가 없어요."
    else:
        rows = []
        for doc, checked in waiting_rosters(db, user):
            for row in checked["rows"]:
                if row["status"] != "OK":
                    rows.append([doc["sender"], row["name"], row["student_no"], row["reason"].split(" (")[0]])
                    by_dept[doc["sender"]] = by_dept.get(doc["sender"], 0) + 1
        block, view, label = table("부서 명단에서 확인할 행", ["보낸 부서", "성명", "학번", "사유"], rows), "roster", "명단 검증 열기"
        say = f"아직 보내지 않은 부서 명단에서 확인할 행은 {len(rows)}건이에요." if rows else "부서 명단에 확인할 행이 없어요."

    count = block["total"]
    top = sorted(by_dept.items(), key=lambda item: (-item[1], item[0]))[:6]
    return {"model": {"condition": assistant.CONDITIONS[condition], "scholarship": scholarship["name"] if scholarship else None, "count": count,
                      "total_amount": total_amount, "groups": [{"name": name, "count": number} for name, number in top],
                      "shown_on_screen": "표와 버튼이 화면에 나왔다"},
            "blocks": [block, open_button(view, label)] if count else [], "say": say, "suggest": ["지금 남은 처리 알려줘"]}


def waiting_rosters(db: sqlite3.Connection, user: sqlite3.Row) -> list[tuple[dict, dict]]:
    """Rosters other units sent in that have not gone to the portal's inbox yet, each checked."""
    documents = [doc for doc in reads.received_documents(db, user["id"], unit_id=user["unit_id"]) if doc["kind"] == "ROSTER"]
    codes, budgets = reads.scholarship_codes(db, user["id"]), reads.budgets(db, user["id"], fiscal_year=buddy.demo_year(db))
    done = {item["doc_no"] for item in inbox.mine(db, user) if item["doc_no"] and item["status"] != "RETURNED"}
    return [(doc, buddy.checked_roster(db, user, doc, documents, codes, budgets, None))
            for doc in sorted(documents, key=lambda item: (item["dated_on"], item["doc_no"])) if doc["doc_no"] not in done]


def semester_batch(db: sqlite3.Connection, user: sqlite3.Row) -> list[dict]:
    """The settings drafts that can go now: sections with rows left that are not already waiting in the portal."""
    settings = reads.settings(db, user["id"])
    documents = reads.received_documents(db, user["id"], unit_id=user["unit_id"])
    waiting = {item["section"] for item in inbox.mine(db, user) if item["kind"] == "SETTINGS_DRAFT" and item["status"] == "PENDING"}
    batch = []
    mapping = [{key: row[key] for key in ("dept_id", "year_level", "mapped_dept_id")} for row in semester.mapping_draft(settings) if not row["saved"]]
    names = [{"name": row["name"], "doc_no": row["doc_no"], "unit_id": row["unit_id"]}
             for row in semester.new_codes(documents, reads.scholarship_codes(db, user["id"]))]
    lists = [doc for doc in documents if doc["kind"] == "COMPLETION_LIST"]
    if mapping and "MAPPING" not in waiting:
        batch.append({"section": "MAPPING", "label": f"학과명 매핑 {len(mapping)}줄", "rows": mapping, "doc_no": None})
    if names and "CODES" not in waiting:
        batch.append({"section": "CODES", "label": f"새 장학금 명칭 {len(names)}개", "rows": names, "doc_no": None})
    if lists and not settings["completions_entered"] and "COMPLETIONS" not in waiting:
        rows = buddy.completion_draft(db, user, lists[0]["doc_no"])["rows"]
        if rows:
            batch.append({"section": "COMPLETIONS", "label": f"이수 자료 {len(rows):,}행", "rows": rows, "doc_no": lists[0]["doc_no"]})
    return batch


def voucher_drafts(db: sqlite3.Connection, user: sqlite3.Row) -> tuple[list[dict], int]:
    awards = reads.registered_awards(db, user["id"], unit_id=user["unit_id"])
    year, term = reads.current_term(db).split("-")
    drafts = voucher.draft(awards, reads.basis_documents(db, user["id"], unit_id=user["unit_id"]), year=int(year), semester=int(term))
    return [draft for draft in drafts if draft["headcount"] > 0], sum(1 for award in awards if not award["ready"])


def regional_result(db: sqlite3.Connection, user: sqlite3.Row) -> dict:
    year = buddy.demo_year(db)
    raw = reads.highschool_grades(db, user["id"], admission_year=year)
    aid = {row["student_no"]: row for row in reads.tuition_aid(db, user["id"], admission_year=year)}
    line = next((row for row in reads.budgets(db, user["id"], fiscal_year=year) if row["scholarship_code"] == buddy.REGIONAL_CODE), None)
    return regional.screen(raw["students"], [(row[0], row[5]) for row in raw["grades"]], aid,
                           line["amount"] - line["used"] if line else None, regional.Settings())


def sendable_rosters(db: sqlite3.Connection, user: sqlite3.Row) -> tuple[list[dict], dict]:
    """Per waiting roster: the rows that passed. Rows marked for review stay behind for a person; a roster over its
    unit's budget or without a matching code is not sent at all."""
    ready, left = [], {"review": 0, "errors": 0, "held": []}
    for doc, checked in waiting_rosters(db, user):
        summary = checked["summary"]
        left["review"] += summary["review"]
        left["errors"] += summary["errors"]
        if not checked["code"] or summary["over_budget"] or not summary["ok"]:
            left["held"].append(doc["sender"])
            continue
        ready.append({"doc_no": doc["doc_no"], "sender": doc["sender"], "code": checked["code"], "amount": summary["ok_amount"],
                      "rows": [{"student_no": row["student_no"], "amount": row["amount"], "pay_type": "CASH"} for row in checked["rows"] if row["status"] == "OK"]})
    return ready, left


def prepare_send(db: sqlite3.Connection, user: sqlite3.Row, args: dict) -> dict:
    job = args.get("job")
    if job not in assistant.JOBS:
        raise ApiError(422, "UNKNOWN_JOB", "보낼 것을 알 수 없습니다.")
    name, view = assistant.JOBS[job], {"regional": "regional", "roster": "roster", "voucher": "voucher", "semester": "semester"}[job]
    can_send = user["role"] in inbox.WRITE_ROLES

    def answer(ready: bool, summary: str, note: str, detail: dict) -> dict:
        blocks = [{"type": "action", "kind": "send", "job": job, "label": "포털로 보내기", "title": name, "summary": summary, "note": note}] \
            if ready and can_send else [open_button(view, f"{buddy_label(view)} 열기")]
        say = f"{name} {summary} 준비됐어요." + (f" {note}" if note else "") if ready and can_send \
            else f"{name}: {note or summary}" if not ready else f"{name} {summary} 준비됨. 보내기는 장학 담당 계정에서 돼요."
        return {"model": {"job": name, "ready_to_send": ready and can_send, "summary": summary, "note": note, **detail,
                          "next": "담당자가 화면의 버튼을 눌러야 보내진다" if ready and can_send else "화면을 열어 사람이 정해야 한다"},
                "blocks": blocks, "say": say, "suggest": ["지금 남은 처리 알려줘"]}

    waiting = sum(1 for item in inbox.mine(db, user) if item["status"] == "PENDING"
                  and item["kind"] == {"semester": "SETTINGS_DRAFT", "voucher": "RESOLUTION_DRAFT"}.get(job))
    gone = f"이미 보낸 {waiting}건이 포털에서 기다리고 있어요." if waiting else ""
    if job == "semester":
        batch = semester_batch(db, user)
        return answer(bool(batch), " · ".join(item["label"] for item in batch), "" if batch else gone or "보낼 초안이 없어요.",
                      {"sections": len(batch), "already_waiting_in_portal": waiting})
    if job == "voucher":
        if waiting:
            return answer(False, f"{waiting}건", gone, {"already_waiting_in_portal": waiting})
        drafts, held = voucher_drafts(db, user)
        people, amount = sum(draft["headcount"] for draft in drafts), sum(draft["total_amount"] for draft in drafts)
        note = (f"{held}명 제외(지급 정보 없음). " if held else "") + ("근거 공문은 포털에서 선택. " if any(not draft["basis"] for draft in drafts) else "")
        return answer(bool(drafts), f"{len(drafts)}건 · {people}명 · {won(amount)}", note.strip() if drafts else "대상이 없어요.",
                      {"drafts": len(drafts), "people": people, "amount": amount, "left_out": held})
    if job == "roster":
        ready, left = sendable_rosters(db, user)
        people, amount = sum(len(item["rows"]) for item in ready), sum(item["amount"] for item in ready)
        note = f"확인 필요 {left['review']}건, 돌려보낼 {left['errors']}건 제외." if left["review"] + left["errors"] else ""
        note += f" {', '.join(left['held'])} 제외(예산·코드 확인)." if left["held"] else ""
        return answer(bool(ready), f"{len(ready)}개 부서 · {people}명 · {won(amount)}", note.strip() if ready else "보낼 명단이 없어요.",
                      {"rosters": len(ready), "people": people, "amount": amount, **left})
    already = next((item for item in inbox.mine(db, user) if item["kind"] == "AWARD_ROSTER" and not item["doc_no"] and item["status"] != "RETURNED"), None)
    if already:
        return answer(False, f"{already['row_count']}명", "이미 포털로 보냈어요.", {})
    summary = regional_result(db, user)["summary"]
    if summary["tie"]:
        return answer(False, f"지급 가능 {summary['payable']}명", f"동률 {summary['tie']}명 중 {summary['tie_slots']}명을 먼저 골라 주세요.",
                      {"payable": summary["payable"], "tie": summary["tie"]})
    return answer(summary["funded"] > 0, f"{summary['funded']}명", "" if summary["funded"] else "예산 안에 드는 대상자가 없어요.", {"people": summary["funded"]})


def buddy_label(view: str) -> str:
    return {"regional": "지역인재 선별", "roster": "명단 검증", "voucher": "지출결의 준비", "semester": "학기 설정"}[view]


def design_work_card(db: sqlite3.Connection, user: sqlite3.Row, args: dict) -> dict:
    spec = assistant.card_spec(args)
    return {"model": {"shown_on_screen": "고칠 수 있는 업무 카드 초안이 화면에 나왔다", "title": spec["title"], "tasks": len(spec["tasks"]),
                      "due_date": spec["due_date"]},
            "blocks": [{"type": "plan", "spec": spec}], "say": "업무 카드 초안이에요.", "suggest": []}


FUNCTIONS = {"get_todo": get_todo, "get_deadlines": get_deadlines, "find_students": find_students, "prepare_send": prepare_send,
             "design_work_card": design_work_card}


def call(db: sqlite3.Connection, user: sqlite3.Row, name: str, args: dict, office: bool) -> dict:
    """Runs one function for this caller. Scholarship functions follow the caller's portal rights, whoever asks for them."""
    if name not in FUNCTIONS or (not office and name != "design_work_card"):
        return {"model": {"error": "쓸 수 없는 기능"}, "blocks": [], "say": "그 기능은 쓸 수 없어요.", "suggest": []}
    try:
        return FUNCTIONS[name](db, user, args if isinstance(args, dict) else {})
    except ApiError as error:
        return {"model": {"error": error.message}, "blocks": [], "say": error.message, "suggest": []}


# ------------------------------------------------------------------ a chat turn
class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    text: str = Field(max_length=1200)


class Ask(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=500)
    history: list[Turn] = Field(default_factory=list, max_length=12)
    digest: str = Field(default="", max_length=3000)


def with_model(db: sqlite3.Connection, user: sqlite3.Row, body: Ask, office: bool) -> dict:
    codes = reads.scholarship_codes(db, user["id"]) if office else []
    messages = [{"role": "system", "content": assistant.system_prompt(
        today=buddy.demo_today(db), unit="학생지원팀" if office else "다른 부서", role=ROLE_LABELS.get(user["role"], "교직원"), office=office, codes=codes, digest=assistant.scrub(body.digest)[:3000])}]
    messages += [{"role": turn.role, "content": assistant.scrub(turn.text)} for turn in body.history]
    messages.append({"role": "user", "content": assistant.scrub(body.message)})
    tools, blocks, suggest, said = assistant.tool_specs(office), [], [], ""
    for _ in range(MAX_ROUNDS):
        reply = openai.chat(messages, tools)
        calls = reply.get("tool_calls") or []
        if not calls:
            return {"text": (reply.get("content") or said or "답을 만들지 못했어요.").strip(), "blocks": blocks, "suggestions": suggest}
        messages.append({"role": "assistant", "content": reply.get("content"), "tool_calls": calls})
        for item in calls:
            try:
                args = json.loads(item["function"]["arguments"] or "{}")
            except (ValueError, KeyError, TypeError):
                args = {}
            result = call(db, user, item.get("function", {}).get("name", ""), args, office)
            blocks += result["blocks"]
            suggest, said = result["suggest"], result["say"]
            # Only the counts and totals go back to the model; the rows stay between the server and the screen.
            messages.append({"role": "tool", "tool_call_id": item.get("id", ""), "content": json.dumps(result["model"], ensure_ascii=False)})
    return {"text": said or "여기까지 준비했어요.", "blocks": blocks, "suggestions": suggest}


@router.post("")
def ask(body: Ask, db: Db, user: User):
    """One chat turn. ``handled`` is false when the local rules do not recognise the sentence; the web then uses its own."""
    if user["role"] == "STUDENT":
        raise ApiError(403, "ASSISTANT_NOT_ALLOWED", "교직원 계정만 쓸 수 있습니다.")
    office = user["role"] in reads.READ_ROLES
    note = ""
    if openai.configured():
        try:
            return {"handled": True, "source": "openai", "model": Settings().openai_model, **with_model(db, user, body, office)}
        except openai.ModelError:
            note = "AI 연결 실패. "
    routed = assistant.route(body.message) if office else None
    if routed is None:
        return {"handled": False, "source": "local", "text": note, "blocks": [], "suggestions": []}
    result = call(db, user, routed[0], routed[1], office)
    return {"handled": True, "source": "local", "text": note + result["say"], "blocks": result["blocks"], "suggestions": result["suggest"]}


class Send(BaseModel):
    model_config = ConfigDict(extra="forbid")
    job: Literal["regional", "roster", "voucher", "semester"]
    key: str = Field(pattern=r"^[A-Za-z0-9-]{8,48}$")


@router.post("/send")
def send(body: Send, db: Db, user: User):
    """The person pressed [포털로 보내기] in the chat. What goes is worked out again here, from the portal's data as it is now;
    it lands in the inbox as drafts and changes nothing until someone imports and saves it in the portal."""
    buddy.office(user)
    if user["role"] not in inbox.WRITE_ROLES:
        raise ApiError(403, "INBOX_NOT_ALLOWED", "연계함에 올리기는 장학 담당자만 할 수 있습니다.")
    term, titles = reads.current_term(db), []
    if body.job == "semester":
        for item in semester_batch(db, user):
            made, _ = inbox.put_settings(db, user, key=f"{body.key}-{item['section'].lower()}", term=term, section=item["section"],
                                         rows=item["rows"], doc_no=item["doc_no"])
            titles.append(made["title"])
    elif body.job == "voucher":
        if any(item["kind"] == "RESOLUTION_DRAFT" and item["status"] == "PENDING" for item in inbox.mine(db, user)):
            raise ApiError(409, "ALREADY_WAITING", "이미 보낸 초안이 포털 연계함에서 기다리고 있습니다. 포털에서 가져온 뒤 다시 해 주세요.")
        for index, draft in enumerate(voucher_drafts(db, user)[0]):
            made, _ = inbox.put_voucher(db, user, key=f"{body.key}-v{index}", draft={
                "term": term, "scholarship_code": draft["scholarship_code"], "pay_type": draft["pay_type"], "title": draft["title"],
                "summary": draft["summary"], "note": "", "edoc_no": draft["basis"]["doc_no"] if draft["basis"] else None, "award_ids": draft["award_ids"]})
            titles.append(made["title"])
    elif body.job == "roster":
        for index, item in enumerate(sendable_rosters(db, user)[0]):
            made, _ = inbox.put_roster(db, user, key=f"{body.key}-r{index}", term=term, code=item["code"], rows=item["rows"], doc_no=item["doc_no"])
            titles.append(made["title"])
    else:
        result = regional_result(db, user)
        if result["summary"]["tie"]:
            raise ApiError(409, "TIE_NOT_SETTLED", "같은 순위를 담당자가 고른 뒤에 보낼 수 있습니다. 지역인재 선별 화면에서 골라 주세요.")
        rows = [{"student_no": row["student_no"], "amount": row["amount"], "pay_type": "TUITION_WAIVER"} for row in result["rows"] if row["status"] == "FUNDED"]
        if rows:
            made, _ = inbox.put_roster(db, user, key=f"{body.key}-g", term=term, code=buddy.REGIONAL_CODE, rows=rows)
            titles.append(made["title"])
    if not titles:
        raise ApiError(409, "NOTHING_TO_SEND", "지금 보낼 것이 없습니다. 이미 보냈거나 포털 자료가 바뀌었습니다.")
    return {"sent": titles, "message": f"{len(titles)}건 보냄"}


@router.get("/status")
def status(user: User):
    """Whether a model is connected, and the questions offered as one-press prompts for this seat."""
    office = user["role"] in reads.READ_ROLES
    return {"mode": "openai" if openai.configured() else "local", "model": Settings().openai_model if openai.configured() else None,
            "prompts": OFFICE_PROMPTS if office else COMMON_PROMPTS, "card_prompts": CARD_PROMPTS if office else []}
