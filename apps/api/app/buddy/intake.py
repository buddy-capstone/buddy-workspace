"""A document comes in, a project goes out (pure rules, no database).

Any notice the office receives or pastes is read into the same few things: what it is called, by when, what it
asks for, and which of its sentences must not be obeyed. From that reading a work-card design is drawn in the
layout the screen already takes. A notice that hands out money with a deadline is a ``fund`` notice and gets the
allocation tool; every other notice is ``general`` and gets the plain card.

Nothing here decides who is paid or how much.
"""
from __future__ import annotations

import re
from datetime import date

from app.buddy import allocation

STUDENT_NO = re.compile(r"(?<!\d)20\d{6}(?!\d)")
TITLE = re.compile(r"^제\s*목\s*[:：]?\s*(.+)$")
HEADER = re.compile(r"^(수\s*신|발\s*신|경\s*유|참\s*조|시행|문서\s*번호|담당)")
ASK = re.compile(r"제출|회신|요청|협조|바랍니다|바람\b|하시기|할\s*것|주시기|안내")
DUE = re.compile(r"까지|기한|마감")
NUMBERING = re.compile(r"^\s*(?:\d{1,2}[.)]|[가-하][.)]|[-·※○●▶])\s*")
MAX_TEXT = 6000
LEAD = re.compile(r"^(아래와\s*같이|다음과\s*같이|위와\s*같이)\s*")
POLITE = re.compile(r"(?:을|를)?\s*(제출|회신|협조|안내|확인|참석|추천)(?:하여|해)\s*주시기\s*바랍니다\.?$")
VERB = re.compile(r"바랍니다|바람\b|하시기|할\s*것|주시기")


def roster_like(text: str) -> bool:
    """Three or more student numbers: a roster, not a notice. Such a text is never sent to a model."""
    return len(STUDENT_NO.findall(text)) >= 3


def clean(line: str, limit: int = 60) -> str:
    return " ".join(NUMBERING.sub("", line).split())[:limit]


def task_name(line: str) -> str:
    """A request sentence cut down to what is to be done: '… 결과를 제출하여 주시기 바랍니다.' → '… 결과 제출'."""
    return POLITE.sub(r" \1", LEAD.sub("", clean(line, 90))).strip()[:60]


def kind_of(body: str) -> str:
    fields = allocation.read_notice(body)["fields"]
    return "fund" if fields["amount"] and fields["deadline"] else "general"


def read(body: str) -> dict:
    """What a notice says, by rule. Every value keeps the line it came from."""
    lines = [line.strip() for line in body.splitlines() if line.strip()]
    title = next(({"value": TITLE.match(line).group(1).strip()[:60], "quote": line} for line in lines if TITLE.match(line)), None)
    if title is None:
        first = next((line for line in lines if not HEADER.match(line)), "")
        title = {"value": clean(first), "quote": first} if first else None
    dues = [{"value": allocation.day_in(line), "quote": line} for line in lines if DUE.search(line) and allocation.day_in(line)]
    # a line that only states the date ("제출 기한: …까지") is the deadline, not a task
    asks = [{"value": task_name(line), "quote": line} for line in lines
            if ASK.search(line) and not TITLE.match(line) and not HEADER.match(line) and not allocation.SKIP_STEP.search(line)
            and not (DUE.search(line) and allocation.day_in(line) and not VERB.search(line))][:6]
    ignored = [{"quote": line} for line in lines if allocation.SKIP_STEP.search(line)]
    return {"title": title, "deadline": min(dues, key=lambda item: item["value"]) if dues else None, "dues": dues[:4],
            "asks": asks, "ignored": ignored, "source": "rules"}


def merge(rules: dict, model: dict | None, body: str) -> dict:
    """A model's reading over the rule reading. A value is taken only when its quote stands in the notice word for
    word; a deadline the rules also found keeps the rules' date."""
    if not isinstance(model, dict):
        return rules
    whole = allocation.flat(body)

    def quoted(item) -> bool:
        return isinstance(item, dict) and isinstance(item.get("quote"), str) and len(item["quote"].strip()) >= 4 \
            and allocation.flat(item["quote"]) in whole

    out = {**rules}
    title = model.get("title")
    if quoted(title) and isinstance(title.get("value"), str) and title["value"].strip():
        out["title"] = {"value": " ".join(title["value"].split())[:60], "quote": title["quote"].strip()}
    due = model.get("deadline")
    if rules["deadline"] is None and quoted(due) and isinstance(due.get("value"), str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", due["value"]):
        out["deadline"] = {"value": due["value"], "quote": due["quote"].strip()}
    asks = [{"value": " ".join(str(item.get("value", "")).split())[:60], "quote": item["quote"].strip()}
            for item in (model.get("asks") or [])[:6] if quoted(item) and str(item.get("value", "")).strip()]
    if asks:
        out["asks"] = asks
    seen = {allocation.flat(item["quote"]) for item in rules["ignored"]}
    out["ignored"] = rules["ignored"] + [{"quote": item["quote"].strip()} for item in (model.get("ignored") or [])[:5]
                                         if quoted(item) and allocation.flat(item["quote"]) not in seen]
    out["source"] = "ai"
    return out


def days_before(due: str, day: str) -> int:
    return max(0, min(120, (date.fromisoformat(due) - date.fromisoformat(day)).days))


def conditions(reading: dict) -> list[dict]:
    rows = []
    if reading["title"]:
        rows.append({"label": "제목", "value": reading["title"]["value"], "quote": reading["title"]["quote"]})
    if reading["deadline"]:
        rows.append({"label": "기한", "value": reading["deadline"]["value"], "quote": reading["deadline"]["quote"]})
    rows += [{"label": "요청", "value": item["value"], "quote": item["quote"]} for item in reading["asks"]]
    return rows


def general_card(reading: dict) -> dict:
    """A plain work card: one task for each thing the notice asks, due on its deadline."""
    due = reading["deadline"]["value"] if reading["deadline"] else None
    tasks = [{"title": item["value"], "days_before_due": 0} for item in reading["asks"]] or [{"title": "공문 내용 확인", "days_before_due": 0}]
    return {"title": reading["title"]["value"] if reading["title"] else "받은 공문", "kind": "general", "due_date": due,
            "description": "", "tasks": tasks[:8],
            "events": [{"title": "기한", "days_before_due": 0, "kind": "deadline"}] if due else [],
            "folders": ["받은 공문", "회신"], "checklist": []}


def fund_card(reading: dict, timeline: dict | None) -> dict:
    """The card for a fund notice: the steps counted back from its deadline become the tasks."""
    fields = reading["fields"]
    name = fields["name"]["value"] if fields["name"] else "기금"
    due = fields["deadline"]["value"] if fields["deadline"] else None
    steps = timeline["steps"] if timeline else []
    events = [{"title": "집행 기한", "days_before_due": 0, "kind": "deadline"}] if due else []
    review = next((step for step in steps if step["key"] == "review"), None)
    if due and review:
        events.append({"title": "장학위원회 심의", "days_before_due": days_before(due, review["start_by"]), "kind": "meeting"})
    checklist = [f"{row['label']} · {row['value']}" for row in allocation.conditions(reading) if row["key"] not in ("name", "purpose")][:8]
    return {"title": f"{name} 배분"[:60], "kind": "scholarship", "due_date": due, "description": "",
            "tasks": [{"title": step["label"], "days_before_due": days_before(due, step["finish_by"])} for step in steps] if due else
                     [{"title": "배분안 정하기", "days_before_due": None}],
            "events": events, "folders": ["공문", "심의 자료", "지급 근거"], "checklist": checklist}
