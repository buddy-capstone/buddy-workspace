from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, field_validator

router = APIRouter(prefix="/work-profiles", tags=["synthetic-preview"])
DocumentType = Literal["application", "enrollment", "transcript"]


class PreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["intake", "review"]
    documents: list[DocumentType] = Field(min_length=1, max_length=3)
    ai_mode: Literal["metadata_only", "read_organize"]

    @field_validator("documents")
    @classmethod
    def unique_documents(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("Document types must be unique")
        return value


class PreviewResponse(BaseModel):
    data_mode: Literal["synthetic"] = "synthetic"
    status: Literal["draft"] = "draft"
    organization_name: str
    role: Literal["intake", "review"]
    ai_mode: Literal["metadata_only", "read_organize"]
    documents: list[DocumentType]
    missing_documents: list[DocumentType]
    suggested_steps: list[str]
    allowed_actions: list[str]
    blocked_actions: list[str]
    notice: str


@router.post("/preview", response_model=PreviewResponse)
def preview_work_profile(request: PreviewRequest):
    # Fixed synthetic templates: no model calls, uploads, writes, or real rules.
    required: list[DocumentType] = ["application", "enrollment", "transcript"]
    steps = (
        ["신청서 종류 확인", "필수서류 누락 확인", "검토 담당자에게 초안 전달"]
        if request.role == "intake"
        else ["합성 서류 목록 확인", "가상 심사 체크리스트 작성", "사람의 최종 검토 요청"]
    )
    return PreviewResponse(
        organization_name="BUDDY 가상 대학 장학금 데모",
        role=request.role,
        ai_mode=request.ai_mode,
        documents=request.documents,
        missing_documents=[doc for doc in required if doc not in request.documents],
        suggested_steps=steps,
        allowed_actions=(
            ["서류 종류와 누락 목록 정리"]
            if request.ai_mode == "metadata_only"
            else ["합성자료 읽기", "서류 종류와 누락 목록 정리", "검토 초안 작성"]
        ),
        blocked_actions=["원본 수정", "자료 삭제", "외부 전송", "최종 승인", "장학금 지급"],
        notice="고정된 합성자료 템플릿 미리보기입니다. 실제 AI 실행·저장·승인이나 기관 규정 판정은 하지 않습니다.",
    )
