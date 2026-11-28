@echo off
chcp 65001 >nul
title Deploy Thanh Phat Bao Gia len GitHub
echo ==========================================================
echo        TIEN HANH DEPLOY DU AN LEN GITHUB / VERCEL
echo ==========================================================
git add -A
git commit -m "deploy: cap nhat du an moi nhat"
git push origin master
echo.
echo ==========================================================
echo   HOAN TAT! Vercel se tu dong bat dau build va deploy.
echo ==========================================================
pause
