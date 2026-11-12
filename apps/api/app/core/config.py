from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "test", "preview"] = "development"
    data_mode: Literal["synthetic"] = "synthetic"
    api_cors_origins: list[str] = ["http://localhost:3000"]
    ollama_agent_enabled: bool = False
    buddy_agent_token: str = ""
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen3:8b"

    @field_validator("ollama_base_url")
    @classmethod
    def local_ollama_only(cls, value: str) -> str:
        url = urlsplit(value)
        if url.scheme != "http" or url.hostname not in ("localhost", "127.0.0.1", "::1") or url.username or url.password or url.path not in ("", "/") or url.query or url.fragment:
            raise ValueError("Ollama must use a loopback HTTP URL")
        return value.rstrip("/")

    @field_validator("ollama_model")
    @classmethod
    def local_model_only(cls, value: str) -> str:
        if not value.strip() or len(value) > 100 or "/" in value or "cloud" in value.lower() or any(char.isspace() for char in value):
            raise ValueError("Use an installed local model name")
        return value
