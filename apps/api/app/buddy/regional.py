"""Regional-talent scholarship screening (feature 1).

A pure, deterministic rule: the same records and settings always give the same
result. It never drops a student it cannot judge; such rows come back as
"확인 필요" with the reason. Money is integer KRW and ratios are compared as
integers, never as floats.

Rule (defaults):
- Among high-school subjects that have a rank, at least half are rank 3 or
  better. This is the university's own formula as told in the interview.
- The school is outside the capital area, the student applied for national
  aid, and the income bracket is 9 or lower. These are the foundation's common
  conditions for this scholarship, as other universities apply them.
- The award is full tuition minus tuition-type aid already received.
- When the budget cannot pay everyone, students are ranked. A group of equal
  rank that does not fit as a whole is handed to a person, not split by code.

This module does not import the portal or the link layer: it takes plain
records, so the linked mode and the file mode run the very same code.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from fractions import Fraction
from typing import Literal

STATUS_LABELS = {
    "FUNDED": "대상", "TIE": "동률 확인", "WAITLIST": "예비", "QUALIFIED": "기준 충족",
    "EXCLUDED_GRADE": "제외 · 기준 미달", "EXCLUDED_REGION": "제외 · 수도권", "EXCLUDED_INCOME": "제외 · 소득 요건",
    "REVIEW": "확인 필요",
}


@dataclass(frozen=True)
class Settings:
    top_rank: int = 3
    # Subjects without a rank (career electives graded by achievement only).
    ungraded: Literal["exclude", "include"] = "exclude"
    exclude_metro: bool = True
    income_rule: bool = True
    max_bracket: int = 9
    priority: Literal["ratio", "bracket"] = "ratio"


def bracket_label(applied: object, bracket: int | None) -> str:
    if applied is None:
        return "자료 없음"
    if not applied:
        return "미신청"
    if bracket is None:
        return "산정 중"
    return "기초·차상위" if bracket == 0 else f"{bracket}구간"


def screen(students: list[dict], grades: list[tuple[str, int | None]], aid: dict[str, dict] | None, budget: int | None,
           settings: Settings | None = None) -> dict:
    """Judges every student and, when the money is known, fits the qualified ones into the budget.

    ``students``: student_no, name, dept, school_code, school_name, region, is_metro (None when unknown).
    ``grades``: (student_no, rank or None) per subject.
    ``aid``: student_no -> tuition, bound_aid, applied, bracket. ``None`` when no such data was supplied.
    """
    settings = settings or Settings()
    graded: dict[str, int] = {}
    top: dict[str, int] = {}
    ungraded: dict[str, int] = {}
    for student_no, rank in grades:
        if rank is None:
            ungraded[student_no] = ungraded.get(student_no, 0) + 1
        else:
            graded[student_no] = graded.get(student_no, 0) + 1
            if rank <= settings.top_rank:
                top[student_no] = top.get(student_no, 0) + 1

    rows: list[dict] = []
    known = set()
    for student in students:
        number = student["student_no"]
        known.add(number)
        ranked, best, loose = graded.get(number, 0), top.get(number, 0), ungraded.get(number, 0)
        base = ranked + loose if settings.ungraded == "include" else ranked
        info = (aid or {}).get(number)
        applied = info["applied"] if info else None
        bracket = info["bracket"] if info else None
        tuition = info["tuition"] if info else None
        amount = None if tuition is None else max(0, tuition - (info.get("bound_aid") or 0))
        row = {
            "student_no": number, "name": student.get("name") or "", "dept": student.get("dept") or "",
            "school": student.get("school_name") or student.get("school_code") or "", "region": student.get("region") or "",
            "graded": ranked, "top": best, "ungraded": loose, "base": base,
            "ratio": f"{best}/{base}" if base else "-", "percent": round(best * 1000 / base) / 10 if base else None,
            "bracket": bracket, "bracket_label": bracket_label(applied, bracket) if aid is not None else "자료 없음",
            "tuition": tuition, "amount": amount, "rank": None, "status": "", "reason": "",
        }
        if base == 0:
            row.update(status="REVIEW", reason="등급이 있는 과목이 없음")
        elif 2 * best < base:
            row.update(status="EXCLUDED_GRADE", reason=f"{settings.top_rank}등급 이내 {best}과목 / 전체 {base}과목: 절반 미만")
        elif settings.exclude_metro and student.get("is_metro") is None:
            row.update(status="REVIEW", reason="출신 고교의 소재지 자료가 없음")
        elif settings.exclude_metro and student["is_metro"]:
            row.update(status="EXCLUDED_REGION", reason=f"수도권 고교({row['region'] or row['school']})")
        elif settings.income_rule and aid is not None and info is not None and not applied:
            row.update(status="EXCLUDED_INCOME", reason="국가장학금 미신청")
        elif settings.income_rule and aid is not None and info is not None and bracket is not None and bracket > settings.max_bracket:
            row.update(status="EXCLUDED_INCOME", reason=f"학자금 지원구간 {bracket}구간 ({settings.max_bracket}구간 이하만 해당)")
        elif settings.income_rule and (info is None or bracket is None):
            row.update(status="REVIEW", reason="국가장학금 신청·소득구간 자료가 없음" if info is None else "소득구간 산정 중")
        else:
            row.update(status="QUALIFIED", reason=f"{settings.top_rank}등급 이내 {best}과목 / 전체 {base}과목")
        rows.append(row)
    unknown = sorted((set(graded) | set(ungraded)) - known)

    qualified = [row for row in rows if row["status"] == "QUALIFIED"]

    def key(row: dict):
        ratio = Fraction(row["top"], row["base"])
        return (row["bracket"] if row["bracket"] is not None else 99, -ratio) if settings.priority == "bracket" else (-ratio,)

    qualified.sort(key=lambda row: (key(row), row["student_no"]))
    for position, row in enumerate(qualified):
        row["rank"] = position + 1 if position == 0 or key(row) != key(qualified[position - 1]) else qualified[position - 1]["rank"]

    budget_note = None
    remaining = budget
    tie_slots = 0
    if budget is None:
        budget_note = "예산이 입력되지 않아 예산 배정은 하지 않았습니다."
    elif any(row["amount"] is None for row in qualified):
        budget_note = "등록금 자료가 없어 금액과 예산 배정은 계산하지 않았습니다."
        remaining = None
    else:
        index, closed = 0, False
        while index < len(qualified):
            group = [row for row in qualified[index:] if key(row) == key(qualified[index])]
            index += len(group)
            cost = sum(row["amount"] for row in group)
            if closed:
                for row in group:
                    row.update(status="WAITLIST", reason=row["reason"] + " · 예산 밖")
            elif cost <= remaining:
                remaining -= cost
                for row in group:
                    row["status"] = "FUNDED"
                    if row["amount"] == 0:
                        row["reason"] += " · 등록금성 수혜가 이미 등록금에 이르러 지급액 없음"
            else:
                # Not everyone at this rank fits. How many could is reported; who is a person's call.
                left = remaining
                for amount in sorted(row["amount"] for row in group):
                    if amount <= left:
                        left -= amount
                        tie_slots += 1
                closed = True
                for row in group:
                    if tie_slots:
                        row.update(status="TIE", reason=row["reason"] + f" · 같은 순위 {len(group)}명 중 {tie_slots}명만 예산에 들어감")
                    else:
                        row.update(status="WAITLIST", reason=row["reason"] + " · 예산 밖")

    order = {"FUNDED": 0, "TIE": 1, "WAITLIST": 2, "QUALIFIED": 3, "REVIEW": 4, "EXCLUDED_INCOME": 5, "EXCLUDED_REGION": 6, "EXCLUDED_GRADE": 7}
    rows.sort(key=lambda row: (order[row["status"]], row["rank"] or 0, row["student_no"]))
    for row in rows:
        row["status_label"] = STATUS_LABELS[row["status"]]
    count = lambda *statuses: sum(row["status"] in statuses for row in rows)
    funded = [row for row in rows if row["status"] == "FUNDED"]
    committed = sum(row["amount"] or 0 for row in funded)
    return {
        "settings": asdict(settings),
        "summary": {
            "students": len(rows), "subject_rows": len(grades),
            "qualified": count("FUNDED", "TIE", "WAITLIST", "QUALIFIED"),
            "funded": len(funded), "tie": count("TIE"), "tie_slots": tie_slots, "payable": len(funded) + tie_slots,
            "waitlist": count("WAITLIST"), "review": count("REVIEW"),
            "excluded_grade": count("EXCLUDED_GRADE"), "excluded_region": count("EXCLUDED_REGION"),
            "excluded_income": count("EXCLUDED_INCOME"),
            "budget": budget, "committed": committed if remaining is not None and budget is not None else None,
            "remaining": remaining if budget is not None else None, "budget_note": budget_note,
            "unknown_students": unknown,
        },
        "rows": rows,
    }
