# Keeps the Mega-Bite server running: restarts it 5 s after any exit.
# Started at login by the "Mega-Bite" scheduled task (see install-task.ps1).
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$node = (Get-Command node -ErrorAction Stop).Source
while ($true) {
  & $node "$root\server\dist\index.js"
  Start-Sleep -Seconds 5
}
