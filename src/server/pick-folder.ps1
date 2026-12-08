# The PC's own folder picker, on top of the browser. Prints the chosen folder, or nothing when it is closed.
param([string]$Title = "Choose a folder", [string]$Start = "")
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
$owner.ShowInTaskbar = $false
$owner.WindowState = "Minimized"
$owner.Show()
$owner.Hide()
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = $Title
$d.ShowNewFolderButton = $true
try { $d.UseDescriptionForTitle = $true } catch {}
if ($Start -and (Test-Path -LiteralPath $Start)) { $d.SelectedPath = $Start }
if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }
$owner.Dispose()
