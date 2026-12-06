# STEP 7 (HTTPS, part 2) - run on the SERVER as administrator, with the certificate IT signed.
# Checks the certificate, switches nginx to HTTPS and restarts it (a few seconds).
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\7-https-install.ps1 -CertFile C:\IPH\ssl\iph-apps.cer
#
# Checks before changing anything:
#   - the certificate belongs to our private key (made by step 6)
#   - it is signed by the CA (-CaFile; default IPH-Root-CA = $CompanyRootCa) and is valid now
#   - it contains archive.iph.local and 172.18.75.33
# If IT also gives an intermediate CA certificate, pass it with -ChainFile.
# With our own CA from step 6b:  -CaFile C:\IPH\ssl\IPH-Apps-CA.crt
#
# UNDO (back to plain http):
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\7-https-install.ps1 -Undo

#Requires -RunAsAdministrator
param(
  [string]$CertFile = '',
  [string]$ChainFile = '',
  [string]$CaFile = '',
  [switch]$Undo
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$key = Join-Path $SslDir 'iph-apps.key'
$crt = Join-Path $SslDir 'iph-apps.crt'
$liveConf = Join-Path $NginxDir 'conf\iph-apps.conf'

function Use-NginxConf([string]$source) {
  $backup = "$liveConf.before-$(Get-Date -Format 'yyyyMMdd_HHmmss')"
  if (Test-Path $liveConf) { Copy-Item $liveConf $backup }
  Copy-Item $source $liveConf -Force
  $test = Test-NginxConfig
  if (-not $test.Ok) {
    if (Test-Path $backup) { Copy-Item $backup $liveConf -Force }
    Write-Host $test.Text
    throw 'nginx config test failed: the old config was put back. Nothing changed.'
  }
  if ((Get-Service $NginxService -ErrorAction SilentlyContinue).StartType -eq 'Automatic') {
    Restart-Service $NginxService
    Start-Sleep -Seconds 2
    Write-Ok 'nginx restarted with the new config'
  } else {
    Write-Warn2 'nginx is not switched on yet (step 4); the config will be used when it starts'
  }
}

# Run openssl; returns its output as text. stderr is not a PowerShell error.
function Invoke-OpenSsl([string[]]$sslArgs) {
  $ErrorActionPreference = 'Continue'
  $out = & $OpenSsl @sslArgs 2>&1 | ForEach-Object { "$_" }
  $script:lastCode = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  ($out -join "`n")
}

if ($Undo) {
  Write-Step 'UNDO: back to http'
  Use-NginxConf (Join-Path $PSScriptRoot 'nginx\iph-apps.conf')
  Set-Content -Path (Join-Path $SslDir 'https-off') -Value "HTTPS switched off by step 7 -Undo on $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  Write-Ok 'archive is on http again (http://archive.iph.local, http://172.18.75.33:5174)'
  Write-Host "The certificate stays in $SslDir; step 7 with -CertFile turns HTTPS on again." -ForegroundColor Yellow
  return
}

if (-not $CaFile) { $CaFile = $CompanyRootCa }
if (-not $CertFile) { throw 'Give the certificate from IT: -CertFile C:\IPH\ssl\iph-apps.cer' }
foreach ($f in $OpenSsl, $key, $CertFile, $CaFile) { if (-not (Test-Path $f)) { throw "Not found: $f" } }

# ---------- 1. read the certificate (PEM or DER) ----------
Write-Step 'Checking the certificate'
$pem = Join-Path $SslDir 'iph-apps-leaf.pem'
$head = [IO.File]::ReadAllText((Resolve-Path $CertFile).Path)
if ($head -match '-----BEGIN CERTIFICATE-----') { Copy-Item $CertFile $pem -Force }
else {
  Invoke-OpenSsl @('x509', '-inform', 'DER', '-in', $CertFile, '-out', $pem) | Out-Null
  if ($lastCode -ne 0) { throw "Cannot read $CertFile (not a PEM or DER certificate)" }
}

# ---------- 2. matches our key ----------
$certPub = Invoke-OpenSsl @('x509', '-in', $pem, '-noout', '-pubkey')
$keyPub = Invoke-OpenSsl @('pkey', '-in', $key, '-pubout')
if ($certPub.Trim() -ne $keyPub.Trim()) { throw 'This certificate does not belong to the key made by step 6. Ask IT to sign C:\IPH\ssl\iph-apps.csr.' }
Write-Ok 'belongs to our private key'

# ---------- 3. signed by IPH-Root-CA, valid now ----------
$verifyArgs = @('verify', '-CAfile', $CaFile)
if ($ChainFile) { $verifyArgs += @('-untrusted', $ChainFile) }
$verify = Invoke-OpenSsl ($verifyArgs + $pem)
if ($lastCode -ne 0) { Write-Host $verify; throw "The certificate is not signed by $CaFile, or has expired (see above). If IT gave an intermediate CA file, add -ChainFile." }
$caName = (New-Object Security.Cryptography.X509Certificates.X509Certificate2((Resolve-Path $CaFile).Path)).GetNameInfo('SimpleName', $false)
Write-Ok "signed by $caName and valid"
$dates = Invoke-OpenSsl @('x509', '-in', $pem, '-noout', '-enddate')
Write-Ok ($dates -replace 'notAfter=', 'valid until ')

# ---------- 4. names ----------
$text = Invoke-OpenSsl @('x509', '-in', $pem, '-noout', '-ext', 'subjectAltName')
foreach ($need in @("DNS:$($CertNames[0])", "IP Address:$ServerIp")) {
  if ($text -notmatch [regex]::Escape($need)) { throw "The certificate does not contain $need. Ask IT to keep the names from the request (Web Server template)." }
}
$names = ((($text -split "`n") | Select-Object -Skip 1) -join ' ').Trim()
Write-Ok "names: $names"

# ---------- 5. install: our certificate + chain, then nginx ----------
$parts = @([IO.File]::ReadAllText($pem).Trim())
if ($ChainFile) { $parts += [IO.File]::ReadAllText((Resolve-Path $ChainFile).Path).Trim() }
[IO.File]::WriteAllText($crt, (($parts -join "`n") + "`n"), (New-Object Text.UTF8Encoding($false)))
# the CA certificate PCs must trust (public)
$isCompanyCa = (Test-Path $CompanyRootCa) -and ((Resolve-Path $CaFile).Path -eq (Resolve-Path $CompanyRootCa).Path)
$pcCaFile = Join-Path $SslDir $(if ($isCompanyCa) { 'IPH-Root-CA.crt' } else { Split-Path $CaFile -Leaf })
if ((Resolve-Path $CaFile).Path -ne $pcCaFile) { Copy-Item $CaFile $pcCaFile -Force }
Write-Ok "certificate saved: $crt"

Write-Step 'Switching nginx to HTTPS'
Remove-Item (Join-Path $SslDir 'https-off') -ErrorAction SilentlyContinue
Use-NginxConf (Join-Path $PSScriptRoot 'nginx\iph-apps-https.conf')

# firewall 443 (5174 and 80 are already open from step 3)
if (-not (Get-NetFirewallRule -DisplayName 'IPH nginx HTTPS 443' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'IPH nginx HTTPS 443' -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow -Profile Any | Out-Null
  Write-Ok 'firewall: inbound TCP 443 allowed'
}

Write-Host ''
Write-Host 'Done. The archive is on:' -ForegroundColor Green
Write-Host "   https://$($CertNames[0])" -ForegroundColor Green
Write-Host "   https://${ServerIp}:5174" -ForegroundColor Green
Write-Host "Each PC must trust $caName once (see the README, 'HTTPS on each PC')." -ForegroundColor Yellow
Write-Host "File to install on PCs: $pcCaFile" -ForegroundColor Yellow
Write-Host "Thumbprint: $((New-Object Security.Cryptography.X509Certificates.X509Certificate2($pcCaFile)).Thumbprint)" -ForegroundColor Yellow
