import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import app


def test_health():
    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("origin, status", [
    ("http://localhost:3000", 200),
    ("https://untrusted.example", 400),
])
def test_cors(origin, status):
    with TestClient(app) as client:
        response = client.options("/health", headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
        })
    assert response.status_code == status
    if status == 200:
        assert response.headers["access-control-allow-origin"] == origin
    else:
        assert "access-control-allow-origin" not in response.headers


def test_real_data_mode_is_rejected():
    with pytest.raises(ValidationError):
        Settings(data_mode="real")
