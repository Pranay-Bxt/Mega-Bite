# Stops and removes the "Mega-Bite" scheduled task (data is left untouched).
Stop-ScheduledTask -TaskName "Mega-Bite" -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "Mega-Bite" -Confirm:$false -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server\dist\index.js*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Write-Host "Removed."
