@echo off
chcp 65001 >nul
title Deploy Thanh Phat Bao Gia
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deploy.ps1"
