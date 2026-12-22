# WAVE WASHING - Single-Command Launcher
# Builds the frontend (if needed) and serves BOTH UI and API on http://127.0.0.1:8010

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path "frontend\dist\index.html")) {
    Write-Host "Building frontend bundle..." -ForegroundColor Cyan
    Push-Location frontend
    npm run build
    Pop-Location
}

Write-Host "Starting WAVE WASHING at http://127.0.0.1:8010 ..." -ForegroundColor Green
Start-Process "http://127.0.0.1:8010" | Out-Null
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8010
