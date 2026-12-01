"""BUDDY's own records: work cards, tasks, calendar entries, folders, files and history.

They used to live in one browser. Here they are kept per unit, so everyone in
the unit sees the same workspace from any browser. A record is stored as the
JSON the web app works with; the server only scopes it to the caller's unit and
remembers who changed it. Preferences are kept per account.

This is BUDDY's storage, not the university's ledger: nothing here is read by
the mock university system.
"""
from __future__ import annotations

import json
import sqlite3
from datetime import UTC, datetime

from app.core.errors import ApiError

COLLECTIONS = ("works", "tasks", "events", "folders", "documents", "plans", "audit")
MAX_RECORD = 8_000_000   # one record as JSON; a small uploaded file travels inside its record
MAX_RECORDS = 5_000      # per unit and collection
ID_CHARS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.:")


def unit_of(user: sqlite3.Row) -> str:
    """The workspace belongs to people who work at the university; a student account has none."""
    if user["role"] == "STUDENT" or not user["unit_id"]:
        raise ApiError(403, "WORKSPACE_NOT_ALLOWED", "교직원 계정만 업무 공간을 쓸 수 있습니다.")
    return user["unit_id"]


def load(db: sqlite3.Connection, user: sqlite3.Row) -> dict:
    unit = unit_of(user)
    records: dict[str, list] = {name: [] for name in COLLECTIONS}
    for row in db.execute("SELECT collection, body FROM buddy_records WHERE unit_id = ? ORDER BY collection, id", (unit,)):
        records[row["collection"]].append(json.loads(row["body"]))
    meta = dict(db.execute("SELECT scope || '/' || key, value FROM buddy_meta WHERE scope IN (?, ?)", (f"unit:{unit}", f"user:{user['id']}")))
    settings = meta.get(f"user:{user['id']}/settings")
    return {"seeded": f"unit:{unit}/seeded" in meta, "records": records, "settings": json.loads(settings) if settings else None}


def save(db: sqlite3.Connection, user: sqlite3.Row, changes: dict[str, list[dict]], *, settings: dict | None = None,
         seeded: bool = False) -> dict:
    """Puts the given records in place, all or none. A record replaces the one with the same id."""
    unit, at, rows = unit_of(user), datetime.now(UTC).isoformat(timespec="seconds"), []
    for name, records in changes.items():
        if name not in COLLECTIONS:
            raise ApiError(422, "UNKNOWN_COLLECTION", "저장할 수 없는 종류입니다.")
        for record in records:
            record_id = record.get("id")
            if not isinstance(record_id, str) or not 1 <= len(record_id) <= 120 or not set(record_id) <= ID_CHARS:
                raise ApiError(422, "INVALID_RECORD_ID", "저장할 항목의 식별자가 올바르지 않습니다.")
            body = json.dumps(record, ensure_ascii=False, separators=(",", ":"))
            if len(body) > MAX_RECORD:
                raise ApiError(413, "RECORD_TOO_LARGE", "한 항목이 너무 큽니다. 파일은 5MB 이하만 올릴 수 있습니다.")
            rows.append((unit, name, record_id, body, user["id"], at))
    # A seed arrives once per unit: if a colleague's browser already put it in, this one is dropped.
    if seeded and db.execute("SELECT 1 FROM buddy_meta WHERE scope = ? AND key = 'seeded'", (f"unit:{unit}",)).fetchone():
        return {"saved": 0, "seeded": True}
    db.executemany("INSERT INTO buddy_records (unit_id, collection, id, body, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?) "
                   "ON CONFLICT (unit_id, collection, id) DO UPDATE SET body = excluded.body, updated_by = excluded.updated_by, "
                   "updated_at = excluded.updated_at", rows)
    for name in changes:
        if db.execute("SELECT COUNT(*) FROM buddy_records WHERE unit_id = ? AND collection = ?", (unit, name)).fetchone()[0] > MAX_RECORDS:
            db.rollback()
            raise ApiError(409, "WORKSPACE_FULL", "시연용 업무 공간에 담을 수 있는 양을 넘었습니다.")
    if settings is not None:
        db.execute("INSERT OR REPLACE INTO buddy_meta (scope, key, value) VALUES (?, 'settings', ?)",
                   (f"user:{user['id']}", json.dumps(settings, ensure_ascii=False)))
    if seeded:
        db.execute("INSERT OR REPLACE INTO buddy_meta (scope, key, value) VALUES (?, 'seeded', ?)", (f"unit:{unit}", at))
    db.commit()
    return {"saved": len(rows), "seeded": seeded}


def reset(db: sqlite3.Connection, user: sqlite3.Row) -> dict:
    """Empties the unit's workspace so the starter records are put in again. The university's data is untouched."""
    unit = unit_of(user)
    count = db.execute("DELETE FROM buddy_records WHERE unit_id = ?", (unit,)).rowcount
    db.execute("DELETE FROM buddy_meta WHERE scope = ?", (f"unit:{unit}",))
    db.commit()
    return {"deleted": count}
