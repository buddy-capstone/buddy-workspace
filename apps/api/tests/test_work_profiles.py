import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.mark.parametrize("role", ["intake", "review"])
@pytest.mark.parametrize("mode", ["metadata_only", "read_organize"])
def test_preview_is_synthetic_and_reports_missing_documents(role, mode):
    with TestClient(app) as client:
        response = client.post("/work-profiles/preview", json={
            "role": role, "documents": ["application"], "ai_mode": mode,
        })
    assert response.status_code == 200
    result = response.json()
    assert result["data_mode"] == "synthetic"
    assert result["status"] == "draft"
    assert result["missing_documents"] == ["enrollment", "transcript"]
    assert len(result["blocked_actions"]) == 5
    assert "원본 수정" in result["blocked_actions"]
    assert "외부 전송" in result["blocked_actions"]
    assert ("합성자료 읽기" in result["allowed_actions"]) == (mode == "read_organize")


@pytest.mark.parametrize("changes", [
    {"documents": []},
    {"documents": ["application", "application"]},
    {"documents": ["student-record"]},
    {"role": "administrator"},
    {"ai_mode": "full_access"},
    {"student_name": "unexpected field"},
    {"data_mode": "real"},
])
def test_preview_rejects_unapproved_inputs(changes):
    payload = {"role": "intake", "documents": ["application"], "ai_mode": "metadata_only"}
    with TestClient(app) as client:
        response = client.post("/work-profiles/preview", json=payload | changes)
    assert response.status_code == 422


def test_complete_documents_have_no_missing_items():
    with TestClient(app) as client:
        response = client.post("/work-profiles/preview", json={
            "role": "review", "documents": ["application", "enrollment", "transcript"],
            "ai_mode": "read_organize",
        })
    assert response.status_code == 200
    assert response.json()["missing_documents"] == []
