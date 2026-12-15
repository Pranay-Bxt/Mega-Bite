# Puts a "Mega-Bite" icon on the desktop that opens the app in its own window (no browser bars).
# Run from the repo:  powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
# Optional: -Url to open another address (default http://localhost:3000).
param([string]$Url = 'http://localhost:3000')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

# 1. Make a Windows icon (.ico) from the app's own 512 px icon, resized to 256 px.
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile("$root\web\public\icon-512.png")
$bmp = New-Object System.Drawing.Bitmap 256, 256
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($src, 0, 0, 256, 256)
$g.Dispose(); $src.Dispose()
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
$png = $ms.ToArray()

New-Item -ItemType Directory -Force "$root\data" | Out-Null
$ico = "$root\data\mega-bite.ico"
$w = New-Object System.IO.BinaryWriter([System.IO.File]::Create($ico))
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]1)             # header: icon, 1 image
$w.Write([Byte]0); $w.Write([Byte]0); $w.Write([Byte]0); $w.Write([Byte]0) # 256x256, no palette
$w.Write([UInt16]1); $w.Write([UInt16]32)                                   # planes, bits per pixel
$w.Write([UInt32]$png.Length); $w.Write([UInt32]22)                          # size, offset
$w.Write($png); $w.Close()

# 2. Find a browser that can open a page as its own app window.
$browser = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { throw 'Neither Microsoft Edge nor Google Chrome was found.' }

# 3. The shortcut. Named "Mega-Bite App" so it doesn't look like the project folder of the same name.
$lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Mega-Bite App.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = $browser
$s.Arguments = "--app=$Url"
$s.IconLocation = "$ico,0"
$s.Description = 'Open Mega-Bite'
$s.WorkingDirectory = $root
$s.Save()
"Desktop icon ready: $lnk"
"Opens $Url in its own window. Delete the icon to remove it."
