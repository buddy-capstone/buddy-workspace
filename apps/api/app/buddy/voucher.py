"""Payment voucher drafts (지출결의서 초안).

BUDDY prepares the voucher the officer would otherwise type: it splits the
registered rows the way the office has to (one voucher per scholarship and
payment type), writes the summary line, adds up the amount, proposes the
approved document it should be based on, and sets aside rows that cannot be
paid yet with the reason. It decides nothing: the draft goes to the portal,
where a person checks it, edits it and sends it up for approval.

Pure functions over what the link layer read. Same input, same drafts.
"""
from __future__ import annotations

PAY_LABELS = {"CASH": "개인계좌지급", "TUITION_WAIVER": "고지서감면", "LOAN_REPAY": "대출상환"}
HOLD_REASONS = {"CASH": "포털에 계좌 미등록", "LOAN_REPAY": "대출 상환 가상계좌 미등록"}
BATCH = 200  # one voucher carries at most this many payees


def hold_reason(award: dict) -> str:
    """Why a row cannot be paid yet. Empty when it can."""
    return "" if award["ready"] else HOLD_REASONS.get(award["pay_type"], "지급 정보 확인 필요")


def suggest_basis(scholarship: str, pay_label: str, documents: list[dict]) -> dict | None:
    """An approved, unused document about this scholarship; one that names the payment type wins."""
    matches = [doc for doc in documents if doc["approved"] and doc["hint"] == scholarship]
    named = [doc for doc in matches if pay_label[:4] in doc["title"]]
    plain = [doc for doc in matches if not any(label[:4] in doc["title"] for label in PAY_LABELS.values())]
    chosen = named or plain or (matches if len(matches) == 1 else [])
    return chosen[0] if chosen else None


def draft(awards: list[dict], documents: list[dict], *, year: int, semester: int) -> list[dict]:
    """Voucher drafts for the chosen ledger rows, in a stable order."""
    groups: dict[tuple[str, str], list[dict]] = {}
    for award in sorted(awards, key=lambda item: (item["scholarship_code"], item["pay_type"], item["student_no"])):
        groups.setdefault((award["scholarship_code"], award["pay_type"]), []).append(award)
    drafts = []
    for (code, pay_type), rows in groups.items():
        scholarship, label = rows[0]["scholarship"], PAY_LABELS[pay_type]
        ready = [row for row in rows if row["ready"]]
        held = [{"student_no": row["student_no"], "name": row["name"], "amount": row["amount"], "reason": hold_reason(row)}
                for row in rows if not row["ready"]]
        basis = suggest_basis(scholarship, label, documents)
        for part, start in enumerate(range(0, max(len(ready), 1), BATCH)):
            batch = ready[start:start + BATCH]
            parts = (len(ready) + BATCH - 1) // BATCH
            suffix = f" {part + 1}차" if parts > 1 else ""
            checks = []
            if not batch:
                checks.append("지급할 수 있는 대상자가 없습니다")
            if basis is None:
                checks.append("근거 공문을 찾지 못했습니다. 포털에서 결재 완료된 공문을 골라 주세요")
            if held and part == 0:
                checks.append(f"{len(held)}명은 초안에서 뺐습니다 ({held[0]['reason']})")
            drafts.append({
                "key": f"{code}-{pay_type}-{part + 1}", "scholarship_code": code, "scholarship": scholarship,
                "pay_type": pay_type, "pay_label": label,
                "title": f"{scholarship} {label}{suffix}",
                "summary": f"{year}학년도 {semester}학기 {scholarship} 지급 ({label} {len(batch):,}명)",
                "account": "교내장학금" if rows[0]["origin"] == "INTERNAL" else "교외장학금",
                "headcount": len(batch), "total_amount": sum(row["amount"] for row in batch),
                "award_ids": [row["id"] for row in batch],
                "basis": {"doc_no": basis["doc_no"], "title": basis["title"]} if basis else None,
                "held": held if part == 0 else [], "checks": checks,
            })
    return drafts
