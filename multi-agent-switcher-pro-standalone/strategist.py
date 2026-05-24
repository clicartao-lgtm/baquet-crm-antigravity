from __future__ import annotations

import os

from pydantic_ai import Agent

from models import AuditResult, DecisionOutput, MarketState


def _build_prompt(market: MarketState, audit: AuditResult) -> str:
    audit_text = audit.report if audit.should_include_in_prompt else "Sem auditoria anterior."
    return f"""
Contexto de Mercado (8h):
- DXY: close={market.dxy.close:.4f}, variacao_8h={market.dxy.pct_change_8h:+.2f}%
- BTC: close={market.btc.close:.2f}, RSI14={market.btc.rsi_14:.2f}, SMA20={market.btc.sma_20:.2f}, SMA50={market.btc.sma_50:.2f}, variacao_8h={market.btc.pct_change_8h:+.2f}%
- SOL: close={market.sol.close:.2f}, RSI14={market.sol.rsi_14:.2f}, SMA20={market.sol.sma_20:.2f}, SMA50={market.sol.sma_50:.2f}, variacao_8h={market.sol.pct_change_8h:+.2f}%

Feedback do Auditor:
{audit_text}

Regras obrigatorias:
1) Risk-Off: se DXY variacao_8h > 0, priorize PROTEGER_EM_USD.
2) Risk-On: se DXY variacao_8h <= 0 e SOL.RSI14 > BTC.RSI14 e SOL.close > SOL.SMA20, escolha TROCAR_PARA_SOL.
3) Caso contrario, escolha MANTER_BTC.
4) Se auditoria indicar decisao ERRADA por volatilidade falsa/ruido, adote postura defensiva.
5) Justificativa em no maximo 2 linhas, apenas numeros e relacoes objetivas.
"""


SYSTEM_PROMPT = """
Voce e um Estrategista Quantitativo estrito. Nao invente dados.
Use somente os numeros fornecidos e respeite as regras de decisao.
Retorne exatamente no schema DecisionOutput.
"""


def run_strategist(market: MarketState, audit: AuditResult) -> DecisionOutput:
    model_name = os.getenv("PYA_MODEL", "openai:gpt-4o-mini")
    agent = Agent(
        model=model_name,
        output_type=DecisionOutput,
        system_prompt=SYSTEM_PROMPT,
    )
    result = agent.run_sync(_build_prompt(market, audit))
    return result.output
