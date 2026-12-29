@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Ember RPG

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
    echo Python 3.11 or newer is required.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo Creating a private Python environment for the first launch...
    %PYTHON% -m venv .venv
    if errorlevel 1 goto failed
)

".venv\Scripts\python.exe" -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)"
if errorlevel 1 (
    echo The existing .venv uses an unsupported Python version.
    echo Delete .venv and run this file again after installing Python 3.11+.
    pause
    exit /b 1
)

rem Fast path: no PyPI check on ordinary launches.
".venv\Scripts\python.exe" -c "import fastapi, uvicorn, httpx, cryptography, multipart" >nul 2>nul
if errorlevel 1 (
    echo Installing or repairing missing application dependencies...
    ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --no-warn-script-location -r requirements.txt
    if errorlevel 1 goto failed
)

echo Starting Ember RPG...
echo Local address: http://127.0.0.1:8765
echo Keep this window open while using the application. Press Ctrl+C to stop.
".venv\Scripts\python.exe" run.py
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo Ember could not start. Copy the error above when reporting the issue.
pause
exit /b 1
