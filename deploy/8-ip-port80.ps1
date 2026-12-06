# STEP 8 - run on the SERVER as administrator. Gives http://172.18.75.33 (port 80, no port number) to the archive.
#
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\8-ip-port80.ps1
#
# nginx.conf has an old block for the IT asset app with "server_name 172.18.75.33 192.168.1.248;".
# This removes 172.18.75.33 from that line (192.168.1.248 stays) and marks the line, so the
# archive's block answers http://172.18.75.33 instead. The IT asset app keeps working on its own
# ports (e.g. http://172.18.75.33:5170). A copy of nginx.conf is saved first.
#
# UNDO (gives the address back to the old block):
#   powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\8-ip-port80.ps1 -Undo

#Requires -RunAsAdministrator
param([switch]$Undo)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$conf = Join-Path $NginxDir 'conf\nginx.conf'
$marker = "# $ServerIp moved to the archive (IPH kit step 8)"
$ipRe = [regex]::Escape($ServerIp)
if (-not (Test-Path $conf)) { throw "Not found: $conf" }

$lines = [IO.File]::ReadAllLines($conf)
$backup = "$conf.before-step8-$(Get-Date -Format 'yyyyMMdd_HHmmss')"
$changed = 0

if ($Undo) {
  Write-Step "UNDO: $ServerIp back to the old block in nginx.conf"
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i].Contains($marker) -and $lines[$i] -match '^(\s*server_name\s+)([^;]*);') {
      $names = $Matches[2].Trim()
      if ($names -eq 'old-ip-block.invalid') { $names = '' }
      $lines[$i] = "$($Matches[1])$ServerIp $names".TrimEnd() + ';'
      $changed++
    }
  }
  if ($changed -eq 0) { Write-Ok 'nothing to undo (no line marked by step 8)'; return }
} else {
  Write-Step "Freeing $ServerIp in nginx.conf"
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $line = $lines[$i]
    if ($line.Contains($marker)) { continue }
    if ($line -match "^(\s*server_name\s+)([^;]*\b$ipRe\b[^;]*);") {
      $lead = $Matches[1]
      $rest = (($Matches[2] -split '\s+') | Where-Object { $_ -and $_ -ne $ServerIp }) -join ' '
      if (-not $rest) { $rest = 'old-ip-block.invalid' }
      Write-Host "   was: $($line.Trim())"
      $lines[$i] = "$lead$rest;   $marker"
      Write-Host "   now: $($lines[$i].Trim())"
      $changed++
    }
  }
  if ($changed -eq 0) { Write-Ok "no other block uses $ServerIp (already done)" }
}

if ($changed -gt 0) {
  Copy-Item $conf $backup
  [IO.File]::WriteAllLines($conf, $lines, (New-Object Text.UTF8Encoding($false)))
  Write-Ok "nginx.conf updated ($changed line(s)); copy of the old file: $backup"
}

# our site config (http or https, as it is now)
$httpsOn = (Test-Path (Join-Path $SslDir 'iph-apps.crt')) -and -not (Test-Path (Join-Path $SslDir 'https-off'))
$confSource = if ($httpsOn) { 'nginx\iph-apps-https.conf' } else { 'nginx\iph-apps.conf' }
Copy-Item (Join-Path $PSScriptRoot $confSource) (Join-Path $NginxDir 'conf\iph-apps.conf') -Force
Write-Ok "site config: $confSource"

$test = Test-NginxConfig
if (-not $test.Ok) {
  if (Test-Path $backup) { Copy-Item $backup $conf -Force }
  Write-Host $test.Text
  throw 'nginx config test failed: nginx.conf was put back. Nothing changed.'
}
if ((Get-Service $NginxService -ErrorAction SilentlyContinue).StartType -eq 'Automatic') {
  Restart-Service $NginxService
  Start-Sleep -Seconds 2
  Write-Ok 'nginx restarted'
}

# ---------- test: what does http://<ip>/ show now? ----------
if (-not $Undo) {
  Write-Step "Test http://$ServerIp/"
  try {
    $req = [Net.HttpWebRequest]::Create("http://127.0.0.1/"); $req.Host = $ServerIp; $req.AllowAutoRedirect = $false; $req.Timeout = 10000
    try { $res = $req.GetResponse() } catch [Net.WebException] { $res = $_.Exception.Response }
    $code = [int]$res.StatusCode
    $body = (New-Object IO.StreamReader($res.GetResponseStream())).ReadToEnd(); $loc = $res.Headers['Location']; $res.Close()
    $ours = [IO.File]::ReadAllText((Join-Path (Get-AppDir ($Apps | Where-Object { $_.Key -eq 'archive' })) 'client\dist\index.html'))
    if ($code -eq 200 -and $body -eq $ours) { Write-Ok "http://$ServerIp/ shows the archive" }
    elseif ($code -eq 301 -and $loc -like "https://$ServerIp*") { Write-Ok "http://$ServerIp/ goes to $loc (HTTPS is on)" }
    else { Write-Warn2 "http://$ServerIp/ answered $code $loc - not the archive. Undo with -Undo, or send me this output." }
  } catch { Write-Warn2 "test failed: $($_.Exception.Message)" }
}
Write-Host ''
Write-Host 'Done. Check the IT asset app still opens on its own port (e.g. http://172.18.75.33:5170).' -ForegroundColor Yellow
