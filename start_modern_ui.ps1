$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
Write-Host "Starting NexusFPA (FastAPI + React UI) on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
& ".\.venv\Scripts\uvicorn.exe" backend.main:app --host 127.0.0.1 --port 8000
