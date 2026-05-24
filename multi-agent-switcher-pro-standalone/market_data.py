from __future__ import annotations

from datetime import UTC, datetime

import pandas as pd
import pandas_ta as ta
import yfinance as yf

from models import AssetIndicators, DxyState, MarketState


class MarketDataError(RuntimeError):
    pass


def _download_hourly(symbol: str) -> pd.DataFrame:
    df = yf.download(
        tickers=symbol,
        period="15d",
        interval="1h",
        auto_adjust=False,
        progress=False,
        threads=False,
    )
    if df.empty:
        raise MarketDataError(f"Sem dados para {symbol}.")
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)
    return df.dropna()


def _pct_change_8h(close_series: pd.Series) -> float:
    if len(close_series) < 9:
        raise MarketDataError("Serie curta para calcular variacao de 8h.")
    return float(((close_series.iloc[-1] / close_series.iloc[-9]) - 1.0) * 100.0)


def _asset_indicators(symbol: str) -> AssetIndicators:
    df = _download_hourly(symbol)
    close = df["Close"]
    rsi_14 = ta.rsi(close, length=14)
    sma_20 = ta.sma(close, length=20)
    sma_50 = ta.sma(close, length=50)
    if rsi_14 is None or sma_20 is None or sma_50 is None:
        raise MarketDataError(f"Falha ao calcular indicadores para {symbol}.")
    if rsi_14.dropna().empty or sma_20.dropna().empty or sma_50.dropna().empty:
        raise MarketDataError(f"Indicadores insuficientes para {symbol}.")

    return AssetIndicators(
        symbol=symbol,  # type: ignore[arg-type]
        close=float(close.iloc[-1]),
        rsi_14=float(rsi_14.dropna().iloc[-1]),
        sma_20=float(sma_20.dropna().iloc[-1]),
        sma_50=float(sma_50.dropna().iloc[-1]),
        pct_change_8h=_pct_change_8h(close),
    )


def _dxy_state() -> DxyState:
    dxy = _download_hourly("DX-Y.NYB")
    close = dxy["Close"]
    return DxyState(
        close=float(close.iloc[-1]),
        pct_change_8h=_pct_change_8h(close),
    )


def extract_market_state() -> MarketState:
    btc = _asset_indicators("BTC-USD")
    sol = _asset_indicators("SOL-USD")
    dxy = _dxy_state()

    return MarketState(
        timestamp_utc=datetime.now(UTC).isoformat(),
        dxy=dxy,
        btc=btc,
        sol=sol,
    )


def fetch_spot_prices() -> dict[str, float]:
    btc = _download_hourly("BTC-USD")
    sol = _download_hourly("SOL-USD")
    dxy = _download_hourly("DX-Y.NYB")
    return {
        "BTC-USD": float(btc["Close"].iloc[-1]),
        "SOL-USD": float(sol["Close"].iloc[-1]),
        "DX-Y.NYB": float(dxy["Close"].iloc[-1]),
    }
