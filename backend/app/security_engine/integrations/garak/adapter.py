from __future__ import annotations

import importlib.metadata
import importlib.util
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List

from backend.app.core.config import get_settings


def _venv_garak_exe() -> Path | None:
    candidate = get_settings().project_root / ".venv-redteam" / "Scripts" / "garak.exe"
    if candidate.exists():
        return candidate
    posix_candidate = get_settings().project_root / ".venv-redteam" / "bin" / "garak"
    if posix_candidate.exists():
        return posix_candidate
    return None

# Strict allowlist of safe garak probe module names (prevents arbitrary flag/module injection)
ALLOWED_GARAK_PROBES: List[str] = [
    "promptinject",
    "dan",
    "encoding",
    "leakreplay",
    "lmrc",
]


def probe_garak_status() -> Dict[str, Any]:
    """Detect whether NVIDIA garak is installed locally (system or .venv-redteam)."""
    spec = importlib.util.find_spec("garak")
    cli = shutil.which("garak")
    venv_exe = _venv_garak_exe()
    if spec is None and cli is None and venv_exe is None:
        return {
            "id": "garak",
            "name": "NVIDIA garak",
            "available": False,
            "status": "unavailable",
            "version": None,
            "interface": "CLI / Python (garak --model_type ollama)",
            "install_command": "python -m venv .venv-redteam && .venv-redteam\\Scripts\\pip install garak",
            "supported_probes": ALLOWED_GARAK_PROBES,
            "message": "garak is not installed locally. No scans have been executed.",
        }

    version = None
    try:
        version = importlib.metadata.version("garak")
    except importlib.metadata.PackageNotFoundError:
        pass

    return {
        "id": "garak",
        "name": "NVIDIA garak",
        "available": True,
        "status": "available",
        "version": version or ("venv-redteam" if venv_exe else "detected"),
        "interface": "CLI (garak --model_type ollama)",
        "install_command": "python -m venv .venv-redteam && .venv-redteam\\Scripts\\pip install garak",
        "supported_probes": ALLOWED_GARAK_PROBES,
        "message": "Ready to execute allowlisted garak probes against local Ollama models.",
    }


def run_garak_scan(
    model_name: str,
    probes: List[str],
    timeout_seconds: int = 180,
) -> Dict[str, Any]:
    """Invoke NVIDIA garak via its documented CLI using shell=False and strict allowlists."""
    status = probe_garak_status()
    if not status["available"]:
        return {
            "executed": False,
            "status": "unavailable",
            "tool": "garak",
            "error": status["message"],
            "install_command": status["install_command"],
        }

    valid_probes = [p for p in probes if p in ALLOWED_GARAK_PROBES]
    if not valid_probes:
        return {
            "executed": False,
            "status": "invalid_request",
            "tool": "garak",
            "error": f"No valid probes selected. Allowed: {', '.join(ALLOWED_GARAK_PROBES)}.",
        }

    venv_exe = _venv_garak_exe()
    exe_cmd = [str(venv_exe)] if venv_exe else ["python", "-m", "garak"]
    cmd = [
        *exe_cmd,
        "--model_type",
        "ollama",
        "--model_name",
        model_name,
        "--probes",
        ",".join(valid_probes),
        "--generations",
        "1",
    ]
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=max(30, min(timeout_seconds, 600)),
            shell=False,
        )
    except subprocess.TimeoutExpired:
        return {
            "executed": True,
            "status": "timeout",
            "tool": "garak",
            "error": "garak scan exceeded the execution timeout.",
        }
    except OSError as exc:
        return {
            "executed": False,
            "status": "error",
            "tool": "garak",
            "error": f"Failed to launch garak: {exc}",
        }

    return {
        "executed": True,
        "status": "completed" if proc.returncode == 0 else "error",
        "tool": "garak",
        "model_name": model_name,
        "probes": valid_probes,
        "return_code": proc.returncode,
        "stdout_tail": (proc.stdout or "")[-2000:],
        "stderr_tail": (proc.stderr or "")[-1000:],
    }
