<#
    Deploy Script: Thanh Phát Báo Giá
    Tự động commit và đẩy code lên GitHub để Vercel tự động triển khai (deploy).
#>
param(
    [string]$Message = ''
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = "Deploy Thanh Phát Báo Giá"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "         TIẾN HÀNH DEPLOY DỰ ÁN THANH PHÁT                " -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan

# Chuyển về đúng thư mục gốc của dự án
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$rootDir = Split-Path -Parent $scriptDir
if ($rootDir) { Set-Location $rootDir } else { Set-Location .. }

# 1. Kiểm tra Git
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "`n[LỖI] Không tìm thấy Git trong hệ thống! Vui lòng cài đặt Git." -ForegroundColor Red
    Read-Host "Bấm Enter để thoát..."
    exit 1
}

# 2. Stage & Commit các thay đổi
Write-Host "`n[1/3] Kiểm tra các thay đổi mã nguồn..." -ForegroundColor Cyan
git add -A

$staged = git diff --cached --name-only
if (-not [string]::IsNullOrWhiteSpace($staged)) {
    if ([string]::IsNullOrWhiteSpace($Message)) {
        $now = Get-Date -Format 'dd/MM/yyyy HH:mm:ss'
        $Message = "deploy: cap nhat du an ($now)"
    }
    Write-Host "`n[2/3] Commit thay đổi: $Message" -ForegroundColor Cyan
    git commit -m $Message
} else {
    Write-Host "  -> Không có thay đổi mới chưa commit." -ForegroundColor Gray
}

# 3. Đẩy code lên GitHub
Write-Host "`n[3/3] Đang đẩy code lên GitHub (origin/master)..." -ForegroundColor Cyan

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
    if ($pushResult -match "403" -or $pushResult -match "Permission to" -or $pushResult -match "denied") {
        Write-Host "`n[CẢNH BÁO] GitHub từ chối quyền ghi (Lỗi 403 / Permission denied)!" -ForegroundColor Yellow
        Write-Host "Nguyên nhân: Windows đang lưu tài khoản GitHub khác không có quyền push vào repo này.`n" -ForegroundColor Yellow
        Write-Host "Bạn muốn làm gì?" -ForegroundColor Cyan
        Write-Host "  [1] Mở Windows Credential Manager để bạn tự đổi tài khoản GitHub"
        Write-Host "  [2] Tự động xóa thông tin GitHub lưu tạm và thử lại để đăng nhập mới"
        Write-Host "  [3] Bỏ qua, tôi sẽ xử lý sau"
        $choice = Read-Host "Nhập lựa chọn (1/2/3)"

        if ($choice -eq '1') {
            control /name Microsoft.CredentialManager
        } elseif ($choice -eq '2') {
            cmdkey /delete:LegacyGeneric:target=git:https://github.com 2>&1 | Out-Null
            cmdkey /delete:git:https://github.com 2>&1 | Out-Null
            Write-Host "`nĐã xóa credential cũ. Đang thử push lại..." -ForegroundColor Cyan
            git push origin master
        }
    } else {
        Write-Host "`n[LỖI PUSH] Vui lòng kiểm tra lại kết nối mạng hoặc thông báo lỗi phía trên." -ForegroundColor Red
    }
}

Write-Host ""
Read-Host "Bấm phím Enter để đóng..."
