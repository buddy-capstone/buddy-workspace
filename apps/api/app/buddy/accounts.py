"""Feature 3: students who cannot be paid because the portal has no account for them.

BUDDY groups them by department and drafts the notice the office would write.
It never sees an account number, never uses the account a student gave the
foundation, and sends nothing: the notice is text for a person to send.

Pure functions over what the link layer read. Same input, same result.
"""
from __future__ import annotations


def track(missing: list[dict], payees: dict[str, int]) -> dict:
    """``missing`` is R3; ``payees`` maps a student number to what the ledger holds for them this term."""
    groups: dict[str, dict] = {}
    for row in sorted(missing, key=lambda item: (item["dept"], item["student_no"])):
        group = groups.setdefault(row["dept"], {"dept": row["dept"], "count": 0, "payees": 0, "with_foundation": 0, "students": []})
        amount = payees.get(row["student_no"], 0)
        group["count"] += 1
        group["payees"] += 1 if amount else 0
        group["with_foundation"] += 1 if row["has_foundation_account"] else 0
        group["students"].append({"student_no": row["student_no"], "name": row["name"], "year_level": row["year_level"],
                                  "awarded": amount, "has_foundation_account": bool(row["has_foundation_account"])})
    ordered = sorted(groups.values(), key=lambda item: (-item["count"], item["dept"]))
    return {"total": len(missing), "payees": sum(group["payees"] for group in ordered),
            "with_foundation": sum(group["with_foundation"] for group in ordered), "groups": ordered}


def notices(group: dict, *, term_label: str, deadline: str | None) -> dict:
    """Two drafts for one department: one for its office (with the list), one for the students (no names)."""
    until = f"{deadline[5:7]}월 {deadline[8:10]}일까지" if deadline else "이번 주 안에"
    listed = "\n".join(f"  {index + 1}. {student['student_no']} {student['name']} ({student['year_level']}학년)"
                       for index, student in enumerate(group["students"]))
    office = (f"{group['dept']} 사무실 귀중\n\n{term_label} 장학금 지급을 위해 포털에 계좌를 등록하지 않은 학생 {group['count']:,}명을 알려 드립니다.\n"
              f"{until} 아래 학생들이 포털 [학생서비스 > 개인정보관리 > 계좌 등록]에서 본인 명의 계좌를 입력하도록 안내해 주시기 바랍니다.\n"
              f"계좌가 없으면 장학금을 지급할 수 없습니다.\n\n{listed}\n\n학생지원팀 장학 담당")
    student = (f"[머전대학교 학생지원팀] {term_label} 장학금 지급 안내\n\n포털에 본인 명의 계좌가 등록되어 있지 않아 장학금을 지급할 수 없습니다.\n"
               f"{until} 포털 [학생서비스 > 개인정보관리 > 계좌 등록]에서 계좌를 입력해 주세요.\n"
               "한국장학재단에 낸 계좌는 학교 포털에 자동으로 넘어오지 않습니다. 포털에 따로 입력해야 합니다.")
    return {"office": office, "student": student}
