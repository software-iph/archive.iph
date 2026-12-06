# STEP 4 - run on the SERVER as administrator, AFTER WORKING HOURS. About 1 minute.
# Gives port 80 to nginx: stops only IIS's "Default Web Site" (it shows the IIS welcome page) and starts iph-nginx.
# Naas-FRQ-Web (IIS, port 5204) and every other system are not touched.
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\4-switch-port80.ps1
#
# UNDO (back to exactly how it was):
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\4-switch-port80.ps1 -Undo
#
# Note: when nginx starts, the other names already in nginx.conf (ossd, bio, itsupport, signature)
# start answering again too. Tell their owners.

#Requires -RunAsAdministrator
param([switch]$Undo)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$appcmd = "$env:windir\system32\inetsrv\appcmd.exe"
$site = 'Default Web Site'

function Get-Port80 { Get-NetTCPConnection -State Listen -LocalPort 80 -ErrorAction SilentlyContinue }

# Ask nginx for a page as if the browser typed http://<name><path>. Returns the HTTP status (0 = no answer).
function Get-SiteStatus([string]$hostName, [string]$path = '/') {
  try {
    $req = [Net.HttpWebRequest]::Create("http://127.0.0.1$path")
    $req.Host = $hostName
    $req.Timeout = 10000
    $res = $req.GetResponse(); $code = [int]$res.StatusCode; $res.Close(); return $code
  } catch [Net.WebException] {
    if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
    return 0
  }
}

function Restore-IIS {
  & $appcmd set site /site.name:"$site" /serverAutoStart:true | Out-Null
  & $appcmd start site /site.name:"$site" | Out-Null
  if (Get-Service $OldNginxService -ErrorAction SilentlyContinue) { & sc.exe config $OldNginxService start= auto | Out-Null }
}

if ($Undo) {
  Write-Step 'UNDO: nginx off, IIS Default Web Site back on port 80'
  if (Get-Service $NginxService -ErrorAction SilentlyContinue) {
    Stop-Service $NginxService -ErrorAction SilentlyContinue
    Set-Service $NginxService -StartupType Manual
    Write-Ok "$NginxService stopped (Manual)"
  }
  Restore-IIS
  Start-Sleep -Seconds 2
  if (Get-Port80) { Write-Ok "IIS '$site' is on port 80 again" } else { Write-Warn2 'nothing is listening on port 80 - start the site in IIS Manager' }
  return
}

# ---------- checks before changing anything ----------
Write-Step 'Checks'
$installedApps = Get-InstalledApps
if ($installedApps.Count -eq 0) { throw 'No system installed yet. Nothing was changed.' }
foreach ($app in $installedApps) {
  if ((Get-Service $app.Service).Status -ne 'Running') { throw "$($app.Service) is not running (step 3). Nothing was changed." }
}
Write-Ok "IPH services running: $(($installedApps | ForEach-Object { $_.Service }) -join ', ')"
# (port 80 is still IIS's here, so "port busy" is expected)
$test = Test-NginxConfig
if (-not $test.Ok) { Write-Host $test.Text; throw 'nginx config test failed. Nothing was changed.' }
Write-Ok 'nginx config is correct'

# ---------- switch ----------
Write-Step "Stopping IIS '$site' (Naas-FRQ-Web keeps running)"
& $appcmd stop site /site.name:"$site" | Out-Null
& $appcmd set site /site.name:"$site" /serverAutoStart:false | Out-Null
Start-Sleep -Seconds 2
if (Get-Port80) {
  Write-Warn2 'port 80 is still in use by another program after stopping the site:'
  Get-Port80 | ForEach-Object { "   pid $($_.OwningProcess) $((Get-Process -Id $_.OwningProcess).ProcessName)" }
  Write-Warn2 'putting IIS back and stopping here. Run  netsh http show servicestate  and send the result.'
  Restore-IIS
  exit 1
}
Write-Ok 'port 80 is free'

if (Get-Service $OldNginxService -ErrorAction SilentlyContinue) {
  & sc.exe config $OldNginxService start= disabled | Out-Null
  Write-Ok "old service $OldNginxService disabled (it would fight for port 80)"
}
Set-Service $NginxService -StartupType Automatic
Start-Service $NginxService
Start-Sleep -Seconds 3

# ---------- test ----------
Write-Step 'Test'
$failed = $false
foreach ($app in $installedApps) {
  $page = Get-SiteStatus $app.HostName '/'
  $api = Get-SiteStatus $app.HostName '/api/auth/me'
  # website must be 200; the API must answer (401 = needs login, which is correct), not 502/504/0
  if ($page -eq 200 -and $api -ne 0 -and $api -lt 500) { Write-Ok "$($app.HostName): website $page, API $api" }
  else { Write-Warn2 "$($app.HostName): website $page, API $api"; $failed = $true }
}
if ($failed) {
  Write-Warn2 'A test failed. To go back:  4-switch-port80.ps1 -Undo   (or look at C:\nginx-1.30.2\logs\error.log)'
  exit 1
}
Write-Host ''
Write-Host 'Done. nginx answers on port 80.' -ForegroundColor Green
Write-Host 'Until IT adds the DNS names, test from one PC by adding to C:\Windows\System32\drivers\etc\hosts:' -ForegroundColor Yellow
Write-Host '   172.18.75.33  archive.iph.local' -ForegroundColor Yellow
Write-Host '   172.18.75.33  coding.iph.local' -ForegroundColor Yellow
Write-Host 'Or open the archive by address from any PC:  http://172.18.75.33:5174' -ForegroundColor Yellow
