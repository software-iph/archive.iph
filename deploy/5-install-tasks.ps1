# STEP 5 - run on the SERVER as administrator. Creates the two scheduled tasks (run as SYSTEM: no one needs to be signed in):
#   "IPH Backup"        every night at 02:00 (or at the next start if the server was off)
#   "IPH Health Check"  at startup and every 5 minutes
# Then runs one backup now, so you can see it works.
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\5-install-tasks.ps1
#
# Undo:  Unregister-ScheduledTask -TaskName "IPH Backup" -Confirm:$false
#        Unregister-ScheduledTask -TaskName "IPH Health Check" -Confirm:$false

#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$ps = "$env:windir\System32\WindowsPowerShell\v1.0\powershell.exe"
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest

Write-Step 'IPH Backup (02:00 every night)'
$action = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$KitDir\backup.ps1`""
$trigger = New-ScheduledTaskTrigger -Daily -At '02:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'IPH Backup' -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
  -Description 'Backs up both IPH systems (databases, uploads, settings). Log: C:\IPH\backups\backup-log.txt' -Force | Out-Null
Write-Ok 'created'

Write-Step 'IPH Health Check (every 5 minutes)'
$action = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$KitDir\health-check.ps1`""
$every5 = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 5)
$atStart = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 4) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'IPH Health Check' -Action $action -Trigger @($every5, $atStart) -Principal $principal -Settings $settings `
  -Description 'Restarts IPH services that stopped or do not answer. Log: C:\IPH\logs\health.log' -Force | Out-Null
Write-Ok 'created'

Write-Step 'Running one backup now'
& $ps -NoProfile -ExecutionPolicy Bypass -File "$KitDir\backup.ps1"
if ($LASTEXITCODE -eq 0) { Write-Ok "backup OK - see $BackupDir" } else { Write-Warn2 "backup had errors - see $BackupDir\backup-log.txt" }
if (-not $BackupCopyDir) { Write-Warn2 'No second copy is set. Put a path in $BackupCopyDir in settings.ps1 (another disk or a network share).' }
