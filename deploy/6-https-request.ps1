# STEP 6 (HTTPS, part 1) - run on the SERVER as administrator. Changes nothing that is running.
# Makes the private key (stays on this server) and a certificate request for:
#   archive.iph.local, coding.iph.local and 172.18.75.33
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\6-https-request.ps1
#
# Then give C:\IPH\ssl\iph-apps.csr to IT, to be signed by the company CA "IPH-Root-CA"
# (Web Server template). On a computer that can reach the CA they run:
#   certreq -submit -attrib "CertificateTemplate:WebServer" iph-apps.csr iph-apps.cer
# and give back iph-apps.cer. Then run step 7.
#
# -Force makes a new key and request (only if the old request was lost or names changed).

#Requires -RunAsAdministrator
param([switch]$Force)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

if (-not (Test-Path $OpenSsl)) { throw "OpenSSL not found at $OpenSsl (it comes with Git for Windows)" }
$key = Join-Path $SslDir 'iph-apps.key'
$csr = Join-Path $SslDir 'iph-apps.csr'
$cnf = Join-Path $SslDir 'iph-apps-request.cnf'

if ((Test-Path $key) -and -not $Force) {
  Write-Ok "A key already exists: $key"
  if (Test-Path $csr) { Write-Ok "The request is: $csr  (give this file to IT)" }
  Write-Host 'Use -Force only to make a new key and request.' -ForegroundColor Yellow
  return
}

# Folder readable by administrators and SYSTEM only (it holds the private key)
New-Item -ItemType Directory -Force -Path $SslDir | Out-Null
& icacls.exe $SslDir /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' | Out-Null
Write-Ok "$SslDir (administrators and SYSTEM only)"

$san = (($CertNames | ForEach-Object { "DNS:$_" }) + "IP:$ServerIp") -join ', '
$config = @"
[req]
prompt             = no
default_md         = sha256
distinguished_name = dn
req_extensions     = ext

[dn]
CN = $($CertNames[0])
O  = IPH

[ext]
subjectAltName   = $san
keyUsage         = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
"@
[IO.File]::WriteAllText($cnf, $config, (New-Object Text.UTF8Encoding($false)))

$ErrorActionPreference = 'Continue'   # openssl prints progress on stderr
& $OpenSsl req -new -newkey rsa:2048 -nodes -keyout $key -out $csr -config $cnf 2>&1 | Out-Null
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($code -ne 0 -or -not (Test-Path $csr)) { throw 'openssl could not make the request' }

Write-Ok "private key: $key  (never give this file to anyone)"
Write-Ok "request:     $csr"
Write-Host ''
Write-Host 'Names in the request:' -ForegroundColor Cyan
& $OpenSsl req -in $csr -noout -text 2>$null | Select-String -Pattern 'Subject:|DNS:' | ForEach-Object { '   ' + $_.Line.Trim() }
Write-Host ''
Write-Host "Next: give $csr to IT (signed by IPH-Root-CA, Web Server template)." -ForegroundColor Yellow
Write-Host 'Put the file they return in C:\IPH\ssl\ and run step 7.' -ForegroundColor Yellow
