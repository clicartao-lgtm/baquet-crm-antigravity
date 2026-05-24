from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class PortfolioAction(str, Enum):
    MANTER_BTC = "MANTER_BTC"
    MANTER_SOL = "MANTER_SOL"
    TROCAR_PARA_BTC = "TROCAR_PARA_BTC"
    TROCAR_PARA_SOL = "TROCAR_PARA_SOL"
    PROTEGER_EM_USD = "PROTEGER_EM_USD"


class AssetIndicators(BaseModel):
    symbol: Literal["BTC-USD", "SOL-USD"]
    close: float = Field(gt=0)
    rsi_14: float
    sma_20: float
    sma_50: float
    pct_change_8h: float


class DxyState(BaseModel):
    symbol: Literal["DX-Y.NYB"] = "DX-Y.NYB"
    close: float = Field(gt=0)
    pct_change_8h: float


class MarketState(BaseModel):
    timestamp_utc: str
    dxy: DxyState
    btc: AssetIndicators
    sol: AssetIndicators


class DecisionOutput(BaseModel):
    acao: PortfolioAction
    justificativa: str = Field(
        min_length=10,
        max_length=220,
        description="Maximo de 2 linhas, focada em numeros.",
    )


class HistoryRecord(BaseModel):
    timestamp_utc: str
    acao: PortfolioAction
    btc_close: float = Field(gt=0)
    sol_close: float = Field(gt=0)
    dxy_close: float = Field(gt=0)


class AuditResult(BaseModel):
    should_include_in_prompt: bool
    report: str
    alpha_pct: float | None = None
    verdict: Literal["CORRETA", "ERRADA", "INCONCLUSIVA", "SEM_HISTORICO"] = "SEM_HISTORICO"
