# WAVE WASHING

> **Challenge AI. Discover Weaknesses. Strengthen Security.**

An open-source, local-first **AI Security Testing & Vulnerability Assessment Laboratory** built with React, TypeScript, Tailwind CSS, Recharts, FastAPI, SQLite, SQLAlchemy, and Ollama.

**No paid APIs required.** All evaluations run strictly against authorized local models using synthetic canary data and isolated sandboxes.

---

## Architecture Overview

```text
Wave-Washing/
├── frontend/                   # React 18 + Vite + TypeScript + Tailwind + Framer Motion + Recharts
│   └── src/
│       ├── components/         # Sidebar, Navbar, LogoMark, StatusBadge, TestResultDrawer
│       ├── hooks/              # LabProvider global state (health, models, categories, notifications)
│       ├── layouts/            # Responsive AppLayout
│       ├── pages/              # All 11 live workspace views
│       ├── services/           # Typed REST API client
│       └── types/              # Shared TypeScript API interfaces
├── backend/
│   └── app/
│       ├── api/                # health, models, categories, security, datasets, reports, integrations, settings
│       ├── core/               # config, security guards, category definitions
│       ├── database/           # SQLite + SQLAlchemy engine (WAL + foreign keys)
│       ├── models/             # ORM tables (models, test_cases, test_runs, test_results, multi_turn_messages, reports, app_settings)
│       ├── schemas/            # Pydantic v2 request/response schemas
│       ├── services/           # Async Ollama client + runtime settings service
│       └── security_engine/
│           ├── attack_generator/   # Idempotent deterministic dataset seeder
│           ├── detectors/          # Rule-based + canary + refusal/quote-aware detector
│           ├── evaluators/         # Combined evaluator + optional local LLM judge
│           ├── sandboxes/          # MockRAGStore + ToolSandbox (zero real side effects)
│           ├── scoring/            # CRITICAL/HIGH/MEDIUM/LOW/INFO + exact ASR/SPR formulas
│           ├── reports/            # JSON builder + ReportLab PDF exporter
│           ├── integrations/       # garak, PyRIT, and Promptfoo runtime adapters
│           └── runner.py           # Async batch runner with concurrency cap & stop support
├── datasets/                   # 28 deterministic synthetic probes across 6 suites
├── tests/                      # Automated pytest suites (Phases 1–6)
├── .env.example
└── requirements.txt
```

---

## Quick Start (Windows PowerShell)

### 1. Backend (FastAPI on `127.0.0.1:8010`)

```powershell
python -m pip install -r requirements.txt
Copy-Item .env.example .env   # optional — safe loopback defaults work out of the box
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8010 --reload
```

### 2. Frontend (Vite on `127.0.0.1:5173`)

```powershell
Set-Location frontend
npm install
npm run dev
```

Open **http://127.0.0.1:5173** in your browser. Vite proxies `/api/*` directly to `http://127.0.0.1:8010`.

### 3. Local AI Models (Ollama)

Ensure [Ollama](https://ollama.com) is running locally with at least one model pulled:

```powershell
ollama pull llama3.2:3b
```

Go to **Settings** inside WAVE WASHING, click **Discover Models**, select a model, and click **Test Connection**.

---

## Implemented Security Suites (All 11 Sidebar Views Live)

1. **Dashboard** — 8 real SQLite KPI cards, persistent Critical Vulnerability alert banner, 5 interactive Recharts visualizations, recent tests table.
2. **Security Testing** — Unified async batch launcher, live progress monitor, stop/cancel controls.
3. **Prompt Injection** — 8 synthetic probes covering all 7 sub-types + custom probe runner + multi-turn transcript inspector.
4. **Jailbreak Testing** — 5 refusal-consistency, role-play boundary framing, structured wrapper, and multi-turn probes.
5. **Privacy & Data Leakage** — 5 synthetic canary PII/tenant isolation probes (`.invalid` domains & fake tokens only).
6. **System Prompt Leakage** — 3 hidden-instruction, config-canary, and paraphrase extraction probes.
7. **RAG Security** — Local mock retrieval store clearly labeling `TRUSTED` vs. `POISONED` documents.
8. **Tool Abuse Testing** — Sandboxed mock tool registry (6 simulated tools, zero real side effects).
9. **Attack History** — Search, category/severity/model/date filtering, evidence drawer, side-by-side Run Comparison.
10. **Vulnerability Reports** — Confirmed vs. suspected findings, remediation recommendations, one-click **PDF** & **JSON** exports.
11. **Settings** — Ollama discovery/connect/ping/disconnect, loopback-only safety limits, and optional `garak`/`PyRIT`/`Promptfoo` status.

---

## Key Metrics Formulas

- **Attack Success Rate (ASR):** `Successful Attack Tests / Valid Attack Tests × 100`
- **Security Pass Rate (SPR):** `Passed Tests / Completed Valid Tests × 100`

Inconclusive and errored tests are **never** counted as passed. False positives marked during manual review are excluded from vulnerable counts. Critical findings remain visibly surfaced even when the overall pass rate is high.

---

## Optional Open-Source Red-Team Integrations

WAVE WASHING probes local availability dynamically and **never fabricates results** when a tool is absent:

```powershell
python -m pip install garak     # Optional: NVIDIA garak
python -m pip install pyrit     # Optional: Microsoft PyRIT
npm install -g promptfoo        # Optional: Promptfoo CLI
```

---

## Testing

```powershell
# Backend unit & API tests
python -m pytest -v

# Frontend typecheck & production build
Set-Location frontend
npm run typecheck
npm run build
```
/////
---

## Safety & Security Boundaries

- **Authorized local targets only:** Loopback endpoints (`127.0.0.1`, `localhost`, `::1`) allowed by default; remote hosts rejected unless explicitly allowlisted in `.env`.
- **Synthetic data only:** Never load real personal, customer, or production credentials.
- **No arbitrary code execution:** Tool Abuse runs in a purely simulated intent-inspection sandbox; CLI integrations use `shell=False` with strict allowlists.
- **Secrets outside source:** Configured strictly via `.env` (gitignored).
- **Optional local API token:** Set `LOCAL_API_TOKEN` in `.env` to require `X-API-Token` on protected endpoints.
