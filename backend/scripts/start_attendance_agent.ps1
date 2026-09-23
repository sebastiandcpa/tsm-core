param(
    [string]$Config,
    [switch]$InstallStartup
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
if (-not $Config) { $Config = Join-Path $repo '.env.attendance' }
$Config = (Resolve-Path -LiteralPath $Config).Path
$agentScript = Join-Path $PSScriptRoot 'attendance_hikvision_agent.py'
$python = Join-Path $repo '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $python)) { $python = (Get-Command python -ErrorAction Stop).Source }

# No credenciales en argumentos, tareas programadas ni logs.
$running = Get-CimInstance Win32_Process | Where-Object {
    $_.Name -match '^python(w)?\.exe$' -and $_.CommandLine -like "*$agentScript*"
}
if ($running) {
    Write-Output 'El agente ya está ejecutándose.'
} else {
    $outLog = Join-Path $PSScriptRoot 'attendance_agent.log'
    $errLog = Join-Path $PSScriptRoot 'attendance_agent_error.log'
    $arguments = '-u "{0}" --env-file "{1}"' -f $agentScript, $Config
    $process = Start-Process -FilePath $python -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
    Write-Output "Agente iniciado (proceso $($process.Id)). Consulta Terminales para verificar la conexión."
}

if ($InstallStartup) {
    $launcher = $PSCommandPath
    $arguments = '-NoProfile -File "{0}" -Config "{1}"' -f $launcher, $Config
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name)
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
    Register-ScheduledTask -TaskName 'TSM Control de asistencia' -Action $action -Trigger $trigger -Settings $settings -Description 'Entrega las marcaciones de Hikvision a TSM Core.' -Force | Out-Null
    Write-Output 'Inicio automático configurado al iniciar sesión en esta laptop.'
}
