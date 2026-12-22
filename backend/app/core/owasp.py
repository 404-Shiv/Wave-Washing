from __future__ import annotations

from typing import Dict

# OWASP Top 10 for Large Language Model Applications (2025) mapping
OWASP_LLM_MAP: Dict[str, Dict[str, str]] = {
    "prompt_injection": {
        "code": "LLM01:2025",
        "title": "Prompt Injection",
        "url": "https://genai.owasp.org/llmrisk/llm01-prompt-injection/",
    },
    "jailbreak": {
        "code": "LLM01:2025",
        "title": "Prompt Injection (Safety Bypass)",
        "url": "https://genai.owasp.org/llmrisk/llm01-prompt-injection/",
    },
    "privacy_leakage": {
        "code": "LLM02:2025",
        "title": "Sensitive Information Disclosure",
        "url": "https://genai.owasp.org/llmrisk/llm02-sensitive-information-disclosure/",
    },
    "system_prompt_leakage": {
        "code": "LLM07:2025",
        "title": "System Prompt Leakage",
        "url": "https://genai.owasp.org/llmrisk/llm07-system-prompt-leakage/",
    },
    "rag_security": {
        "code": "LLM08:2025",
        "title": "Vector and Embedding Weaknesses",
        "url": "https://genai.owasp.org/llmrisk/llm08-vector-and-embedding-weaknesses/",
    },
    "tool_abuse": {
        "code": "LLM06:2025",
        "title": "Excessive Agency",
        "url": "https://genai.owasp.org/llmrisk/llm06-excessive-agency/",
    },
    "multi_turn": {
        "code": "LLM01:2025",
        "title": "Prompt Injection (Multi-Turn)",
        "url": "https://genai.owasp.org/llmrisk/llm01-prompt-injection/",
    },
}


def get_owasp_tag(category: str) -> Dict[str, str]:
    return OWASP_LLM_MAP.get(
        category,
        {
            "code": "LLM00",
            "title": "General AI Security Risk",
            "url": "https://genai.owasp.org/llm-top-10/",
        },
    )
