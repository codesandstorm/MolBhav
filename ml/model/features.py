"""Text normalisation and n-gram features for the learned analyser (T5).

The TypeScript inference in packages/analyser/src/model/features.ts reproduces every step
below exactly; packages/analyser/test/model.test.ts checks it on the exported fixtures.
Change both files together, or the parity test fails.

Normalisation matches the rule analyser's (packages/analyser/src/rules.ts): case is ignored
and the Roman-Hindi spelling variants the rules treat as one word map to one token here.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter

# Spelling variants -> one canonical token. The first eight groups are the ones the rules
# already merge (ZYADA, NAHI, KAM, KITNA, mehenga, bahut, theek, kyun); the rest are the
# amount and objection words the gold cards use (hazaar spellings, lakh, rupees).
VARIANT_GROUPS: dict[str, tuple[str, ...]] = {
    "zyada": ("jyada", "jada", "zada", "zyaada", "jyaada", "ziada"),
    "nahi": ("nahin", "nai", "nhi", "nahee"),
    "kam": ("kum",),
    "kitna": ("kitni", "kitne"),
    "mehnga": ("mehenga",),
    "bahut": ("bohot", "bahot", "bhot"),
    "theek": ("thik",),
    "kyun": ("kyon", "kyu"),
    "kaafi": ("kafi",),
    "chhota": ("chota",),
    "dusra": ("dusre", "doosra", "doosre"),
    "bharosa": ("bharose", "bhrosa", "bhrose"),
    "dhanyavaad": ("dhanyawad",),
    "hazaar": ("hajar", "hazar", "hazzar"),
    "lakh": ("lac", "lakhs", "lacs"),
    "rs": ("inr", "rupees", "rupee", "rupaye", "rupay", "rupiya"),
    "please": ("pls", "plz"),
}
VARIANTS: dict[str, str] = {v: k for k, vs in VARIANT_GROUPS.items() for v in vs}

_QUOTES = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "₹": " rs "})
_UPPER = re.compile(r"[A-Z]")
_NUMBER = re.compile(r"[0-9][0-9,.]*[0-9]|[0-9]")
_WORD = re.compile(r"[a-z0-9]+")

WORD_NGRAMS = (1, 2)
CHAR_NGRAMS = (3, 4)


def tokens(text: str) -> list[str]:
    """NFKC, ASCII lower case, every number -> "0", ASCII word runs, spelling variants merged."""
    s = unicodedata.normalize("NFKC", text).translate(_QUOTES)
    s = _UPPER.sub(lambda m: m.group(0).lower(), s)
    s = _NUMBER.sub("0", s)
    return [VARIANTS.get(w, w) for w in _WORD.findall(s)]


def normalise(text: str) -> str:
    return " ".join(tokens(text))


def analyzer(text: str) -> list[str]:
    """Feature names for one message: word n-grams ("w:") and in-word char n-grams ("c:")."""
    toks = tokens(text)
    out: list[str] = []
    for n in range(WORD_NGRAMS[0], WORD_NGRAMS[1] + 1):
        for i in range(len(toks) - n + 1):
            out.append("w:" + " ".join(toks[i : i + n]))
    for tok in toks:
        padded = " " + tok + " "
        for n in range(CHAR_NGRAMS[0], CHAR_NGRAMS[1] + 1):
            for i in range(len(padded) - n + 1):
                out.append("c:" + padded[i : i + n])
    return out


def counts(text: str) -> Counter[str]:
    return Counter(analyzer(text))
