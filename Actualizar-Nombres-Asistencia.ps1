param([switch]$Aplicar)
$ErrorActionPreference = 'Stop'
$taskRepo = $PSScriptRoot
$taskPython = Join-Path $taskRepo '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $taskPython)) {
    throw 'No se encontró .venv. Ejecuta este archivo desde la raíz del repositorio con sus dependencias instaladas.'
}
$taskArguments = @((Join-Path $taskRepo 'backend\scripts\update_attendance_company_names.py'))
if ($Aplicar) { $taskArguments += '--apply' }
Push-Location (Join-Path $taskRepo 'backend')
try {
    & $taskPython @taskArguments
    if ($LASTEXITCODE -ne 0) { throw 'La actualización no se completó. Revisa el mensaje anterior.' }
} finally { Pop-Location }
