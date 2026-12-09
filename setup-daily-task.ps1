$ErrorActionPreference = 'Stop'

$Workspace = "c:\Users\Faheem\Downloads\Youtube Automation"
$ScriptPath = Join-Path $Workspace "daily-autopilot.mjs"
$NodeExe = (Get-Command node).Source

$Action = New-ScheduledTaskAction -Execute $NodeExe -Argument "`"$ScriptPath`" --run-today --upload --privacy scheduled" -WorkingDirectory $Workspace
$Trigger = New-ScheduledTaskTrigger -Daily -At "2:00PM"
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Register-ScheduledTask -TaskName "RandomStarsDailyYouTube" -Action $Action -Trigger $Trigger -Settings $Settings -Description "Daily multi-topic YouTube relaxation video & Short generator/uploader for Random stars." -Force
Write-Host "Registered Windows Scheduled Task 'RandomStarsDailyYouTube' for 2:00 PM daily."
