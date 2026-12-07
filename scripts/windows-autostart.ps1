# Blakfy FM - Windows autostart helper.
# Run once:  powershell -ExecutionPolicy Bypass -File scripts\windows-autostart.ps1 -Install
# Run by Windows at every logon (hidden): starts Docker Desktop, waits for the
# engine, then brings the bot stack up (compose.yaml + compose.override.yaml).
param([switch]$Install)

$repo = Split-Path -Parent $PSScriptRoot
$startup = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'
$launcher = Join-Path $startup 'BlakfyFM.vbs'

if ($Install) {
    # Hidden launcher in the user's Startup folder (no admin needed).
    $self = Join-Path $PSScriptRoot 'windows-autostart.ps1'
    $vbs = 'CreateObject("WScript.Shell").Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""' + $self + '""", 0, False'
    Set-Content -Path $launcher -Value $vbs -Encoding ASCII

    # Docker Desktop must start with Windows.
    $s = Join-Path $env:APPDATA 'Docker\settings-store.json'
    if (Test-Path $s) {
        $j = Get-Content $s -Raw | ConvertFrom-Json
        $j | Add-Member -NotePropertyName AutoStart -NotePropertyValue $true -Force
        $j | ConvertTo-Json -Depth 10 | Set-Content $s -Encoding UTF8
    }
    Write-Host "Installed: $launcher"
    return
}

$log = Join-Path $repo 'autostart.log'
function Log($m) { "$(Get-Date -Format s) $m" | Add-Content $log }

$dd = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
if (-not (Get-Process 'Docker Desktop' -ErrorAction SilentlyContinue)) {
    Log 'starting Docker Desktop'
    Start-Process $dd -WindowStyle Hidden
}

# Wait up to 5 minutes for the Docker engine.
$ready = $false
for ($i = 0; $i -lt 60; $i++) {
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 5
}
if (-not $ready) { Log 'docker engine did not come up'; exit 1 }

Set-Location $repo
docker compose --profile lavalink up -d *>> $log
Log "compose up exit=$LASTEXITCODE"
