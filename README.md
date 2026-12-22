# WAVE WASHING

> **Challenge AI. Discover Weaknesses. Strengthen Security.**

An open-source, local-first AI Security Testing & Vulnerability Assessment Laboratory built with FastAPI, SQLite, React, TypeScript, and Ollama.

## Phase 1 Status: Foundation, Backend Core & Ollama Connection

### Quick Start (Backend)

```powershell
# Install dependencies (if not already installed)
python -m pip install -r requirements.txt

# Copy default environment configuration (optional)
Copy-Item .env.example .env

# Run the FastAPI backend (localhost only)
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Run Phase 1 Tests

```powershell
python -m pytest tests/test_phase1.py -v
```

### Safety Notice

This platform is designed strictly for authorized security assessment of local or explicitly permitted AI models using synthetic data and sandboxed simulations. Do not point it at unauthorized systems or load real personal data.
