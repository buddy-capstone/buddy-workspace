"""Feature 4: a national-aid amount changed after other scholarships were paid.

Tuition-type aid may not add up to more than tuition. When the foundation
raises a student's national aid, the sum can pass that line and the office has
to take the difference back. BUDDY finds those students and shows the sum; the
negative voucher and the corrected amounts are entered in the portal by a person.

Pure functions over what the link layer read. Integer arithmetic only.
"""
from __future__ import annotations

PAY_LABELS = {"CASH": "개인계좌지급", "TUITION_WAIVER": "고지서감면", "LOAN_REPAY": "대출상환"}


def parse_change(detail: str) -> tuple[str, int, int] | None:
    """An E2 event's detail, "E101 2200000 -> 3000000", as (code, before, after)."""
    parts = detail.split()
    if len(parts) == 4 and parts[2] == "->" and parts[1].isdigit() and parts[3].isdigit():
        return parts[0], int(parts[1]), int(parts[3])
    return None


def recheck(events: list[dict], details: list[dict], loans: set[str], names: dict[str, dict]) -> dict:
    """``events`` are the E2 changes (oldest first), ``details`` the students' tuition and ledger rows now."""
    last: dict[str, dict] = {}
    for event in events:
        last[event["ref"]] = event  # the latest change per student is the one to explain
    rows = []
    for detail in sorted(details, key=lambda item: item["student_no"]):
        event = last.get(detail["student_no"])
        if event is None:
            continue
        bound = [award for award in detail["awards"] if award["tuition_bound"]]
        total = sum(award["amount"] for award in bound)
        excess = max(0, total - detail["tuition"])
        internal = [award for award in bound if award["origin"] == "INTERNAL"]
        change = parse_change(event["detail"])
        formula = " + ".join(f"{award['amount']:,}" for award in bound) + f" − {detail['tuition']:,} = {total - detail['tuition']:,}"
        if excess == 0:
            proposal = ""
        elif len(internal) == 1:
            proposal = f"{internal[0]['name']}에서 {min(excess, internal[0]['amount']):,}원 회수"
        elif internal:
            proposal = "교내 장학금이 여러 개입니다. 어느 것에서 회수할지 담당자가 정합니다"
        else:
            proposal = "교내 등록금성 장학금이 없습니다. 담당자 확인이 필요합니다"
        person = names.get(detail["student_no"], {})
        rows.append({
            "student_no": detail["student_no"], "name": person.get("name", ""), "dept": person.get("dept", ""),
            "tuition": detail["tuition"], "bound_total": total, "excess": excess, "formula": formula,
            "changed": {"code": change[0], "before": change[1], "after": change[2]} if change else None,
            "changed_at": event["occurred_at"],
            "awards": [{"code": award["code"], "name": award["name"], "amount": award["amount"], "origin": award["origin"],
                        "pay_label": PAY_LABELS[award["pay_type"]]} for award in bound],
            "recover_from": [{"code": award["code"], "name": award["name"], "amount": award["amount"],
                              "pay_label": PAY_LABELS[award["pay_type"]]} for award in internal] if excess else [],
            "proposal": proposal, "has_loan": detail["student_no"] in loans,
            # Never a student's name or the reason: this goes on a work card and in notifications.
            "card_title": f"회수 {excess:,}원 · {detail['student_no']}" if excess else "",
        })
    open_rows = [row for row in rows if row["excess"] > 0]
    return {"rows": sorted(open_rows, key=lambda row: (-row["excess"], row["student_no"])),
            "resolved": [row["student_no"] for row in rows if row["excess"] == 0],
            "total_excess": sum(row["excess"] for row in open_rows)}
