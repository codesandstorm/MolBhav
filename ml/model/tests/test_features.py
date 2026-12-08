from features import VARIANT_GROUPS, analyzer, counts, normalise, tokens


def test_variants_merge_to_one_token():
    assert normalise("Itna JYADA? nahin, KUM karo, thik hai") == "itna zyada nahi kam karo theek hai"
    for canonical, variants in VARIANT_GROUPS.items():
        for v in variants:
            assert tokens(v) == [canonical], v


def test_no_variant_maps_to_itself_or_chains():
    flat = [v for vs in VARIANT_GROUPS.values() for v in vs]
    assert len(flat) == len(set(flat))
    assert not set(flat) & set(VARIANT_GROUPS)


def test_numbers_and_rupee_sign():
    assert normalise("₹45,000 or 1.5L or 45k") == "rs 0 or 0l or 0k"


def test_nfkc_quotes_and_case():
    assert normalise("Ｆｉｎａｌ RATE ‘ok’") == "final rate ok"
    assert normalise("") == "" and normalise("   ") == ""


def test_ngrams():
    assert analyzer("ab cd") == ["w:ab", "w:cd", "w:ab cd", "c: ab", "c:ab ", "c: ab ", "c: cd", "c:cd ", "c: cd "]
    assert counts("ok ok")["w:ok"] == 2
