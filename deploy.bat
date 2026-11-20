@echo off
chcp 65001 >nul
title Deploy Thanh Phat Bao Gia
echo Dang khoi chay qua trinh deploy...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
