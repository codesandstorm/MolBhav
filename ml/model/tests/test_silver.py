"""Silver-label combination and the owner's two-part ship rule. No gold data is read here."""

import pipeline
import silver as slv


def lab(move, objection="NONE", conditional=None, i="m9999"):
    return {"message_id": i, "move": move, "objection": objection, "conditional": conditional}


def test_agreement_is_kept_and_not_disputed():
    s = slv.combine(lab("PUSHBACK", "BUDGET"), lab("PUSHBACK", "BUDGET"))
    assert (s["move"], s["objection"], s["disputed"], s["label_source"]) == (
        "PUSHBACK",
        "BUDGET",
        False,
        "llm_silver",
    )


def test_move_disagreement_uses_the_j1_ladder_and_is_disputed():
    s = slv.combine(lab("PRICE_POSITION"), lab("CONCESSION", conditional=False))
    assert s["move"] == "CONCESSION" and s["disputed_fields"] == ["move"]
    assert s["conditional"] is False
    assert slv.combine(lab("OTHER"), lab("INFO_REQUEST"))["move"] == "INFO_REQUEST"
    assert slv.combine(lab("CONCESSION", conditional=True), lab("ACCEPT"))["move"] == "ACCEPT"


def test_objection_disagreement_uses_the_j8_ladder_and_beats_none():
    assert slv.combine(lab("PUSHBACK", "TRUST"), lab("PUSHBACK", "COMPETITOR"))["objection"] == "COMPETITOR"
    s = slv.combine(lab("OTHER", "NONE"), lab("OTHER", "SCOPE"))
    assert s["objection"] == "SCOPE" and s["disputed_fields"] == ["objection"]


def test_conditional_disagreement_is_true_and_disputed():
    s = slv.combine(lab("CONCESSION", conditional=True), lab("CONCESSION", conditional=False))
    assert s["conditional"] is True and s["disputed_fields"] == ["conditional"]


def _test(lo):
    return {"delta": {"ci95": [lo, lo + 0.2]}}


def _human(model, rules):
    return {"model_macro_f1": model, "rules_macro_f1": rules}


def test_ship_rule_needs_both_parts():
    assert slv.ship_rule(_test(0.01), _human(0.5, 0.5))[0] is True
    ships, text = slv.ship_rule(_test(0.0), _human(0.9, 0.1))
    assert not ships and "(a) fails" in text and "(b)" not in text
    ships, text = slv.ship_rule(_test(0.1), _human(0.4, 0.5))
    assert not ships and "(b) fails" in text
    assert text.startswith("keep the rules")


def test_wording_is_the_owners_verbatim_and_never_says_accuracy_as_a_score():
    assert slv.WORDING == (
        "labels were produced by an LLM annotator (two passes), with 32 messages labelled by a "
        "human; scores measure agreement with the LLM annotator, not accuracy on real-world messages."
    )
    out = slv.score(["A", "B", "A", "B"], ["A", "B", "B", "B"], ["A", "A", "A", "B"], ["A", "B"])
    assert "accuracy" not in str(out)


def test_silver_run_refuses_without_approval(tmp_path, capsys):
    assert pipeline.main(["silver", "--gold-data", str(tmp_path)]) == 2
    assert "refused" in capsys.readouterr().err
