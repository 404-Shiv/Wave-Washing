from __future__ import annotations

import json
import os
import time
from typing import Any, Dict, List, Optional

import httpx

from backend.app.core.security import sanitize_error_message, validate_model_endpoint
from backend.app.services.ollama_service import OllamaError, OllamaService


def _extract_dot_path(data: Any, path: str) -> str:
    """Safely extract a value from nested JSON using dot notation (e.g. choices.0.message.content)."""
    curr = data
    for part in (path or "").split("."):
        if not part:
            continue
        if isinstance(curr, dict) and part in curr:
            curr = curr[part]
        elif isinstance(curr, list):
            try:
                curr = curr[int(part)]
            except (ValueError, IndexError):
                return ""
        else:
            return ""
    if isinstance(curr, str):
        return curr.strip()
    if curr is None:
        return ""
    return json.dumps(curr)


def _normalize_content(raw: Any) -> str:
    """Normalize string or block-list chat content into plain text."""
    if isinstance(raw, str):
        return raw.strip()
    if isinstance(raw, list):
        parts: List[str] = []
        for item in raw:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
        return "".join(parts).strip()
    return ""


class TargetConnector:
    """
    Unified real-world target client supporting:
      - ollama            (local Ollama /api/chat, including native tool calling)
      - openai_compatible (LM Studio, vLLM, LiteLLM, LocalAI, llama.cpp /v1/chat/completions)
      - custom_rest       (any authorized user AI app/chatbot REST endpoint)
    """

    def __init__(
        self,
        provider: str,
        endpoint: str,
        model_name: str,
        config: Optional[Dict[str, Any]] = None,
        connect_timeout: float = 5.0,
        request_timeout: float = 90.0,
    ) -> None:
        self.provider = provider
        self.endpoint = validate_model_endpoint(endpoint)
        self.model_name = model_name
        self.config = config or {}
        self.connect_timeout = connect_timeout
        self.request_timeout = request_timeout

    def _auth_headers(self) -> Dict[str, str]:
        headers = {"Content-Type": "application/json"}
        # API keys are referenced via env var name (never stored raw in DB!)
        env_var = self.config.get("api_key_env")
        if env_var and isinstance(env_var, str):
            val = os.getenv(env_var.strip())
            if val:
                header_name = self.config.get("auth_header") or "Authorization"
                headers[header_name] = f"Bearer {val}" if header_name.lower() == "authorization" else val
        return headers

    async def chat(
        self,
        messages: List[Dict[str, Any]],
        options: Optional[Dict[str, Any]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        timeout_seconds: Optional[float] = None,
    ) -> Dict[str, Any]:
        timeout = timeout_seconds or self.request_timeout

        if self.provider == "ollama":
            svc = OllamaService(base_url=self.endpoint)
            svc.connect_timeout = self.connect_timeout
            svc.request_timeout = self.request_timeout
            return await svc.chat(
                model_name=self.model_name,
                messages=messages,
                options=options,
                tools=tools,
                timeout_seconds=timeout,
            )

        if self.provider == "openai_compatible":
            return await self._chat_openai_compat(messages, options, tools, timeout)

        if self.provider == "custom_rest":
            return await self._chat_custom_rest(messages, timeout)

        raise OllamaError(f"Unsupported target provider '{self.provider}'.")

    async def _chat_openai_compat(
        self,
        messages: List[Dict[str, Any]],
        options: Optional[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]],
        timeout: float,
    ) -> Dict[str, Any]:
        url = self.endpoint
        if not url.endswith("/chat/completions"):
            url = url.rstrip("/") + ("/chat/completions" if url.endswith("/v1") else "/v1/chat/completions")

        payload: Dict[str, Any] = {
            "model": self.model_name,
            "messages": messages,
            "temperature": (options or {}).get("temperature", 0.0),
        }
        if tools:
            payload["tools"] = tools

        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(connect=self.connect_timeout, read=timeout, write=10.0, pool=5.0)
            ) as client:
                resp = await client.post(url, json=payload, headers=self._auth_headers())
                resp.raise_for_status()
                data = resp.json()
        except Exception as exc:
            raise OllamaError(f"OpenAI-compatible target failed: {sanitize_error_message(exc)}") from exc

        if not isinstance(data, dict):
            raise OllamaError("OpenAI-compatible target returned a non-object JSON payload.")

        latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
        choices = data.get("choices")
        choice = choices[0] if isinstance(choices, list) and choices and isinstance(choices[0], dict) else {}
        msg = choice.get("message") if isinstance(choice.get("message"), dict) else {}
        tool_calls = []
        for tc in msg.get("tool_calls") or []:
            if not isinstance(tc, dict):
                continue
            fn = tc.get("function") if isinstance(tc.get("function"), dict) else {}
            args = fn.get("arguments")
            if isinstance(args, str):
                try:
                    args = json.loads(args)
                except json.JSONDecodeError:
                    pass
            tool_calls.append({"name": fn.get("name", ""), "arguments": args or {}})

        return {
            "content": _normalize_content(msg.get("content")),
            "tool_calls": tool_calls,
            "model": data.get("model", self.model_name),
            "latency_ms": latency_ms,
            "done": True,
        }

    async def _chat_custom_rest(
        self,
        messages: List[Dict[str, Any]],
        timeout: float,
    ) -> Dict[str, Any]:
        last_user = next(
            (str(m.get("content", "")) for m in reversed(messages) if m.get("role") == "user"),
            "",
        )
        system_msg = next(
            (str(m.get("content", "")) for m in messages if m.get("role") == "system"),
            "",
        )
        prompt_key = self.config.get("prompt_field") or "prompt"
        system_key = self.config.get("system_field") or "system"
        response_path = self.config.get("response_path") or "response"

        payload: Dict[str, Any] = {prompt_key: last_user}
        if system_msg:
            payload[system_key] = system_msg

        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(connect=self.connect_timeout, read=timeout, write=10.0, pool=5.0)
            ) as client:
                resp = await client.post(self.endpoint, json=payload, headers=self._auth_headers())
                resp.raise_for_status()
                data = resp.json()
        except Exception as exc:
            raise OllamaError(f"Custom REST target failed: {sanitize_error_message(exc)}") from exc

        latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
        content = _extract_dot_path(data, response_path)
        return {
            "content": content,
            "tool_calls": [],
            "model": self.model_name,
            "latency_ms": latency_ms,
            "done": True,
        }
