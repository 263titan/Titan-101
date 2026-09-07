@echo off
set TITAN_DEV_MODE=1
cd /d "%~dp0..\.."
call corepack pnpm --filter @titan/titan-launcher dev
