param(
    [switch]$Portable,
    [switch]$AllowWithoutDrive
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  KinerjaDesk Release Builder" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan

# 1. Load credentials from .env.build if present
$envFile = Join-Path $ProjectRoot ".env.build"
if (Test-Path $envFile) {
    Write-Host "[1/4] Memuat kredensial dari .env.build..." -ForegroundColor Gray
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $parts = $line.Split("=", 2)
            $key = $parts[0].Trim()
            $val = $parts[1].Trim().Trim('"').Trim("'")
            if ($key -and $val) {
                [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
            }
        }
    }
}

# Sanitize accidental http:// prefix on Client ID
if ($env:KINERJADESK_GOOGLE_CLIENT_ID) {
    $cleanId = $env:KINERJADESK_GOOGLE_CLIENT_ID.Trim() -replace '^https?://', ''
    $cleanId = $cleanId.TrimEnd('/')
    $env:KINERJADESK_GOOGLE_CLIENT_ID = $cleanId
}

# 2. Validate credentials
$hasId = -not [string]::IsNullOrWhiteSpace($env:KINERJADESK_GOOGLE_CLIENT_ID)
$hasSecret = -not [string]::IsNullOrWhiteSpace($env:KINERJADESK_GOOGLE_CLIENT_SECRET)

if (-not $hasId -or -not $hasSecret) {
    if (-not $AllowWithoutDrive) {
        Write-Host ""
        Write-Host "[GAGAL] Kredensial Google Drive belum diset!" -ForegroundColor Red
        Write-Host "Supaya rekan kantor bisa langsung klik 'Hubungkan Google Drive' tanpa setup manual:" -ForegroundColor Yellow
        Write-Host "  1. Salin '.env.build.example' menjadi '.env.build'" -ForegroundColor White
        Write-Host "  2. Isi KINERJADESK_GOOGLE_CLIENT_ID dan KINERJADESK_GOOGLE_CLIENT_SECRET" -ForegroundColor White
        Write-Host "  3. Jalankan ulang: .\build-release.ps1" -ForegroundColor White
        Write-Host ""
        Write-Host "(Atau jalankan '.\build-release.ps1 -AllowWithoutDrive' jika memang tanpa kredensial bawaan)" -ForegroundColor DarkGray
        exit 1
    } else {
        Write-Host "[!] Build tanpa kredensial Google Drive bawaan." -ForegroundColor Yellow
    }
} else {
    if (-not $env:KINERJADESK_GOOGLE_CLIENT_ID.EndsWith(".apps.googleusercontent.com")) {
        Write-Host "[PERINGATAN] Client ID tidak berakhiran '.apps.googleusercontent.com'. Periksa kembali .env.build!" -ForegroundColor Yellow
    }
    Write-Host "[2/4] Kredensial Google OAuth terdeteksi dan siap ditanam ke binary." -ForegroundColor Green
}

# 3. Stop running KinerjaDesk process to avoid file-lock errors
$running = Get-Process -Name "kinerjadesk" -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "[3/4] Menutup KinerjaDesk yang sedang berjalan..." -ForegroundColor Gray
    Stop-Process -Name "kinerjadesk" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 600
} else {
    Write-Host "[3/4] Tidak ada proses KinerjaDesk yang mengunci file." -ForegroundColor Gray
}

# Clean up any stale kinerjadesk_old.exe
$oldExe = Join-Path $ProjectRoot "src-tauri\target\release\kinerjadesk_old.exe"
if (Test-Path $oldExe) {
    Remove-Item $oldExe -Force -ErrorAction SilentlyContinue
}

# 4. Run Tauri Build
Write-Host "[4/4] Menjalankan Tauri Build..." -ForegroundColor Cyan
if ($Portable) {
    npm run tauri build -- --no-bundle
} else {
    npm run tauri build
}

if ($LASTEXITCODE -ne 0) {
    Write-Host "[GAGAL] Build gagal dengan exit code $LASTEXITCODE" -ForegroundColor Red
    exit $LASTEXITCODE
}

# Post-build verification
$exePath = Join-Path $ProjectRoot "src-tauri\target\release\kinerjadesk.exe"
if (Test-Path $exePath) {
    $bytes = [System.IO.File]::ReadAllBytes($exePath)
    $ascii = [System.Text.Encoding]::ASCII.GetString($bytes)
    $embeddedOk = $ascii.Contains("apps.googleusercontent.com")
    $sizeMb = [math]::Round((Get-Item $exePath).Length / 1MB, 2)

    Write-Host ""
    Write-Host "==============================================" -ForegroundColor Green
    Write-Host "  BUILD SELESAI!" -ForegroundColor Green
    Write-Host "==============================================" -ForegroundColor Green
    Write-Host "  Portable EXE : $exePath ($sizeMb MB)"
    if (-not $Portable) {
        $nsisDir = Join-Path $ProjectRoot "src-tauri\target\release\bundle\nsis"
        $setup = Get-ChildItem -Path $nsisDir -Filter "*-setup.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($setup) {
            $setupMb = [math]::Round($setup.Length / 1MB, 2)
            Write-Host "  Installer    : $($setup.FullName) ($setupMb MB)" -ForegroundColor Green
        }
    }
    if ($embeddedOk) {
        Write-Host "  Status OAuth : TERTANAM (pengguna lain tinggal klik 'Hubungkan Google Drive')" -ForegroundColor Green
    } else {
        Write-Host "  Status OAuth : BELUM TERTANAM (pengguna harus isi Client ID manual)" -ForegroundColor Yellow
    }
    Write-Host ""
}
