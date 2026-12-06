# STEP 6b (HTTPS without IT) - run on the SERVER as administrator, after step 6.
# Instead of IT signing with IPH-Root-CA, this makes our own small certificate authority
# "IPH Apps Local CA" and signs the request from step 6 with it.
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\6b-https-own-ca.ps1
#
# Then run step 7 with the files it prints. Each PC installs IPH-Apps-CA.crt once.
#
# Safety: the CA is LOCKED to our names (name constraints): it can only vouch for
# archive.iph.local, coding.iph.local and 172.18.75.33. Even if its key were stolen it could
# not fake any other site, so trusting it on a PC is low-risk.
# Its key stays in C:\IPH\ssl\ca (administrators and SYSTEM only). CA valid 10 years,
# server certificate 825 days (the longest phones accept). Renew: run this again (same CA).

#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$csr = Join-Path $SslDir 'iph-apps.csr'
$caDir = Join-Path $SslDir 'ca'
$caKey = Join-Path $caDir 'iph-apps-ca.key'
$caCrt = Join-Path $SslDir 'IPH-Apps-CA.crt'
$cer = Join-Path $SslDir 'iph-apps.cer'
if (-not (Test-Path $OpenSsl)) { throw "OpenSSL not found at $OpenSsl" }
if (-not (Test-Path $csr)) { throw "No request yet: run step 6 first ($csr)" }

function Invoke-OpenSsl([string[]]$sslArgs) {
  $ErrorActionPreference = 'Continue'
  $out = & $OpenSsl @sslArgs 2>&1 | ForEach-Object { "$_" }
  $script:lastCode = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  ($out -join "`n")
}

New-Item -ItemType Directory -Force -Path $caDir | Out-Null   # inherits admin/SYSTEM-only from C:\IPH\ssl

# ---------- 1. the CA (once) ----------
if (Test-Path $caKey) {
  Write-Ok "CA already exists: $caCrt"
} else {
  Write-Step 'Creating "IPH Apps Local CA" (locked to our names)'
  $permitted = (($CertNames | ForEach-Object { "permitted;DNS:$_" }) + "permitted;IP:$ServerIp/255.255.255.255") -join ', '
  $cnf = Join-Path $caDir 'ca.cnf'
  $config = @"
[req]
prompt             = no
default_md         = sha256
distinguished_name = dn
x509_extensions    = ca_ext

[dn]
CN = IPH Apps Local CA
O  = IPH

[ca_ext]
basicConstraints     = critical, CA:TRUE, pathlen:0
keyUsage             = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints      = critical, $permitted
"@
  [IO.File]::WriteAllText($cnf, $config, (New-Object Text.UTF8Encoding($false)))
  Invoke-OpenSsl @('req', '-x509', '-newkey', 'rsa:3072', '-nodes', '-keyout', $caKey, '-out', $caCrt, '-days', '3650', '-config', $cnf) | Out-Null
  if ($lastCode -ne 0 -or -not (Test-Path $caCrt)) { throw 'openssl could not create the CA' }
  Write-Ok "CA certificate (give to PCs): $caCrt"
  Write-Ok "CA key (never leaves this server): $caKey"
}

# ---------- 2. sign our request ----------
Write-Step 'Signing the request from step 6'
$extFile = Join-Path $caDir 'leaf.cnf'
$leafExt = @"
basicConstraints       = critical, CA:FALSE
authorityKeyIdentifier = keyid
"@
[IO.File]::WriteAllText($extFile, $leafExt, (New-Object Text.UTF8Encoding($false)))
$out = Invoke-OpenSsl @('x509', '-req', '-in', $csr, '-CA', $caCrt, '-CAkey', $caKey, '-CAcreateserial',
  '-days', '825', '-sha256', '-copy_extensions', 'copy', '-extfile', $extFile, '-out', $cer)
if ($lastCode -ne 0) { Write-Host $out; throw 'openssl could not sign the request' }
Write-Ok "server certificate: $cer"

$thumb = (New-Object Security.Cryptography.X509Certificates.X509Certificate2($caCrt)).Thumbprint
Write-Host ''
Write-Host 'Next, turn HTTPS on:' -ForegroundColor Yellow
Write-Host "   powershell -ExecutionPolicy Bypass -File $PSScriptRoot\7-https-install.ps1 -CertFile $cer -CaFile $caCrt" -ForegroundColor Yellow
Write-Host ''
Write-Host "PCs install:  $caCrt" -ForegroundColor Yellow
Write-Host "Its thumbprint (check it on each PC): $thumb" -ForegroundColor Yellow
