# Creates (or updates) the Windows scheduled task "IPH Archive Backup" that runs
# backup-archive.ps1 every night. If the computer is off at that time, it runs at the next start.
#
#   powershell -ExecutionPolicy Bypass -File scripts\install-backup-task.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\install-backup-task.ps1 -At "01:30" -BackupDir "D:\ArchiveBackups"
#
# Remove it with:  Unregister-ScheduledTask -TaskName "IPH Archive Backup" -Confirm:$false

param(
  [string]$At = "02:00",
  [string]$BackupDir = ""
)

$script = (Resolve-Path (Join-Path $PSScriptRoot "backup-archive.ps1")).Path
$taskArgs = "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
if ($BackupDir) { $taskArgs += " -BackupDir `"$BackupDir`"" }

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $taskArgs
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName "IPH Archive Backup" -Action $action -Trigger $trigger -Settings $settings `
  -Description "Nightly backup of the archive database and uploaded files" -Force | Out-Null

Write-Output "Scheduled task 'IPH Archive Backup' runs every day at $At."
