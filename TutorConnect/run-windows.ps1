param([switch]$Python)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!(Test-Path -LiteralPath '.\compose.yaml')) { throw 'Khong tim thay compose.yaml' }
if (!(Test-Path -LiteralPath '.\.env')) {
    function New-Secret([int]$count) {
        $buffer = New-Object byte[] $count
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($buffer) } finally { $rng.Dispose() }
        return [System.BitConverter]::ToString($buffer).Replace('-', '').ToLowerInvariant()
    }
    $db = New-Secret 20
    $root = New-Secret 20
    $jwt = New-Secret 32
    "WEB_PORT=8080","DB_NAME=tutorconnect","DB_USER=tutorconnect","DB_PASSWORD=$db","MYSQL_ROOT_PASSWORD=$root","JWT_SECRET=$jwt","RECOMMENDER_URL=","APP_BASE_URL=http://localhost:8080" | Set-Content -Encoding ascii .env
}
if ($Python) { $env:RECOMMENDER_URL = 'http://recommender:8000'; docker compose --profile python up --build -d }
else { $env:RECOMMENDER_URL = ''; docker compose up --build -d }
if ($LASTEXITCODE -ne 0) { throw 'Khong the khoi dong. Kiem tra Docker Desktop va docker compose logs.' }
docker compose ps
Write-Host 'Mo http://localhost:8080 (hoac cong WEB_PORT trong .env).'
