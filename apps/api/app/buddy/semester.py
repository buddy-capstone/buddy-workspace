"""Feature 5: the settings the office types in again at the start of every term.

Three drafts: the department-name mapping, new scholarship names to register,
and the career-lecture completion list in the portal's entry layout. BUDDY only
prepares the rows. Attributes that need a decision (internal or external,
statistics category, whether it counts against tuition) are left empty for the
officer, and nothing is saved until a person saves it in the portal.

Pure functions over what the link layer read. Same input, same drafts.
"""
from __future__ import annotations


def mapping_draft(settings: dict) -> list[dict]:
    """One line per old department and year level that still has students: "old department, year -> new department"."""
    previous = {(row["dept_id"], row["year_level"]) for row in settings["mappings"]["previous"]}
    saved = {(row["dept_id"], row["year_level"]) for row in settings["mappings"]["current"]}
    reorgs = {row["old_dept_id"]: row for row in settings["reorgs"]}
    rows = []
    for item in settings["remaining"]:
        reorg = reorgs.get(item["dept_id"])
        if reorg is None:
            continue
        # A line that was (department, year - 1) last term is the same students one year on.
        carried = (item["dept_id"], item["year_level"] - 1) in previous
        rows.append({"dept_id": item["dept_id"], "old_dept": reorg["old_dept"], "year_level": item["year_level"],
                     "mapped_dept_id": reorg["new_dept_id"], "new_dept": reorg["new_dept"], "students": item["students"],
                     "is_new": not carried, "basis": "지난 학기 줄에서 한 학년 올림" if carried else "이번 학기에 새로 필요한 줄",
                     "saved": (item["dept_id"], item["year_level"]) in saved})
    return rows


def squash(name: str) -> str:
    return "".join(char for char in name if char.isalnum()).lower()


def new_codes(documents: list[dict], codes: list[dict]) -> list[dict]:
    """Scholarships announced in a received document whose name is not among the codes yet."""
    known = {squash(code["name"]) for code in codes}
    rows, seen = [], set()
    for doc in sorted(documents, key=lambda item: (item["dated_on"], item["doc_no"])):
        name = " ".join((doc["scholarship_hint"] or "").split())
        if doc["kind"] != "NEW_SCHOLARSHIP" or not name or squash(name) in known or squash(name) in seen:
            continue
        seen.add(squash(name))
        # Origin, statistics category and the tuition rule are the officer's call, so they are not guessed here.
        rows.append({"name": name, "doc_no": doc["doc_no"], "sender": doc["sender"], "unit_id": doc["sender_unit_id"], "dated_on": doc["dated_on"]})
    return rows


DONE = {"이수": 1, "미이수": 0}


def completions(rows: list[dict], students: dict[str, dict], exempt_depts: set[str]) -> dict:
    """The completion list a unit sent, row by row, as the portal's entry screen takes it."""
    converted, unknown, unclear, excluded, seen = [], [], [], 0, set()
    for row in rows:
        student = students.get(row["student_no"])
        if student is None:
            unknown.append({"line_no": row["line_no"], "student_no": row["student_no"], "name": row["name"]})
        elif student["dept"] in exempt_depts:
            excluded += 1
        elif row["note"].strip() not in DONE or row["student_no"] in seen:
            unclear.append({"line_no": row["line_no"], "student_no": row["student_no"],
                            "reason": "같은 학번이 두 번" if row["student_no"] in seen else "이수 여부가 적혀 있지 않음"})
        else:
            seen.add(row["student_no"])
            converted.append({"student_no": row["student_no"], "completed": DONE[row["note"].strip()]})
    return {"rows": converted, "done": sum(row["completed"] for row in converted), "unknown": unknown, "unclear": unclear, "excluded": excluded}
