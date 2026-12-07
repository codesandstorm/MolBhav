"""Training, export and the rules bridge, on the SYNTHETIC set only."""

import json
import re

import numpy as np
import pytest

import data
import model as mdl
import pipeline
from synthetic import generate


@pytest.fixture(scope="module")
def split():
    return data.synthetic_rows()


@pytest.fixture(scope="module")
def fitted(split):
    tr = split["train"]
    return mdl.fit([r.text for r in tr], {"move": [r.move for r in tr], "objection": [r.objection for r in tr]})


def test_synthetic_files_carry_the_banner_and_match_the_generator():
    rows, alt = generate.build()
    for name, want in (("messages.jsonl", rows), ("labels_alt.jsonl", alt)):
        lines = (data.SYNTHETIC / name).read_text(encoding="utf-8").splitlines()
        assert "SYNTHETIC" in json.loads(lines[0])
        got = [json.loads(l) for l in lines[1:]]
        assert [g["id"] for g in got] == [w["id"] for w in want]
        assert all(g["source"] == "synthetic" for g in got)
    assert 55 <= len(rows) <= 65
    assert "SYNTHETIC" in (data.SYNTHETIC / "README.md").read_text(encoding="utf-8")


def test_training_is_reproducible_and_matches_the_committed_fixture(fitted):
    want = json.loads((pipeline.EXPORT / "synthetic_weights.json").read_text(encoding="utf-8"))
    got = mdl.export(fitted, pipeline.SYNTHETIC_BANNER, "synthetic")
    got = json.loads(json.dumps(got))
    assert got["vocabulary"] == want["vocabulary"]
    assert got["idf"] == want["idf"]
    assert got["heads"] == want["heads"]


def test_reference_probabilities_come_from_the_exported_weights(fitted, split):
    w = mdl.export(fitted, "x", "synthetic")
    vocab = {f: i for i, f in enumerate(w["vocabulary"])}
    for text in [r.text for r in split["test"]][:5]:
        x = np.zeros(len(vocab))
        for f, c in mdl.features.counts(text).items():
            if f in vocab:
                x[vocab[f]] = (np.log(c) + 1) * w["idf"][vocab[f]]
        if np.linalg.norm(x) > 0:
            x /= np.linalg.norm(x)
        for head in ("move", "objection"):
            h = w["heads"][head]
            z = np.array(h["coef"]) @ x / w["coef_scale"] + np.array(h["intercept"]) / w["coef_scale"]
            p = np.exp(z - z.max())
            p /= p.sum()
            assert np.allclose(p, fitted.proba(head, [text])[0], atol=1e-12, rtol=0)


def test_two_class_head_exports_as_an_equivalent_softmax_pair(split):
    tr = split["train"]
    y = ["ACCEPT" if r.move == "ACCEPT" else "NOT" for r in tr]
    m = mdl.fit([r.text for r in tr], {"move": y})
    w = mdl.export(m, "x", "synthetic")
    assert len(w["heads"]["move"]["coef"]) == 2
    x = m.vectorizer.transform([tr[0].text]).toarray()[0]
    h = w["heads"]["move"]
    z = np.array(h["coef"]) @ x / w["coef_scale"] + np.array(h["intercept"]) / w["coef_scale"]
    p = np.exp(z - z.max())
    p /= p.sum()
    assert np.allclose(p, m.proba("move", [tr[0].text])[0], atol=1e-12, rtol=0)


def test_rules_bridge_returns_a_label_per_row(split):
    out = data.rules_predict(split["test"])
    assert len(out) == len(split["test"])
    assert all(o["move"] in pipeline.MOVES and o["objection"] in pipeline.OBJECTIONS for o in out)


def test_smoke_report_has_support_intervals_and_a_decision(split, fitted):
    _, lines = pipeline.run(split["train"], split["test"])
    text = "\n".join(lines)
    assert "too few to score" in text
    assert "2000 resamples, seed 42" in text
    assert text.count("decision: ") == 2


def test_no_score_is_written_to_a_committed_text_file():
    pattern = re.compile(r"(accuracy|f1|kappa|κ)\W{0,3}[0-9]?\.[0-9]", re.I)
    for path in pipeline.HERE.rglob("*"):
        if path.suffix in {".md", ".json", ".jsonl", ".txt"} and "out" not in path.parts:
            assert not pattern.search(path.read_text(encoding="utf-8")), path
