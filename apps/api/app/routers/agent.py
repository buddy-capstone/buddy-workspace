import asyncio
import secrets
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.agents.core import CASE_IDS, AgentError, TaskStore, bounded_run
from app.agents.ollama import OllamaProvider
from app.core.config import Settings

router = APIRouter(prefix="/agent", tags=["local-synthetic-agent"])
gate = asyncio.Lock()
CaseId = Literal["SCH-001", "SCH-002", "SCH-003", "SCH-004", "SCH-005"]


def configuration(x_buddy_agent_token: str = Header(default="")):
    settings = Settings()
    if not settings.ollama_agent_enabled or settings.app_env not in ("development", "test"):
        raise HTTPException(503, detail={"code": "AGENT_DISABLED", "message": "로컬 합성 에이전트가 비활성화돼 있습니다."})
    if len(settings.buddy_agent_token) < 32 or not secrets.compare_digest(x_buddy_agent_token, settings.buddy_agent_token):
        raise HTTPException(403, detail={"code": "AGENT_ACCESS_DENIED", "message": "서버 간 에이전트 연결 설정을 확인해 주세요."})
    return settings


def provider(settings):
    return OllamaProvider(settings.ollama_base_url, settings.ollama_model)


def store():
    return TaskStore(Path(__file__).resolve().parents[2] / ".agent-data" / "tasks.sqlite3")


def failure(exc):
    status = {"NOT_FOUND": 404, "STALE_PLAN": 409, "OUT_OF_SCOPE": 422, "TIMEOUT": 504}.get(exc.code, 502)
    return HTTPException(status, detail={"code": exc.code, "message": str(exc)})


Configured = Annotated[Settings, Depends(configuration)]


class HistoryMessage(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class RunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    message: str = Field(min_length=1, max_length=2000, pattern=r"\S")
    application_ids: list[CaseId] = Field(default_factory=lambda: list(CASE_IDS), min_length=1, max_length=5)
    allow_drafts: bool = False
    history: list[HistoryMessage] = Field(default_factory=list, max_length=6)


@router.get("/status")
async def status(settings: Configured):
    try:
        return await provider(settings).status()
    except AgentError as exc:
        raise failure(exc) from exc


@router.post("/runs")
async def run(request: RunRequest, settings: Configured):
    if gate.locked():
        raise HTTPException(429, detail={"code": "AGENT_BUSY", "message": "다른 검토가 진행 중입니다. 잠시 후 다시 요청해 주세요."})
    async with gate:
        try:
            return await bounded_run(provider(settings), store(), request.message, request.application_ids, request.allow_drafts, [item.model_dump() for item in request.history])
        except AgentError as exc:
            raise failure(exc) from exc


@router.get("/tasks")
def tasks(settings: Configured):
    return {"tasks": store().list()}


@router.post("/tasks/{task_id}/approve")
def approve(task_id: UUID, settings: Configured):
    try:
        return store().approve(str(task_id))
    except AgentError as exc:
        raise failure(exc) from exc
