from __future__ import annotations

import time
from datetime import UTC, datetime

import schedule
from dotenv import load_dotenv
from rich import box
from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from auditor import audit_last_decision
from market_data import MarketDataError, extract_market_state
from memory import append_history, load_history
from models import HistoryRecord, PortfolioAction
from strategist import run_strategist

console = Console()
load_dotenv()


def _action_color(action: PortfolioAction) -> str:
    if action == PortfolioAction.PROTEGER_EM_USD:
        return "red"
    if action in {PortfolioAction.TROCAR_PARA_SOL, PortfolioAction.MANTER_SOL}:
        return "green"
    return "yellow"


def _print_header() -> None:
    cycle_time = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")
    console.rule(f"[bold cyan]Multi-Agent Switcher PRO[/] | Ciclo: {cycle_time}")


def _print_market_table(btc_rsi: float, btc_sma20: float, btc_sma50: float, sol_rsi: float, sol_sma20: float, sol_sma50: float) -> None:
    table = Table(title="Indicadores", box=box.SIMPLE_HEAD)
    table.add_column("Ativo", style="bold")
    table.add_column("RSI(14)", justify="right")
    table.add_column("SMA(20)", justify="right")
    table.add_column("SMA(50)", justify="right")
    table.add_row("BTC", f"{btc_rsi:.2f}", f"{btc_sma20:.2f}", f"{btc_sma50:.2f}")
    table.add_row("SOL", f"{sol_rsi:.2f}", f"{sol_sma20:.2f}", f"{sol_sma50:.2f}")
    console.print(table)


def run_pipeline() -> bool:
    _print_header()
    try:
        market = extract_market_state()
        history = load_history()
        current_prices = {
            "BTC-USD": market.btc.close,
            "SOL-USD": market.sol.close,
            "DX-Y.NYB": market.dxy.close,
        }
        audit = audit_last_decision(history, current_prices)

        audit_title = "Auditor | Sem historico" if not audit.should_include_in_prompt else "Auditor | Feedback"
        audit_style = "yellow" if audit.verdict in {"SEM_HISTORICO", "INCONCLUSIVA"} else ("green" if audit.verdict == "CORRETA" else "red")
        console.print(Panel(audit.report, title=audit_title, border_style=audit_style))

        _print_market_table(
            btc_rsi=market.btc.rsi_14,
            btc_sma20=market.btc.sma_20,
            btc_sma50=market.btc.sma_50,
            sol_rsi=market.sol.rsi_14,
            sol_sma20=market.sol.sma_20,
            sol_sma50=market.sol.sma_50,
        )

        decision = run_strategist(market, audit)
        color = _action_color(decision.acao)
        console.print(
            Panel(
                f"[bold]{decision.acao.value}[/]\n{decision.justificativa}",
                title="Estrategista | Proximas 8h",
                border_style=color,
            )
        )

        append_history(
            HistoryRecord(
                timestamp_utc=market.timestamp_utc,
                acao=decision.acao,
                btc_close=market.btc.close,
                sol_close=market.sol.close,
                dxy_close=market.dxy.close,
            )
        )
        console.print("[bold green]Ciclo finalizado com sucesso.[/]")
        return True
    except MarketDataError as exc:
        console.print(f"[bold red]Falha no Yahoo Finance:[/] {exc}")
        return False
    except Exception as exc:  # noqa: BLE001
        console.print(f"[bold red]Falha inesperada no ciclo:[/] {exc}")
        return False


def _schedule_retry() -> None:
    if schedule.get_jobs("retry"):
        return
    schedule.every(10).minutes.do(execute_cycle).tag("retry")
    console.print("[yellow]Retry agendado para 10 minutos.[/]")


def _clear_retry() -> None:
    schedule.clear("retry")


def execute_cycle() -> None:
    ok = run_pipeline()
    if ok:
        _clear_retry()
    else:
        _schedule_retry()


def main() -> None:
    schedule.every(8).hours.do(execute_cycle).tag("regular")
    console.print("[cyan]Agendador iniciado. Primeiro ciclo executando agora...[/]")
    execute_cycle()

    while True:
        schedule.run_pending()
        time.sleep(1)


if __name__ == "__main__":
    main()
