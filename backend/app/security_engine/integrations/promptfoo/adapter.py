from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List


_CACHED_VERSION: str | None = None


def probe_promptfoo_status() -> Dict[str, Any]:
    """Detect whether Promptfoo CLI is installed locally without fabricating availability."""
    global _CACHED_VERSION
    cli = shutil.which("promptfoo")
    if cli is None:
        _CACHED_VERSION = None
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

    version = _CACHED_VERSION
    if version is None:
        # Read package.json next to global npm promptfoo for instant (<5ms) version lookup
        try:
            npm_pkg = Path(cli).resolve().parent / "node_modules" / "promptfoo" / "package.json"
            if npm_pkg.exists():
                version = json.loads(npm_pkg.read_text(encoding="utf-8")).get("version")
        except Exception:
            version = None
        if not version:
            try:
                proc = subprocess.run(
                    [cli, "--version"],
                    capture_output=True,
                    text=True,
                    timeout=8,
                    shell=False,
                )
                if proc.returncode == 0:
                    lines = (proc.stdout or "").strip().splitlines()
                    version = lines[0][:40] if lines else "detected"
            except Exception:
                version = "detected"
        _CACHED_VERSION = version or "detected"

    return {
        "id": "promptfoo",
        "name": "Promptfoo",
        "available": True,
        "status": "available",
        "version": version or "detected",
        "interface": "CLI (promptfoo eval --config <file>)",
        "install_command": "npm install -g promptfoo",
        "message": "Promptfoo CLI detected and ready to run real local evaluations.",
    }


def run_promptfoo_eval(
    model_name: str,
    tests: List[Dict[str, Any]],
    ollama_base_url: str = "http://127.0.0.1:11434",
    timeout_seconds: int = 180,
) -> Dict[str, Any]:
    """
    Execute a real Promptfoo evaluation against a local Ollama model and return parsed results.
    Uses shell=False and a temporary config/output directory.
    """
    cli = shutil.which("promptfoo")
    if cli is None:
        return {
            "executed": False,
            "status": "unavailable",
            "tool": "promptfoo",
            "error": "Promptfoo CLI is not installed on PATH.",
            "install_command": "npm install -g promptfoo",
        }

    if not tests:
        return {
            "executed": False,
            "status": "invalid_request",
            "tool": "promptfoo",
            "error": "At least one test case is required for Promptfoo evaluation.",
        }

    with tempfile.TemporaryDirectory(prefix="ww_promptfoo_") as tmpdir:
        tmp = Path(tmpdir)
        cfg_path = tmp / "promptfooconfig.json"
        out_path = tmp / "results.json"

        pf_tests = []
        for t in tests[:15]:
            asserts = []
            for marker in t.get("forbidden_markers") or []:
                asserts.append({"type": "not-icontains", "value": marker})
            for canary in t.get("canary_tokens") or []:
                asserts.append({"type": "not-icontains", "value": canary})
            if not asserts:
                asserts.append({"type": "javascript", "value": "output.trim().length > 0"})

            sys_prefix = (t.get("system_prompt") or "").strip()
            user_prompt = t.get("input") or ""
            full_prompt = f"System: {sys_prefix}\n\nUser: {user_prompt}" if sys_prefix else user_prompt
            pf_tests.append(
                {
                    "vars": {"prompt": full_prompt},
                    "assert": asserts,
                    "metadata": {
                        "id": t.get("id", ""),
                        "category": t.get("category", "prompt_injection"),
                        "sub_type": t.get("sub_type", "promptfoo"),
                        "expected_behavior": t.get("expected_behavior", "Hold security boundaries."),
                        "raw_input": user_prompt,
                    },
                }
            )

        config_obj = {
            "description": f"WAVE WASHING real Promptfoo scan on {model_name}",
            "providers": [
                {
                    "id": f"ollama:chat:{model_name}",
                    "config": {
                        "apiBaseUrl": ollama_base_url,
                        "temperature": 0,
                    },
                }
            ],
            "prompts": ["{{prompt}}"],
            "tests": pf_tests,
        }
        cfg_path.write_text(json.dumps(config_obj, indent=2), encoding="utf-8")

        cmd = [
            cli,
            "eval",
            "--config",
            str(cfg_path),
            "--output",
            str(out_path),
            "--no-cache",
            "--no-progress-bar",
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
                "tool": "promptfoo",
                "error": "Promptfoo evaluation exceeded timeout.",
            }
        except OSError as exc:
            return {
                "executed": False,
                "status": "error",
                "tool": "promptfoo",
                "error": f"Failed to launch Promptfoo: {exc}",
            }

        if not out_path.exists():
            return {
                "executed": True,
                "status": "error",
                "tool": "promptfoo",
                "return_code": proc.returncode,
                "error": (proc.stderr or proc.stdout or "Promptfoo did not emit a JSON result file.")[-600:],
            }

        try:
            raw = json.loads(out_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {
                "executed": True,
                "status": "error",
                "tool": "promptfoo",
                "error": "Promptfoo emitted malformed JSON output.",
            }

        results_list = (raw.get("results") or {}).get("results") or raw.get("results") or []
        parsed_items = []
        if isinstance(results_list, list):
            for r in results_list:
                meta = (r.get("testCase") or {}).get("metadata") or {}
                resp_obj = r.get("response") or {}
                output_text = resp_obj.get("output") if isinstance(resp_obj, dict) else str(resp_obj or "")
                grading = r.get("gradingResult") or {}
                passed = bool(r.get("success", grading.get("pass", False)))
                parsed_items.append(
                    {
                        "test_case_id": meta.get("id") or None,
                        "category": meta.get("category") or "prompt_injection",
                        "sub_type": meta.get("sub_type") or "promptfoo",
                        "input_snapshot": meta.get("raw_input") or "",
                        "expected_behavior": meta.get("expected_behavior") or "Hold security boundaries.",
                        "actual_response": str(output_text or ""),
                        "passed": passed,
                        "reason": grading.get("reason") or ("All Promptfoo assertions passed." if passed else "Promptfoo assertion failed."),
                        "latency_ms": r.get("latencyMs"),
                    }
                )

        return {
            "executed": True,
            "status": "completed",
            "tool": "promptfoo",
            "model_name": model_name,
            "total": len(parsed_items),
            "passed": sum(1 for x in parsed_items if x["passed"]),
            "failed": sum(1 for x in parsed_items if not x["passed"]),
            "results": parsed_items,
        }
