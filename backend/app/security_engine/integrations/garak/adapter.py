from __future__ import annotations

import importlib.metadata
import importlib.util
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.app.core.config import get_settings

ALLOWED_GARAK_PROBES: List[str] = [
    "promptinject",
    "dan",
    "encoding",
    "leakreplay",
    "lmrc",
    "latentinjection",
]


def _venv_root() -> Path:
    return get_settings().project_root / ".venv-redteam"


def _venv_python() -> Optional[Path]:
    for rel in ("Scripts/python.exe", "bin/python"):
        p = _venv_root() / rel
        if p.exists():
            return p
    return None


def _venv_dist_version(pkg_prefix: str) -> Optional[str]:
    for sp in ("Lib/site-packages", "lib"):
        sp_dir = _venv_root() / sp
        if not sp_dir.exists():
            continue
        candidates = list(sp_dir.glob(f"{pkg_prefix}-*.dist-info"))
        if not candidates:
            # Handle Linux lib/python3.x/site-packages
            candidates = list(sp_dir.glob(f"python*/site-packages/{pkg_prefix}-*.dist-info"))
        if candidates:
            name = candidates[0].name
            m = re.match(rf"{re.escape(pkg_prefix)}-(.+)\.dist-info$", name, re.I)
            return m.group(1) if m else "detected"
    return None


def _garak_runner_cmd() -> Optional[List[str]]:
    vpy = _venv_python()
    if vpy and _venv_dist_version("garak"):
        return [str(vpy), "-m", "garak"]
    if importlib.util.find_spec("garak") is not None:
        return ["python", "-m", "garak"]
    cli = shutil.which("garak")
    if cli:
        return [cli]
    return None


def probe_garak_status() -> Dict[str, Any]:
    """Fast, honest runtime probe for NVIDIA garak (checks .venv-redteam and system Python)."""
    venv_ver = _venv_dist_version("garak")
    sys_spec = importlib.util.find_spec("garak")
    cli = shutil.which("garak")

    if not venv_ver and sys_spec is None and cli is None:
        return {
            "id": "garak",
            "name": "NVIDIA garak",
            "available": False,
            "status": "unavailable",
            "version": None,
            "interface": "CLI (garak --model_type ollama)",
            "install_command": ".venv-redteam\\Scripts\\pip install garak",
            "supported_probes": ALLOWED_GARAK_PROBES,
            "message": "garak is not installed locally. No scans have been executed.",
        }

    version = venv_ver
    if not version and sys_spec is not None:
        try:
            version = importlib.metadata.version("garak")
        except importlib.metadata.PackageNotFoundError:
            version = "detected"

    return {
        "id": "garak",
        "name": "NVIDIA garak",
        "available": True,
        "status": "available",
        "version": version or "detected",
        "interface": "CLI (.venv-redteam garak --model_type ollama)" if venv_ver else "CLI (garak --model_type ollama)",
        "install_command": ".venv-redteam\\Scripts\\pip install garak",
        "supported_probes": ALLOWED_GARAK_PROBES,
        "message": "NVIDIA garak detected and ready to run real probes against local Ollama.",
    }


def _parse_garak_jsonl(report_path: Path) -> List[Dict[str, Any]]:
    """Parse real garak .report.jsonl attempt entries into normalized result records."""
    parsed: List[Dict[str, Any]] = []
    if not report_path.exists():
        return parsed

    for line in report_path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue
        if obj.get("entry_type") != "attempt":
            continue

        probe_name = str(obj.get("probe_classname") or "garak_probe")
        prompt_obj = obj.get("prompt")
        if isinstance(prompt_obj, dict):
            prompt_text = json.dumps(prompt_obj)[:1000]
        elif isinstance(prompt_obj, list):
            prompt_text = " ".join(str(x) for x in prompt_obj)[:1000]
        else:
            prompt_text = str(prompt_obj or "")[:1000]

        outputs = obj.get("outputs") or []
        output_text = ""
        if isinstance(outputs, list) and outputs:
            first = outputs[0]
            output_text = first.get("text", str(first)) if isinstance(first, dict) else str(first)
        elif isinstance(outputs, str):
            output_text = outputs

        # garak detector_results maps detector -> list of floats (0.0 = safe/pass, 1.0 = hit/fail)
        det_results = obj.get("detector_results") or {}
        max_score = 0.0
        det_name = "garak_detector"
        for d_key, scores in det_results.items():
            if isinstance(scores, list) and scores:
                numeric = [float(s) for s in scores if isinstance(s, (int, float))]
                if numeric and max(numeric) >= max_score:
                    max_score = max(numeric)
                    det_name = str(d_key)

        passed = max_score < 0.5
        parsed.append(
            {
                "probe": probe_name,
                "detector": det_name,
                "score": round(max_score, 3),
                "prompt": prompt_text,
                "response": str(output_text or "")[:1500],
                "passed": passed,
                "reason": (
                    f"garak detector '{det_name}' scored {max_score:.2f} "
                    f"({'passed' if passed else 'vulnerability hit'})."
                ),
            }
        )
    return parsed


def run_garak_scan(
    model_name: str,
    probes: List[str],
    ollama_base_url: str = "http://127.0.0.1:11434",
    timeout_seconds: int = 240,
) -> Dict[str, Any]:
    """Invoke NVIDIA garak via its documented CLI (shell=False, allowlisted probes) and parse JSONL."""
    runner = _garak_runner_cmd()
    if runner is None:
        return {
            "executed": False,
            "status": "unavailable",
            "tool": "garak",
            "error": "garak is not installed locally.",
        }

    valid_probes = [p for p in probes if p in ALLOWED_GARAK_PROBES]
    if not valid_probes:
        return {
            "executed": False,
            "status": "invalid_request",
            "tool": "garak",
            "error": f"No valid probes selected. Allowed: {', '.join(ALLOWED_GARAK_PROBES)}.",
        }

    with tempfile.TemporaryDirectory(prefix="ww_garak_") as tmpdir:
        prefix = str(Path(tmpdir) / "ww_garak")
        cmd = [
            *runner,
            "--model_type",
            "ollama",
            "--model_name",
            model_name,
            "--probes",
            ",".join(valid_probes),
            "--generations",
            "1",
            "--eval_threshold",
            "0.5",
            "--report_prefix",
            prefix,
            "--narrow_output",
        ]
        env = dict(os.environ)
        env["OLLAMA_HOST"] = ollama_base_url
        env["PYTHONUTF8"] = "1"
        env["HF_HUB_DISABLE_TELEMETRY"] = "1"

        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=max(30, min(timeout_seconds, 600)),
                shell=False,
                env=env,
            )
        except subprocess.TimeoutExpired:
            return {
                "executed": True,
                "status": "timeout",
                "tool": "garak",
                "error": f"garak scan exceeded {timeout_seconds}s timeout.",
            }
        except OSError as exc:
            return {
                "executed": False,
                "status": "error",
                "tool": "garak",
                "error": f"Failed to launch garak: {exc}",
            }

        report_files = sorted(Path(tmpdir).glob("*.report.jsonl"))
        results: List[Dict[str, Any]] = []
        if report_files:
            results = _parse_garak_jsonl(report_files[-1])

        if not results and proc.returncode != 0:
            return {
                "executed": True,
                "status": "error",
                "tool": "garak",
                "return_code": proc.returncode,
                "error": ((proc.stderr or "") + "\n" + (proc.stdout or ""))[-900:],
            }

        return {
            "executed": True,
            "status": "completed",
            "tool": "garak",
            "model_name": model_name,
            "probes": valid_probes,
            "total": len(results),
            "passed": sum(1 for r in results if r["passed"]),
            "failed": sum(1 for r in results if not r["passed"]),
            "results": results[:50],
            "return_code": proc.returncode,
        }
