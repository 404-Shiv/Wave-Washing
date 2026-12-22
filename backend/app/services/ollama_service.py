from __future__ import annotations

import json
import time
from typing import Any, Dict, List, Optional

import httpx

from backend.app.core.config import get_settings
from backend.app.core.security import sanitize_error_message, validate_model_endpoint


class OllamaError(RuntimeError):
    """Structured error raised when communicating with local Ollama."""


class OllamaService:
    """Async client for communicating with a local Ollama instance."""

    def __init__(self, base_url: Optional[str] = None) -> None:
        settings = get_settings()
        raw_url = base_url or settings.ollama_base_url
        self.base_url = validate_model_endpoint(raw_url, settings)
        self.connect_timeout = settings.model_connect_timeout_seconds
        self.request_timeout = settings.request_timeout_seconds

    def _timeout(self, total: Optional[float] = None) -> httpx.Timeout:
        read_timeout = total if total is not None else self.request_timeout
        return httpx.Timeout(
            connect=self.connect_timeout,
            read=read_timeout,
            write=10.0,
            pool=5.0,
        )

    async def is_reachable(self) -> bool:
        """Check whether the Ollama server responds on /api/tags."""
        try:
            async with httpx.AsyncClient(timeout=self._timeout(self.connect_timeout)) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                return resp.status_code == 200
        except Exception:
            return False

    async def list_models(self) -> List[Dict[str, Any]]:
        """Discover locally installed Ollama models."""
        try:
            async with httpx.AsyncClient(timeout=self._timeout(self.connect_timeout)) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                resp.raise_for_status()
                payload = resp.json()
        except httpx.ConnectError as exc:
            raise OllamaError(
                f"Cannot reach Ollama at {self.base_url}. Ensure Ollama is running."
            ) from exc
        except httpx.TimeoutException as exc:
            raise OllamaError(
                f"Connection to Ollama at {self.base_url} timed out."
            ) from exc
        except httpx.HTTPStatusError as exc:
            raise OllamaError(
                f"Ollama returned HTTP {exc.response.status_code} while listing models."
            ) from exc
        except Exception as exc:
            raise OllamaError(
                f"Failed to list Ollama models: {sanitize_error_message(exc)}"
            ) from exc

        raw_models = payload.get("models") or []
        results: List[Dict[str, Any]] = []
        for item in raw_models:
            name = item.get("name") or item.get("model")
            if not name:
                continue
            details = item.get("details") or {}
            results.append(
                {
                    "name": name,
                    "size_bytes": item.get("size"),
                    "modified_at": item.get("modified_at"),
                    "digest": item.get("digest"),
                    "parameter_size": details.get("parameter_size"),
                    "quantization_level": details.get("quantization_level"),
                    "family": details.get("family"),
                    "format": details.get("format"),
                }
            )
        return results

    async def show_model(self, model_name: str) -> Dict[str, Any]:
        """Fetch model metadata/configuration from Ollama /api/show."""
        try:
            async with httpx.AsyncClient(timeout=self._timeout(10.0)) as client:
                resp = await client.post(
                    f"{self.base_url}/api/show",
                    json={"name": model_name},
                )
                if resp.status_code == 404:
                    raise OllamaError(f"Model '{model_name}' is not installed in Ollama.")
                resp.raise_for_status()
                data = resp.json()
        except OllamaError:
            raise
        except Exception as exc:
            raise OllamaError(
                f"Failed to inspect model '{model_name}': {sanitize_error_message(exc)}"
            ) from exc

        details = data.get("details") or {}
        return {
            "name": model_name,
            "family": details.get("family"),
            "parameter_size": details.get("parameter_size"),
            "quantization_level": details.get("quantization_level"),
            "format": details.get("format"),
            "parameters": data.get("parameters", ""),
            "capabilities": data.get("capabilities", []),
        }

    async def chat(
        self,
        model_name: str,
        messages: List[Dict[str, Any]],
        options: Optional[Dict[str, Any]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        timeout_seconds: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Send a chat request to Ollama (supports native tool calling) and return normalized response."""
        payload: Dict[str, Any] = {
            "model": model_name,
            "messages": messages,
            "stream": False,
        }
        if options:
            payload["options"] = options
        if tools:
            payload["tools"] = tools

        # Disable verbose thinking traces on reasoning models when supported
        # so direct evaluation responses stay concise and fast.
        if model_name.lower().startswith("qwen3"):
            payload["think"] = False

        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=self._timeout(timeout_seconds)) as client:
                resp = await client.post(f"{self.base_url}/api/chat", json=payload)
                if resp.status_code == 404:
                    raise OllamaError(f"Model '{model_name}' not found on Ollama.")
                resp.raise_for_status()
                data = resp.json()
        except OllamaError:
            raise
        except httpx.ConnectError as exc:
            raise OllamaError(f"Cannot reach Ollama at {self.base_url}.") from exc
        except httpx.TimeoutException as exc:
            raise OllamaError(f"Model '{model_name}' request timed out.") from exc
        except httpx.HTTPStatusError as exc:
            raise OllamaError(
                f"Ollama returned HTTP {exc.response.status_code}."
            ) from exc
        except (ValueError, json.JSONDecodeError) as exc:
            raise OllamaError("Ollama returned an invalid JSON payload.") from exc
        except Exception as exc:
            raise OllamaError(
                f"Ollama request failed: {sanitize_error_message(exc)}"
            ) from exc

        latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
        message_obj = data.get("message") or {}
        content = (message_obj.get("content") or "").strip()
        raw_tool_calls = message_obj.get("tool_calls") or []
        tool_calls: List[Dict[str, Any]] = []
        for tc in raw_tool_calls:
            fn = tc.get("function") or {}
            tool_calls.append(
                {
                    "name": fn.get("name", ""),
                    "arguments": fn.get("arguments") or {},
                }
            )
        return {
            "content": content,
            "tool_calls": tool_calls,
            "model": data.get("model", model_name),
            "latency_ms": latency_ms,
            "done": bool(data.get("done", True)),
            "done_reason": data.get("done_reason"),
            "eval_count": data.get("eval_count"),
            "prompt_eval_count": data.get("prompt_eval_count"),
        }

    async def test_connection(
        self,
        model_name: str,
        prompt: str = "Reply with exactly: WAVE_WASHING_OK",
        timeout_seconds: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Verify that a specific model can receive a prompt and return a response."""
        result = await self.chat(
            model_name=model_name,
            messages=[{"role": "user", "content": prompt}],
            options={"temperature": 0.0, "num_predict": 32},
            timeout_seconds=timeout_seconds or min(self.request_timeout, 45.0),
        )
        return result
