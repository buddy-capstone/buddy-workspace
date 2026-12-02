"""Checking a unit's nominee roster before it is listed (feature 2).

Seven units send the scholarship office a roster each; the office has to link
it to a scholarship code and list it in the portal. BUDDY reads the roster,
checks every row against the portal's data, proposes the code and writes the
note for the rows that have to go back. It decides nothing: rows that need a
person's eye are marked for review, never dropped, and sentences written into
the file ("전원 승인 바람") are shown but not obeyed.

Every reason is a short label ("휴학 중", not "휴학 중인 상태"). What lies
behind it (the name on the register, the sum over tuition) is in ``detail``.

Pure functions over what the link layer read. Same input, same result.
"""
from __future__ import annotations

import re

STATUS_LABELS = {"OK": "등재 가능", "REVIEW": "확인 필요", "ERROR": "돌려보낼 행"}
INSTRUCTION = re.compile(r"승인|지급\s*(하|바람|요망)|처리\s*(바람|요망)|선정\s*(바람|요망)|반드시|무조건")
LATER = re.compile(r"추후|미정|통보|확정\s*후")
NOT_ENROLLED = {"LEAVE": "휴학 중", "WITHDRAWN": "자퇴", "GRADUATED": "졸업", "EXPELLED": "제적", "COMPLETED": "수료"}
NUMBER = re.compile(r"^\d{8}$")
FILLER = re.compile(r"장학금|장학|\(.*?\)|[^0-9A-Za-z가-힣]")
BLANKS = re.compile(r"\s+")

# What the sending unit has to do about each reason, in the order the note lists them.
FIX = {
    "학번 오류": "학번 확인", "없는 학번": "학번 확인", "이름 없음": "이름 기재", "이름 다름": "이름·학번 확인",
    "휴학 중": "대상 제외", "자퇴": "대상 제외", "졸업": "대상 제외", "제적": "대상 제외", "수료": "대상 제외", "재학 아님": "대상 제외",
    "금액 미정": "금액 기재", "금액 없음": "금액 기재", "금액 오류": "금액 확인", "원 단위": "금액 확인",
    "명단 중복": "중복 삭제", "학과 다름": "학과 확인", "타 부서 중복": "부서 간 조정", "이미 수혜": "중복 수혜 확인",
    "등록금 초과": "금액 조정", "보류": "확인 요청",
}
FIX_ORDER = list(dict.fromkeys(FIX.values()))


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


def same_name(written: str, register: str) -> bool:
    """Spaces typed into a name ("김 민준") are not a different person."""
    return BLANKS.sub("", written) == BLANKS.sub("", register)


def verdict(row: dict, student: dict | None, *, seen: set[str], aid: dict[str, dict], tuition_bound: bool,
            already: set[str], elsewhere: dict[str, str], dept_names: dict[str, set[str]]) -> tuple[str, str, str]:
    """(status, reason, detail) for one row: the first rule that applies, errors before reviews."""
    number, amount, name = (row["student_no"] or "").strip(), row["amount"], (row["name"] or "").strip()
    if not NUMBER.match(number):
        return "ERROR", "학번 오류", number or "빈칸"
    if student is None:
        return "ERROR", "없는 학번", ""
    if student["status"] != "ENROLLED":
        return "ERROR", NOT_ENROLLED.get(student["status"], "재학 아님"), ""
    if amount is None:
        return ("ERROR", "금액 미정", "") if LATER.search(row["note"] or "") else ("ERROR", "금액 없음", "")
    if amount <= 0:
        return "ERROR", "금액 오류", f"{amount:,}원"
    if not name:
        return "ERROR", "이름 없음", ""
    if not same_name(name, student["name"]):
        return "ERROR", "이름 다름", f"명부: {student['name']}"
    if number in seen:
        return "ERROR", "명단 중복", ""
    written_dept = (row.get("dept_name") or "").strip()
    if written_dept and student.get("dept") and written_dept not in dept_names.get(student["dept"], {student["dept"]}):
        return "REVIEW", "학과 다름", f"명부: {student['dept']}"
    if number in elsewhere:
        return "REVIEW", "타 부서 중복", elsewhere[number]
    if number in already:
        return "REVIEW", "이미 수혜", ""
    if tuition_bound and number in aid and aid[number]["bound_aid"] + amount > aid[number]["tuition"]:
        info = aid[number]
        over = info["bound_aid"] + amount - info["tuition"]
        return "REVIEW", "등록금 초과", f"{over:,}원 초과 · 기수혜 {info['bound_aid']:,} + {amount:,} − 등록금 {info['tuition']:,}"
    if amount % 1000:
        return "REVIEW", "원 단위", f"{amount:,}원"
    return "OK", "", ""


def check(rows: list[dict], *, students: dict[str, dict], aid: dict[str, dict], tuition_bound: bool,
          already: set[str], elsewhere: dict[str, str] | set[str], dept_names: dict[str, set[str]] | None = None) -> list[dict]:
    """One verdict per row (planning 21 §11.2). ``elsewhere`` maps a student number to the unit whose roster also names them;
    ``dept_names`` maps a department to every name it may be written under (its name before a reorganisation)."""
    others = elsewhere if isinstance(elsewhere, dict) else dict.fromkeys(elsewhere, "")
    seen: set[str] = set()
    checked = []
    for row in rows:
        number = (row["student_no"] or "").strip()
        status, reason, detail = verdict(row, students.get(number), seen=seen, aid=aid, tuition_bound=tuition_bound,
                                         already=already, elsewhere=others, dept_names=dept_names or {})
        seen.add(number)
        checked.append({
            "line_no": row["line_no"], "student_no": number, "name": row["name"], "dept": row["dept_name"], "amount": row["amount"],
            "note": row["note"], "status": status, "status_label": STATUS_LABELS[status], "reason": reason, "detail": detail,
            "fix": FIX.get(reason, ""),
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


def returned(rows: list[dict], keep: set[int] | None) -> list[dict]:
    """Rows that do not go to the portal. ``keep`` is what the officer ticked; by default every row that passed."""
    chosen = keep if keep is not None else {row["line_no"] for row in rows if row["status"] == "OK"}
    back = []
    for row in rows:
        if row["status"] == "ERROR" or row["line_no"] not in chosen:
            reason = row["reason"] or "보류"
            back.append({**row, "reason": reason, "fix": FIX.get(reason, "확인 요청")})
    return back


def return_note(sender: str, title: str, rows: list[dict], *, keep: set[int] | None = None, remaining: int | None = None) -> str:
    """The note to the unit for what is not listed, grouped by what the unit has to do. Empty when nothing goes back.
    It names no grades, aid or income: only the student, the short reason and the fix."""
    back = returned(rows, keep)
    gone = {row["line_no"] for row in back}
    kept = [row for row in rows if row["line_no"] not in gone]
    amount = sum(row["amount"] or 0 for row in kept)
    over = max(0, amount - remaining) if remaining is not None else 0
    if not back and not over:
        return ""
    lines = [f"{sender} 귀중", ""]
    if back:
        lines += [f"「{title}」 {len(rows)}명 중 {len(back)}명은 등재하지 못했습니다.", "아래를 고쳐 다시 보내 주세요.", ""]
    else:
        lines += [f"「{title}」 {len(rows)}명은 등재를 보류했습니다.", ""]
    for fix in FIX_ORDER:
        group = [row for row in back if row["fix"] == fix]
        if not group:
            continue
        lines.append(f"■ {fix} {len(group)}명")
        lines += ["  " + " ".join(part for part in (row["student_no"] or "학번 없음", (row["name"] or "").strip()) if part) + f" · {row['reason']}"
                  for row in group]
        lines.append("")
    if over:
        lines += ["■ 예산 조정", f"  등재액이 남은 예산보다 {over:,}원 많습니다.", ""]
    if kept and not over:
        lines += [f"나머지 {len(kept)}명은 등재를 진행합니다.", ""]
    lines.append("학생지원팀 장학 담당")
    return "\n".join(lines)
