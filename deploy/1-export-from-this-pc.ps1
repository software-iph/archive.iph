# STEP 1 - run on the CURRENT computer (where the systems run today). Changes nothing here.
# Collects into one folder: databases, uploaded files, .env files, and the code of systems not on GitHub.
#
#   powershell -ExecutionPolicy Bypass -File deploy\1-export-from-this-pc.ps1
#   powershell -ExecutionPolicy Bypass -File deploy\1-export-from-this-pc.ps1 -OutDir "E:\IPH-TRANSFER"
#
# The folder contains passwords (.env files). Move it by USB or a private share and delete it after step 2.

param(
  [string]$SourceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,   # folder that holds CODE-SYSTM2 and ARCHIVE-SYSTM
  [string]$OutDir = (Join-Path ([Environment]::GetFolderPath('Desktop')) ("IPH-TRANSFER_" + (Get-Date -Format 'yyyyMMdd_HHmm')))
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

# pg_dump of the newest PostgreSQL on this computer
$pgDump = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' -ErrorAction SilentlyContinue |
  Sort-Object { [int]($_.Directory.Parent.Name -replace '\D', '') } -Descending | Select-Object -First 1
if (-not $pgDump) { throw 'pg_dump.exe not found under C:\Program Files\PostgreSQL' }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Write-Step "Export to $OutDir"

foreach ($app in $Apps) {
  $src = Join-Path $SourceRoot $app.Repo
  if (-not (Test-Path $src)) { throw "Not found: $src" }
  $dst = Join-Path $OutDir $app.Key
  New-Item -ItemType Directory -Force -Path $dst | Out-Null
  Write-Step "$($app.Repo)"

  # 1. code: only for a system that is not on GitHub (the server clones the others)
  if (-not $app.GitUrl) {
    robocopy $src (Join-Path $dst 'code') /E /XD node_modules dist uploads backups .git /XF .env /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying code failed (robocopy $LASTEXITCODE)" }
    Write-Ok 'code'
  } else { Write-Ok "code: the server gets it from GitHub" }

  # 2. database
  $envFile = Join-Path $src 'server\.env'
  $db = Get-DbInfo $envFile
  $env:PGPASSWORD = $db.Pass
  & $pgDump.FullName -h $db.Host -p $db.Port -U $db.User -d $db.Name -F c -f (Join-Path $dst 'database.dump')
  $code = $LASTEXITCODE
  Remove-Item Env:PGPASSWORD
  if ($code -ne 0) { throw "pg_dump of $($db.Name) failed ($code)" }
  Write-Ok "database $($db.Name) ($([math]::Round((Get-Item (Join-Path $dst 'database.dump')).Length / 1KB)) KB)"

  # 3. uploaded files
  $uploads = Join-Path $src 'server\uploads'
  if (Test-Path $uploads) {
    robocopy $uploads (Join-Path $dst 'uploads') /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying uploads failed (robocopy $LASTEXITCODE)" }
    $n = (Get-ChildItem (Join-Path $dst 'uploads') -Recurse -File | Measure-Object).Count
    Write-Ok "uploads ($n files)"
  } else { Write-Warn2 'no uploads folder' }

  # 4. settings (JWT_SECRET must stay the same, or everyone sets up the authenticator again)
  Copy-Item $envFile (Join-Path $dst 'server.env')
  Write-Ok 'server .env'
}

Write-Host ''
Write-Host "Done. Copy this folder to the server:  $OutDir" -ForegroundColor Green
Write-Host 'It contains passwords: delete it from the USB / share after step 2.' -ForegroundColor Yellow
