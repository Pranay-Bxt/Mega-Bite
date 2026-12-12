# Registers a per-user scheduled task that starts Calorie OS at login, with no window.
# Run from the repo:  powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path "$root\server\dist\index.js")) { throw "Build first: npm run build" }

$ps = (Get-Command powershell.exe).Source
$action = New-ScheduledTaskAction -Execute "conhost.exe" `
  -Argument "--headless `"$ps`" -NoProfile -ExecutionPolicy Bypass -File `"$root\scripts\run-server.ps1`"" `
  -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName "Calorie OS" -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName "Calorie OS"
Write-Host "Installed and started. Check: http://127.0.0.1:3000/api/health"
