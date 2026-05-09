@echo off
echo Atualizando Baquet CRM para v10 na Vercel...
cd /d "%~dp0"
vercel --prod
echo.
echo Concluido! Agora de um Ctrl+F5 no seu link do CRM.
pause
