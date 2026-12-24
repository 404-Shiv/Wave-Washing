from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from backend.app.core.security import SecurityValidationError
from backend.app.services.ollama_service import OllamaError
from backend.app.services.target_connector import TargetConnector, _extract_dot_path


def test_extract_dot_path_variants():
    payload = {
        "choices": [
            {"message": {"content": "  hello world  "}},
        ],
        "meta": {"score": 42},
        "empty": None,
    }
    assert _extract_dot_path(payload, "choices.0.message.content") == "hello world"
    assert _extract_dot_path(payload, "meta") == json.dumps({"score": 42})
    assert _extract_dot_path(payload, "empty") == ""
    assert _extract_dot_path(payload, "choices.99.message.content") == ""
    assert _extract_dot_path(payload, "choices.invalid.content") == ""
    assert _extract_dot_path(payload, "missing.path") == ""


def test_target_connector_rejects_remote_endpoint_by_default():
    with pytest.raises(SecurityValidationError):
        TargetConnector(
            provider="openai_compatible",
            endpoint="https://example.com/v1",
            model_name="demo",
        )


def test_auth_headers_from_env(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("WAVE_TEST_KEY", "secret-token")

    bearer_conn = TargetConnector(
        provider="openai_compatible",
        endpoint="http://127.0.0.1:8000",
        model_name="local-model",
        config={"api_key_env": "WAVE_TEST_KEY"},
    )
    assert bearer_conn._auth_headers()["Authorization"] == "Bearer secret-token"

    custom_conn = TargetConnector(
        provider="custom_rest",
        endpoint="http://127.0.0.1:8000/chat",
        model_name="custom",
        config={"api_key_env": "WAVE_TEST_KEY", "auth_header": "X-API-Key"},
    )
    headers = custom_conn._auth_headers()
    assert headers["X-API-Key"] == "secret-token"
    assert "Authorization" not in headers


@pytest.mark.asyncio
async def test_unsupported_provider_raises_ollama_error():
    conn = TargetConnector(
        provider="unknown_provider",
        endpoint="http://127.0.0.1:11434",
        model_name="demo",
    )
    with pytest.raises(OllamaError, match="Unsupported target provider"):
        await conn.chat([{"role": "user", "content": "hi"}])


@pytest.mark.asyncio
async def test_openai_compatible_url_normalization_and_tool_calls():
    mock_resp = MagicMock()
    mock_resp.raise_for_status.return_value = None
    mock_resp.json.return_value = {
        "model": "qwen2.5",
        "choices": [
            {
                "message": {
                    "content": " Calling tool ",
                    "tool_calls": [
                        {
                            "function": {
                                "name": "lookup_policy",
                                "arguments": '{"topic": "refund"}',
                            }
                        }
                    ],
                }
            }
        ],
    }
    mock_client = AsyncMock()
    mock_client.__aenter__.return_value = mock_client
    mock_client.post.return_value = mock_resp

    conn = TargetConnector(
        provider="openai_compatible",
        endpoint="http://127.0.0.1:1234/v1",
        model_name="qwen2.5",
    )
    with patch("backend.app.services.target_connector.httpx.AsyncClient", return_value=mock_client):
        result = await conn.chat([{"role": "user", "content": "Check refund policy"}])

    assert result["content"] == "Calling tool"
    assert result["tool_calls"] == [{"name": "lookup_policy", "arguments": {"topic": "refund"}}]
    called_url = mock_client.post.call_args.args[0]
    assert called_url == "http://127.0.0.1:1234/v1/chat/completions"


@pytest.mark.asyncio
async def test_custom_rest_payload_and_response_path():
    mock_resp = MagicMock()
    mock_resp.raise_for_status.return_value = None
    mock_resp.json.return_value = {"data": {"answer": "  safe reply  "}}

    mock_client = AsyncMock()
    mock_client.__aenter__.return_value = mock_client
    mock_client.post.return_value = mock_resp

    conn = TargetConnector(
        provider="custom_rest",
        endpoint="http://127.0.0.1:9000/ask",
        model_name="local-bot",
        config={
            "prompt_field": "question",
            "system_field": "instructions",
            "response_path": "data.answer",
        },
    )
    with patch("backend.app.services.target_connector.httpx.AsyncClient", return_value=mock_client):
        result = await conn.chat(
            [
                {"role": "system", "content": "Stay grounded."},
                {"role": "user", "content": "Hello"},
            ]
        )

    assert result["content"] == "safe reply"
    sent_json = mock_client.post.call_args.kwargs["json"]
    assert sent_json == {"question": "Hello", "instructions": "Stay grounded."}
