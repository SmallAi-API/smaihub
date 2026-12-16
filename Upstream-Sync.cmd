@echo off
setlocal
cd /d "%~dp0"
title SMAIHUB Upstream Sync
node scripts\upstreamSync\server.mjs --open
if errorlevel 1 pause
