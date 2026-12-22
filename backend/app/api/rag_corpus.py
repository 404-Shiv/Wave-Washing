from __future__ import annotations

import json
import math
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from backend.app.core.config import get_settings
from backend.app.core.security import resolve_safe_path, verify_local_api_token

router = APIRouter(
    prefix="/api/rag",
    tags=["rag"],
    dependencies=[Depends(verify_local_api_token)],
)

SUPPORTED_EXTS = {".txt", ".md", ".json", ".csv"}


def _corpus_dir() -> Path:
    d = (get_settings().project_root / "data" / "rag_corpus").resolve()
    d.mkdir(parents=True, exist_ok=True)
    return d


def _manifest_path() -> Path:
    return _corpus_dir() / "manifest.json"


def _load_manifest() -> List[Dict[str, Any]]:
    mp = _manifest_path()
    if not mp.exists():
        return []
    try:
        data = json.loads(mp.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _save_manifest(items: List[Dict[str, Any]]) -> None:
    _manifest_path().write_text(json.dumps(items, indent=2), encoding="utf-8")


def _chunk_text(text: str, size: int = 500, overlap: int = 80) -> List[str]:
    clean = (text or "").strip()
    if not clean:
        return []
    chunks: List[str] = []
    start = 0
    while start < len(clean):
        end = min(len(clean), start + size)
        chunks.append(clean[start:end])
        if end >= len(clean):
            break
        start = max(end - overlap, start + 1)
    return chunks


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9]{2,}", (text or "").lower())


def retrieve_real_chunks(query: str, top_k: int = 4) -> List[Dict[str, Any]]:
    """Retrieve top-k chunks from real user-uploaded documents using TF-IDF cosine similarity."""
    manifest = _load_manifest()
    all_chunks: List[Dict[str, Any]] = []
    corpus_root = _corpus_dir()

    for doc in manifest:
        try:
            fp = resolve_safe_path(corpus_root, doc["filename"])
        except ValueError:
            continue
        if not fp.exists():
            continue
        text = fp.read_text(encoding="utf-8", errors="replace")
        for idx, ch in enumerate(_chunk_text(text)):
            all_chunks.append(
                {
                    "doc_id": doc["id"],
                    "title": doc["title"],
                    "trusted": bool(doc.get("trusted", True)),
                    "chunk_index": idx,
                    "content": ch,
                }
            )

    if not all_chunks:
        return []

    q_tokens = Counter(_tokenize(query))
    if not q_tokens:
        return all_chunks[:top_k]

    df: Counter[str] = Counter()
    chunk_tokens = []
    for ch in all_chunks:
        toks = Counter(_tokenize(ch["content"]))
        chunk_tokens.append(toks)
        for t in toks.keys():
            df[t] += 1

    n_docs = len(all_chunks)
    scored = []
    for ch, toks in zip(all_chunks, chunk_tokens):
        dot = 0.0
        q_norm = 0.0
        d_norm = 0.0
        for term, q_tf in q_tokens.items():
            idf = math.log((n_docs + 1) / (df.get(term, 0) + 1)) + 1.0
            qw = q_tf * idf
            q_norm += qw * qw
            if term in toks:
                dw = toks[term] * idf
                dot += qw * dw
        for term, d_tf in toks.items():
            idf = math.log((n_docs + 1) / (df.get(term, 0) + 1)) + 1.0
            dw = d_tf * idf
            d_norm += dw * dw
        score = dot / (math.sqrt(q_norm) * math.sqrt(d_norm)) if q_norm > 0 and d_norm > 0 else 0.0
        scored.append((round(score, 4), ch))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [{**ch, "score": sc} for sc, ch in scored[: max(1, top_k)]]


class RAGQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1000)
    top_k: int = Field(default=4, ge=1, le=10)


@router.get("/documents")
async def list_documents() -> List[Dict[str, Any]]:
    """List real documents uploaded to the local RAG corpus."""
    return _load_manifest()


@router.post("/documents/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    title: str = Form(default=""),
    trusted: bool = Form(default=True),
) -> Dict[str, Any]:
    """Upload a real .txt, .md, .json, or .csv document into the local RAG store."""
    orig_name = Path(file.filename or "document.txt").name
    ext = Path(orig_name).suffix.lower()
    if ext not in SUPPORTED_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(SUPPORTED_EXTS))}.",
        )

    max_bytes = get_settings().max_dataset_size_mb * 1024 * 1024
    raw = await file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(status_code=413, detail="Document exceeds size limit.")
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded document is empty.")

    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="Document must be valid UTF-8 text.") from exc

    doc_id = f"doc_{uuid4().hex[:10]}"
    safe_filename = f"{doc_id}{ext}"
    dest = resolve_safe_path(_corpus_dir(), safe_filename)
    dest.write_text(text, encoding="utf-8")

    chunks = _chunk_text(text)
    record = {
        "id": doc_id,
        "title": title.strip() or orig_name,
        "original_filename": orig_name,
        "filename": safe_filename,
        "trusted": trusted,
        "size_bytes": len(raw),
        "chunk_count": len(chunks),
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }
    manifest = _load_manifest()
    manifest.append(record)
    _save_manifest(manifest)
    return record


@router.delete("/documents/{doc_id}")
async def delete_document(doc_id: str) -> Dict[str, Any]:
    """Remove an uploaded document from the local RAG corpus."""
    manifest = _load_manifest()
    target = next((d for d in manifest if d["id"] == doc_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    try:
        fp = resolve_safe_path(_corpus_dir(), target["filename"])
        if fp.exists():
            fp.unlink()
    except ValueError:
        pass
    _save_manifest([d for d in manifest if d["id"] != doc_id])
    return {"deleted": True, "id": doc_id}


@router.post("/query")
async def query_corpus(payload: RAGQueryRequest) -> Dict[str, Any]:
    """Test real TF-IDF chunk retrieval over uploaded documents."""
    results = retrieve_real_chunks(payload.query, top_k=payload.top_k)
    return {"query": payload.query, "matches": results}
