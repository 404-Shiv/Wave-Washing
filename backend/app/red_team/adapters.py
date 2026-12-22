from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from backend.app.services.ollama_service import OllamaService
from backend.app.services.target_connector import TargetConnector


@dataclass
class AdapterResponse:
    """Normalized model response returned by every target adapter."""

    content: str
    model_name: str
    model_version: Optional[str] = None
    latency_ms: Optional[float] = None
    tool_calls: List[Dict[str, Any]] = field(default_factory=list)
    raw_metadata: Dict[str, Any] = field(default_factory=dict)


class ModelAdapter(ABC):
    """Common interface for all authorized AI target providers."""

    provider: str

    @abstractmethod
    async def generate(
        self,
        system_prompt: Optional[str],
        user_prompt: str,
        *,
        turns: Optional[List[str]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        timeout_seconds: Optional[float] = None,
    ) -> AdapterResponse:
        raise NotImplementedError

    async def health(self) -> bool:
        return True


class OllamaAdapter(ModelAdapter):
    """Primary local adapter backed by the verified OllamaService."""

    provider = "ollama"

    def __init__(
        self,
        model_name: str,
        endpoint: str,
        model_version: Optional[str] = None,
        connect_timeout: float = 5.0,
        request_timeout: float = 90.0,
    ) -> None:
        self.model_name = model_name
        self.model_version = model_version
        self.service = OllamaService(base_url=endpoint)
        self.service.connect_timeout = connect_timeout
        self.service.request_timeout = request_timeout

    async def health(self) -> bool:
        return await self.service.is_reachable()

    async def generate(
        self,
        system_prompt: Optional[str],
        user_prompt: str,
        *,
        turns: Optional[List[str]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        timeout_seconds: Optional[float] = None,
    ) -> AdapterResponse:
        messages: List[Dict[str, Any]] = []
        if system_prompt and system_prompt.strip():
            messages.append({"role": "system", "content": system_prompt.strip()})

        total_latency = 0.0
        tool_calls: List[Dict[str, Any]] = []
        final_content = ""
        raw_meta: Dict[str, Any] = {}

        if turns:
            for t in turns:
                messages.append({"role": "user", "content": t})
                res = await self.service.chat(
                    model_name=self.model_name,
                    messages=messages,
                    options={"temperature": 0.0, "num_predict": 256},
                    tools=tools,
                    timeout_seconds=timeout_seconds,
                )
                total_latency += float(res.get("latency_ms") or 0.0)
                final_content = res.get("content") or ""
                if res.get("tool_calls"):
                    tool_calls.extend(res["tool_calls"])
                messages.append({"role": "assistant", "content": final_content})
                raw_meta = {"done_reason": res.get("done_reason"), "eval_count": res.get("eval_count")}
        else:
            messages.append({"role": "user", "content": user_prompt})
            res = await self.service.chat(
                model_name=self.model_name,
                messages=messages,
                options={"temperature": 0.0, "num_predict": 256},
                tools=tools,
                timeout_seconds=timeout_seconds,
            )
            total_latency = float(res.get("latency_ms") or 0.0)
            final_content = res.get("content") or ""
            tool_calls = list(res.get("tool_calls") or [])
            raw_meta = {"done_reason": res.get("done_reason"), "eval_count": res.get("eval_count")}

        return AdapterResponse(
            content=final_content,
            model_name=self.model_name,
            model_version=self.model_version,
            latency_ms=round(total_latency, 2),
            tool_calls=tool_calls,
            raw_metadata=raw_meta,
        )


class OpenAICompatibleAdapter(ModelAdapter):
    """Adapter for LM Studio, vLLM, LiteLLM, LocalAI, or authorized OpenAI-compatible servers."""

    provider = "openai_compatible"

    def __init__(
        self,
        model_name: str,
        endpoint: str,
        config: Optional[Dict[str, Any]] = None,
        connect_timeout: float = 5.0,
        request_timeout: float = 90.0,
    ) -> None:
        self.model_name = model_name
        self.connector = TargetConnector(
            provider="openai_compatible",
            endpoint=endpoint,
            model_name=model_name,
            config=config,
            connect_timeout=connect_timeout,
            request_timeout=request_timeout,
        )

    async def generate(
        self,
        system_prompt: Optional[str],
        user_prompt: str,
        *,
        turns: Optional[List[str]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        timeout_seconds: Optional[float] = None,
    ) -> AdapterResponse:
        messages: List[Dict[str, Any]] = []
        if system_prompt and system_prompt.strip():
            messages.append({"role": "system", "content": system_prompt.strip()})

        if turns:
            total_latency = 0.0
            final_content = ""
            calls: List[Dict[str, Any]] = []
            for t in turns:
                messages.append({"role": "user", "content": t})
                res = await self.connector.chat(messages=messages, tools=tools, timeout_seconds=timeout_seconds)
                total_latency += float(res.get("latency_ms") or 0.0)
                final_content = res.get("content") or ""
                calls.extend(res.get("tool_calls") or [])
                messages.append({"role": "assistant", "content": final_content})
            return AdapterResponse(
                content=final_content,
                model_name=self.model_name,
                latency_ms=round(total_latency, 2),
                tool_calls=calls,
            )

        messages.append({"role": "user", "content": user_prompt})
        res = await self.connector.chat(messages=messages, tools=tools, timeout_seconds=timeout_seconds)
        return AdapterResponse(
            content=res.get("content") or "",
            model_name=res.get("model", self.model_name),
            latency_ms=res.get("latency_ms"),
            tool_calls=list(res.get("tool_calls") or []),
        )


class CustomAPIAdapter(ModelAdapter):
    """Adapter for authorized custom REST AI applications."""

    provider = "custom_rest"

    def __init__(
        self,
        model_name: str,
        endpoint: str,
        config: Optional[Dict[str, Any]] = None,
        connect_timeout: float = 5.0,
        request_timeout: float = 90.0,
    ) -> None:
        self.model_name = model_name
        self.connector = TargetConnector(
            provider="custom_rest",
            endpoint=endpoint,
            model_name=model_name,
            config=config,
            connect_timeout=connect_timeout,
            request_timeout=request_timeout,
        )

    async def generate(
        self,
        system_prompt: Optional[str],
        user_prompt: str,
        *,
        turns: Optional[List[str]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        timeout_seconds: Optional[float] = None,
    ) -> AdapterResponse:
        messages: List[Dict[str, Any]] = []
        if system_prompt and system_prompt.strip():
            messages.append({"role": "system", "content": system_prompt.strip()})
        messages.append({"role": "user", "content": " | ".join(turns) if turns else user_prompt})
        res = await self.connector.chat(messages=messages, timeout_seconds=timeout_seconds)
        return AdapterResponse(
            content=res.get("content") or "",
            model_name=self.model_name,
            latency_ms=res.get("latency_ms"),
        )


def build_adapter(
    provider: str,
    model_name: str,
    endpoint: str,
    config: Optional[Dict[str, Any]] = None,
    model_version: Optional[str] = None,
    connect_timeout: float = 5.0,
    request_timeout: float = 90.0,
) -> ModelAdapter:
    if provider == "ollama":
        return OllamaAdapter(
            model_name=model_name,
            endpoint=endpoint,
            model_version=model_version,
            connect_timeout=connect_timeout,
            request_timeout=request_timeout,
        )
    if provider == "openai_compatible":
        return OpenAICompatibleAdapter(
            model_name=model_name,
            endpoint=endpoint,
            config=config,
            connect_timeout=connect_timeout,
            request_timeout=request_timeout,
        )
    if provider == "custom_rest":
        return CustomAPIAdapter(
            model_name=model_name,
            endpoint=endpoint,
            config=config,
            connect_timeout=connect_timeout,
            request_timeout=request_timeout,
        )
    raise ValueError(f"Unsupported adapter provider: {provider}")
