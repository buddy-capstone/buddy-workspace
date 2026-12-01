"""Feature 6: the three-week payment deadline.

Scholarship money has to be paid out within 21 days of the day it arrived.
BUDDY works out each voucher's deadline, where it stands (registered, voucher
being written, approval, payment, confirmed) and what is holding it up. It
moves nothing along: every step is taken in the portal by a person.

Pure functions over what the link layer read. Same input, same board.
"""
from __future__ import annotations

from datetime import date, timedelta

DAYS = 21
URGENT = 7
STAGES = ["등록", "결의 작성", "결재", "지급", "확정"]
STAGE_OF = {"DRAFT": 1, "SUBMITTED": 2, "APPROVED": 3, "PAID": 4, "CONFIRMED": 5}
STAGE_LABELS = {"DRAFT": "작성 중", "SUBMITTED": "결재 중", "APPROVED": "지급 대기", "PAID": "확정 대기", "CONFIRMED": "확정"}
PAY_LABELS = {"CASH": "개인계좌지급", "TUITION_WAIVER": "고지서감면", "LOAN_REPAY": "대출상환"}
HOLD = {"CASH": "계좌 미입력", "LOAN_REPAY": "가상계좌 미등록"}


def blockers(resolution: dict, documents: list[dict]) -> list[str]:
    """Why a voucher still being written cannot go up for approval."""
    if resolution["status"] != "DRAFT":
        return []
    found = []
    if not resolution["edoc_no"]:
        waiting = next((doc for doc in documents if doc["title"].startswith(resolution["title"]) and not doc["approved"]), None)
        found.append(f"지급 품의 {waiting['doc_no']}가 아직 결재 중" if waiting else "근거 공문 없음")
    elif resolution["edoc_status"] != "APPROVED":
        found.append(f"근거 공문 {resolution['edoc_no']}가 아직 결재 중")
    if resolution["no_account"]:
        found.append(f"계좌 미입력 {resolution['no_account']:,}명")
    if resolution["no_virtual_account"]:
        found.append(f"대출 상환 가상계좌 미등록 {resolution['no_virtual_account']:,}명")
    return found


def board(resolutions: list[dict], waiting: list[dict], documents: list[dict], *, today: str) -> dict:
    """``resolutions`` is R6, ``waiting`` the registered rows no voucher covers yet (R8), ``documents`` the unused proposals."""
    now = date.fromisoformat(today)
    rows = []
    for item in resolutions:
        deadline = date.fromisoformat(item["funds_received_on"]) + timedelta(days=DAYS) if item["funds_received_on"] else None
        done = item["status"] in ("PAID", "CONFIRMED")
        left = (deadline - now).days if deadline and not done else None
        rows.append({
            "id": item["id"], "title": item["title"], "scholarship": item["scholarship"], "headcount": item["headcount"],
            "total_amount": item["total_amount"], "funds_received_on": item["funds_received_on"],
            "deadline": deadline.isoformat() if deadline else None, "days_left": left, "done": done,
            "stage": STAGE_OF[item["status"]], "stage_label": STAGE_LABELS[item["status"]],
            "urgent": left is not None and left <= URGENT, "overdue": left is not None and left < 0,
            "blockers": blockers(item, documents),
        })
    # Soonest open deadline first, then open ones without a funds date, then what is already paid.
    rows.sort(key=lambda row: (row["done"], row["days_left"] is None, row["days_left"] if row["days_left"] is not None else 0, row["id"]))

    bundles: dict[tuple[str, str], dict] = {}
    for award in waiting:
        bundle = bundles.setdefault((award["scholarship_code"], award["pay_type"]), {
            "scholarship": award["scholarship"], "pay_label": PAY_LABELS[award["pay_type"]], "count": 0, "total_amount": 0,
            "not_ready": 0, "hold": HOLD.get(award["pay_type"], "")})
        bundle["count"] += 1
        bundle["total_amount"] += award["amount"]
        bundle["not_ready"] += 0 if award["ready"] else 1
    open_rows = [row for row in rows if not row["done"] and row["days_left"] is not None]
    return {"rows": rows, "waiting": [bundles[key] for key in sorted(bundles)],
            "urgent": sum(1 for row in rows if row["urgent"]), "nearest": open_rows[0] if open_rows else None, "stages": STAGES}
