# Stops and removes the "Calorie OS" scheduled task (data is left untouched).
Stop-ScheduledTask -TaskName "Calorie OS" -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "Calorie OS" -Confirm:$false -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server\dist\index.js*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Write-Host "Removed."
