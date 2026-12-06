# STEP 0 - run on the SERVER as administrator, before any change. Changes nothing.
# Saves how the server is set up today, so any later step can be compared or undone:
# nginx folder (config + certificates), IIS settings, services, listening ports, scheduled tasks, network.
#
#   powershell -ExecutionPolicy Bypass -File 0-save-server-state.ps1
#
# Also take a Veeam backup of the server before step 2 (Veeam is installed on the server).

#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'settings.ps1')

$stamp = Get-Date -Format 'yyyyMMdd_HHmm'
$out = Join-Path $IphRoot "before\$stamp"
New-Item -ItemType Directory -Force -Path $out | Out-Null
Write-Step "Saving the current server state to $out"

# nginx: whole folder except logs and temp
if (Test-Path $NginxDir) {
  robocopy $NginxDir (Join-Path $out 'nginx') /E /XD logs temp /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  Write-Ok "nginx folder copied"
} else { Write-Warn2 "nginx not found at $NginxDir" }

# IIS: Windows keeps this backup; restore with  appcmd restore backup "before-iph-$stamp"
$appcmd = "$env:windir\system32\inetsrv\appcmd.exe"
if (Test-Path $appcmd) {
  & $appcmd add backup "before-iph-$stamp" | Out-Null
  & $appcmd list site | Out-File (Join-Path $out 'iis-sites.txt') -Encoding UTF8
  Write-Ok "IIS backup 'before-iph-$stamp'"
}

Get-Service | Sort-Object Name | Select-Object Name, DisplayName, Status, StartType |
  Export-Csv (Join-Path $out 'services.csv') -NoTypeInformation -Encoding UTF8
Get-NetTCPConnection -State Listen | Sort-Object LocalPort |
  Select-Object LocalAddress, LocalPort, OwningProcess, @{ n = 'Process'; e = { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName } } |
  Export-Csv (Join-Path $out 'ports.csv') -NoTypeInformation -Encoding UTF8
Get-ScheduledTask | Where-Object { $_.TaskPath -eq '\' } | Select-Object TaskName, State |
  Export-Csv (Join-Path $out 'tasks.csv') -NoTypeInformation -Encoding UTF8
ipconfig /all | Out-File (Join-Path $out 'ipconfig.txt') -Encoding UTF8
Write-Ok 'services, ports, scheduled tasks, network saved'

Write-Host ''
Write-Host "Saved in $out" -ForegroundColor Green
Write-Host 'Next: take a Veeam backup of the server, then run step 2.' -ForegroundColor Yellow
