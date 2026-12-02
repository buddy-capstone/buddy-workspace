"""Feature 3: students who cannot be paid because the portal has no account for them.

BUDDY groups them by department; the notices are drafted in drafts.py.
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
