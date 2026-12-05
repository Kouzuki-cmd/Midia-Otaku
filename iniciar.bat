@echo off
rem Inicia o App Midia Perigosa e abre no navegador.
rem Para fechar o app, feche esta janela (ou pressione Ctrl+C).
cd /d "%~dp0"
title Midia Perigosa
where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao esta instalado. Baixe em https://nodejs.org e tente de novo.
  pause
  exit /b 1
)
start "" http://localhost:3000
node server.js
pause
