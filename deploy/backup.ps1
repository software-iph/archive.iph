# Nightly backup of both IPH systems (scheduled task "IPH Backup", 02:00, runs as SYSTEM).
# Run by hand any time:  powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\backup.ps1
#
# Saves into $BackupDir (settings.ps1):
#   db\<system>_YYYYMMDD_HHMM.dump     database (pg_dump), kept $KeepDays days
#   uploads\<system>\                  uploaded files (new and changed files are added, nothing removed)
#   config\YYYYMMDD_HHMM\              server .env files and nginx config, kept $KeepDays days
#   backup-log.txt, last-success.txt
# Then copies everything to $BackupCopyDir (another disk / network share) if it is set.
#
# The backup holds passwords (.env) and all data: keep the folder readable by administrators only.
#
# Restore a database (replaces its data):
#   & "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" --clean --if-exists --no-owner -d "<DATABASE_URL without ?schema=public>" db\archive_YYYYMMDD_HHMM.dump

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

New-Item -ItemType Directory -Force -Path $BackupDir, (Join-Path $BackupDir 'db'), (Join-Path $BackupDir 'config') | Out-Null
$logFile = Join-Path $BackupDir 'backup-log.txt'
$stamp = Get-Date -Format 'yyyyMMdd_HHmm'
function Write-Log([string]$text) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $text"
  Add-Content -Path $logFile -Value $line -Encoding UTF8
  Write-Output $line
}

$errors = @()
$pgDump = Join-Path $PgBin 'pg_dump.exe'

foreach ($app in $Apps) {
  $dir = Get-AppDir $app
  $envFile = Join-Path $dir 'server\.env'
  if (-not (Test-Path $envFile)) { continue }   # system not installed on this computer
  try {
    # 1. database
    $db = Get-DbInfo $envFile
    $dump = Join-Path $BackupDir "db\$($app.Key)_$stamp.dump"
    $env:PGPASSWORD = $db.Pass
    & $pgDump -h $db.Host -p $db.Port -U $db.User -d $db.Name -F c -f $dump
    $code = $LASTEXITCODE
    Remove-Item Env:PGPASSWORD
    if ($code -ne 0) { throw "pg_dump of $($db.Name) failed ($code)" }
    Write-Log "$($app.Key): database saved $(Split-Path $dump -Leaf) ($([math]::Round((Get-Item $dump).Length / 1KB)) KB)"

    # 2. uploaded files
    $uploads = Join-Path $dir 'server\uploads'
    if (Test-Path $uploads) {
      robocopy $uploads (Join-Path $BackupDir "uploads\$($app.Key)") /E /XO /R:2 /W:5 /NFL /NDL /NJH /NJS /NP | Out-Null
      if ($LASTEXITCODE -ge 8) { throw "copying uploads failed (robocopy $LASTEXITCODE)" }
      Write-Log "$($app.Key): uploads copied"
    }

    # 3. settings
    $cfg = Join-Path $BackupDir "config\$stamp"
    New-Item -ItemType Directory -Force -Path $cfg | Out-Null
    Copy-Item $envFile (Join-Path $cfg "$($app.Key).env")
  } catch {
    $errors += "$($app.Key): $($_.Exception.Message)"
    Write-Log "FAILED $($app.Key): $($_.Exception.Message)"
  }
}

# nginx config
try {
  $cfg = Join-Path $BackupDir "config\$stamp"
  New-Item -ItemType Directory -Force -Path $cfg | Out-Null
  if (Test-Path (Join-Path $NginxDir 'conf')) { Copy-Item (Join-Path $NginxDir 'conf') (Join-Path $cfg 'nginx-conf') -Recurse -Force }
} catch { $errors += "nginx config: $($_.Exception.Message)" }

# remove old dumps and config copies
$limit = (Get-Date).AddDays(-$KeepDays)
Get-ChildItem (Join-Path $BackupDir 'db') -Filter '*.dump' | Where-Object { $_.LastWriteTime -lt $limit } | ForEach-Object { Remove-Item $_.FullName; Write-Log "removed old $($_.Name)" }
Get-ChildItem (Join-Path $BackupDir 'config') -Directory | Where-Object { $_.LastWriteTime -lt $limit } | ForEach-Object { Remove-Item $_.FullName -Recurse; Write-Log "removed old config $($_.Name)" }

# second copy
if ($BackupCopyDir) {
  try {
    robocopy $BackupDir $BackupCopyDir /E /XO /R:2 /W:10 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy $LASTEXITCODE" }
    Get-ChildItem (Join-Path $BackupCopyDir 'db') -Filter '*.dump' -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $limit } | Remove-Item
    Get-ChildItem (Join-Path $BackupCopyDir 'config') -Directory -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $limit } | Remove-Item -Recurse
    Write-Log "copied to $BackupCopyDir"
  } catch {
    $errors += "second copy: $($_.Exception.Message)"
    Write-Log "FAILED second copy to ${BackupCopyDir}: $($_.Exception.Message)"
  }
} else {
  Write-Log 'no second copy set ($BackupCopyDir in settings.ps1)'
}

if ($errors.Count -eq 0) {
  Set-Content -Path (Join-Path $BackupDir 'last-success.txt') -Value (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
  Write-Log 'Backup finished OK'
  exit 0
}
Write-Log "Backup finished WITH ERRORS: $($errors -join ' | ')"
exit 1
