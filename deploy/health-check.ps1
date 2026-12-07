# Health check (scheduled task "IPH Health Check", every 5 minutes and at startup, runs as SYSTEM).
# - a service that is stopped is started again
# - a server that is running but does not answer is restarted
# - warns when the last good backup is older than 26 hours
# Writes only problems to C:\IPH\logs\health.log.

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$log = Join-Path $LogDir 'health.log'
if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) { Move-Item $log "$log.old" -Force }
function Write-Log([string]$text) { Add-Content -Path $log -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $text" -Encoding UTF8 }

# Any HTTP answer (even 401/404) means the server is alive. 0 = no answer.
function Get-Status([string]$url) {
  try {
    $req = [Net.HttpWebRequest]::Create($url); $req.Timeout = 15000
    $res = $req.GetResponse(); $code = [int]$res.StatusCode; $res.Close(); return $code
  } catch [Net.WebException] {
    if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
    return 0
  }
}

# Do not fight Windows while it is starting up
$uptime = (Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime
if ($uptime.TotalMinutes -lt 4) { exit 0 }

$checks = @()
foreach ($app in $Apps) { $checks += @{ Service = $app.Service; Url = "http://127.0.0.1:$($app.Port)/api/auth/me" } }
$checks += @{ Service = $NginxService; Url = 'http://127.0.0.1/' }

foreach ($c in $checks) {
  $svc = Get-Service $c.Service -ErrorAction SilentlyContinue
  if (-not $svc) { continue }                                  # not installed (yet)
  if ($svc.StartType -eq 'Disabled' -or $svc.StartType -eq 'Manual') { continue }   # switched off on purpose
  try {
    if ($svc.Status -ne 'Running') {
      Write-Log "$($c.Service) was $($svc.Status): starting it"
      Start-Service $c.Service
      continue
    }
    if ((Get-Status $c.Url) -eq 0) {
      Start-Sleep -Seconds 20                                   # second chance (busy, or restarting)
      if ((Get-Status $c.Url) -eq 0) {
        Write-Log "$($c.Service) running but not answering at $($c.Url): restarting it"
        Restart-Service $c.Service -Force
      }
    }
  } catch { Write-Log "$($c.Service): $($_.Exception.Message)" }
}

# PostgreSQL must be running for both systems
$pg = Get-Service $PgService -ErrorAction SilentlyContinue
if ($pg -and $pg.Status -ne 'Running') {
  Write-Log "$PgService was $($pg.Status): starting it"
  try { Start-Service $PgService } catch { Write-Log "$PgService : $($_.Exception.Message)" }
}

# Backup age and certificate expiry (warn once an hour, not every 5 minutes)
if ((Get-Date).Minute -lt 5) {
  $crt = Join-Path $SslDir 'iph-apps.crt'
  if (Test-Path $crt) {
    try {
      $cert = New-Object Security.Cryptography.X509Certificates.X509Certificate2($crt)
      $days = [int]($cert.NotAfter - (Get-Date)).TotalDays
      if ($days -lt 30) { Write-Log "WARNING: the HTTPS certificate ends in $days days ($($cert.NotAfter.ToString('yyyy-MM-dd'))). Run step 6 -Force, have IT sign it, then step 7." }
    } catch { Write-Log "certificate check: $($_.Exception.Message)" }
  }
  # Let's Encrypt (step 9): renews itself about 30 days before the end, so < 20 days means renewal is failing
  if (Test-Path $LeCrt) {
    try {
      $cert = New-Object Security.Cryptography.X509Certificates.X509Certificate2($LeCrt)
      $days = [int]($cert.NotAfter - (Get-Date)).TotalDays
      if ($days -lt 20) { Write-Log "WARNING: the $PublicHost certificate ends in $days days ($($cert.NotAfter.ToString('yyyy-MM-dd'))) and was not renewed. See C:\IPH\logs\cert-renew.log; run 9-https-letsencrypt.ps1 -Renew." }
    } catch { Write-Log "certificate check ($LeCrt): $($_.Exception.Message)" }
  }

  $mark = Join-Path $BackupDir 'last-success.txt'
  if (Test-Path $mark) {
    $last = (Get-Item $mark).LastWriteTime
    if (((Get-Date) - $last).TotalHours -gt 26) { Write-Log "WARNING: last good backup was $($last.ToString('yyyy-MM-dd HH:mm')) - see $BackupDir\backup-log.txt" }
  } elseif (Get-ScheduledTask -TaskName 'IPH Backup' -ErrorAction SilentlyContinue) {
    Write-Log "WARNING: no good backup yet - see $BackupDir\backup-log.txt"
  }
}
