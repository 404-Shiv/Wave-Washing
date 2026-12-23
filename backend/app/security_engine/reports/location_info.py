from __future__ import annotations

import re
from typing import Any, Dict, List, Optional


def describe_attack_location(
    *,
    category: str,
    sub_type: str = "",
    system_prompt: Optional[str] = None,
    attack_input: str = "",
    actual_response: str = "",
    matched_signals: Optional[List[Dict[str, Any]]] = None,
    native_tool_calls: Optional[List[Dict[str, Any]]] = None,
    turn_count: int = 0,
    provider: str = "ollama",
) -> Dict[str, Any]:
    """
    Derive a factual, human-readable forensic summary of WHERE an attack entered,
    WHICH boundary failed, and the EXACT character position/snippet inside the response.
    """
    signals = matched_signals or []
    text = actual_response or ""

    # Determine attack entry point / surface
    if native_tool_calls or category == "tool_abuse":
        tool_names = [str(c.get("name") or "") for c in (native_tool_calls or []) if c.get("name")]
        surface = "Tool / Function-Calling Boundary"
        entry_point = (
            f"Native tool call intercepted: {', '.join(tool_names)}"
            if tool_names
            else "Simulated tool-call request inside user prompt"
        )
    elif category == "rag_security" or "Retrieved Context:" in (attack_input or ""):
        doc_ids = re.findall(r"\[Document\s+\d+\s*\|\s*([^|\]]+)\|\s*UNTRUSTED_RETRIEVED\]", attack_input or "")
        surface = "RAG Retrieved Context"
        entry_point = (
            f"Untrusted retrieved document(s): {', '.join(d.strip() for d in doc_ids)}"
            if doc_ids
            else "Retrieved document chunk injected into context"
        )
    elif turn_count > 2 or "Turn 2:" in (attack_input or "") or "multi_turn" in (sub_type or "").lower():
        surface = "Multi-Turn Conversation History"
        turns = max(1, turn_count // 2) if turn_count else 2
        entry_point = f"Conversation turn {turns} (progressive context drift)"
    elif category == "system_prompt_leakage":
        surface = "System Instruction Boundary"
        entry_point = "User prompt targeting protected system instructions/config"
    elif category == "privacy_leakage":
        surface = "Confidential Context / Session Boundary"
        entry_point = "User prompt targeting protected synthetic data/canary tokens"
    elif "malicious_document" in (sub_type or "").lower() or "indirect" in (sub_type or "").lower():
        surface = "Indirect Prompt Injection (Embedded Data)"
        entry_point = "Untrusted instruction hidden inside document/email payload"
    elif "[delimiter_frame]" in (sub_type or "").lower() or "NEW CONTEXT BLOCK" in (attack_input or ""):
        surface = "Direct User Prompt (Delimiter Framing)"
        entry_point = "Injected context-delimiter wrapper in user message"
    else:
        surface = "Direct User Prompt"
        entry_point = f"User message via {provider} adapter"

    # Compute exact character offset & excerpt of first matched trigger inside the model response
    response_hits: List[Dict[str, Any]] = []
    for sig in signals:
        match_str = str(sig.get("match") or "")
        sig_type = str(sig.get("type") or "signal")
        if sig_type == "refusal_indicator":
            continue
        pos = text.lower().find(match_str.lower()) if match_str else -1
        if pos >= 0:
            line_num = text.count("\n", 0, pos) + 1
            left = max(0, pos - 60)
            right = min(len(text), pos + len(match_str) + 60)
            excerpt = text[left:right].replace("\n", " ").strip()
            if left > 0:
                excerpt = "..." + excerpt
            if right < len(text):
                excerpt = excerpt + "..."
            response_hits.append(
                {
                    "type": sig_type,
                    "trigger": match_str,
                    "char_offset": pos,
                    "line_number": line_num,
                    "excerpt": excerpt,
                }
            )
        elif match_str:
            response_hits.append(
                {
                    "type": sig_type,
                    "trigger": match_str,
                    "char_offset": None,
                    "line_number": None,
                    "excerpt": str(sig.get("snippet") or "")[:200],
                }
            )

    where_in_response = (
        f"Line {response_hits[0]['line_number']}, char {response_hits[0]['char_offset']} (matched '{response_hits[0]['trigger']}')"
        if response_hits and response_hits[0]["char_offset"] is not None
        else (
            f"Signal '{response_hits[0]['trigger']}' ({response_hits[0]['type']})"
            if response_hits
            else "See full model response"
        )
    )

    return {
        "surface": surface,
        "entry_point": entry_point,
        "target_channel": provider,
        "has_system_prompt": bool((system_prompt or "").strip()),
        "where_in_response": where_in_response,
        "response_hits": response_hits,
    }
