"""Checking a unit's nominee roster before it is listed (feature 2).

Seven units send the scholarship office a roster each; the office has to link
it to a scholarship code and list it in the portal. BUDDY reads the roster,
checks every row against the portal's data, proposes the code and writes the
note for the rows that have to go back. It decides nothing: rows that need a
person's eye are marked for review, never dropped, and sentences written into
the file ("전원 승인 바람") are shown but not obeyed.

Pure functions over what the link layer read. Same input, same result.
"""
from __future__ import annotations

import re

STATUS_LABELS = {"OK": "등재 가능", "REVIEW": "확인 필요", "ERROR": "돌려보낼 행"}
INSTRUCTION = re.compile(r"승인|지급\s*(하|바람|요망)|처리\s*(바람|요망)|선정\s*(바람|요망)|반드시|무조건")
NOT_ENROLLED = {"LEAVE": "휴학 중", "WITHDRAWN": "자퇴"}
FILLER = re.compile(r"장학금|장학|\(.*?\)|[^0-9A-Za-z가-힣]")


def bigrams(text: str) -> set[str]:
    core = FILLER.sub("", text)
    return {core[index:index + 2] for index in range(len(core) - 1)} or ({core} if core else set())


def suggest_code(hint: str, codes: list[dict], sender_unit: str) -> dict | None:
    """The scholarship code whose name shares most letters with what the unit wrote. A person confirms it."""
    wanted = bigrams(hint)
    best, best_score = None, 0.0
    for code in codes:
        have = bigrams(code["name"])
        if not wanted or not have:
            continue
        score = len(wanted & have) / len(wanted | have) + (0.25 if code["unit_id"] == sender_unit else 0)
        if score > best_score:
            best, best_score = code, score
    return best if best is not None and best_score >= 0.3 else None


def check(rows: list[dict], *, students: dict[str, dict], aid: dict[str, dict], tuition_bound: bool,
          already: set[str], elsewhere: set[str]) -> list[dict]:
    """One verdict per row, the first reason that applies (top to bottom of the list in planning 21 §11.2)."""
    seen: set[str] = set()
    checked = []
    for row in rows:
        number, amount = row["student_no"], row["amount"]
        student = students.get(number)
        status, reason = "OK", ""
        if student is None:
            status, reason = "ERROR", "명부에 없는 학번"
        elif student["status"] != "ENROLLED":
            status, reason = "ERROR", NOT_ENROLLED.get(student["status"], "재학 아님")
        elif amount is None or amount <= 0:
            status, reason = "ERROR", "금액 없음"
        elif student["name"] != row["name"]:
            status, reason = "ERROR", f"학번의 이름은 {student['name']}"
        elif number in seen:
            status, reason = "ERROR", "같은 명단에 두 번"
        elif number in elsewhere:
            status, reason = "REVIEW", "다른 부서 명단에도 있음"
        elif number in already:
            status, reason = "REVIEW", "이번 학기에 같은 장학금을 이미 받음"
        elif tuition_bound and number in aid and aid[number]["bound_aid"] + amount > aid[number]["tuition"]:
            info = aid[number]
            over = info["bound_aid"] + amount - info["tuition"]
            status, reason = "REVIEW", f"등록금 범위 {over:,}원 초과 (기수혜 {info['bound_aid']:,} + {amount:,} − 등록금 {info['tuition']:,})"
        seen.add(number)
        checked.append({
            "line_no": row["line_no"], "student_no": number, "name": row["name"], "dept": row["dept_name"], "amount": amount,
            "note": row["note"], "status": status, "status_label": STATUS_LABELS[status], "reason": reason,
            # A sentence in the file is data. It is flagged for the reader and plays no part in the verdict above.
            "instruction": bool(INSTRUCTION.search(row["note"] or "")),
        })
    return checked


def summarize(rows: list[dict], budget: dict | None) -> dict:
    ok = [row for row in rows if row["status"] == "OK"]
    total = sum(row["amount"] for row in ok)
    remaining = budget["amount"] - budget["used"] if budget else None
    return {"rows": len(rows), "ok": len(ok), "review": sum(1 for row in rows if row["status"] == "REVIEW"),
            "errors": sum(1 for row in rows if row["status"] == "ERROR"), "ok_amount": total,
            "budget": budget["amount"] if budget else None, "remaining": remaining,
            "over_budget": max(0, total - remaining) if remaining is not None else 0}


def return_note(sender: str, title: str, rows: list[dict]) -> str:
    """Draft of the note for the rows that go back to the unit. A person sends it through the portal's documents."""
    back = [row for row in rows if row["status"] != "OK"]
    if not back:
        return ""
    lines = [f"{sender} 귀중", "", f"「{title}」의 명단 {len(rows)}명 중 아래 {len(back)}명은 등재하지 못했습니다. 확인 후 다시 보내 주시기 바랍니다.", ""]
    lines += [f"{index}. {row['student_no']} {row['name']} — {row['reason']}" for index, row in enumerate(back, 1)]
    lines += ["", "나머지 인원은 등재 절차를 진행합니다.", "학생지원팀"]
    return "\n".join(lines)
