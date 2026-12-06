# UPDATE - run on the SERVER as administrator after you push changes to GitHub.
# For each system that has a GitUrl (settings.ps1):
#   1. backup first (stops if the backup fails)
#   2. git pull from GitHub (stops if nothing new)
#   3. builds the new website beside the old one (the site keeps working meanwhile)
#   4. stops the service, installs packages, updates the database tables (prisma db push), starts it again
#   5. puts the new website in place and checks that it answers
# Downtime: about 1 minute.
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\update.ps1
#
# Go back to an older version (the update log prints the previous commit):
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\update.ps1 -ToCommit <commit>
# (Database tables are not rolled back; restore the backup taken at step 1 if needed.)

#Requires -RunAsAdministrator
param(
  [string]$ToCommit = '',
  [switch]$SkipBackup
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$log = Join-Path $LogDir 'update.log'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
function Write-Log([string]$text) { Add-Content -Path $log -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $text" -Encoding UTF8; Write-Host "   $text" }

# Run a program; stderr is not an error (git and npm print progress there).
function Invoke-Tool([string]$dir, [string]$exe, [string[]]$toolArgs) {
  Push-Location $dir
  $ErrorActionPreference = 'Continue'
  try { & $exe @toolArgs; $code = $LASTEXITCODE } finally { Pop-Location; $ErrorActionPreference = 'Stop' }
  if ($code -ne 0) { throw "$exe $($toolArgs -join ' ') failed ($code) in $dir" }
}
function Wait-Port([int]$port, [int]$seconds = 60) {
  for ($i = 0; $i -lt $seconds; $i++) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

$gitApps = @($Apps | Where-Object { $_.GitUrl })
if ($gitApps.Count -eq 0) { Write-Host 'No system has a GitUrl in settings.ps1.'; exit 0 }

# ---------- 1. backup ----------
if (-not $SkipBackup) {
  Write-Step 'Backup before updating'
  & "$env:windir\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'backup.ps1') | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Backup failed, nothing was updated. See $BackupDir\backup-log.txt" }
  Write-Ok 'backup done'
}

foreach ($app in $gitApps) {
  $dir = Get-AppDir $app
  $server = Join-Path $dir 'server'
  $client = Join-Path $dir 'client'
  Write-Step "$($app.Repo)"

  # ---------- 2. get the code ----------
  $before = (& git.exe -C $dir rev-parse --short HEAD).Trim()
  Invoke-Tool $dir 'git.exe' @('fetch', '--quiet', 'origin')
  if ($ToCommit) {
    Invoke-Tool $dir 'git.exe' @('reset', '--hard', $ToCommit)
  } else {
    $branch = (& git.exe -C $dir rev-parse --abbrev-ref HEAD).Trim()
    $new = (& git.exe -C $dir rev-list --count "HEAD..origin/$branch").Trim()
    if ($new -eq '0') { Write-Ok "already up to date ($before)"; continue }
    Write-Host "   $new new change(s):"
    & git.exe -C $dir log --oneline "HEAD..origin/$branch" | ForEach-Object { Write-Host "     $_" }
    Invoke-Tool $dir 'git.exe' @('merge', '--ff-only', "origin/$branch")
  }
  $after = (& git.exe -C $dir rev-parse --short HEAD).Trim()
  Write-Log "$($app.Key): $before -> $after   (to go back: update.ps1 -ToCommit $before)"

  # ---------- 3. build the website beside the old one ----------
  Invoke-Tool $client 'npm.cmd' @('ci', '--no-audit', '--no-fund')
  Invoke-Tool $client 'npm.cmd' @('exec', '--', 'tsc', '-b')
  Invoke-Tool $client 'npm.cmd' @('exec', '--', 'vite', 'build', '--outDir', 'dist-next', '--emptyOutDir')
  Write-Ok 'new website built'

  # ---------- 4. server: stop, packages, database tables, start ----------
  Stop-Service $app.Service
  try {
    Invoke-Tool $server 'npm.cmd' @('ci', '--no-audit', '--no-fund')
    # adds new tables/columns; refuses (and stops the update) if a change would delete data
    Invoke-Tool $server 'npm.cmd' @('exec', '--', 'prisma', 'db', 'push', '--skip-generate')
    Invoke-Tool $server 'npm.cmd' @('exec', '--', 'prisma', 'generate')
  } finally {
    Start-Service $app.Service
  }
  if (-not (Wait-Port $app.Port)) { throw "$($app.Service) did not start: see $LogDir\$($app.Service). To go back: update.ps1 -ToCommit $before" }
  Write-Ok "server running again on port $($app.Port)"

  # ---------- 5. swap the website ----------
  $dist = Join-Path $client 'dist'; $next = Join-Path $client 'dist-next'; $old = Join-Path $client 'dist-old'
  if (Test-Path $old) { Remove-Item $old -Recurse -Force }
  if (Test-Path $dist) { Rename-Item $dist 'dist-old' }
  Rename-Item $next 'dist'
  Write-Ok 'new website in place'
  Write-Log "$($app.Key): updated to $after OK"
}

Write-Host ''
Write-Host 'Update finished. Open the site and press Ctrl+F5 once.' -ForegroundColor Green
