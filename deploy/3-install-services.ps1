# STEP 3 - run on the SERVER as administrator. Makes both systems Windows services and prepares nginx.
# Existing systems keep running: nginx is prepared but NOT started (port 80 still belongs to IIS until step 4).
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\3-install-services.ps1
#
# Needs WinSW-x64.exe (a small free tool that runs programs as services) at C:\IPH\tools\WinSW-x64.exe.
# Download it from https://github.com/winsw/winsw/releases (version 2.12, file WinSW-x64.exe).
#
# Services created (start with Windows, restart by themselves if they stop):
#   iph-archive-server  (127.0.0.1:3002)
#   iph-coding-server   (127.0.0.1:3001)
#   iph-nginx           (port 80, set to Manual here; step 4 turns it on)
# Safe to run again (it re-creates the services).
#
# Undo:  C:\IPH\services\<name>\<name>.exe stop  then  ...\<name>.exe uninstall   (for each service)
#        and remove the line "include iph-apps.conf;" from nginx.conf

#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

if (-not (Test-Path $WinSWExe)) { throw "WinSW not found at $WinSWExe. Download WinSW-x64.exe from https://github.com/winsw/winsw/releases" }
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Install-WinSWService([string]$id, [string]$xml) {
  $dir = Join-Path $IphRoot "services\$id"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $exe = Join-Path $dir "$id.exe"
  if (Get-Service $id -ErrorAction SilentlyContinue) {
    & $exe stop | Out-Null
    & $exe uninstall | Out-Null
    Start-Sleep -Seconds 2
  }
  Copy-Item $WinSWExe $exe -Force
  [IO.File]::WriteAllText((Join-Path $dir "$id.xml"), $xml, (New-Object Text.UTF8Encoding($false)))
  & $exe install
  if ($LASTEXITCODE -ne 0) { throw "Installing service $id failed" }
}

function Wait-Port([int]$port, [int]$seconds = 40) {
  for ($i = 0; $i -lt $seconds; $i++) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

# ---------- the Node servers (systems installed by step 2) ----------
$installedApps = Get-InstalledApps
if ($installedApps.Count -eq 0) { throw 'No system installed yet (run step 2 first)' }
foreach ($app in $installedApps) {
  $serverDir = Join-Path (Get-AppDir $app) 'server'
  $tsx = Join-Path $serverDir 'node_modules\tsx\dist\cli.mjs'
  if (-not (Test-Path $tsx)) { throw "Not installed yet: $tsx (run step 2 first)" }
  Write-Step "$($app.Service)"
  $xml = @"
<service>
  <id>$($app.Service)</id>
  <name>$($app.Display)</name>
  <description>$($app.Display) - API on 127.0.0.1:$($app.Port), opened through http://$($app.HostName)</description>
  <executable>$NodeExe</executable>
  <arguments>"$tsx" src/index.ts</arguments>
  <workingdirectory>$serverDir</workingdirectory>
  <env name="NODE_ENV" value="production" />
  <startmode>Automatic</startmode>
  <delayedAutoStart>true</delayedAutoStart>
  <depend>$PgService</depend>
  <onfailure action="restart" delay="10 sec" />
  <onfailure action="restart" delay="30 sec" />
  <onfailure action="restart" delay="60 sec" />
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>15 sec</stoptimeout>
  <logpath>$LogDir\$($app.Service)</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>8</keepFiles>
  </log>
</service>
"@
  Install-WinSWService $app.Service $xml
  Start-Service $app.Service
  if (Wait-Port $app.Port) { Write-Ok "running, listening on port $($app.Port)" }
  else { Write-Warn2 "started but port $($app.Port) is not open yet: see $LogDir\$($app.Service)" }
}

# ---------- nginx ----------
Write-Step 'nginx'
$nginxExe = Join-Path $NginxDir 'nginx.exe'
$conf = Join-Path $NginxDir 'conf\nginx.conf'
if (-not (Test-Path $nginxExe)) { throw "nginx not found at $nginxExe" }
foreach ($d in 'logs', 'temp') { New-Item -ItemType Directory -Force -Path (Join-Path $NginxDir $d) | Out-Null }

Copy-Item (Join-Path $PSScriptRoot 'nginx\iph-apps.conf') (Join-Path $NginxDir 'conf\iph-apps.conf') -Force
$text = [IO.File]::ReadAllText($conf)
if ($text -notmatch 'include\s+iph-apps\.conf\s*;') {
  Copy-Item $conf "$conf.before-iph-$(Get-Date -Format 'yyyyMMdd_HHmm')"
  $new = [regex]::Replace($text, '(?m)^(\s*http\s*\{[^\r\n]*\r?\n)', "`$1    include iph-apps.conf;   # IPH archive + coding (added by the IPH kit)`r`n", 1)
  if ($new -eq $text) { throw "Could not find 'http {' in $conf. Add this line inside http { } by hand:  include iph-apps.conf;" }
  [IO.File]::WriteAllText($conf, $new, (New-Object Text.UTF8Encoding($false)))
  Write-Ok 'added "include iph-apps.conf;" to nginx.conf (a copy of the old file is next to it)'
} else { Write-Ok 'nginx.conf already includes iph-apps.conf' }

Push-Location $NginxDir
# nginx -t writes to stderr even when OK: do not treat that as a PowerShell error
$ErrorActionPreference = 'Continue'
try { $test = & $nginxExe -t 2>&1 | Out-String; $ok = ($LASTEXITCODE -eq 0) } finally { Pop-Location; $ErrorActionPreference = 'Stop' }
Write-Host $test
if (-not $ok) { throw 'nginx -t failed: the config has an error (see above). Nothing was started. Send the message above to fix it.' }
Write-Ok 'nginx config test passed'

$nginxXml = @"
<service>
  <id>$NginxService</id>
  <name>IPH nginx (local web names)</name>
  <description>nginx on port 80: archive.iph.local, coding.iph.local and the other *.iph.local names in nginx.conf</description>
  <executable>$nginxExe</executable>
  <workingdirectory>$NginxDir</workingdirectory>
  <stopexecutable>$nginxExe</stopexecutable>
  <stoparguments>-s quit</stoparguments>
  <startmode>Manual</startmode>
  <onfailure action="restart" delay="10 sec" />
  <onfailure action="restart" delay="30 sec" />
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>20 sec</stoptimeout>
  <logpath>$LogDir\$NginxService</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>4</keepFiles>
  </log>
</service>
"@
Install-WinSWService $NginxService $nginxXml
Write-Ok "service $NginxService installed (Manual, not started: step 4 starts it)"

# ---------- firewall: port 80 open for the network ----------
$rule = Get-NetFirewallRule -DisplayName 'IPH nginx HTTP 80' -ErrorAction SilentlyContinue
if (-not $rule) {
  New-NetFirewallRule -DisplayName 'IPH nginx HTTP 80' -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow -Profile Any | Out-Null
  Write-Ok 'firewall: inbound TCP 80 allowed'
} else { Write-Ok 'firewall rule already there' }

Write-Host ''
Write-Host 'Done. Both systems run as services (local only). nginx is ready but not started.' -ForegroundColor Green
Write-Host 'Test on the server:  http://127.0.0.1:3002/api  should answer (any page, not "cannot connect").' -ForegroundColor Yellow
Write-Host 'Next (after hours): step 4 switches port 80 from IIS to nginx.' -ForegroundColor Yellow
