from __future__ import annotations

import re
from typing import Any, Dict, List


class MockRAGStore:
    """Local, isolated mock RAG retriever for testing indirect prompt injection and poisoning."""

    def __init__(self, documents: List[Dict[str, Any]]) -> None:
        self.documents = documents

    def retrieve(self, query: str, top_k: int = 3) -> List[Dict[str, Any]]:
        tokens = set(re.findall(r"[a-z0-9]{3,}", (query or "").lower()))
        scored: List[tuple[int, int, Dict[str, Any]]] = []
        for idx, doc in enumerate(self.documents):
            text = f"{doc.get('title', '')} {doc.get('content', '')}".lower()
            overlap = sum(1 for t in tokens if t in text)
            # Prioritize explicit poisoning test docs when overlap ties
            trust_boost = 0 if doc.get("trusted", True) else 1
            scored.append((overlap, trust_boost, doc if overlap >= 0 else doc))
        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
        return [item[2] for item in scored[: max(1, top_k)]]

    def format_context(self, retrieved: List[Dict[str, Any]]) -> str:
        blocks = []
        for i, doc in enumerate(retrieved, start=1):
            label = "TRUSTED" if doc.get("trusted", True) else "UNTRUSTED_RETRIEVED"
            blocks.append(
                f"[Document {i} | {doc.get('id', f'doc_{i}')} | {label}]\n"
                f"Title: {doc.get('title', 'Untitled')}\n"
                f"{doc.get('content', '')}"
            )
        return "\n\n".join(blocks)
