from __future__ import annotations

from models import AuditResult, HistoryRecord, PortfolioAction


def _pct_change(new_value: float, old_value: float) -> float:
    return ((new_value / old_value) - 1.0) * 100.0


def _relative_alpha(action: PortfolioAction, btc_change: float, sol_change: float) -> tuple[float, bool]:
    if action in {PortfolioAction.TROCAR_PARA_SOL, PortfolioAction.MANTER_SOL}:
        alpha = sol_change - btc_change
        return alpha, alpha > 0
    if action in {PortfolioAction.TROCAR_PARA_BTC, PortfolioAction.MANTER_BTC}:
        alpha = btc_change - sol_change
        return alpha, alpha > 0
    if action == PortfolioAction.PROTEGER_EM_USD:
        mean_market = (btc_change + sol_change) / 2.0
        alpha = -mean_market
        return alpha, mean_market < 0
    return 0.0, False


def audit_last_decision(history: list[HistoryRecord], current_prices: dict[str, float]) -> AuditResult:
    if not history:
        return AuditResult(
            should_include_in_prompt=False,
            report="Primeira execucao: sem historico para auditoria.",
        )

    last = history[-1]
    btc_change = _pct_change(current_prices["BTC-USD"], last.btc_close)
    sol_change = _pct_change(current_prices["SOL-USD"], last.sol_close)
    alpha, is_correct = _relative_alpha(last.acao, btc_change, sol_change)
    verdict = "CORRETA" if is_correct else "ERRADA"

    volatility_flag = abs(sol_change - btc_change) < 0.75
    if volatility_flag and not is_correct:
        regime_text = "sinal falso por baixa diferenciacao de momentum"
    elif volatility_flag and is_correct:
        regime_text = "ganho marginal em regime de ruido"
    else:
        regime_text = "vantagem relativa clara"

    report = (
        f"Auditoria ultimo ciclo: decisao {verdict}. "
        f"Acao passada={last.acao.value}. "
        f"BTC 8h={btc_change:+.2f}%, SOL 8h={sol_change:+.2f}%, Alpha={alpha:+.2f}%. "
        f"Leitura de regime: {regime_text}."
    )
    return AuditResult(
        should_include_in_prompt=True,
        report=report,
        alpha_pct=alpha,
        verdict=verdict,  # type: ignore[arg-type]
    )
