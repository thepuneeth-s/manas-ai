@echo off
REM Manas AI Development Server Startup Script for Windows

setlocal enabledelayedexpansion
cd /d "%~dp0"

echo.
echo ======================================
echo  Manas AI Development Environment
echo ======================================
echo.

REM Check if virtual environment exists
if not exist ".venv\" (
    echo Creating virtual environment...
    python -m venv .venv
    call .venv\Scripts\activate.bat
    pip install -r backend/requirements.txt > nul 2>&1
) else (
    call .venv\Scripts\activate.bat
)

REM Start Backend
echo Starting Backend Server...
set PYTHONUNBUFFERED=1
cd backend
start "Manas AI Backend" cmd /k "python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
timeout /t 2 /nobreak > nul
cd ..
echo [OK] Backend started - http://localhost:8000

REM Start Frontend
echo.
echo Starting Frontend Server...
cd frontend
start "Manas AI Frontend" cmd /k "npm run dev"
timeout /t 2 /nobreak > nul
cd ..
echo [OK] Frontend started - http://localhost:3010

echo.
echo ======================================
echo  Both servers are running!
echo ======================================
echo.
echo Frontend:  http://localhost:3010
echo API:       http://localhost:8000
echo Docs:      http://localhost:8000/docs
echo.
echo Press Ctrl+C in each window to stop the servers.
echo.
