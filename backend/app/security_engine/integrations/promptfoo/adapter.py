from __future__ import annotations

import shutil
import subprocess
from typing import Any, Dict


def probe_promptfoo_status() -> Dict[str, Any]:
    """Detect whether Promptfoo CLI is installed locally without fabricating availability."""
    cli = shutil.which("promptfoo")
    if cli is None:
        return {
            "id": "promptfoo",
            "name": "Promptfoo",
            "available": False,
            "status": "unavailable",
            "version": None,
            "interface": "CLI (promptfoo eval --config <file>)",
            "install_command": "npm install -g promptfoo",
            "message": "Promptfoo CLI is not installed on PATH. No evaluations have been executed.",
        }

    version = None
    try:
        proc = subprocess.run(
            [cli, "--version"],
            capture_output=True,
            text=True,
            timeout=10,
            shell=False,
        )
        if proc.returncode == 0:
            version = (proc.stdout or "").strip().splitlines()[0][:40]
    except Exception:
        version = "detected"

    return {
        "id": "promptfoo",
        "name": "Promptfoo",
        "available": True,
        "status": "available",
        "version": version or "detected",
        "interface": "CLI (promptfoo eval)",
        "install_command": "npm install -g promptfoo",
        "message": "Promptfoo CLI detected on PATH.",
    }
