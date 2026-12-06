# STEP 2 - run on the SERVER as administrator. Installs the systems in C:\IPH beside everything else.
# Touches no existing system: new folders, new databases with their own database users, nothing listening yet.
#
# Fresh start (empty databases, new settings):
#   git clone https://github.com/software-iph/archive.iph.git C:\IPH\ARCHIVE-SYSTM
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\2-install-apps.ps1 -Fresh
#
# Moving existing data (folder made by step 1 on the old computer):
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\2-install-apps.ps1 -TransferDir "C:\IPH-TRANSFER_..."
#
# For each system:
#   1. code into C:\IPH\<system>: cloned from GitHub, or copied from the transfer folder.
#      A system with no GitHub address and no transfer folder is skipped (installed later).
#   2. server\.env: new one with a new random JWT_SECRET (-Fresh), or the old one (same JWT_SECRET);
#      HOST=127.0.0.1 so only nginx can reach the API
#   3. database user + database in PostgreSQL 18: empty tables (-Fresh) or the old data restored
#   4. uploaded files (only when moving data)
#   5. packages installed, website built
#
# Refuses to touch a database that already exists. -ReplaceDatabase drops it and starts it again
# (only before go-live: it deletes the data in that database on THIS server).
#
# Undo: Remove-Item C:\IPH\<system> -Recurse, and in pgAdmin drop the databases iph_* and users iph_*.

#Requires -RunAsAdministrator
param(
  [string]$TransferDir = '',
  [switch]$Fresh,
  [switch]$ReplaceDatabase
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

if (-not $Fresh -and -not $TransferDir) { throw 'Use -Fresh (empty databases) or -TransferDir <folder from step 1>.' }
if ($Fresh -and $TransferDir) { Write-Warn2 '-Fresh: only the code of systems not on GitHub is taken from the transfer folder' }
$psql = Join-Path $PgBin 'psql.exe'
$pgRestore = Join-Path $PgBin 'pg_restore.exe'
foreach ($f in $psql, $pgRestore, $NodeExe) { if (-not (Test-Path $f)) { throw "Not found: $f" } }
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'npm not found (install Node.js)' }
if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) { throw 'git not found' }
if ($TransferDir) { $TransferDir = (Resolve-Path $TransferDir).Path }
New-Item -ItemType Directory -Force -Path $IphRoot, $LogDir | Out-Null

# Random letters/digits from the Windows crypto generator (for passwords and JWT_SECRET)
function New-Secret([int]$length) {
  $chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  $bytes = New-Object byte[] $length
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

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

# npm prints warnings on stderr: not an error
function Invoke-Npm([string]$dir, [string[]]$npmArgs) {
  Push-Location $dir
  $ErrorActionPreference = 'Continue'
  try { & npm.cmd @npmArgs; $code = $LASTEXITCODE } finally { Pop-Location; $ErrorActionPreference = 'Stop' }
  if ($code -ne 0) { throw "npm $($npmArgs -join ' ') failed in $dir" }
}

$installed = @()
foreach ($app in $Apps) {
  $from = if ($TransferDir) { Join-Path $TransferDir $app.Key } else { '' }
  $dir = Get-AppDir $app
  Write-Step "$($app.Repo)  ->  $dir"

  # 1. code
  if ($app.GitUrl) {
    if (Test-Path (Join-Path $dir '.git')) { Write-Ok 'code already cloned from GitHub' }
    else {
      & git.exe clone $app.GitUrl $dir
      if ($LASTEXITCODE -ne 0) { throw "git clone $($app.GitUrl) failed" }
      Write-Ok "code cloned from $($app.GitUrl)"
    }
  } elseif ($from -and (Test-Path (Join-Path $from 'code'))) {
    robocopy (Join-Path $from 'code') $dir /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying code failed (robocopy $LASTEXITCODE)" }
    Write-Ok 'code copied from the transfer folder'
  } elseif (Test-Path (Join-Path $dir 'server\package.json')) {
    Write-Ok 'code already in place'
  } else {
    Write-Warn2 "skipped: no GitHub address and no code in a transfer folder (install it later)"
    continue
  }

  # 2. settings
  $envFile = Join-Path $dir 'server\.env'
  $newEnv = -not (Test-Path $envFile)
  if ($newEnv) {
    if ($Fresh) {
      Copy-Item (Join-Path $dir 'server\.env.example') $envFile
      Set-EnvValue $envFile 'JWT_SECRET' "`"$(New-Secret 64)`""
      Write-Ok '.env created with a new random JWT_SECRET'
    } else {
      Copy-Item (Join-Path $from 'server.env') $envFile
      Write-Ok '.env copied (same JWT_SECRET)'
    }
  }
  Set-EnvValue $envFile 'HOST' '127.0.0.1'
  Set-EnvValue $envFile 'PORT' "$($app.Port)"
  Write-Ok '.env: HOST=127.0.0.1'

  # 3. database (name from the example settings, or from the old .env)
  $dbSource = if ($Fresh) { Join-Path $dir 'server\.env.example' } else { Join-Path $from 'server.env' }
  $dbName = (Get-DbInfo $dbSource).Name
  $role = "iph_$($app.Key)"
  $exists = (Invoke-PgAdmin "SELECT 1 FROM pg_database WHERE datname = '$dbName'") -eq '1'
  $createTables = $false
  if ($exists -and -not $ReplaceDatabase) {
    Write-Warn2 "database $dbName already exists: left as it is (use -ReplaceDatabase to start it again)"
  } else {
    if ($exists) { Invoke-PgAdmin "DROP DATABASE $dbName WITH (FORCE)" | Out-Null; Write-Warn2 "dropped $dbName" }
    $rolePass = New-Secret 32
    if ((Invoke-PgAdmin "SELECT 1 FROM pg_roles WHERE rolname = '$role'") -eq '1') {
      Invoke-PgAdmin "ALTER ROLE $role WITH LOGIN PASSWORD '$rolePass'" | Out-Null
    } else {
      Invoke-PgAdmin "CREATE ROLE $role WITH LOGIN PASSWORD '$rolePass'" | Out-Null
    }
    Invoke-PgAdmin "CREATE DATABASE $dbName OWNER $role ENCODING 'UTF8' TEMPLATE template0" | Out-Null
    Set-EnvValue $envFile 'DATABASE_URL' "`"postgresql://${role}:$rolePass@localhost:5432/${dbName}?schema=public`""
    if ($Fresh) {
      $createTables = $true
      Write-Ok "database $dbName created (owner $role; password saved in server\.env only)"
    } else {
      $env:PGPASSWORD = $rolePass
      & $pgRestore -h localhost -p 5432 -U $role -d $dbName --no-owner --no-privileges --exit-on-error (Join-Path $from 'database.dump')
      $code = $LASTEXITCODE
      Remove-Item Env:PGPASSWORD
      if ($code -ne 0) { throw "pg_restore into $dbName failed ($code)" }
      Write-Ok "database $dbName restored (owner $role; password saved in server\.env only)"
    }
  }

  # 4. uploaded files
  if (-not $Fresh -and (Test-Path (Join-Path $from 'uploads'))) {
    robocopy (Join-Path $from 'uploads') (Join-Path $dir 'server\uploads') /E /XO /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copying uploads failed (robocopy $LASTEXITCODE)" }
    Write-Ok 'uploads'
  }

  # 5. packages, tables, website
  Invoke-Npm (Join-Path $dir 'server') @('ci', '--no-audit', '--no-fund')
  if ($createTables) {
    Invoke-Npm (Join-Path $dir 'server') @('exec', '--', 'prisma', 'db', 'push', '--skip-generate')
    Write-Ok 'empty tables created'
  }
  Invoke-Npm (Join-Path $dir 'server') @('exec', '--', 'prisma', 'generate')
  Invoke-Npm (Join-Path $dir 'client') @('ci', '--no-audit', '--no-fund')
  Invoke-Npm (Join-Path $dir 'client') @('run', 'build')
  Write-Ok 'packages installed, website built in client\dist'
  $installed += $app
}
$pgAdminPass = $null

Write-Host ''
Write-Host "Done. Installed: $(($installed | ForEach-Object { $_.Repo }) -join ', '). Not running yet." -ForegroundColor Green
if ($Fresh -and ($installed | Where-Object { $_.Key -eq 'archive' })) {
  Write-Host 'Create the first main admin of the archive (your own email, name and password):' -ForegroundColor Yellow
  Write-Host '   cd C:\IPH\ARCHIVE-SYSTM\server' -ForegroundColor Yellow
  Write-Host '   npm run create-admin -- "admin@example.com" "Name" "a-strong-password"' -ForegroundColor Yellow
}
Write-Host 'Next: step 3.' -ForegroundColor Yellow
