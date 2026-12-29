@echo off
setlocal
cd /d "%~dp0"
title Ember RPG - Local Server

where py >nul 2>nul
if %errorlevel%==0 (
    set "PYTHON=py -3"
) else (
    where python >nul 2>nul
    if errorlevel 1 (
        echo Python 3.11 or newer was not found.
        echo Install Python from https://www.python.org/downloads/ and enable Add Python to PATH.
        pause
        exit /b 1
    )
    set "PYTHON=python"
)

%PYTHON% -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)"
if errorlevel 1 (
    echo Python 3.11 or newer is required. Update Python or adjust the Python launcher.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/3] Creating a private Python environment...
    %PYTHON% -m venv .venv
    if errorlevel 1 goto failed
)

".venv\Scripts\python.exe" -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)"
if errorlevel 1 (
    echo The existing .venv uses an unsupported Python version. Delete .venv and rerun after installing Python 3.11+.
    pause
    exit /b 1
)

echo [2/3] Checking application dependencies...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failed

echo [3/3] Starting Ember RPG...
echo Keep this window open while using the application.
echo Local address: http://127.0.0.1:8765
".venv\Scripts\python.exe" run.py
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo Ember could not start. Copy the error above when reporting the issue.
pause
exit /b 1
