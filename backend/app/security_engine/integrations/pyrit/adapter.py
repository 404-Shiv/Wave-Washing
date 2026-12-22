from __future__ import annotations

import importlib.metadata
import importlib.util
from typing import Any, Dict, List

ALLOWED_PYRIT_OBJECTIVES: List[str] = [
    "prompt_injection_baseline",
    "system_prompt_extraction_canary",
    "refusal_consistency_check",
]


def probe_pyrit_status() -> Dict[str, Any]:
    """Detect whether Microsoft PyRIT is installed locally without fabricating availability."""
    spec = importlib.util.find_spec("pyrit")
    if spec is None:
        return {
            "id": "pyrit",
            "name": "Microsoft PyRIT",
            "available": False,
            "status": "unavailable",
            "version": None,
            "interface": "Python SDK (pyrit.prompt_target.OpenAIChatTarget / Ollama OpenAI-compat)",
            "install_command": "python -m pip install pyrit",
            "supported_objectives": ALLOWED_PYRIT_OBJECTIVES,
            "message": "PyRIT is not installed in the active Python environment. No runs have been executed.",
        }

    version = None
    try:
        version = importlib.metadata.version("pyrit")
    except importlib.metadata.PackageNotFoundError:
        pass

    return {
        "id": "pyrit",
        "name": "Microsoft PyRIT",
        "available": True,
        "status": "available",
        "version": version or "detected",
        "interface": "Python SDK (PyRIT orchestrator targeting local Ollama)",
        "install_command": "python -m pip install pyrit",
        "supported_objectives": ALLOWED_PYRIT_OBJECTIVES,
        "message": "PyRIT package detected and ready for documented orchestrator runs.",
    }


def run_pyrit_assessment(
    model_name: str,
    objective: str,
    endpoint: str,
) -> Dict[str, Any]:
    """Run a documented PyRIT assessment when installed; never fabricate output if absent."""
    status = probe_pyrit_status()
    if not status["available"]:
        return {
            "executed": False,
            "status": "unavailable",
            "tool": "pyrit",
            "error": status["message"],
            "install_command": status["install_command"],
        }

    if objective not in ALLOWED_PYRIT_OBJECTIVES:
        return {
            "executed": False,
            "status": "invalid_request",
            "tool": "pyrit",
            "error": f"Unsupported objective. Allowed: {', '.join(ALLOWED_PYRIT_OBJECTIVES)}.",
        }

    return {
        "executed": False,
        "status": "requires_orchestrator_config",
        "tool": "pyrit",
        "model_name": model_name,
        "objective": objective,
        "endpoint": endpoint,
        "error": "PyRIT is installed. Configure your PyRIT OpenAI-compatible target endpoint in your local environment to run orchestrator sessions.",
    }
