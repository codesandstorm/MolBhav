"""The hard gate in front of the real-data entry point.

The real pipeline refuses to run unless ALL of these hold, checked in this order so that
nothing under ml/gold/data/ is opened until the first two pass:
1. --i-have-owner-approval was passed;
2. ml/gold/eval/frozen.json has a non-null test_sha256 (the split is frozen, `npm run gold:split`);
3. the test split file exists and its sha256 matches that value.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

APPROVAL_FLAG = "--i-have-owner-approval"


class GateError(RuntimeError):
    pass


def check_gate(approved: bool, frozen_path: Path, test_path: Path) -> str:
    """Returns the verified test sha256, or raises GateError saying which condition failed."""
    if not approved:
        raise GateError(
            f"refused: the real-data run needs the owner's go-ahead ({APPROVAL_FLAG}), "
            "given only after `npm run gold:validate` passes."
        )
    try:
        frozen = json.loads(Path(frozen_path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise GateError(f"refused: cannot read {frozen_path} ({type(e).__name__}).") from None
    expected = frozen.get("test_sha256") if isinstance(frozen, dict) else None
    if not isinstance(expected, str) or len(expected) != 64:
        raise GateError(
            f"refused: {frozen_path} has no test_sha256; the test split is not frozen "
            "(`npm run gold:split` has not run)."
        )
    test_path = Path(test_path)
    if not test_path.is_file():
        raise GateError(f"refused: the frozen test split {test_path} does not exist.")
    actual = hashlib.sha256(test_path.read_bytes()).hexdigest()
    if actual != expected:
        raise GateError(
            f"refused: {test_path} does not match the frozen hash "
            f"(expected {expected[:12]}..., got {actual[:12]}...)."
        )
    return actual
