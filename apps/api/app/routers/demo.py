"""The demo world put back to where a rehearsal starts.

One press rebuilds the whole demo database from the fixed seed: the mock university system's ledger, its inbox and
change feed, and every unit's BUDDY workspace (works, files, drafts, pasted notices, chosen plans). It is the same
thing ``pnpm demo:build`` does, done while the server runs. This is a control of the demonstration, not a feature
of the product: there is no such button in a real system, and choosing an account here is not authentication.
"""
import os
import sqlite3
import threading
import time
from datetime import UTC, datetime

from fastapi import APIRouter, Header

from app.core.db import demo_db_path
from app.core.errors import ApiError
from app.demo import generate

router = APIRouter(prefix="/api/v1/buddy/demo", tags=["demo"])
LOCK = threading.Lock()
STAMP = ("demo", "reset_at")


def staff(path, account: str | None) -> None:
    """Any staff account of the mock university may reset the demo; a student account may not."""
    db = sqlite3.connect(path)
    try:
        row = db.execute("SELECT role FROM portal_users WHERE id = ?", (account or "",)).fetchone()
    finally:
        db.close()
    if row is None or row[0] == "STUDENT":
        raise ApiError(403, "RESET_NOT_ALLOWED", "교직원 계정만 시연을 처음으로 되돌릴 수 있습니다.")


def stamp(path) -> str:
    """When the demo was last put back with the button. Empty for a database made on the command line."""
    if not path.exists():
        return ""
    db = sqlite3.connect(path)
    try:
        row = db.execute("SELECT value FROM buddy_meta WHERE scope = ? AND key = ?", STAMP).fetchone()
    finally:
        db.close()
    return row[0] if row else ""


@router.get("/state")
def state():
    """Lets a browser notice that the demo was reset, so it can drop the conversations it kept."""
    return {"reset_at": stamp(demo_db_path())}


@router.post("/reset")
def reset(x_portal_user: str | None = Header(default=None)):
    path = demo_db_path()
    if not path.exists():
        raise ApiError(503, "DEMO_DB_MISSING", "데모 DB가 없습니다. 저장소 맨 위에서 pnpm demo:build 를 먼저 실행해 주세요.")
    staff(path, x_portal_user)
    if not LOCK.acquire(blocking=False):
        raise ApiError(409, "RESET_RUNNING", "이미 되돌리는 중입니다.")
    try:
        fresh = path.with_name(path.name + ".new")
        generate.build(fresh)
        at = datetime.now(UTC).isoformat(timespec="seconds")
        db = sqlite3.connect(fresh)
        try:
            db.execute("INSERT OR REPLACE INTO buddy_meta (scope, key, value) VALUES (?, ?, ?)", (*STAMP, at))
            db.commit()
        finally:
            db.close()
        # No connection of this request is open on the old file. Another request may hold it for a moment (Windows
        # refuses to replace an open file), so the swap is tried a few times.
        for attempt in range(20):
            try:
                os.replace(fresh, path)
                break
            except PermissionError:
                if attempt == 19:
                    raise ApiError(503, "RESET_BUSY", "다른 요청이 자료를 쓰고 있습니다. 잠시 뒤 다시 눌러 주세요.") from None
                time.sleep(0.2)
    finally:
        LOCK.release()
    return {"reset_at": at, "message": "시연을 처음 상태로 되돌렸습니다."}
