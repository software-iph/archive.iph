# Backs up the archive: the database (compressed dump) and the uploaded files.
# Run by hand or every night by the "IPH Archive Backup" scheduled task (see install-backup-task.ps1).
#
#   powershell -ExecutionPolicy Bypass -File scripts\backup-archive.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\backup-archive.ps1 -BackupDir "D:\ArchiveBackups"
#
# Database dumps older than -KeepDays are deleted. Files are copied, never deleted from the backup.
# Restore a dump with:  pg_restore --clean --if-exists -d <DATABASE_URL> archive_db_YYYYMMDD_HHMM.dump

param(
  [string]$BackupDir = (Join-Path $PSScriptRoot "..\backups"),
  [int]$KeepDays = 30
)

$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "..")
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$BackupDir = (Resolve-Path $BackupDir).Path
$logFile = Join-Path $BackupDir "backup-log.txt"
$stamp = Get-Date -Format "yyyyMMdd_HHmm"

function Write-Log([string]$text) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $text"
  Add-Content -Path $logFile -Value $line -Encoding UTF8
  Write-Output $line
}

try {
  # --- database settings from server\.env ---
  $envFile = Join-Path $root "server\.env"
  $line = Get-Content $envFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
  if (-not $line) { throw "DATABASE_URL not found in $envFile" }
  $url = ($line -replace '^\s*DATABASE_URL\s*=\s*', '').Trim().Trim('"').Trim("'")
  if ($url -notmatch '^postgres(?:ql)?://([^:]+):([^@]*)@([^:/]+)(?::(\d+))?/([^?]+)') { throw "DATABASE_URL has an unexpected format" }
  $dbUser = [Uri]::UnescapeDataString($Matches[1])
  $dbPass = [Uri]::UnescapeDataString($Matches[2])
  $dbHost = $Matches[3]
  $dbPort = if ($Matches[4]) { $Matches[4] } else { "5432" }
  $dbName = $Matches[5]

  # --- find pg_dump (newest PostgreSQL install) ---
  $pgDump = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe" -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Directory.Parent.Name -replace '\D', '') } -Descending | Select-Object -First 1
  if (-not $pgDump) { throw "pg_dump.exe not found under C:\Program Files\PostgreSQL" }

  # --- 1. database ---
  $dumpFile = Join-Path $BackupDir "archive_db_$stamp.dump"
  $env:PGPASSWORD = $dbPass
  & $pgDump.FullName -h $dbHost -p $dbPort -U $dbUser -d $dbName -F c -f $dumpFile
  $code = $LASTEXITCODE
  Remove-Item Env:PGPASSWORD
  if ($code -ne 0) { throw "pg_dump failed with exit code $code" }
  $size = [math]::Round((Get-Item $dumpFile).Length / 1KB)
  Write-Log "Database saved: $(Split-Path $dumpFile -Leaf) ($size KB)"

  # --- 2. uploaded files (copy new and changed files only) ---
  $uploads = Join-Path $root "server\uploads"
  $filesBackup = Join-Path $BackupDir "uploads"
  if (Test-Path $uploads) {
    robocopy $uploads $filesBackup /E /XO /R:2 /W:5 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying uploaded files failed (robocopy exit code $LASTEXITCODE)" }
    $count = (Get-ChildItem $filesBackup -Recurse -File -ErrorAction SilentlyContinue | Measure-Object).Count
    Write-Log "Files copied to uploads\ ($count files in backup)"
  } else {
    Write-Log "No uploads folder yet, nothing to copy"
  }

  # --- 3. remove old database dumps ---
  $old = Get-ChildItem $BackupDir -Filter "archive_db_*.dump" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) }
  foreach ($f in $old) { Remove-Item $f.FullName; Write-Log "Removed old backup $($f.Name)" }

  Write-Log "Backup finished OK"
  exit 0
} catch {
  Write-Log "BACKUP FAILED: $($_.Exception.Message)"
  exit 1
}
