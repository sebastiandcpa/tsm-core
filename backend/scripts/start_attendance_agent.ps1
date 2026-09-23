param(
    [string]$Config,
    [switch]$InstallStartup,
    [switch]$RunScheduled
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
if (-not $Config) { $Config = Join-Path $repo '.env.attendance' }
$Config = (Resolve-Path -LiteralPath $Config).Path
$agentScript = Join-Path $PSScriptRoot 'attendance_hikvision_agent.py'
$supervisorScript = Join-Path $PSScriptRoot 'supervise_attendance_agent.py'
$outLog = Join-Path $PSScriptRoot 'attendance_agent.log'
$errLog = Join-Path $PSScriptRoot 'attendance_agent_error.log'
$taskName = 'TSM Control de asistencia'

function Find-AgentPython {
    $candidates = @(
        (Join-Path $repo '.venv/Scripts/python.exe'),
        (Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs/Python/Python312/python.exe')
    )
    $fromPath = Get-Command python -ErrorAction SilentlyContinue
    if ($fromPath -and $fromPath.Source) { $candidates += $fromPath.Source }
    foreach ($candidate in $candidates) {
        if (-not (Test-Path -LiteralPath $candidate)) { continue }
        try {
            & $candidate -c 'import sys' *> $null
            if ($LASTEXITCODE -eq 0) { return $candidate }
        } catch { continue }
    }
    throw 'No hay un Python funcional para el agente. Instala Python 3.12 o repara el entorno .venv.'
}
$python = Find-AgentPython

# No credenciales en argumentos, tareas programadas ni logs.
if ($InstallStartup) {
    $launcher = $PSCommandPath
    $arguments = '-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "{0}" -Config "{1}" -RunScheduled' -f $launcher, $Config
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name)
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description 'Entrega las marcaciones de Hikvision a TSM Core al iniciar sesión.' -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName
    Write-Output 'Inicio automático configurado y agente iniciado. Windows lo mantendrá activo al iniciar sesión.'
    return
}

if ($RunScheduled) {
    Set-Location -LiteralPath $repo
    & $python -u $supervisorScript --env-file $Config
    exit $LASTEXITCODE
}

$scheduled = try { Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue } catch { $null }
if ($scheduled -and $scheduled.State -eq 'Running') {
    Write-Output 'El agente ya está activo mediante el inicio automático.'
    return
}

$running = try { Get-CimInstance Win32_Process | Where-Object {
    $_.Name -match '^python(w)?\.exe$' -and $_.CommandLine -like "*$agentScript*"
} } catch { $null }
if ($running) {
    Write-Output 'El agente ya está ejecutándose.'
} else {
    $arguments = '-u "{0}" --env-file "{1}"' -f $agentScript, $Config
    $process = Start-Process -FilePath $python -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
    Write-Output "Agente iniciado (proceso $($process.Id)). Consulta Terminales para verificar la conexión."
}
