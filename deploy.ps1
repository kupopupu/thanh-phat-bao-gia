<#
    Deploy Script: Thanh Phát Báo Giá
    Tự động đồng bộ file, commit và đẩy code lên GitHub để Vercel tự động triển khai (deploy).
#>
param(
    [string]$Message = ''
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = "Deploy Thanh Phát Báo Giá"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "         TIẾN HÀNH DEPLOY DỰ ÁN THANH PHÁT                " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan

# Chuyển về đúng thư mục chứa script
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
if ($scriptDir) { Set-Location $scriptDir }

# 1. Kiểm tra Git
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "`n[LỖI] Không tìm thấy Git trong hệ thống! Vui lòng cài đặt Git." -ForegroundColor Red
    Read-Host "Bấm Enter để thoát..."
    exit 1
}

# 2. Tự động đồng bộ tài nguyên cốt lõi giữa Thanh Phát Webapp và Root
Write-Host "`n[1/4] Đồng bộ tài nguyên từ 'Thanh Phát Webapp' sang thư mục gốc..." -ForegroundColor Cyan
try {
    if (Test-Path "Thanh Phát Webapp") {
        if (-not (Test-Path "assets\js\libs")) { New-Item -ItemType Directory -Path "assets\js\libs" -Force | Out-Null }
        if (-not (Test-Path "assets\js\utils")) { New-Item -ItemType Directory -Path "assets\js\utils" -Force | Out-Null }
        if (-not (Test-Path "assets\js\templates")) { New-Item -ItemType Directory -Path "assets\js\templates" -Force | Out-Null }
        if (-not (Test-Path "assets\js\export")) { New-Item -ItemType Directory -Path "assets\js\export" -Force | Out-Null }

        Copy-Item -Path "Thanh Phát Webapp\assets\js\libs\*" -Destination "assets\js\libs\" -Recurse -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "Thanh Phát Webapp\assets\js\utils\vietqr.js" -Destination "assets\js\utils\vietqr.js" -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "Thanh Phát Webapp\assets\js\templates\template-quote.js" -Destination "assets\js\templates\template-quote.js" -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "Thanh Phát Webapp\assets\js\export\export-jpg.js" -Destination "assets\js\export\export-jpg.js" -Force -ErrorAction SilentlyContinue
        Copy-Item -Path "Thanh Phát Webapp\index.html" -Destination "index.html" -Force -ErrorAction SilentlyContinue
    }
    Write-Host "  -> Đồng bộ hoàn tất." -ForegroundColor Green
} catch {
    Write-Host "  -> Cảnh báo đồng bộ: $_" -ForegroundColor Yellow
}

# 3. Stage & Commit các thay đổi
Write-Host "`n[2/4] Kiểm tra các thay đổi mã nguồn..." -ForegroundColor Cyan
git add -A

$staged = git diff --cached --name-only
if (-not [string]::IsNullOrWhiteSpace($staged)) {
    if ([string]::IsNullOrWhiteSpace($Message)) {
        $now = Get-Date -Format 'dd/MM/yyyy HH:mm:ss'
        $Message = "deploy: cap nhat bao gia va ma vietqr ($now)"
    }
    Write-Host "`n[3/4] Commit thay đổi: $Message" -ForegroundColor Cyan
    git commit -m $Message
} else {
    Write-Host "  -> Không có thay đổi mới chưa commit." -ForegroundColor Gray
}

# 4. Đẩy code lên GitHub
Write-Host "`n[4/4] Đang đẩy code lên GitHub (origin/master)..." -ForegroundColor Cyan

function Run-GitPush {
    $pushOutput = git push origin master 2>&1 | Out-String
    return $pushOutput
}

$pushResult = Run-GitPush
Write-Host $pushResult

if ($LASTEXITCODE -eq 0 -or $pushResult -match "Everything up-to-date") {
    Write-Host "`n==========================================================" -ForegroundColor Green
    Write-Host "   DEPLOY THÀNH CÔNG! VERCEL ĐANG TỰ ĐỘNG CẬP NHẬT!       " -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
} else {
    # Kiểm tra xem có phải lỗi Permission 403 không
    if ($pushResult -match "Permission to kupopupu/thanh-phat-bao-gia.git denied" -or $pushResult -match "403") {
        Write-Host "`n----------------------------------------------------------" -ForegroundColor Red
        Write-Host " [CẢNH BÁO QUYỀN TRUY CẬP GITHUB (LỖI 403)]" -ForegroundColor Red
        Write-Host " Máy tính của bạn đang ghi nhớ tài khoản GitHub khác (thanhhienqcag-del)," -ForegroundColor Yellow
        Write-Host " trong khi repository này thuộc về tài khoản 'kupopupu'!" -ForegroundColor Yellow
        Write-Host "----------------------------------------------------------" -ForegroundColor Red
        Write-Host ""
        Write-Host "Chọn cách xử lý:" -ForegroundColor Cyan
        Write-Host "  [1] Nhập GitHub Personal Access Token (PAT) của tài khoản kupopupu" -ForegroundColor White
        Write-Host "  [2] Xóa thông tin đăng nhập cũ trong Windows để đăng nhập lại GitHub" -ForegroundColor White
        Write-Host "  [0] Bỏ qua và thoát" -ForegroundColor Gray
        Write-Host ""
        $choice = Read-Host "Lựa chọn của bạn (1/2/0)"

        if ($choice -eq '1') {
            $token = Read-Host "Dán GitHub Token của kupopupu vào đây"
            if (-not [string]::IsNullOrWhiteSpace($token)) {
                $token = $token.Trim()
                $newRemote = "https://${token}@github.com/kupopupu/thanh-phat-bao-gia.git"
                git remote set-url origin $newRemote
                Write-Host "`nĐang thử đẩy code lại với Token..." -ForegroundColor Cyan
                $retryResult = git push origin master 2>&1 | Out-String
                Write-Host $retryResult
                if ($LASTEXITCODE -eq 0) {
                    Write-Host "`nDEPLOY THÀNH CÔNG RỰC RỠ!" -ForegroundColor Green
                } else {
                    Write-Host "`nToken không hợp lệ hoặc không có quyền Push. Vui lòng kiểm tra lại token!" -ForegroundColor Red
                }
            }
        } elseif ($choice -eq '2') {
            cmdkey /delete:LegacyGeneric:target=git:https://github.com 2>&1 | Out-Null
            cmdkey /delete:git:https://github.com 2>&1 | Out-Null
            Write-Host "`nĐã xóa credential cũ. Đang thử push lại để hiện cửa sổ đăng nhập GitHub..." -ForegroundColor Cyan
            git push origin master
        }
    } else {
        Write-Host "`n[LỖI PUSH] Vui lòng kiểm tra lại kết nối mạng hoặc thông báo lỗi phía trên." -ForegroundColor Red
    }
}

Write-Host ""
Read-Host "Bấm phím Enter để đóng..."
