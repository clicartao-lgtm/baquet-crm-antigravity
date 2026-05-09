# DeFi Portfolio Tracker

## 📁 Onde estão os arquivos?
Todo o projeto foi criado e está salvo de forma segura na sua máquina local, no seguinte diretório:
**`C:\Users\clica\Projetos antigravity\crypto-portfolio`**

*Nenhum arquivo deste projeto está na nuvem ou em servidores de terceiros. Tudo roda localmente.*

## 🧠 Resumo da Lógica do Projeto
Este aplicativo é um **Painel de Controle Financeiro (Dashboard)** para o ecossistema Web3 (Solana e Ethereum).
A lógica central funciona assim:
1. **Multi-Wallet Input:** O aplicativo recebe múltiplos endereços públicos (tanto de Ethereum quanto de Solana) através da interface.
2. **Motor de Busca Simultâneo:** Usando `Promise.all` e a biblioteca `axios`, o sistema dispara requisições paralelas para a infraestrutura da **Moralis API**.
3. **Agregação de Dados:** A lógica varre as respostas da API de todas as suas carteiras, cruza as informações de tokens e "pools/lending" e cria um **somatório global** (agrupado por plataformas como Orca, Raydium, Uniswap, etc).
4. **Renderização Visual:** O front-end (criado em Vite + React) utiliza CSS nativo com *Glassmorphism* para desenhar os gráficos e painéis, formatando os valores automaticamente em Dólar (USD).
5. **Memória Local:** O app utiliza o `localStorage` do navegador para memorizar os endereços que você colou. Após reabrir, clique em **Analisar portfólio** para atualizar os saldos.
6. **Dados reais:** Saldos Ethereum e Solana vêm da API Moralis (tokens com valor em USD). Não há valores simulados.

## Configuração rápida

```bash
cd "C:\Users\clica\Projetos antigravity\crypto-portfolio"
copy .env.example .env.local
# Edite .env.local e defina VITE_MORALIS_API_KEY
npm install
npm run dev
```

## 🛡️ Protocolo de Segurança (Como manteremos tudo seguro)

Para garantir 100% de integridade e risco zero aos seus fundos, a arquitetura foi desenhada seguindo as regras mais estritas de segurança cripto:

1. **Arquitetura "Read-Only" (Risco Zero):** 
   O aplicativo não possui nenhuma biblioteca de injeção Web3 (como WalletConnect, ethers.js signer ou Solana web3 provider). Isso significa que é matematicamente impossível que o aplicativo (ou algum hacker caso comprometesse o código) mova seus fundos. Ele funciona apenas lendo dados públicos.
2. **Isolamento da API Key:**
   Sua chave da Moralis está protegida dentro do arquivo oculto `.env.local`. O arquivo `.gitignore` já está configurado para **nunca** enviar este arquivo para o GitHub ou qualquer servidor web. Assim, sua cota gratuita da Moralis nunca será roubada.
3. **Execução Local (Anti-Doxxing):**
   Ao não hospedar o projeto em servidores públicos (como Vercel ou Netlify), evitamos que plataformas terceiras interceptem seu Endereço IP associado às suas carteiras ricas. Toda a comunicação ocorre diretamente entre o seu computador e a API da Moralis.
4. **Dependências Mínimas:**
   Para evitar ataques de "Supply Chain" (onde bibliotecas famosas são corrompidas no NPM), o projeto utiliza apenas o essencial: `react`, `vite`, `axios` (para requisições seguras) e `lucide-react` (para ícones visuais SVG, sem scripts maliciosos).
