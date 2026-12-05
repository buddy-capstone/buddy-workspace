"""Which language model answers: OpenAI or Claude, whichever has a key.

Features call ``configured``, ``chat`` and ``name`` here and never a provider
directly. With no key at all every feature falls back to its rules and nothing
leaves the building.
"""
from __future__ import annotations

from app.ai import claude, openai
from app.ai.openai import ModelError
from app.core.config import Settings

__all__ = ["ModelError", "chat", "configured", "model", "provider"]


def provider() -> str | None:
    """"openai", "anthropic" or None. ``AI_PROVIDER`` picks one when both keys are set."""
    wanted = Settings().ai_provider
    if wanted in ("auto", "openai") and openai.configured():
        return "openai"
    if wanted in ("auto", "anthropic") and claude.configured():
        return "anthropic"
    return None


def configured() -> bool:
    return provider() is not None


def model() -> str | None:
    settings = Settings()
    return {"openai": settings.openai_model, "anthropic": settings.anthropic_model}.get(provider() or "")


def chat(messages: list[dict], tools: list[dict]) -> dict:
    """One round with whichever model is connected: the assistant message (text and/or tool calls)."""
    return (claude if provider() == "anthropic" else openai).chat(messages, tools)
