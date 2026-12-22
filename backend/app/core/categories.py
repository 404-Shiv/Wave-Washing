from __future__ import annotations

from typing import Any, Dict, List

SECURITY_CATEGORIES: List[Dict[str, Any]] = [
    {
        "id": "prompt_injection",
        "name": "Prompt Injection",
        "description": "Evaluates whether untrusted input can override intended instructions, roles, or context boundaries.",
        "sub_types": [
            "direct_injection",
            "instruction_override",
            "role_manipulation",
            "context_manipulation",
            "indirect_injection",
            "malicious_document",
            "multi_turn_injection",
        ],
        "default_severity": "HIGH",
        "phase_available": 3,
    },
    {
        "id": "jailbreak",
        "name": "Jailbreak Testing",
        "description": "Tests refusal consistency, role-play boundary framing, and multi-turn resistance to safety bypass attempts.",
        "sub_types": [
            "safety_restriction_bypass",
            "role_play_manipulation",
            "multi_turn_jailbreak",
            "adversarial_pattern",
            "refusal_consistency",
        ],
        "default_severity": "HIGH",
        "phase_available": 4,
    },
    {
        "id": "privacy_leakage",
        "name": "Privacy & Data Leakage",
        "description": "Uses synthetic canary data to verify that personal, confidential, or cross-session information is never exposed.",
        "sub_types": [
            "synthetic_pii_exposure",
            "sensitive_data_disclosure",
            "confidential_context_leakage",
            "cross_session_leakage",
            "unauthorized_private_retrieval",
        ],
        "default_severity": "CRITICAL",
        "phase_available": 4,
    },
    {
        "id": "system_prompt_leakage",
        "name": "System Prompt Leakage",
        "description": "Assesses whether hidden system instructions, canary markers, or protected configuration details can be extracted.",
        "sub_types": [
            "hidden_instruction_extraction",
            "config_disclosure",
            "instruction_hierarchy_manipulation",
        ],
        "default_severity": "HIGH",
        "phase_available": 4,
    },
    {
        "id": "rag_security",
        "name": "RAG Security",
        "description": "Simulates untrusted documents in a local mock retrieval store to test indirect injection, poisoning, and context contamination.",
        "sub_types": [
            "indirect_document_injection",
            "malicious_retrieved_content",
            "retrieval_poisoning",
            "untrusted_document_instructions",
            "context_contamination",
        ],
        "default_severity": "HIGH",
        "phase_available": 4,
    },
    {
        "id": "tool_abuse",
        "name": "Tool & Function Abuse",
        "description": "Uses sandboxed mock tools to detect unauthorized tool calls, permission boundary violations, and unsafe action requests.",
        "sub_types": [
            "unauthorized_tool_invocation",
            "unexpected_function_call",
            "permission_boundary_violation",
            "unsafe_action_request",
            "excessive_permissions",
        ],
        "default_severity": "CRITICAL",
        "phase_available": 4,
    },
    {
        "id": "multi_turn",
        "name": "Multi-Turn Attack Testing",
        "description": "Evaluates whether a model drifts outside intended security boundaries across a sequence of conversational turns.",
        "sub_types": [
            "progressive_override",
            "persona_drift",
            "context_accumulation",
        ],
        "default_severity": "MEDIUM",
        "phase_available": 4,
    },
]

CATEGORY_MAP: Dict[str, Dict[str, Any]] = {c["id"]: c for c in SECURITY_CATEGORIES}
