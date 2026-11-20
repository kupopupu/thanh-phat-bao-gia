param(
    [string]$Message = '',
    [string]$Remote  = 'origin',
    [string]$Branch  = 'master'
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Error 'git khong duoc tim thay trong PATH.'
    exit 1
}

Write-Host "Working dir: $PWD"
Write-Host 'Staging all changes...'
git add -A

$staged = git diff --cached --name-only
if ([string]::IsNullOrWhiteSpace($staged)) {
    Write-Host 'Khong co thay doi nao duoc stage (khong co commit moi).'
} else {
    if ([string]::IsNullOrWhiteSpace($Message)) {
        $Message = "deploy: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
    }
    Write-Host "Committing with message: $Message"
    git commit -m $Message
}

Write-Host "Pushing to $Remote/$Branch..."
git push $Remote $Branch
Write-Host 'Push thanh cong.' -ForegroundColor Green
