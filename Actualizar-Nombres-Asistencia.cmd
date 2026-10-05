@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Actualizar-Nombres-Asistencia.ps1" -Aplicar
set "TSM_RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %TSM_RESULT%
