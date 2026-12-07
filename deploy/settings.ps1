# Settings for the IPH server kit. Every script loads this file.
# Change the values here if a path on the server is different.

# Where the two systems live on the server.
$IphRoot = 'C:\IPH'

# The two systems. Port = API port (local only). HostName = the local domain name.
# GitUrl: the server gets the code from GitHub (clone once, then update.ps1 pulls).
# No GitUrl: the code comes in the transfer folder from step 1.
$Apps = @(
  @{ Key = 'archive'; Repo = 'ARCHIVE-SYSTM'; Port = 3002; HostName = 'archive.iph.local'; Service = 'iph-archive-server'; Display = 'IPH Archive Server'; GitUrl = 'https://github.com/software-iph/archive.iph.git' },
  @{ Key = 'coding';  Repo = 'CODE-SYSTM2';   Port = 3001; HostName = 'coding.iph.local';  Service = 'iph-coding-server';  Display = 'IPH Coding Server';  GitUrl = '' }
)

# PostgreSQL 18 on the server. Always use these full paths: the "psql" in PATH belongs to BioTime.
$PgBin     = 'C:\Program Files\PostgreSQL\18\bin'
$PgService = 'postgresql-x64-18'

# nginx (already installed on the server) and the new service that runs it.
$NginxDir     = 'C:\nginx-1.30.2'
$NginxService = 'iph-nginx'
$OldNginxService = 'nginxauto'   # the old, stopped nginx service: disabled at the switch, restored by -Undo

# Node.js
$NodeExe = 'C:\Program Files\nodejs\node.exe'

# This kit on the server (it comes with the archive repository).
$KitDir = 'C:\IPH\ARCHIVE-SYSTM\deploy'

# WinSW (runs programs as Windows services). Download WinSW-x64.exe to this path.
$WinSWExe = 'C:\IPH\tools\WinSW-x64.exe'

# Backups
$BackupDir     = 'C:\IPH\backups'
$BackupCopyDir = ''        # second copy on another disk or a network share, e.g. 'D:\IPH-Backups' or '\\nas\iph-backups'
$KeepDays      = 30

# HTTPS. The certificate is signed by the company CA "IPH-Root-CA" (same CA as bio/ossd/... .iph.local).
$ServerIp      = '172.18.75.33'
$CertNames     = @('archive.iph.local', 'coding.iph.local')     # names in the certificate (+ $ServerIp)
$SslDir        = 'C:\IPH\ssl'                                   # iph-apps.key (private), iph-apps.crt, iph-apps.csr
$OpenSsl       = 'C:\Program Files\Git\usr\bin\openssl.exe'     # comes with Git for Windows
$CompanyRootCa = 'C:\nginx-1.30.2\SSL\hostercer\ca.pem'         # IPH-Root-CA certificate (public)

# HTTPS with a public certificate (Let's Encrypt, step 9) for the real domain.
# DNS at ns.ly: "archive" A 172.18.75.33, and (step 9 tells you) a CNAME for _acme-challenge.archive.
$PublicHost    = 'archive.iph-ly.com'
$LeDir         = 'C:\IPH\ssl\letsencrypt'                       # Posh-ACME data: account, acme-dns registration, certificates
$LeCrt         = 'C:\IPH\ssl\le-archive.crt'                    # certificate + chain used by nginx
$LeKey         = 'C:\IPH\ssl\le-archive.key'                    # private key used by nginx
$AcmeDnsServer = 'auth.acme-dns.io'                             # answers the Let's Encrypt DNS check for us (renewal without touching DNS)

# Logs (services, health check)
$LogDir = 'C:\IPH\logs'

# Server-only changes go in C:\IPH\settings.local.ps1 (not in GitHub, so "git pull" never conflicts).
# Example content:   $BackupCopyDir = 'D:\IPH-Backups'
$localSettings = 'C:\IPH\settings.local.ps1'
if (Test-Path $localSettings) { . $localSettings }

# ---------- helpers ----------

function Get-AppDir($app) { Join-Path $IphRoot $app.Repo }

# Systems installed on this server (step 2 done: server\.env exists).
function Get-InstalledApps { @($Apps | Where-Object { Test-Path (Join-Path (Get-AppDir $_) 'server\.env') }) }

# Read DATABASE_URL from a server\.env file -> user, password, host, port, database.
function Get-DbInfo([string]$envFile) {
  $line = Get-Content $envFile -Encoding UTF8 | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
  if (-not $line) { throw "DATABASE_URL not found in $envFile" }
  $url = ($line -replace '^\s*DATABASE_URL\s*=\s*', '').Trim().Trim('"').Trim("'")
  if ($url -notmatch '^postgres(?:ql)?://([^:]+):([^@]*)@([^:/]+)(?::(\d+))?/([^?]+)') { throw "DATABASE_URL in $envFile has an unexpected format" }
  [pscustomobject]@{
    User = [Uri]::UnescapeDataString($Matches[1])
    Pass = [Uri]::UnescapeDataString($Matches[2])
    Host = $Matches[3]
    Port = $(if ($Matches[4]) { $Matches[4] } else { '5432' })
    Name = $Matches[5]
  }
}

# Set KEY=value in a .env file (replace the line, or add it at the end).
function Set-EnvValue([string]$envFile, [string]$key, [string]$value) {
  $lines = @(Get-Content $envFile -Encoding UTF8)
  $found = $false
  $lines = @($lines | ForEach-Object {
    if ($_ -match "^\s*#?\s*$key\s*=") { if (-not $found) { $found = $true; "$key=$value" } } else { $_ }
  })
  if (-not $found) { $lines += "$key=$value" }
  # UTF-8 without BOM (a BOM would break the first setting name)
  [IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object Text.UTF8Encoding($false)))
}

# nginx -t: checks the config. On Windows it also tries to open the ports, so while IIS still holds
# port 80 (before step 4) it fails with "bind() ... failed" even when the config is fine.
# Returns @{ Ok; PortBusy; Text }: Ok = config is correct; PortBusy = only the port was the problem.
function Test-NginxConfig {
  $exe = Join-Path $NginxDir 'nginx.exe'
  Push-Location $NginxDir
  try { $text = (cmd.exe /c "`"$exe`" -t 2>&1") -join "`n"; $code = $LASTEXITCODE } finally { Pop-Location }
  $syntaxOk = $text -match 'syntax is ok'
  $emerg = @($text -split "`n" | Where-Object { $_ -match '\[emerg\]' })
  $onlyBind = $emerg.Count -gt 0 -and -not ($emerg | Where-Object { $_ -notmatch 'bind\(\) to .* failed' })
  [pscustomobject]@{
    Ok       = ($code -eq 0) -or ($syntaxOk -and $onlyBind)
    PortBusy = ($code -ne 0) -and $syntaxOk -and $onlyBind
    Text     = $text
  }
}

# Which site config nginx should use now (file in deploy\nginx\):
#   C:\IPH\ssl\https-off exists (step 7/9 -Undo) -> plain http
#   Let's Encrypt certificate (step 9)            -> iph-apps-le.conf     (https://archive.iph-ly.com)
#   own/company CA certificate (step 7)           -> iph-apps-https.conf
#   nothing                                       -> iph-apps.conf        (http)
function Get-SiteConf {
  if (Test-Path (Join-Path $SslDir 'https-off')) { return 'nginx\iph-apps.conf' }
  if ((Test-Path $LeCrt) -and (Test-Path $LeKey)) { return 'nginx\iph-apps-le.conf' }
  if (Test-Path (Join-Path $SslDir 'iph-apps.crt')) { return 'nginx\iph-apps-https.conf' }
  return 'nginx\iph-apps.conf'
}

function Write-Step([string]$text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Write-Ok([string]$text)   { Write-Host "   OK  $text" -ForegroundColor Green }
function Write-Warn2([string]$text) { Write-Host "   !!  $text" -ForegroundColor Yellow }
