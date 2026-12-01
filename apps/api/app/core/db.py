"""Connection to the generated demo database (SQLite). Synthetic data only."""
import os
import sqlite3
from collections.abc import Iterator
from pathlib import Path

from app.core.errors import ApiError
from app.demo.generate import default_path


def demo_db_path() -> Path:
    return Path(os.environ.get("BUDDY_DEMO_DB") or default_path())


def get_db() -> Iterator[sqlite3.Connection]:
    path = demo_db_path()
    if not path.exists():
        raise ApiError(503, "DEMO_DB_MISSING", "데모 DB가 없습니다. 저장소 맨 위에서 pnpm demo:build 를 먼저 실행해 주세요.")
    # FastAPI may run the dependency and the endpoint on different worker threads.
    db = sqlite3.connect(path, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        yield db
    finally:
        db.close()
