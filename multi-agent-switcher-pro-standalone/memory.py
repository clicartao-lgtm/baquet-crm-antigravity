from __future__ import annotations

import json
from pathlib import Path
from tempfile import NamedTemporaryFile

from pydantic import ValidationError

from models import HistoryRecord


HISTORY_PATH = Path(__file__).resolve().parent / "history.json"


def ensure_history_file() -> None:
    if HISTORY_PATH.exists():
        return
    atomic_write_history([])


def load_history() -> list[HistoryRecord]:
    ensure_history_file()
    raw = HISTORY_PATH.read_text(encoding="utf-8").strip()
    if not raw:
        return []

    payload = json.loads(raw)
    if not isinstance(payload, list):
        raise ValueError("history.json invalido: esperado array.")

    records: list[HistoryRecord] = []
    for item in payload:
        try:
            records.append(HistoryRecord.model_validate(item))
        except ValidationError as exc:
            raise ValueError(f"Registro invalido no history.json: {exc}") from exc
    return records


def atomic_write_history(records: list[HistoryRecord]) -> None:
    serialized = [record.model_dump(mode="json") for record in records]
    with NamedTemporaryFile("w", delete=False, encoding="utf-8", dir=HISTORY_PATH.parent) as tmp:
        json.dump(serialized, tmp, ensure_ascii=False, indent=2)
        tmp.flush()
        temp_path = Path(tmp.name)
    temp_path.replace(HISTORY_PATH)


def append_history(record: HistoryRecord) -> None:
    history = load_history()
    history.append(record)
    atomic_write_history(history)
