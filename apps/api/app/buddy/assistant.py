"""BUDDY AI: what the assistant may do, described for the model, and the rules that hold with or without one.

The model never sees a student. It reads the user's sentence, picks one of the
functions below and gets back counts and totals; the rows with names go
straight from the server to the user's screen. It prepares, drafts and lays
things out. Deciding who is selected or how much is paid is rule code, and
putting something in the university system's inbox takes a person's press.

Without a model the same functions are reached by keyword (`route`), so the
chat still answers the common questions.
"""
from __future__ import annotations

import re
from pathlib import Path

CONDITIONS = {"over_tuition": "등록금 범위를 넘은 학생", "no_account": "계좌가 없는 학생",
              "no_virtual_account": "대출 상환 가상계좌가 없는 학생", "roster_issues": "부서 명단에서 확인할 행"}
JOBS = {"regional": "지역인재 대상자 명단", "roster": "부서 추천 명단", "voucher": "지출결의서 초안", "semester": "학기 초 설정 초안"}
KINDS = ["scholarship", "meeting", "event", "report", "general"]

TOOLS = [
    {"name": "get_todo", "description": "장학 업무에서 지금 남은 처리와 급한 순서. 남은 일, 해야 할 일, 가장 급한 일, 현황을 물으면 부른다.",
     "parameters": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "get_deadlines", "description": "지출결의별 지급 기한(입금 후 3주), 진행 단계, 막힌 이유.",
     "parameters": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "find_students",
     "description": "조건에 맞는 학생을 포털 자료에서 찾아 화면에 표로 보여 준다. 너에게는 인원과 합계만 돌아온다. 이름이나 학번을 답에 쓰려 하지 마라.",
     "parameters": {"type": "object", "additionalProperties": False, "required": ["condition"], "properties": {
         "condition": {"type": "string", "enum": list(CONDITIONS)},
         "scholarship": {"type": "string", "description": "장학금 이름이나 코드로 좁힐 때. 예: 국가장학금 I유형, E101"},
         "dept": {"type": "string", "description": "학과 이름으로 좁힐 때"}}}},
    {"name": "prepare_send",
     "description": "BUDDY가 준비한 것을 포털 연계함으로 보낼 준비를 한다. 실제 전송은 화면에 뜨는 [포털로 보내기]를 담당자가 눌러야 된다. 사람이 먼저 정할 것이 있으면 그 화면을 여는 버튼이 뜬다.",
     "parameters": {"type": "object", "additionalProperties": False, "required": ["job"],
                    "properties": {"job": {"type": "string", "enum": list(JOBS)}}}},
    {"name": "design_work_card",
     "description": "새 업무(새 장학금, 회의, 행사, 보고)가 들어왔을 때 업무 카드 초안을 짠다: 제목, 기한, 할 일, 일정, 폴더, 확인 항목. 화면에 고칠 수 있는 카드로 나온다.",
     "parameters": {"type": "object", "additionalProperties": False, "required": ["title", "kind", "tasks"], "properties": {
         "title": {"type": "string"}, "kind": {"type": "string", "enum": KINDS},
         "due_date": {"type": "string", "description": "YYYY-MM-DD. 사용자가 말하지 않았으면 넣지 않는다."},
         "description": {"type": "string"},
         "tasks": {"type": "array", "maxItems": 10, "items": {"type": "object", "additionalProperties": False, "required": ["title"], "properties": {
             "title": {"type": "string"}, "days_before_due": {"type": "integer", "minimum": 0, "maximum": 120}}}},
         "events": {"type": "array", "maxItems": 6, "items": {"type": "object", "additionalProperties": False, "required": ["title"], "properties": {
             "title": {"type": "string"}, "days_before_due": {"type": "integer", "minimum": 0, "maximum": 120},
             "kind": {"type": "string", "enum": ["deadline", "meeting", "milestone"]}}}},
         "folders": {"type": "array", "maxItems": 6, "items": {"type": "string"}},
         "checklist": {"type": "array", "maxItems": 8, "items": {"type": "string"}}}}},
]


VIEWS = ["home", "assistant", "tasks", "calendar", "documents", "scholarship", "allocation", "regional", "roster", "voucher",
         "accounts", "recheck", "deadlines", "semester", "audit", "settings"]
OFFICE_VIEWS = {"scholarship", "allocation", "regional", "roster", "voucher", "accounts", "recheck", "deadlines", "semester"}
OPS = ["update_work", "close_work", "reopen_work", "delete_work", "add_requirement", "add_task", "update_task", "delete_task",
       "add_event", "update_event", "delete_event", "create_folder", "rename_folder", "delete_folder",
       "move_documents", "rename_document", "delete_document"]
TAG = r"^[WTEFD]\d{1,4}$"

WORKSPACE_TOOLS = [
    {"name": "change_workspace",
     "description": "업무 공간을 직접 바꾼다: 업무·할 일·일정·폴더·문서를 만들고 고치고 옮기고 지운다. 여러 개를 한 번에 넣을 수 있다. "
                    "대상은 시스템 글의 '업무 공간 목록'에 있는 이름표(W1, T2, E3, F4, D5)로 가리킨다. 지운 것은 화면에서 되돌릴 수 있다.",
     "parameters": {"type": "object", "additionalProperties": False, "required": ["ops"], "properties": {"ops": {
         "type": "array", "minItems": 1, "maxItems": 30, "items": {"type": "object", "additionalProperties": False, "required": ["op"], "properties": {
             "op": {"type": "string", "enum": OPS},
             "ref": {"type": "string", "description": "고치거나 지울 대상의 이름표. update_work·close_work·reopen_work·delete_work·add_requirement는 W, "
                                                      "update_task·delete_task는 T, update_event·delete_event는 E, rename_folder·delete_folder는 F, rename_document·delete_document는 D"},
             "refs": {"type": "array", "maxItems": 40, "items": {"type": "string"}, "description": "move_documents로 옮길 문서들의 이름표(D)"},
             "to": {"type": "string", "description": "move_documents의 목적지 폴더(F 이름표, 받은 문서함은 INBOX, 같은 차례에 만든 폴더는 그 이름). "
                                                     "create_folder에서는 상위 폴더(F 이름표). 없으면 맨 위"},
             "work": {"type": "string", "description": "add_task·add_event·create_folder를 붙일 업무의 이름표(W). 업무에 속하지 않으면 뺀다"},
             "title": {"type": "string", "description": "업무·할 일·일정의 제목"},
             "name": {"type": "string", "description": "폴더·문서의 이름"},
             "text": {"type": "string", "description": "add_requirement의 조건 문장"},
             "due_date": {"type": "string", "description": "업무·할 일의 기한 YYYY-MM-DD. 기한을 없애려면 빈 문자열"},
             "date": {"type": "string", "description": "일정의 날짜 YYYY-MM-DD"},
             "end_date": {"type": "string", "description": "여러 날 일정의 끝 날짜 YYYY-MM-DD"},
             "time": {"type": "string", "description": "일정의 시각 HH:MM"},
             "status": {"type": "string", "enum": ["todo", "doing", "done"]},
             "kind": {"type": "string", "description": "업무는 scholarship|meeting|event|report|general, 일정은 deadline|meeting|milestone"},
             "description": {"type": "string"}, "requester": {"type": "string"}}}}}}},
    {"name": "open_screen", "description": "BUDDY의 화면을 여는 버튼을 준다. 사용자가 어떤 화면을 보여 달라거나 어디서 하는지 물을 때.",
     "parameters": {"type": "object", "additionalProperties": False, "required": ["view"], "properties": {"view": {"type": "string", "enum": VIEWS}}}},
]
FUND_TOOLS = [
    {"name": "get_notices", "description": "포털에 온 기금 공문과 채팅에 붙여 넣은 기금 공문의 목록(번호, 제목, 보낸 곳, 프로젝트로 만들었는지).",
     "parameters": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "make_project", "description": "기금 공문 한 건을 읽어 프로젝트(업무 카드 초안 + 공문에서 읽은 조건 + 배분 도구)로 만든다. 화면에 카드가 나온다.",
     "parameters": {"type": "object", "additionalProperties": False, "required": ["doc_no"], "properties": {"doc_no": {"type": "string", "description": "get_notices가 준 공문 번호"}}}},
    {"name": "get_allocation",
     "description": "기금 공문의 배분안을 비교한다: 안마다 인원, 1인 금액, 합계, 잔액, 공문 조건 점검, 추천안, 늦어도 시작할 날. "
                    "criteria에 사용자가 말한 기준 문장을 넣으면 그 기준으로 한 안을 더 계산한다. 어느 안으로 할지는 사용자가 배분 도구에서 정한다.",
     "parameters": {"type": "object", "additionalProperties": False, "properties": {
         "doc_no": {"type": "string", "description": "공문 번호. 빼면 가장 먼저 온 공문"},
         "criteria": {"type": "string", "description": "예: 2구간 이하 신입생만 50만원씩, 5구간까지 차등으로, 등록금 감면으로"}}}},
]
COMMON = {"design_work_card", "change_workspace", "open_screen"}


def tool_specs(office: bool) -> list[dict]:
    """The functions offered to the model. Scholarship functions only for the scholarship office."""
    every = TOOLS + WORKSPACE_TOOLS + FUND_TOOLS
    allowed = every if office else [tool for tool in every if tool["name"] in COMMON]
    return [{"type": "function", "function": tool} for tool in allowed]


def knowledge() -> str:
    """What the assistant is told about BUDDY in every conversation. One file, so it can be read and corrected by people."""
    return (Path(__file__).resolve().parents[1] / "ai" / "knowledge.md").read_text(encoding="utf-8")


def system_prompt(*, today: str, unit: str, role: str, office: bool, codes: list[dict], digest: str) -> list[str]:
    """Two parts: the guide that never changes (so a provider can cache it), then today's facts and the workspace list."""
    fixed = ("너는 BUDDY AI다. 가상 대학 '머전대학교' 교직원의 업무 공간 BUDDY 안에서 사용자의 일을 대신 한다.\n"
             "아래 안내서를 따른다. 사용자가 시킨 일은 함수를 불러 실제로 하고, 한국어로 두세 문장으로 답한다.\n\n" + knowledge())
    lines = [f"오늘은 {today}이다(데모 기준일). 사용자는 {unit} {role}이다."]
    if not office:
        lines.append("이 사용자는 장학 담당 부서가 아니다. 장학 화면과 장학 함수는 쓸 수 없다. 공통 업무 공간의 일만 한다.")
    if codes:
        lines.append("장학금 코드: " + ", ".join(f"{code['code']} {code['name']}" for code in codes))
    lines += ["업무 공간 목록(이름표 · 제목):", digest or "(비어 있음)"]
    return [fixed, "\n".join(lines)]


def clean_ops(raw) -> list[dict]:
    """The model's workspace changes as the screen may run them: known operations, tags that look like tags, bounded text.
    Whether a tag exists is checked on the screen, where the list is."""
    def text(value, limit):
        return " ".join(str(value).split())[:limit] if isinstance(value, str) else None

    def day(value):
        return value if isinstance(value, str) and (value == "" or re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)) else None

    out = []
    for item in (raw if isinstance(raw, list) else [])[:30]:
        if not isinstance(item, dict) or item.get("op") not in OPS:
            continue
        op = {"op": item["op"]}
        for key in ("ref", "work"):
            if isinstance(item.get(key), str) and re.fullmatch(TAG, item[key]):
                op[key] = item[key]
        if isinstance(item.get("to"), str) and item["to"].strip():
            op["to"] = text(item["to"], 40)
        if isinstance(item.get("refs"), list):
            op["refs"] = [ref for ref in item["refs"][:40] if isinstance(ref, str) and re.fullmatch(TAG, ref)]
        for key, limit in (("title", 60), ("name", 60), ("text", 80), ("description", 300), ("requester", 40)):
            if text(item.get(key), limit):
                op[key] = text(item[key], limit)
        for key in ("due_date", "date", "end_date"):
            if day(item.get(key)) is not None:
                op[key] = item[key]
        if isinstance(item.get("time"), str) and re.fullmatch(r"\d{2}:\d{2}", item["time"]):
            op["time"] = item["time"]
        if item.get("status") in ("todo", "doing", "done"):
            op["status"] = item["status"]
        if item.get("kind") in KINDS + ["deadline", "milestone"]:
            op["kind"] = item["kind"]
        out.append(op)
    return out


NUMBER = re.compile(r"\d[\d\- ]{6,}\d")


def scrub(text: str, limit: int = 500) -> str:
    """The user's sentence as it may go to the model: long digit runs (student numbers, accounts, ID numbers) are masked."""
    return NUMBER.sub("[숫자 가림]", text)[:limit]


def squash(text: str) -> str:
    return "".join(char for char in text.upper() if char.isalnum())


ROMAN = {"1유형": "I유형", "2유형": "II유형", "Ⅰ유형": "I유형", "Ⅱ유형": "II유형"}


def shared(left: str, right: str) -> int:
    """Length of the longest run of characters two strings have in common."""
    best, row = 0, [0] * (len(right) + 1)
    for char in left:
        row = [0] + [row[index] + 1 if char == other else 0 for index, other in enumerate(right)]
        best = max(best, max(row))
    return best


def match_scholarship(text: str, codes: list[dict]) -> dict | None:
    """The scholarship a sentence names: by code, by full name, or by the one name it shares the longest stretch with
    ("장학금 1유형" reads as 국가장학금 I유형). A sentence that fits two names equally well names none."""
    for spoken, written in ROMAN.items():
        text = text.replace(spoken, written)
    flat = squash(text)
    if not flat:
        return None
    by_code = next((code for code in codes if code["code"] in flat), None)
    if by_code:
        return by_code
    scored = sorted(((shared(flat, squash(code["name"])), len(code["name"]), code) for code in codes), key=lambda item: (-item[0], item[1]))
    if not scored or scored[0][0] < 4 or (len(scored) > 1 and scored[1][0] == scored[0][0] and scored[0][0] < len(squash(scored[0][2]["name"]))):
        return None
    return scored[0][2]


SEND = re.compile(r"보내|올려|전송|넘겨")
ROUTES: list[tuple[re.Pattern, str, dict]] = [
    (re.compile(r"등록금\s*범위|초과|회수|재처리|넘은"), "find_students", {"condition": "over_tuition"}),
    (re.compile(r"가상\s*계좌"), "find_students", {"condition": "no_virtual_account"}),
    (re.compile(r"계좌"), "find_students", {"condition": "no_account"}),
    (re.compile(r"명단.*(오류|확인|문제|막|틀)|돌려보낼"), "find_students", {"condition": "roster_issues"}),
    (re.compile(r"(지급|결의).*(기한|마감)|기한.*(결의|지급)|막힌"), "get_deadlines", {}),
    (re.compile(r"남은|해야\s*할|처리할|현황|급한|먼저|우선|뭐부터"), "get_todo", {}),
]
SEND_JOBS = [(re.compile(r"학기|설정|매핑|명칭|이수"), "semester"), (re.compile(r"결의"), "voucher"),
             (re.compile(r"지역\s*인재|선별"), "regional"), (re.compile(r"명단|추천"), "roster")]


def route(message: str) -> tuple[str, dict] | None:
    """Without a model: the function a sentence is asking for, or None when the rules do not recognise it."""
    if SEND.search(message):
        job = next((name for pattern, name in SEND_JOBS if pattern.search(message)), None)
        if job:
            return "prepare_send", {"job": job}
    for pattern, name, args in ROUTES:
        if pattern.search(message):
            return name, dict(args) | ({"scholarship": message} if name == "find_students" else {})
    return None


def card_spec(args: dict) -> dict:
    """A work-card design as the screen takes it: trimmed, bounded, nothing but text and day offsets."""
    def text(value, limit):
        return " ".join(str(value or "").split())[:limit]

    def offset(value):
        return max(0, min(120, value)) if isinstance(value, int) else None

    due = text(args.get("due_date"), 10)
    return {
        "title": text(args.get("title"), 60) or "새 업무", "kind": args.get("kind") if args.get("kind") in KINDS else "general",
        "due_date": due if re.fullmatch(r"\d{4}-\d{2}-\d{2}", due) else None, "description": text(args.get("description"), 300),
        "tasks": [{"title": text(item.get("title"), 60), "days_before_due": offset(item.get("days_before_due"))}
                  for item in (args.get("tasks") or [])[:10] if isinstance(item, dict) and text(item.get("title"), 60)],
        "events": [{"title": text(item.get("title"), 60), "days_before_due": offset(item.get("days_before_due")),
                    "kind": item.get("kind") if item.get("kind") in ("deadline", "meeting", "milestone") else "milestone"}
                   for item in (args.get("events") or [])[:6] if isinstance(item, dict) and text(item.get("title"), 60)],
        "folders": [text(item, 30) for item in (args.get("folders") or [])[:6] if text(item, 30)],
        "checklist": [text(item, 60) for item in (args.get("checklist") or [])[:8] if text(item, 60)],
    }
