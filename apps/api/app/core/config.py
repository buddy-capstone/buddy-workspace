from pathlib import Path
from typing import Literal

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
    # The assistant's language model. With no key the assistant answers from local rules and calls nothing outside.
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    openai_base_url: str = "https://api.openai.com/v1"
    # Claude works the same way. With both keys set, AI_PROVIDER picks one ("auto" takes OpenAI first).
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-opus-5-5"
    ai_provider: Literal["auto", "openai", "anthropic"] = "auto"
