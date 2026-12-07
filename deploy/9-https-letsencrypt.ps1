# STEP 9 - HTTPS with a real certificate (Let's Encrypt) for https://archive.iph-ly.com
# Secure on every device (PCs, phones), nothing to install on them. Renews itself.
#
# Run on the SERVER in PowerShell as administrator (it asks you one thing at ns.ly, then waits):
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\9-https-letsencrypt.ps1
#
# First time:
#   1. installs the PowerShell module Posh-ACME (from the PowerShell Gallery) for all users
#   2. registers with acme-dns ($AcmeDnsServer) and shows ONE CNAME record to add at ns.ly,
#      then waits until ns.ly shows it (added once, never touched again)
#   3. gets the certificate from Let's Encrypt (checked through that CNAME: nothing on the server
#      is opened to the internet; the archive stays reachable only inside the company network)
#   4. copies it to C:\IPH\ssl\le-archive.crt/.key, switches nginx to HTTPS, restarts nginx (a few seconds)
#   5. creates the task "IPH Certificate Renew" (every day 03:30, as SYSTEM): renews about 30 days
#      before the end, by itself. Log: C:\IPH\logs\cert-renew.log
# Running it again is safe (it re-uses the account, the registration and the certificate).
#
# -Renew  what the scheduled task runs (renew if due, install if changed). Never switches HTTPS on after -Undo.
# -Undo   back to plain http (the certificate and the task stay; run without -Undo to turn HTTPS on again).

#Requires -RunAsAdministrator
param([switch]$Renew, [switch]$Undo)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$liveConf = Join-Path $NginxDir 'conf\iph-apps.conf'
$httpsOff = Join-Path $SslDir 'https-off'
$regFile = Join-Path $LeDir 'acme-dns-registration.json'
$recordName = "_acme-challenge.$PublicHost"
$taskName = 'IPH Certificate Renew'

# ---------- helpers ----------

# Copy the right site config to nginx, test it, restart nginx. On a failed test everything is put back.
function Update-Nginx([string[]]$restoreFiles) {
  $source = Join-Path $PSScriptRoot (Get-SiteConf)
  $backup = "$liveConf.before-$(Get-Date -Format 'yyyyMMdd_HHmmss')"
  if (Test-Path $liveConf) { Copy-Item $liveConf $backup }
  Copy-Item $source $liveConf -Force
  $test = Test-NginxConfig
  if (-not $test.Ok) {
    if (Test-Path $backup) { Copy-Item $backup $liveConf -Force }
    foreach ($f in $restoreFiles) { if (Test-Path "$f.old") { Copy-Item "$f.old" $f -Force } }
    Write-Host $test.Text
    throw 'nginx config test failed: the old config and certificate were put back. Nothing changed.'
  }
  if ((Get-Service $NginxService -ErrorAction SilentlyContinue).StartType -eq 'Automatic') {
    Restart-Service $NginxService
    Start-Sleep -Seconds 2
    Write-Ok "nginx restarted ($(Split-Path $source -Leaf))"
  } else {
    Write-Warn2 'nginx is not switched on yet (step 4); the config will be used when it starts'
  }
}

function Import-PoshAcme {
  New-Item -ItemType Directory -Force -Path $LeDir | Out-Null
  # account key, acme-dns password and certificates live here: administrators and SYSTEM only
  & icacls.exe $SslDir /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' /T /Q | Out-Null
  # one place for the admin who runs step 9 and for SYSTEM (the renew task)
  $env:POSHACME_HOME = $LeDir
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  if (-not (Get-Module -ListAvailable -Name Posh-ACME)) {
    if ($Renew) { throw 'Posh-ACME is not installed. Run step 9 once by hand.' }
    Write-Step 'Installing Posh-ACME (PowerShell Gallery, for all users)'
    $nuget = Get-PackageProvider -ListAvailable -Name NuGet -ErrorAction SilentlyContinue | Where-Object { $_.Version -ge [version]'2.8.5.201' }
    if (-not $nuget) { Install-PackageProvider -Name NuGet -MinimumVersion 2.8.5.201 -Scope AllUsers -Force | Out-Null }
    Install-Module -Name Posh-ACME -Scope AllUsers -Force
  }
  Import-Module Posh-ACME -ErrorAction Stop
  Write-Ok "Posh-ACME $((Get-Module Posh-ACME).Version), data in $LeDir"
  Set-PAServer LE_PROD
}

# Copy the certificate to the fixed files nginx uses; only when it changed. Returns $true if nginx was updated.
function Install-LeCert($cert, [switch]$TurnOn) {
  $chain = [IO.File]::ReadAllText($cert.FullChainFile)
  $key = [IO.File]::ReadAllText($cert.KeyFile)
  $same = (Test-Path $LeCrt) -and (Test-Path $LeKey) -and ([IO.File]::ReadAllText($LeCrt) -eq $chain) -and ([IO.File]::ReadAllText($LeKey) -eq $key)
  if ($TurnOn) { Remove-Item $httpsOff -ErrorAction SilentlyContinue }
  $confOk = (Test-Path $liveConf) -and ([IO.File]::ReadAllText($liveConf) -eq [IO.File]::ReadAllText((Join-Path $PSScriptRoot (Get-SiteConf))))
  if ($same -and $confOk) { Write-Ok "certificate already installed (valid until $($cert.NotAfter.ToString('yyyy-MM-dd')))"; return $false }
  foreach ($f in $LeCrt, $LeKey) { if (Test-Path $f) { Copy-Item $f "$f.old" -Force } }
  $utf8 = New-Object Text.UTF8Encoding($false)
  [IO.File]::WriteAllText($LeCrt, $chain, $utf8)
  [IO.File]::WriteAllText($LeKey, $key, $utf8)
  Write-Ok "certificate saved: $LeCrt (valid until $($cert.NotAfter.ToString('yyyy-MM-dd')))"
  Update-Nginx @($LeCrt, $LeKey)
  return $true
}

# ---------- -Undo ----------
if ($Undo) {
  Write-Step 'UNDO: back to http'
  Set-Content -Path $httpsOff -Value "HTTPS switched off by step 9 -Undo on $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  Update-Nginx @()
  Write-Ok "the archive is on http again (http://$PublicHost, http://$ServerIp)"
  Write-Host 'The certificate and the renew task stay; run step 9 without -Undo to turn HTTPS on again.' -ForegroundColor Yellow
  return
}

# ---------- -Renew (scheduled task) ----------
if ($Renew) {
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $log = Join-Path $LogDir 'cert-renew.log'
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 2MB) { Move-Item $log "$log.old" -Force }
  Start-Transcript -Path $log -Append | Out-Null
  try {
    Import-PoshAcme
    $new = Submit-Renewal -MainDomain $PublicHost -WarningAction Continue
    if ($new) { Write-Ok "renewed: valid until $($new.NotAfter.ToString('yyyy-MM-dd'))" }
    $cert = Get-PACertificate -MainDomain $PublicHost
    if (-not $cert) { throw "No certificate for $PublicHost. Run step 9 by hand." }
    Install-LeCert $cert | Out-Null
  } catch {
    Write-Host "RENEW FAILED: $($_.Exception.Message)"
    Stop-Transcript | Out-Null
    exit 1
  }
  Stop-Transcript | Out-Null
  exit 0
}

# ---------- first time / again by hand ----------
Import-PoshAcme

Write-Step "DNS: $PublicHost"
$ns = @((Resolve-DnsName ($PublicHost -replace '^[^.]+\.', '') -Type NS -Server 8.8.8.8 -DnsOnly | Where-Object Type -eq 'NS').NameHost)
if (-not $ns) { throw "Cannot find the DNS servers of $($PublicHost -replace '^[^.]+\.', '')" }
$a = @((Resolve-DnsName $PublicHost -Type A -Server $ns[0] -DnsOnly -ErrorAction SilentlyContinue | Where-Object Type -eq 'A').IPAddress)
if ($a -contains $ServerIp) { Write-Ok "$PublicHost -> $ServerIp" }
else { Write-Warn2 "$PublicHost points to '$($a -join ', ')', not $ServerIp. Fix the A record at ns.ly (the certificate still works, the name will not)." }

# Let's Encrypt account (no e-mail: Let's Encrypt no longer sends expiry mails, and the renew task + health check watch it)
if (-not (Get-PAAccount)) {
  Write-Step "Let's Encrypt account"
  Write-Host "   Let's Encrypt terms: https://letsencrypt.org/repository/  (the free certificate service)"
  $answer = Read-Host '   Type YES to agree to them and continue'
  if ($answer -ne 'YES') { throw 'Stopped: the terms were not accepted. Nothing changed.' }
  New-PAAccount -AcceptTOS | Out-Null
  Write-Ok 'account created'
}

# acme-dns registration: made once, kept in $regFile
Write-Step "acme-dns registration ($AcmeDnsServer)"
if (Test-Path $regFile) {
  $reg = Get-Content $regFile -Raw | ConvertFrom-Json
  Write-Ok 'already registered'
} else {
  $reg = Invoke-RestMethod -Method Post -Uri "https://$AcmeDnsServer/register" -UseBasicParsing
  if (-not $reg.fulldomain) { throw "acme-dns did not answer as expected: $($reg | ConvertTo-Json -Compress)" }
  $reg | ConvertTo-Json | Set-Content -Path $regFile -Encoding UTF8
  Write-Ok 'registered'
}

# The one CNAME record, checked on the domain's own DNS servers (what Let's Encrypt looks at)
function Test-Cname {
  foreach ($server in $ns) {
    $r = Resolve-DnsName $recordName -Type CNAME -Server $server -DnsOnly -ErrorAction SilentlyContinue | Where-Object Type -eq 'CNAME'
    if (-not $r -or ($r.NameHost.TrimEnd('.') -ne $reg.fulldomain.TrimEnd('.'))) { return $false }
  }
  return $true
}
if (Test-Cname) { Write-Ok "CNAME $recordName -> $($reg.fulldomain)" }
else {
  Write-Host ''
  Write-Host '   Add this record at ns.ly (DNS of iph-ly.com), once:' -ForegroundColor Yellow
  Write-Host ''
  Write-Host "      Name:     _acme-challenge.$($PublicHost -replace '\.iph-ly\.com$', '')      (full name: $recordName)" -ForegroundColor Yellow
  Write-Host '      Type:     CNAME' -ForegroundColor Yellow
  Write-Host "      Content:  $($reg.fulldomain)" -ForegroundColor Yellow
  Write-Host '      TTL:      360' -ForegroundColor Yellow
  Write-Host ''
  Write-Host '   Waiting until it shows on the DNS servers of iph-ly.com (checks every 20 s, up to 60 min; Ctrl+C stops,' -ForegroundColor Yellow
  Write-Host '   run step 9 again later to continue)...' -ForegroundColor Yellow
  $until = (Get-Date).AddMinutes(60)
  while (-not (Test-Cname)) {
    if ((Get-Date) -gt $until) { throw "The CNAME is not visible after 60 minutes. Check it at ns.ly, then run step 9 again." }
    Write-Host '.' -NoNewline
    Start-Sleep -Seconds 20
  }
  Write-Host ''
  Write-Ok "CNAME $recordName -> $($reg.fulldomain)"
}

# Certificate (a new one only if there is none, or it ends within 30 days)
Write-Step "Certificate for $PublicHost"
$cert = $null
if (Get-PAOrder -MainDomain $PublicHost) { $cert = Get-PACertificate -MainDomain $PublicHost }
if ($cert -and $cert.NotAfter -gt (Get-Date).AddDays(30)) {
  Write-Ok "have one, valid until $($cert.NotAfter.ToString('yyyy-MM-dd'))"
} else {
  $pluginArgs = @{
    ACMEServer       = $AcmeDnsServer
    ACMERegistration = @{ $recordName = @($reg.subdomain, $reg.username, $reg.password, $reg.fulldomain) }
  }
  Write-Host '   asking Let''s Encrypt (about 1 minute)...'
  $cert = New-PACertificate -Domain $PublicHost -AcceptTOS -Plugin AcmeDns -PluginArgs $pluginArgs -DnsSleep 30 -Force
  if (-not $cert) { $cert = Get-PACertificate -MainDomain $PublicHost }
  if (-not $cert) { throw 'No certificate came back (see the messages above).' }
  Write-Ok "issued, valid until $($cert.NotAfter.ToString('yyyy-MM-dd'))"
}

Write-Step 'Switching nginx to HTTPS'
Install-LeCert $cert -TurnOn | Out-Null

if (-not (Get-NetFirewallRule -DisplayName 'IPH nginx HTTPS 443' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'IPH nginx HTTPS 443' -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow -Profile Any | Out-Null
  Write-Ok 'firewall: inbound TCP 443 allowed'
}

Write-Step "Scheduled task '$taskName' (every day 03:30)"
$ps = "$env:windir\System32\WindowsPowerShell\v1.0\powershell.exe"
$action = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$KitDir\9-https-letsencrypt.ps1`" -Renew"
$trigger = New-ScheduledTaskTrigger -Daily -At '03:30'
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
  -Description "Renews the Let's Encrypt certificate of $PublicHost when due. Log: C:\IPH\logs\cert-renew.log" -Force | Out-Null
Write-Ok 'created'

Write-Step "Test https://$PublicHost/"
try {
  $res = Invoke-WebRequest "https://$PublicHost/" -UseBasicParsing -TimeoutSec 15
  Write-Ok "answered $($res.StatusCode) with a trusted certificate"
} catch { Write-Warn2 "test from the server failed: $($_.Exception.Message) (try it from a PC)" }

Write-Host ''
Write-Host "Done. The archive is on https://$PublicHost (secure on every device)." -ForegroundColor Green
Write-Host "Old addresses (http://$ServerIp, http://${ServerIp}:5174, http://$PublicHost) are sent there." -ForegroundColor Green
