"""The one place that talks to the language model (OpenAI chat completions with tool calls).

Nothing here knows about students. What may leave the building is decided by
the caller: the user's own sentence with numbers masked, earlier turns, and
tool results that hold counts and totals only.
"""
from __future__ import annotations

import httpx

from app.core.config import Settings


class ModelError(Exception):
    """The model could not be reached or answered with something unusable."""


def configured() -> bool:
    return bool(Settings().openai_api_key.strip())


def chat(messages: list[dict], tools: list[dict]) -> dict:
    """One round: returns the assistant message (text and/or tool calls)."""
    settings = Settings()
    try:
        response = httpx.post(
            f"{settings.openai_base_url.rstrip('/')}/chat/completions",
            headers={"Authorization": f"Bearer {settings.openai_api_key.strip()}"},
            json={"model": settings.openai_model, "messages": messages, "tools": tools, "tool_choice": "auto", "temperature": 0.2},
            timeout=40)
        response.raise_for_status()
        return response.json()["choices"][0]["message"]
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        # Never the response body or the key: only that it failed.
        raise ModelError(type(exc).__name__) from exc
