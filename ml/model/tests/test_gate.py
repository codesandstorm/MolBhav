"""The real-data entry point refuses unless the owner approved, the split is frozen and the hash matches.

Every approved=True case uses temporary files: no test opens ml/gold/data/.
"""

import hashlib
import json
import subprocess
import sys

import pytest

from data import HERE, ROOT
from gate import GateError, check_gate


@pytest.fixture
def frozen(tmp_path):
    test = tmp_path / "test.jsonl"
    test.write_bytes(b'{"id":"m0001"}\n')
    f = tmp_path / "frozen.json"
    f.write_text(json.dumps({"test_sha256": hashlib.sha256(test.read_bytes()).hexdigest()}))
    return f, test


def test_refuses_without_approval(frozen):
    f, test = frozen
    with pytest.raises(GateError, match="owner's go-ahead"):
        check_gate(False, f, test)


def test_refuses_when_not_frozen(tmp_path, frozen):
    _, test = frozen
    f = tmp_path / "null.json"
    f.write_text(json.dumps({"test_sha256": None, "note": "Not frozen yet."}))
    with pytest.raises(GateError, match="not frozen"):
        check_gate(True, f, test)


def test_refuses_unreadable_frozen_file(tmp_path, frozen):
    _, test = frozen
    with pytest.raises(GateError, match="cannot read"):
        check_gate(True, tmp_path / "missing.json", test)


def test_refuses_missing_test_file(tmp_path, frozen):
    f, _ = frozen
    with pytest.raises(GateError, match="does not exist"):
        check_gate(True, f, tmp_path / "nope.jsonl")


def test_refuses_changed_test_file(frozen):
    f, test = frozen
    test.write_bytes(b'{"id":"m0002"}\n')
    with pytest.raises(GateError, match="does not match"):
        check_gate(True, f, test)


def test_passes_only_when_everything_holds(frozen):
    f, test = frozen
    assert check_gate(True, f, test) == hashlib.sha256(test.read_bytes()).hexdigest()


def test_cli_refuses_without_the_flag():
    done = subprocess.run(
        [sys.executable, str(HERE / "pipeline.py"), "real"], cwd=ROOT, capture_output=True, text=True
    )
    assert done.returncode == 2
    assert "refused" in done.stderr and done.stdout == ""
