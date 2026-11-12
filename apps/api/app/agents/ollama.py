"""Bounded HTTP transport. No cloud fallback or client-selected model/URL."""
import json

import httpx

from app.agents.core import AgentError


class OllamaProvider:
    def __init__(self, base_url: str, model: str):
        self.base_url = base_url.rstrip("/")
        self.model = model

    async def request(self, method: str, path: str, body=None, timeout=60):
        try:
            async with (
                httpx.AsyncClient(base_url=self.base_url, timeout=timeout, trust_env=False, follow_redirects=False) as client,
                client.stream(method, path, json=body) as response,
            ):
                if response.status_code != 200:
                    raise AgentError("OLLAMA_RESPONSE", "Ollama 응답을 확인하지 못했습니다. 설치된 모델 이름을 확인해 주세요.")
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > 262144:
                        raise AgentError("RESPONSE_TOO_LARGE", "모델 응답 크기를 초과했습니다.")
                result = json.loads(data)
                if not isinstance(result, dict):
                    raise TypeError("Expected object")
                return result
        except (httpx.HTTPError, ValueError, TypeError) as exc:
            raise AgentError("OLLAMA_UNAVAILABLE", "Ollama에 연결하지 못했습니다. 로컬 서버와 모델을 확인해 주세요.") from exc

    async def chat(self, messages, tools):
        result = await self.request("POST", "/api/chat", {"model": self.model, "messages": messages, "tools": tools, "stream": False, "think": False, "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 512}})
        message = result.get("message")
        if not isinstance(message, dict) or message.get("role") != "assistant":
            raise AgentError("INVALID_MODEL_RESPONSE", "Ollama 대화 응답 형식이 올바르지 않습니다.")
        return message

    async def status(self):
        result = await self.request("GET", "/api/tags", timeout=3)
        models = result.get("models", [])
        names = {item.get("name") for item in models if isinstance(item, dict)}
        installed = self.model in names or self.model + ":latest" in names
        if not installed:
            raise AgentError("MODEL_NOT_INSTALLED", "설정된 로컬 모델이 설치돼 있지 않습니다. Ollama 모델 목록을 확인해 주세요.")
        details = await self.request("POST", "/api/show", {"model": self.model}, timeout=3)
        if "tools" not in details.get("capabilities", []):
            raise AgentError("TOOLS_UNSUPPORTED", "설정한 모델이 도구 호출을 지원하지 않습니다.")
        return {"ready": True, "model": self.model, "mode": "local_synthetic"}
