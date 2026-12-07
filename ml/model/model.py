"""TF-IDF + logistic regression for the move and the objection labels, and the JSON export.

One TF-IDF (word 1-2-grams and in-word char 3-4-grams, sublinear tf, smooth idf, l2) feeds two
multinomial logistic regressions (balanced class weights, seed 42). After fitting, idf is
rounded to 6 significant digits and coefficients and intercepts to steps of 1/COEF_SCALE (they
are exported as integers, which keeps the JSON small). The rounded model is the one that is
evaluated and exported, so the TypeScript inference reproduces exactly what was scored.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

import features

SEED = 42
SIG_DIGITS = 6
# coefficients and intercepts are fixed point: value = integer / COEF_SCALE
COEF_SCALE = 10000
FORMAT = "molbhav-tfidf-lr/1"
TOP_N = 5


def _fixed(x: np.ndarray) -> np.ndarray:
    return np.round(np.asarray(x, dtype=np.float64) * COEF_SCALE) / COEF_SCALE


def _ints(xs: np.ndarray) -> list[int]:
    return [int(round(v * COEF_SCALE)) for v in xs]


def _round(x: np.ndarray) -> np.ndarray:
    return np.array([float(f"{v:.{SIG_DIGITS}g}") for v in np.ravel(x)], dtype=np.float64).reshape(np.shape(x))


@dataclass
class Model:
    vectorizer: TfidfVectorizer
    heads: dict[str, LogisticRegression]

    def proba(self, head: str, texts: list[str]) -> np.ndarray:
        return self.heads[head].predict_proba(self.vectorizer.transform(texts))

    def predict(self, head: str, texts: list[str]) -> list[str]:
        lr = self.heads[head]
        return [str(lr.classes_[i]) for i in np.argmax(self.proba(head, texts), axis=1)]

    def explain(self, head: str, text: str, top_n: int = TOP_N) -> list[dict]:
        """The n-grams with the largest positive contribution to the predicted class's logit."""
        x = self.vectorizer.transform([text]).tocsr()
        lr = self.heads[head]
        k = int(np.argmax(lr.predict_proba(x)[0]))
        coef = _full_coef(lr)[k]
        names = self.vectorizer.get_feature_names_out()
        contrib = [(float(v * coef[j]), str(names[j])) for j, v in zip(x.indices, x.data)]
        contrib = sorted((c for c in contrib if c[0] > 0), key=lambda c: (-c[0], c[1]))[:top_n]
        return [{"feature": f, "contribution": c} for c, f in contrib]


def _full_coef(lr: LogisticRegression) -> np.ndarray:
    """One coefficient row per class; a two-class model becomes the equivalent softmax pair."""
    if lr.coef_.shape[0] == 1:
        w = _fixed(lr.coef_[0] / 2)
        return np.vstack([-w, w])
    return lr.coef_


def _full_intercept(lr: LogisticRegression) -> np.ndarray:
    if lr.coef_.shape[0] == 1:
        b = _fixed(lr.intercept_[0] / 2)
        return np.array([-b, b])
    return lr.intercept_


def fit(texts: list[str], labels: dict[str, list[str]], min_df: int = 2, c: float = 1.0) -> Model:
    vec = TfidfVectorizer(
        analyzer=features.analyzer,
        min_df=min_df,
        sublinear_tf=True,
        smooth_idf=True,
        norm="l2",
        dtype=np.float64,
    )
    x = vec.fit_transform(texts)
    vec.idf_ = _round(vec.idf_)
    x = vec.transform(texts)
    heads = {}
    for head, y in labels.items():
        lr = LogisticRegression(C=c, class_weight="balanced", max_iter=10000, random_state=SEED)
        lr.fit(x, y)
        if lr.coef_.shape[0] == 1:
            # two classes: exported as the softmax pair +-w/2, so w must sit on steps of 2/COEF_SCALE
            lr.coef_ = _fixed(lr.coef_ / 2) * 2
            lr.intercept_ = _fixed(lr.intercept_ / 2) * 2
        else:
            lr.coef_ = _fixed(lr.coef_)
            lr.intercept_ = _fixed(lr.intercept_)
        heads[head] = lr
    return Model(vec, heads)


def export(model: Model, banner: str, trained_on: str) -> dict:
    vocab = [str(f) for f in model.vectorizer.get_feature_names_out()]
    return {
        "format": FORMAT,
        "banner": banner,
        "trained_on": trained_on,
        "sklearn": sklearn.__version__,
        "seed": SEED,
        "features": {
            "word_ngrams": list(features.WORD_NGRAMS),
            "char_ngrams": list(features.CHAR_NGRAMS),
            "sublinear_tf": True,
            "norm": "l2",
        },
        "coef_scale": COEF_SCALE,
        "vocabulary": vocab,
        "idf": [float(v) for v in model.vectorizer.idf_],
        "heads": {
            head: {
                "classes": [str(c) for c in lr.classes_],
                "coef": [_ints(row) for row in _full_coef(lr)],
                "intercept": _ints(_full_intercept(lr)),
            }
            for head, lr in model.heads.items()
        },
    }


def write_json(path: Path, obj: dict) -> int:
    """Compact JSON, LF line ending; returns the size in bytes."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")
    return len(text.encode("utf-8"))


def reference(model: Model, texts: list[str]) -> list[dict]:
    """What the TypeScript must reproduce, per text: tokens, feature counts, probabilities, top n-grams."""
    out = []
    for t in texts:
        out.append(
            {
                "text": t,
                "normalised": features.normalise(t),
                "counts": dict(sorted(features.counts(t).items())),
                **{
                    head: {
                        "proba": [float(p) for p in model.proba(head, [t])[0]],
                        "label": model.predict(head, [t])[0],
                        "top": model.explain(head, t),
                    }
                    for head in model.heads
                },
            }
        )
    return out
