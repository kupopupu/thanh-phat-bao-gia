param(
    [string]$Message = ''
)

$Host.UI.RawUI.WindowTitle = "Deploy Thanh Phát Báo Giá"
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "       TIẾN HÀNH DEPLOY DỰ ÁN THANH PHÁT             " -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor Cyan

# Chuyển về đúng thư mục chứa script
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
if ($scriptDir) { Set-Location $scriptDir }

# 1. Kiểm tra Git
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "[LỖI] Không tìm thấy Git trong máy!" -ForegroundColor Red
    Read-Host "Bấm Enter để thoát..."
    exit 1
}

# 2. Đồng bộ các file cốt lõi giữa Thanh Phát Webapp và Root
Write-Host "`n[1/4] Đồng bộ tài nguyên và mã nguồn..." -ForegroundColor Cyan
try {
    if (Test-Path "Thanh Phát Webapp") {
        Copy-Item -Path "Thanh Phát Webapp\assets\js\templates\template-quote.js" -Destination "assets\js\templates\template-quote.js" -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "Thanh Phát Webapp\assets\js\export\export-jpg.js" -Destination "assets\js\export\export-jpg.js" -Force -ErrorAction SilentlyContinue
        if (-not (Test-Path "assets\js\libs")) { New-Item -ItemType Directory -Path "assets\js\libs" -Force | Out-Null }
        Copy-Item -Path "Thanh Phát Webapp\assets\js\libs\*" -Destination "assets\js\libs\" -Recurse -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "Thanh Phát Webapp\assets\js\utils\vietqr.js" -Destination "assets\js\utils\vietqr.js" -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "Thanh Phát Webapp\index.html" -Destination "index.html" -Force -ErrorAction SilentlyContinue
    }
    Write-Host "  -> Đồng bộ hoàn tất." -ForegroundColor Green
} catch {
    Write-Host "  -> Bỏ qua đồng bộ: $_" -ForegroundColor Yellow
}

# 3. Stage tất cả thay đổi
Write-Host "`n[2/4] Kiểm tra các thay đổi..." -ForegroundColor Cyan
git add -A

$staged = git diff --cached --name-only
if (-not [string]::IsNullOrWhiteSpace($staged)) {
    if ([string]::IsNullOrWhiteSpace($Message)) {
        $now = Get-Date -Format 'dd/MM/yyyy HH:mm:ss'
        $Message = "deploy: cap nhat bao gia va ma vietqr dong ($now)"
    }
    Write-Host "`n[3/4] Commit thay đổi: $Message" -ForegroundColor Cyan
    git commit -m $Message
} else {
    Write-Host "  -> Không có thay đổi mới cần commit." -ForegroundColor Yellow
}

# 4. Push lên GitHub (trigger Vercel auto-deploy)
Write-Host "`n[4/4] Đẩy code lên GitHub (origin/master)..." -ForegroundColor Cyan
try {
    git push origin master
    if ($LASTEXITCODE -eq 0) {
        Write-Host "`n=====================================================" -ForegroundColor Green
        Write-Host "  DEPLOY THÀNH CÔNG! VERCEL ĐANG TỰ ĐỘNG CẬP NHẬT!    " -ForegroundColor Green
        Write-Host "=====================================================" -ForegroundColor Green
    } else {
        Write-Host "`n[LỖI PUSH] Mã lỗi: $LASTEXITCODE" -ForegroundColor Red
    }
} catch {
    Write-Host "`n[LỖI PUSH] Không thể đẩy code: $_" -ForegroundColor Red
}

Write-Host ""
Read-Host "Bấm phím Enter để đóng..."
