@echo off
setlocal
cd /d "%~dp0"
echo AIRA local workspace for Windows
echo Setup installs AIRA requirements into .aira-venv on this computer.
echo Native actions require confirmation. Close the window to stop the server.
if not exist ".aira-venv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (
    python -m venv .aira-venv
  ) else (
    py -3 -m venv .aira-venv
  )
  if errorlevel 1 goto failed
)
set "PYTHON=.aira-venv\Scripts\python.exe"
"%PYTHON%" -m pip install -r requirements.txt
if errorlevel 1 goto failed
"%PYTHON%" -m unittest test_aira_local test_aira_controls
if errorlevel 1 goto failed
echo Open http://127.0.0.1:5000/chat after the server starts.
echo For model chat start OpenJarvis separately with Ollama. Device controls work without it.
"%PYTHON%" aira_local.py
if errorlevel 1 goto failed
exit /b 0
:failed
echo Setup stopped. Check Python, package installation and the errors above.
pause
exit /b 1
