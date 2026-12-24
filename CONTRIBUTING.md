# Contributing to Wave Washing

Thank you for contributing to **Wave Washing** — an open-source, local-first AI Security Testing & Vulnerability Assessment Laboratory.

## Project Layout

- `frontend/` — React 18 + Vite + TypeScript + Tailwind CSS + Framer Motion + Recharts workspace UI.
- `backend/` — FastAPI + SQLAlchemy + SQLite + Ollama evaluation engine.
- `datasets/` — Synthetic canary datasets for safe, authorized local testing.
- `tests/` — Automated backend and workflow tests.

## Guidelines

1. Branch from `main` (`feat/...`, `fix/...`, `docs/...`).
2. Keep evaluations strictly local and synthetic — never commit real credentials, PII, or unauthorized target configurations.
3. Run tests before opening a PR when modifying evaluation or connector logic.
4. Use the PR template to document your changes and testing steps.
