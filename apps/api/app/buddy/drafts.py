"""Drafts BUDDY writes from the portal's data: notes, notices and requests.

Every draft is made by rules from what the link layer read at that moment, so
it follows the portal: when a student enters an account or an amount changes,
the next read gives a new draft. A draft carries a fingerprint of the facts it
was made from. A person may edit a draft and keep the edit; when the facts move
on, the kept edit is marked as made from older data and the person decides
whether to make it again.

Nothing here sends anything. A person copies the text into the portal's
documents or a message. Drafts name no grades, income or account numbers.

Rules, not a language model: the drafts hold names and student numbers, which
may not leave the building (CLAUDE.md §5). Integer arithmetic only.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
from datetime import UTC, datetime

from app.core.errors import ApiError

KINDS = {
    "roster-return": "부서 회신",
    "account-office": "학과 안내",
    "account-student": "학생 안내",
    "recheck-student": "회수 안내",
    "deadline-request": "결재 요청",
    "allocation-brief": "심의 안건",
}
EDIT_ROLES = {"SCHOLARSHIP_OFFICER", "NATIONAL_AID_OFFICER"}
MAX_BODY = 20_000
SIGN = "학생지원팀 장학 담당"


def fingerprint(facts: object) -> str:
    return hashlib.sha256(json.dumps(facts, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()[:16]


def day(value: str | None) -> str:
    return f"{int(value[5:7])}월 {int(value[8:10])}일" if value else ""


def made(kind: str, ref: str, *, title: str, to: str, body: str, facts: object, sources: list[str], checks: list[str] | None = None) -> dict:
    return {"kind": kind, "kind_label": KINDS[kind], "ref": ref, "title": title, "to": to, "body": body,
            "checks": checks or [], "sources": sources, "fingerprint": fingerprint(facts)}


# ------------------------------------------------------------------ feature 3: accounts
def account_office(group: dict, *, term_label: str, deadline: str | None) -> str:
    until = f"{day(deadline)}까지" if deadline else "이번 주 안에"
    listed = [f"  {index}. {student['student_no']} {student['name']} ({student['year_level']}학년)"
              + (" · 재단 계좌만 있음" if student["has_foundation_account"] else "")
              for index, student in enumerate(group["students"], 1)]
    lines = [f"{group['dept']} 사무실 귀중", "",
             f"{term_label} 장학금 지급을 위해 포털에 계좌가 없는 학생 {group['count']:,}명을 알려 드립니다.",
             f"{until} 포털 [학생서비스 > 개인정보관리 > 계좌 등록]에서 본인 명의 계좌를 입력하도록 안내해 주세요."]
    if group["payees"]:
        lines.append(f"이 중 {group['payees']:,}명은 장학금이 이미 정해져 있어 계좌가 없으면 지급이 늦어집니다.")
    if group["with_foundation"]:
        lines.append("한국장학재단 계좌는 포털로 넘어오지 않습니다. 따로 입력해야 합니다.")
    return "\n".join([*lines, "", *listed, "", SIGN])


def account_student(group: dict, *, term_label: str, deadline: str | None) -> str:
    until = f"{day(deadline)}까지" if deadline else "이번 주 안에"
    lines = [f"[머전대학교 학생지원팀] {term_label} 장학금 계좌 등록 안내", "",
             "포털에 본인 명의 계좌가 없어 장학금을 지급할 수 없습니다.",
             f"{until} 포털 [학생서비스 > 개인정보관리 > 계좌 등록]에서 입력해 주세요."]
    if group["with_foundation"]:
        lines.append("한국장학재단에 낸 계좌는 포털로 넘어오지 않습니다.")
    return "\n".join(lines)


def account_draft(kind: str, group: dict, *, term_label: str, deadline: str | None) -> dict:
    office = kind == "account-office"
    body = (account_office if office else account_student)(group, term_label=term_label, deadline=deadline)
    facts = [group["dept"], [student["student_no"] for student in group["students"]], group["payees"], group["with_foundation"], deadline, office]
    return made(kind, group["dept"], title=f"{group['dept']} 계좌 미입력 {group['count']}명",
                to=f"{group['dept']} 사무실" if office else f"{group['dept']} 학생 {group['count']}명", body=body, facts=facts,
                sources=["R3", "R6"], checks=[] if group["count"] else ["포털에 계좌가 없는 학생이 없습니다"])


# ------------------------------------------------------------------ feature 4: taking aid back
def recheck_draft(row: dict, *, term_label: str) -> dict:
    """The notice to a student whose tuition-type aid now passes tuition. Where the money comes back from is the officer's call
    when more than one internal scholarship could give it."""
    checks, source = [], ""
    if row["excess"] <= 0:
        checks.append("회수할 금액이 없습니다")
    elif len(row["recover_from"]) == 1:
        source = row["recover_from"][0]["name"]
    else:
        checks.append("회수할 장학금을 정해 [ ] 안에 적어 주세요" if row["recover_from"] else "교내 등록금성 장학금이 없습니다. 회수 방법을 정해 주세요")
        source = "[ ]"
    change = row["changed"]
    because = f"국가장학금이 {change['before']:,}원에서 {change['after']:,}원으로 바뀌어" if change else "장학금 금액이 바뀌어"
    lines = [f"[머전대학교 학생지원팀] {term_label} 장학금 회수 안내", "", f"{row['name']} 학생({row['student_no']})", "",
             f"{because} 등록금성 장학금 합계가 등록금보다 {row['excess']:,}원 많습니다.",
             "등록금성 장학금은 등록금을 넘어 받을 수 없어 넘은 금액을 돌려받습니다.", "", f"  회수 금액 {row['excess']:,}원"]
    if source:
        lines.append(f"  회수 장학금 {source}")
    lines += ["", "납부 계좌와 기한은 따로 안내합니다." + (" 학자금 대출이 있으면 대출 상환이 먼저입니다." if row["has_loan"] else ""), SIGN]
    facts = [row["student_no"], row["excess"], row["bound_total"], row["tuition"], change, [award["code"] for award in row["recover_from"]], row["has_loan"]]
    return made("recheck-student", row["student_no"], title=f"회수 {row['excess']:,}원 · {row['student_no']}", to=f"{row['name']} 학생",
                body="\n".join(lines), facts=facts, sources=["R1", "R2", "E2"], checks=checks)


# ------------------------------------------------------------------ feature 6: the three-week deadline
def deadline_draft(row: dict, *, today: str) -> dict:
    """A request to whoever holds the voucher up: the approver of the basis document, or the departments of students
    without an account. Only what the board knows: number, deadline, how many."""
    left = row["days_left"]
    when = f"{day(row['deadline'])}(D-{left})" if left is not None and left >= 0 else f"{day(row['deadline'])}({-left}일 지남)" if left is not None else "기한 미정"
    lines = ["결재 요청", "", f"{row['title']} ({row['id']})", f"  인원 {row['headcount']:,}명 · 금액 {row['total_amount']:,}원",
             f"  입금 {day(row['funds_received_on']) or '미정'} · 지급 기한 {when}", ""]
    checks = []
    if not row["blockers"]:
        checks.append("막힌 것이 없습니다. 포털에서 바로 진행하면 됩니다")
    asks = []
    for reason in row["blockers"]:
        if "결재 중" in reason:
            asks.append(f"  {reason.split('가 아직')[0]} 결재를 부탁드립니다.")
        elif "공문 없음" in reason:
            asks.append("  근거 공문이 없습니다. 지급 품의를 올려야 합니다.")
            checks.append("근거 공문을 먼저 올려 주세요")
        else:
            asks.append(f"  {reason} · 학생 안내 중입니다.")
    lines += asks or ["  진행할 수 있습니다."]
    lines += ["", "입금 후 3주 안에 지급해야 합니다.", SIGN]
    facts = [row["id"], row["stage"], row["blockers"], row["deadline"], row["headcount"], row["total_amount"], today]
    return made("deadline-request", row["id"], title=f"{row['title']} 결재 요청", to="결재권자", body="\n".join(lines), facts=facts,
                sources=["R6", "R8"], checks=checks)


# ------------------------------------------------------------------ kept edits
def unit_scope(user: sqlite3.Row) -> str:
    if not user["unit_id"]:
        raise ApiError(403, "WORKSPACE_NOT_ALLOWED", "교직원 계정만 초안을 저장할 수 있습니다.")
    return f"unit:{user['unit_id']}"


def kept(db: sqlite3.Connection, user: sqlite3.Row, kind: str, ref: str) -> dict | None:
    row = db.execute("SELECT value FROM buddy_meta WHERE scope = ? AND key = ?", (unit_scope(user), f"draft:{kind}:{ref}")).fetchone()
    return json.loads(row[0]) if row else None


def keep(db: sqlite3.Connection, user: sqlite3.Row, kind: str, ref: str, *, body: str, made_from: str) -> dict:
    if user["role"] not in EDIT_ROLES:
        raise ApiError(403, "DRAFT_READ_ONLY", "장학 담당자만 초안을 고칠 수 있습니다.")
    if len(body) > MAX_BODY:
        raise ApiError(413, "DRAFT_TOO_LARGE", "초안이 너무 깁니다.")
    value = {"body": body, "fingerprint": made_from, "saved_at": datetime.now(UTC).isoformat(timespec="seconds"), "saved_by": user["name"]}
    db.execute("INSERT INTO buddy_meta (scope, key, value) VALUES (?, ?, ?) ON CONFLICT (scope, key) DO UPDATE SET value = excluded.value",
               (unit_scope(user), f"draft:{kind}:{ref}", json.dumps(value, ensure_ascii=False)))
    db.commit()
    return value


def forget(db: sqlite3.Connection, user: sqlite3.Row, kind: str, ref: str) -> None:
    if user["role"] not in EDIT_ROLES:
        raise ApiError(403, "DRAFT_READ_ONLY", "장학 담당자만 초안을 고칠 수 있습니다.")
    db.execute("DELETE FROM buddy_meta WHERE scope = ? AND key = ?", (unit_scope(user), f"draft:{kind}:{ref}"))
    db.commit()


def with_kept(db: sqlite3.Connection, user: sqlite3.Row, draft: dict) -> dict:
    saved = kept(db, user, draft["kind"], draft["ref"])
    return {**draft, "saved": {**saved, "stale": saved["fingerprint"] != draft["fingerprint"]} if saved else None,
            "can_edit": user["role"] in EDIT_ROLES, "made_at": datetime.now(UTC).isoformat(timespec="seconds")}
