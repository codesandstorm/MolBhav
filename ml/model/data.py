"""Row loading for the T5 pipeline, and the bridge to the TypeScript rule baseline.

Two sources:
- the SYNTHETIC smoke set in ml/model/synthetic/ (any time);
- the frozen gold splits in ml/gold/data/splits/ (only through pipeline.py `real`, after the
  gate in gate.py has passed; nothing here opens those files on its own).
"""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SYNTHETIC = HERE / "synthetic"
RULES_SCRIPT = HERE / "rules_predict.ts"

# Real-data locations (read only after the gate passes).
FROZEN = ROOT / "ml" / "gold" / "eval" / "frozen.json"
CARDS = ROOT / "ml" / "gold" / "cards" / "cards.jsonl"
GOLD_DATA = ROOT / "ml" / "gold" / "data"
SPLITS = GOLD_DATA / "splits"


@dataclass(frozen=True)
class Row:
    id: str
    text: str
    quote_sent: bool | None
    move: str
    objection: str


def read_jsonl(path: Path) -> list[dict]:
    """JSON lines; a SYNTHETIC banner object is skipped."""
    out = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        obj = json.loads(line)
        if "SYNTHETIC" in obj and "id" not in obj:
            continue
        out.append(obj)
    return out


def synthetic_rows() -> dict[str, list[Row]]:
    rows = read_jsonl(SYNTHETIC / "messages.jsonl")
    out: dict[str, list[Row]] = {"train": [], "test": []}
    for r in rows:
        if r.get("source") != "synthetic":
            raise ValueError(f"{r.get('id')}: not a synthetic row")
        out[r["split"]].append(Row(r["id"], r["text"], r["quote_sent"], r["move"], r["objection"]))
    return out


def synthetic_alt_labels() -> dict[str, dict[str, str]]:
    return {r["id"]: r for r in read_jsonl(SYNTHETIC / "labels_alt.jsonl")}


def gold_rows(split: str) -> list[Row]:
    """A frozen gold split with its final (adjudicated) labels. Call only after check_gate."""
    quote = {c["card_id"]: c["quote_sent"] for c in read_jsonl(CARDS)}
    out = []
    for m in read_jsonl(SPLITS / f"{split}.jsonl"):
        if m.get("source") != "self_authored":
            raise ValueError(f"{m.get('id')}: not a self-authored gold row")
        labels = m.get("labels")
        if labels is None:
            raise ValueError(f"{m['id']}: no final label yet (adjudication is not finished)")
        out.append(Row(m["id"], m["text"], quote.get(m["card_id"]), labels["move"], labels["objection"]))
    return out


def gold_label_file(version: str) -> dict[str, dict] | None:
    """labels_{v1,v2,llm}.jsonl by message id, or None when the file does not exist yet."""
    path = GOLD_DATA / f"labels_{version}.jsonl"
    if not path.is_file():
        return None
    return {r["message_id"]: r for r in read_jsonl(path)}


def rules_predict(rows: list[Row]) -> list[dict]:
    """The rule analyser's move and objection per row, via `node ml/model/rules_predict.ts`."""
    stdin = "".join(
        json.dumps({"id": r.id, "text": r.text, "quote_sent": r.quote_sent}, ensure_ascii=False) + "\n"
        for r in rows
    )
    done = subprocess.run(
        ["node", str(RULES_SCRIPT)],
        input=stdin.encode("utf-8"),
        capture_output=True,
        check=False,
        cwd=ROOT,
    )
    if done.returncode != 0:
        # stderr is not echoed: it could quote the input
        raise RuntimeError(f"rules_predict.ts failed with exit code {done.returncode}")
    out = [json.loads(line) for line in done.stdout.decode("utf-8").splitlines() if line.strip()]
    if [o["id"] for o in out] != [r.id for r in rows]:
        raise RuntimeError("rules_predict.ts returned rows out of order")
    return out
