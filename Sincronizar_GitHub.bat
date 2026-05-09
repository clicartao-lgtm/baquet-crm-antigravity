@echo off
echo ===========================================
echo   Baquet CRM - Sincronizador v1.0
echo ===========================================
echo.
echo 1. Adicionando arquivos modificados...
git add .
echo.
echo 2. Criando versao 1.0...
git commit -m "v1.0: Estabilizacao do Scraper WhatsApp, Sincronizacao robusta com Google Sheets e Correcoes de API/POST"
echo.
echo 3. Enviando para o GitHub...
git push origin main
echo.
echo ===========================================
echo   SUCESSO! Seu trabalho esta seguro agora.
echo ===========================================
pause
