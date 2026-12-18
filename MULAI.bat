@echo off
title Perpustakaan Wisma Sahabat Yesus
cd /d "%~dp0"
echo Menjalankan Perpustakaan Wisma Sahabat Yesus di http://127.0.0.1:3000 ...
start "" http://127.0.0.1:3000
node src/server.js
pause
