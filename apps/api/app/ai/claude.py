"""Claude (Anthropic Messages API) behind the same door as ``app.ai.openai``.

The callers build chat-completions style messages and tools; this module turns
them into a Messages request and the answer back, so the features do not care
which model answers. Like its sibling it knows nothing about students: what may
leave the building is decided by the caller.
"""
from __future__ import annotations

import json

import anthropic

from app.ai.openai import ModelError
from app.core.config import Settings

FALLBACK_BETA = "server-side-fallback-2026-07-01"


def configured() -> bool:
    return bool(Settings().anthropic_api_key.strip())


def to_request(messages: list[dict], tools: list[dict]) -> tuple[str, list[dict], list[dict]]:
    """Chat-completions messages and tools as the Messages API takes them: system text, turns, tool definitions."""
    system, turns = [], []
    for message in messages:
        role = message["role"]
        if role == "system":
            system.append(message["content"] or "")
        elif role == "tool":
            block = {"type": "tool_result", "tool_use_id": message.get("tool_call_id", ""), "content": message.get("content") or ""}
            # Results of one assistant turn travel together in a single user turn.
            if turns and turns[-1]["role"] == "user" and isinstance(turns[-1]["content"], list):
                turns[-1]["content"].append(block)
            else:
                turns.append({"role": "user", "content": [block]})
        elif role == "assistant" and message.get("_claude"):
            turns.append({"role": "assistant", "content": message["_claude"]})   # the blocks exactly as they came
        elif role == "assistant":
            blocks = [{"type": "text", "text": message["content"]}] if message.get("content") else []
            for call in message.get("tool_calls") or []:
                blocks.append({"type": "tool_use", "id": call["id"], "name": call["function"]["name"],
                               "input": json.loads(call["function"].get("arguments") or "{}")})
            turns.append({"role": "assistant", "content": blocks or [{"type": "text", "text": ""}]})
        else:
            turns.append({"role": "user", "content": message["content"] or ""})
    defined = [{"name": tool["function"]["name"], "description": tool["function"].get("description", ""),
                "input_schema": tool["function"].get("parameters") or {"type": "object", "properties": {}}} for tool in tools]
    return "\n\n".join(part for part in system if part), turns, defined


def from_response(response) -> dict:
    """The answer as a chat-completions assistant message. ``_claude`` keeps the blocks to send back unchanged."""
    text = "".join(block.text for block in response.content if block.type == "text")
    calls = [{"id": block.id, "type": "function", "function": {"name": block.name, "arguments": json.dumps(block.input, ensure_ascii=False)}}
             for block in response.content if block.type == "tool_use"]
    return {"role": "assistant", "content": text or None, "tool_calls": calls,
            "_claude": [block.to_dict() for block in response.content]}


def chat(messages: list[dict], tools: list[dict]) -> dict:
    """One round: returns the assistant message (text and/or tool calls)."""
    settings = Settings()
    system, turns, defined = to_request(messages, tools)
    client = anthropic.Anthropic(api_key=settings.anthropic_api_key.strip(), timeout=60.0, max_retries=1)
    parts = [message["content"] for message in messages if message["role"] == "system" and message["content"]]
    if len(parts) > 1:
        # The first part is the guide that never changes: marked so the provider can reuse it between turns.
        system = [{"type": "text", "text": parts[0], "cache_control": {"type": "ephemeral"}}, {"type": "text", "text": "\n\n".join(parts[1:])}]
    request = {"model": settings.anthropic_model, "max_tokens": 4000, "system": system, "messages": turns,
               "output_config": {"effort": "medium"}, **({"tools": defined} if defined else {})}
    try:
        try:
            # If the model declines, the same request is answered by a fallback model inside this call.
            response = client.beta.messages.create(**request, betas=[FALLBACK_BETA], fallbacks="default")
        except anthropic.BadRequestError:
            response = client.messages.create(**request)   # a model or account without server-side fallbacks
    except anthropic.APIConnectionError as exc:
        raise ModelError(type(exc).__name__) from exc
    except anthropic.APIStatusError as exc:
        # Never the response body or the key: only that it failed, and how.
        raise ModelError(f"{type(exc).__name__} {exc.status_code}") from exc
    if response.stop_reason == "refusal":
        raise ModelError("refusal")
    return from_response(response)
