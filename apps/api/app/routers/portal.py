"""Mock portal API: screens to look things up, and the few things a person saves.

The caller is the account picked on the portal's sign-in page. There is no
password: this is a demo of a made-up university, not authentication. What the
account may open is still checked here, never in the browser.
"""
import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Path, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from app.core.db import get_db
from app.core.errors import ApiError
from app.portal import screens, writes

router = APIRouter(prefix="/api/v1/portal", tags=["mock-portal"])
Db = Annotated[sqlite3.Connection, Depends(get_db)]
FREQUENT = ["받은 문서함", "계좌 미입력자 조회", "학기별 지급 내역", "지출결의", "BUDDY 연계함", "장학금 수혜 내역", "계좌 등록"]


def current_user(db: Db, x_portal_user: Annotated[str, Header()] = "") -> sqlite3.Row:
    user = db.execute("SELECT * FROM portal_users WHERE id = ?", (x_portal_user,)).fetchone()
    if user is None:
        raise ApiError(401, "SIGN_IN_REQUIRED", "계정을 선택해 주세요.")
    return user


User = Annotated[sqlite3.Row, Depends(current_user)]


def granted_menu(db: sqlite3.Connection, user: sqlite3.Row, menu_id: str) -> sqlite3.Row:
    menu = db.execute(
        "SELECT m.id, m.label, p.label AS group_label FROM portal_menus m JOIN portal_menus p ON p.id = m.parent_id "
        "JOIN portal_role_menus r ON r.menu_id = m.id WHERE m.id = ? AND r.role = ?", (menu_id, user["role"])).fetchone()
    if menu is None:
        # Same answer for "no such menu" and "not yours", so menu ids cannot be probed.
        raise ApiError(403, "MENU_NOT_ALLOWED", "이 메뉴를 사용할 권한이 없습니다.")
    return menu


@router.get("/accounts")
def accounts(db: Db):
    """Accounts to pick from. ``staff`` marks the ones BUDDY accepts: everyone who works at the university, not students."""
    rows = db.execute("SELECT p.id, p.name, p.role, COALESCE(u.name, '') AS unit FROM portal_users p "
                      "LEFT JOIN portal_units u ON u.id = p.unit_id ORDER BY p.rowid")
    return {"accounts": [{**dict(row), "role_label": screens.ROLE_LABELS[row["role"]], "staff": row["role"] != "STUDENT"} for row in rows]}


@router.get("/me")
def me(db: Db, user: User):
    meta = dict(db.execute("SELECT key, value FROM demo_meta"))
    unit = db.execute("SELECT name FROM portal_units WHERE id = ?", (user["unit_id"],)).fetchone()
    granted = db.execute(
        "SELECT m.id, m.label, m.service, p.id AS group_id, p.label AS group_label FROM portal_menus m "
        "JOIN portal_menus p ON p.id = m.parent_id JOIN portal_role_menus r ON r.menu_id = m.id "
        "WHERE r.role = ? ORDER BY p.sort, m.sort", (user["role"],)).fetchall()
    groups: dict[str, dict] = {}
    for row in granted:
        group = groups.setdefault(row["group_id"], {"id": row["group_id"], "label": row["group_label"], "items": []})
        group["items"].append({"id": row["id"], "label": row["label"], "implemented": row["label"] in screens.SCREENS})
    by_label = {item["label"]: item for group in groups.values() for item in group["items"]}
    return {
        "user": {"id": user["id"], "name": user["name"], "role": user["role"], "role_label": screens.ROLE_LABELS[user["role"]],
                 "unit": unit["name"] if unit else "", "student_no": user["student_no"]},
        "service": "학생서비스" if user["role"] == "STUDENT" else "행정서비스",
        "university": meta["university"], "today": meta["demo_today"], "notice": meta["notice"],
        "menus": list(groups.values()),
        "frequent": [by_label[label] for label in FREQUENT if label in by_label and by_label[label]["implemented"]],
        "notices": [dict(row) for row in db.execute("SELECT id, title, posted_on, author FROM portal_notices ORDER BY id")],
    }


@router.get("/screens/{menu_id}")
def screen(menu_id: str, request: Request, db: Db, user: User,
           page: Annotated[int, Query(ge=1, le=100_000)] = 1,
           size: Annotated[int, Query(ge=1, le=screens.MAX_PAGE_SIZE)] = screens.PAGE_SIZE):
    menu = granted_menu(db, user, menu_id)
    build = screens.SCREENS.get(menu["label"])
    head = {"menu": {"id": menu["id"], "label": menu["label"], "group": menu["group_label"]}, "page": page, "page_size": size}
    if build is None:
        return {**head, "implemented": False, "filters": [], "columns": [], "rows": [], "total": 0, "summary": []}
    params = {key: value for key, value in request.query_params.items() if key not in ("page", "size")}
    return {**head, "implemented": True, **build(db, user, params, page, size)}


@router.get("/resolutions/{resolution_id}")
def resolution(resolution_id: str, db: Db, user: User):
    menu = db.execute("SELECT id FROM portal_menus WHERE label = '지출결의'").fetchone()
    granted_menu(db, user, menu["id"])
    found = screens.resolution_form(db, user, resolution_id)
    if found is None:
        raise ApiError(404, "RESOLUTION_NOT_FOUND", "지출결의를 찾을 수 없습니다.")
    return found


@router.get("/edocs/{doc_no}/rows")
def edoc_rows(doc_no: str, db: Db, user: User, everything: Annotated[bool, Query(alias="all")] = False):
    menu = db.execute("SELECT id FROM portal_menus WHERE label = '받은 문서함'").fetchone()
    granted_menu(db, user, menu["id"])
    found = screens.attachment(db, user, doc_no, everything)
    if found is None:
        raise ApiError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.")
    return found


# ------------------------------------------------------------------ what a person saves in the portal
class Values(BaseModel):
    model_config = ConfigDict(extra="forbid")
    values: dict[str, str] = Field(default_factory=dict, max_length=20)


class Reason(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(min_length=1, max_length=200)


class VoucherEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=60)
    summary: str = Field(min_length=1, max_length=120)
    note: str = Field(default="", max_length=300)
    edoc_no: str | None = Field(default=None, max_length=60)
    funds_received_on: str | None = Field(default=None, max_length=10)
    award_ids: list[int] = Field(min_length=1, max_length=5000)


InboxId = Annotated[int, Path(ge=1, le=10_000_000)]


def menu_by_label(db: sqlite3.Connection, user: sqlite3.Row, label: str) -> None:
    granted_menu(db, user, db.execute("SELECT id FROM portal_menus WHERE label = ?", (label,)).fetchone()["id"])


@router.post("/screens/{menu_id}/actions/{action}")
def screen_action(menu_id: str, action: str, body: Values, db: Db, user: User):
    """A button on a screen. The menu grant is checked first, then the action checks the role."""
    menu = granted_menu(db, user, menu_id)
    run = writes.ACTIONS.get((menu["label"], action))
    if run is None:
        raise ApiError(404, "ACTION_NOT_FOUND", "이 화면에 없는 작업입니다.")
    return run(db, user, body.values)


@router.get("/inbox/{item_id}")
def inbox_item(item_id: InboxId, db: Db, user: User):
    menu_by_label(db, user, "BUDDY 연계함")
    return writes.inbox_item(db, item_id)


@router.post("/inbox/{item_id}/import")
def inbox_import(item_id: InboxId, db: Db, user: User):
    menu_by_label(db, user, "BUDDY 연계함")
    return writes.import_item(db, user, item_id)


@router.post("/inbox/{item_id}/return")
def inbox_return(item_id: InboxId, body: Reason, db: Db, user: User):
    menu_by_label(db, user, "BUDDY 연계함")
    return writes.return_item(db, user, item_id, body.reason)


@router.post("/resolutions/{resolution_id}/save")
def resolution_save(resolution_id: str, body: VoucherEdit, db: Db, user: User):
    menu_by_label(db, user, "지출결의")
    return writes.save_resolution(db, user, resolution_id, body.model_dump())


@router.post("/resolutions/{resolution_id}/submit")
def resolution_submit(resolution_id: str, db: Db, user: User):
    menu_by_label(db, user, "지출결의")
    return writes.submit_resolution(db, user, resolution_id)


@router.post("/resolutions/{resolution_id}/cancel")
def resolution_cancel(resolution_id: str, db: Db, user: User):
    menu_by_label(db, user, "지출결의")
    return writes.cancel_resolution(db, user, resolution_id)
