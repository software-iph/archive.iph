# STEP 2 - run on the SERVER as administrator. Installs both systems in C:\IPH beside everything else.
# Touches no existing system: new folders, new databases with their own database users, nothing listening yet.
#
#   git clone https://github.com/software-iph/archive.iph.git C:\IPH\ARCHIVE-SYSTM
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\2-install-apps.ps1 -TransferDir "C:\IPH-TRANSFER_20261207_1500"
#
# What it does for each system:
#   1. gets the code into C:\IPH\<system> (clone from GitHub, or copy from the transfer folder)
#   2. copies server\.env (same JWT_SECRET) and sets HOST=127.0.0.1 (only nginx can reach the API)
#   3. creates a database user + database in PostgreSQL 18 and restores the data into it
#   4. copies the uploaded files
#   5. installs packages and builds the website
#
# Refuses to touch a database that already exists. -ReplaceDatabase drops and restores it again
# (only for a re-try before go-live: it deletes the data in that database on THIS server).
#
# Undo: Remove-Item C:\IPH\<system> -Recurse, and in pgAdmin drop the databases iph_* and users iph_*.

#Requires -RunAsAdministrator
param(
  [Parameter(Mandatory = $true)][string]$TransferDir,
  [switch]$ReplaceDatabase
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$psql = Join-Path $PgBin 'psql.exe'
$pgRestore = Join-Path $PgBin 'pg_restore.exe'
foreach ($f in $psql, $pgRestore, $NodeExe) { if (-not (Test-Path $f)) { throw "Not found: $f" } }
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'npm not found (install Node.js)' }
$TransferDir = (Resolve-Path $TransferDir).Path

New-Item -ItemType Directory -Force -Path $IphRoot, $LogDir | Out-Null
if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) { throw 'git not found' }

# PostgreSQL administrator password (typed by you, used only while this script runs)
Write-Host ''
$sec = Read-Host -AsSecureString "Password of the PostgreSQL user 'postgres' on THIS server (PostgreSQL 18)"
$pgAdminPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))

function Invoke-PgAdmin([string]$sql) {
  $env:PGPASSWORD = $pgAdminPass
  try { $r = & $psql -h localhost -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 -tAc $sql } finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
  if ($LASTEXITCODE -ne 0) { throw "psql failed: $sql" }
  $r
}
Invoke-PgAdmin 'SELECT 1' | Out-Null
Write-Ok 'connected to PostgreSQL 18'

function Invoke-Npm([string]$dir, [string[]]$npmArgs) {
  Push-Location $dir
  try { & npm.cmd @npmArgs; if ($LASTEXITCODE -ne 0) { throw "npm $($npmArgs -join ' ') failed in $dir" } } finally { Pop-Location }
}

foreach ($app in $Apps) {
  $from = Join-Path $TransferDir $app.Key
  $dir = Get-AppDir $app
  Write-Step "$($app.Repo)  ->  $dir"
  if (-not (Test-Path $from)) { throw "Not found in the transfer folder: $from" }

  # 1. code: from GitHub, or from the transfer folder
  if ($app.GitUrl) {
    if (Test-Path (Join-Path $dir '.git')) { Write-Ok 'code already cloned from GitHub' }
    else {
      & git.exe clone $app.GitUrl $dir
      if ($LASTEXITCODE -ne 0) { throw "git clone $($app.GitUrl) failed" }
      Write-Ok "code cloned from $($app.GitUrl)"
    }
  } else {
    robocopy (Join-Path $from 'code') $dir /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying code failed (robocopy $LASTEXITCODE)" }
    Write-Ok 'code copied from the transfer folder'
  }

  # 2. settings
  $envFile = Join-Path $dir 'server\.env'
  if (-not (Test-Path $envFile)) { Copy-Item (Join-Path $from 'server.env') $envFile }
  Set-EnvValue $envFile 'HOST' '127.0.0.1'
  Set-EnvValue $envFile 'PORT' "$($app.Port)"
  Write-Ok '.env (HOST=127.0.0.1)'

  # 3. database
  $dbName = (Get-DbInfo (Join-Path $from 'server.env')).Name
  $role = "iph_$($app.Key)"
  $exists = (Invoke-PgAdmin "SELECT 1 FROM pg_database WHERE datname = '$dbName'") -eq '1'
  if ($exists -and -not $ReplaceDatabase) {
    Write-Warn2 "database $dbName already exists: left as it is (use -ReplaceDatabase to restore it again)"
  } else {
    if ($exists) { Invoke-PgAdmin "DROP DATABASE $dbName WITH (FORCE)" | Out-Null; Write-Warn2 "dropped $dbName" }
    $rolePass = -join ((48..57) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
    if ((Invoke-PgAdmin "SELECT 1 FROM pg_roles WHERE rolname = '$role'") -eq '1') {
      Invoke-PgAdmin "ALTER ROLE $role WITH LOGIN PASSWORD '$rolePass'" | Out-Null
    } else {
      Invoke-PgAdmin "CREATE ROLE $role WITH LOGIN PASSWORD '$rolePass'" | Out-Null
    }
    Invoke-PgAdmin "CREATE DATABASE $dbName OWNER $role ENCODING 'UTF8' TEMPLATE template0" | Out-Null
    $env:PGPASSWORD = $rolePass
    & $pgRestore -h localhost -p 5432 -U $role -d $dbName --no-owner --no-privileges --exit-on-error (Join-Path $from 'database.dump')
    $code = $LASTEXITCODE
    Remove-Item Env:PGPASSWORD
    if ($code -ne 0) { throw "pg_restore into $dbName failed ($code)" }
    Set-EnvValue $envFile 'DATABASE_URL' "`"postgresql://${role}:$rolePass@localhost:5432/${dbName}?schema=public`""
    Write-Ok "database $dbName restored (owner $role; password saved in server\.env only)"
  }

  # 4. uploaded files
  if (Test-Path (Join-Path $from 'uploads')) {
    robocopy (Join-Path $from 'uploads') (Join-Path $dir 'server\uploads') /E /XO /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying uploads failed (robocopy $LASTEXITCODE)" }
    Write-Ok 'uploads'
  }

  # 5. packages and website build
  Invoke-Npm (Join-Path $dir 'server') @('ci', '--no-audit', '--no-fund')
  Invoke-Npm (Join-Path $dir 'server') @('exec', '--', 'prisma', 'generate')
  Invoke-Npm (Join-Path $dir 'client') @('ci', '--no-audit', '--no-fund')
  Invoke-Npm (Join-Path $dir 'client') @('run', 'build')
  Write-Ok "packages installed, website built in client\dist"
}
$pgAdminPass = $null

Write-Host ''
Write-Host 'Done. Both systems are installed but not running yet.' -ForegroundColor Green
Write-Host "Next: download WinSW-x64.exe to $WinSWExe and run step 3." -ForegroundColor Yellow
