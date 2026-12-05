@echo off
rem Inicia o App Midia Otaku e abre no navegador.
rem Para fechar o app, feche esta janela (ou pressione Ctrl+C).
cd /d "%~dp0"
title Midia Otaku
where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao esta instalado. Baixe em https://nodejs.org e tente de novo.
  pause
  exit /b 1
)
rem Abre o navegador 2 segundos depois, quando o servidor ja estiver pronto.
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start "" http://127.0.0.1:3000"
node server.js
pause
