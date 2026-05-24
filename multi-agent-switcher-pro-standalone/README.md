# Multi-Agent Switcher PRO

CLI em Python para monitorar DXY, BTC e SOL a cada 8 horas e recomendar rebalanceamento com loop de feedback.

## Requisitos

- Python 3.11+
- Variavel de ambiente de API para o modelo configurado no `pydantic-ai` (ex.: `OPENAI_API_KEY`)

## Setup

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Opcional para escolher modelo:

```bash
set PYA_MODEL=openai:gpt-4o-mini
```

## Execucao

```bash
python main.py
```

O processo fica em loop com `schedule`, roda imediatamente no start, depois a cada 8 horas.
Em falha de dados (Yahoo Finance), agenda retry automatico para 10 minutos sem apagar `history.json`.
