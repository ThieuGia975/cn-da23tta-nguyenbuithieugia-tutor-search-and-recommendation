param(
    [ValidateRange(1024,65535)][int]$Port=8187,
    [ValidatePattern('^tutorconnect-demo100(?:-[a-z0-9]+)*$')][string]$ProjectName='tutorconnect-demo100'
)
$ErrorActionPreference = 'Stop'

function New-Secret([int]$Length) {
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    ([System.BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}

$root = Join-Path $PSScriptRoot 'TutorConnect'
Push-Location -LiteralPath $root
$oldPort = $env:TC100_PORT
$volumeName = "${ProjectName}_demo100_data"
$envFile = if ($ProjectName -eq 'tutorconnect-demo100') { '.env.demo100' } else { '.env.demo100.' + $ProjectName }
try {
    if (!(Test-Path -LiteralPath '.\compose.demo100.yaml') -or !(Test-Path -LiteralPath '.\database\demo100.mjs')) {
        throw 'Hay giai nen ZIP day du. Khong tim thay tep cho bo Demo100.'
    }
    docker info --format '{{.ServerVersion}}'
    if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop chua san sang. Mo Docker Desktop roi chay lai.' }

    if (!(Test-Path -LiteralPath $envFile)) {
        $demoVolume = docker volume ls --filter ('name=^' + $volumeName + '$') --format '{{.Name}}'
        if ($LASTEXITCODE -ne 0) { throw 'Khong kiem tra duoc volume Docker.' }
        if ($demoVolume -contains $volumeName) {
            throw "Da co volume Demo100 nhung thieu $envFile. Quay lai thu muc cu va doc huong dan cap nhat; khong xoa volume."
        }

        @(
            ('TC100_DB_PASSWORD='+(New-Secret 24))
            ('TC100_ROOT_PASSWORD='+(New-Secret 24))
            ('TC100_JWT='+(New-Secret 32))
        ) | Set-Content -Encoding ascii -LiteralPath $envFile
    }

    $env:TC100_PORT = [string]$Port
    $argsCompose = @('compose','--env-file',$envFile,'-p',$ProjectName,'-f','compose.demo100.yaml')
    docker @argsCompose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Cau hinh Compose Demo100 khong hop le.' }
    docker @argsCompose up --build -d
    if ($LASTEXITCODE -ne 0) { throw 'Khoi dong Demo100 that bai. Neu cong dang ban, chay lai voi -Port 8188.' }

    $ready = $false
    for ($i=0; $i -lt 60; $i++) {
        try {
            $probe = Invoke-RestMethod -ErrorAction Stop -TimeoutSec 2 -Uri "http://localhost:$Port/api/health"
            if ($probe.ok -eq $true) { $ready = $true; break }
        } catch {}
        Start-Sleep -Seconds 2
    }
    if (!$ready) {
        docker @argsCompose logs --tail=40 web db
        throw 'Web Demo100 chua san sang. Chua chay lenh nap du lieu.'
    }

    docker @argsCompose exec -T web node /opt/tc100/demo100.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Nap du lieu that bai. Xem thong bao o tren; khong xoa volume.' }
    Write-Host "Mo http://localhost:$Port"
    Write-Host 'Tai khoan: admin@tc100.test | giasu001@tc100.test | hocsinh001@tc100.test'
    Write-Host 'Mat khau demo: TutorDemo100!'
} finally {
    if ($null -eq $oldPort) { Remove-Item Env:TC100_PORT -ErrorAction SilentlyContinue }
    else { $env:TC100_PORT = $oldPort }
    Pop-Location
}
