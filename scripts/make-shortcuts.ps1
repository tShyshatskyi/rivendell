# Makes "Rivendell" shortcuts with the app's icon on the desktop and in the Start menu, pointing at Rivendell.cmd in
# this folder. Rivendell.cmd runs it once per install (the .shortcuts-made file remembers); run it yourself to make
# them again. A shortcut that already exists is left alone.
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\make-shortcuts.ps1
param([string[]]$Folders) # for testing: make the shortcuts in these folders instead
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$shell = New-Object -ComObject WScript.Shell
$made = @()
if (-not $Folders) { $Folders = @([Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Programs")) }
foreach ($folder in $Folders) {
  if (-not $folder -or -not (Test-Path $folder)) { continue }
  $lnk = Join-Path $folder "Rivendell.lnk"
  if (Test-Path $lnk) { continue }
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath = Join-Path $root "Rivendell.cmd"
  $s.WorkingDirectory = $root
  $s.IconLocation = (Join-Path $root "assets\icon\rivendell-sapling.ico") + ",0"
  $s.WindowStyle = 7 # the console starts minimized; the app opens in the browser
  $s.Description = "Rivendell, a visual tutor on a whiteboard"
  $s.Save()
  $made += $lnk
}
if ($made.Count) { Write-Host "Made shortcuts: $($made -join ', ')" }
