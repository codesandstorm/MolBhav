"""Charts for docs/report/TECHNICAL_REPORT.md, from committed aggregates only.

    python docs/report/build/figures.py

Reads ml/results/baselines/baselines.json and baselines_embed.json (aggregate scores, no message
text). The ladder figure uses the worked example of docs/product/13_price_ladder_spec.md §3.6;
the test pyramid uses the counts from docs/report/SPRINT_REPORT.md §0 (main 6b59550).
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
FIG = ROOT / "docs" / "report" / "figures"
RES = ROOT / "ml" / "results" / "baselines"
plt.rcParams.update({"font.family": "Segoe UI", "font.size": 10, "axes.spines.top": False, "axes.spines.right": False})
INK, MUTED, GOLD, GREEN, RED = "#1f2a27", "#6b7570", "#c9962e", "#1f6f5c", "#b3412f"


def ladder() -> None:
    fig, ax = plt.subplots(figsize=(7, 3.6))
    rungs = [("Floor", 38000, RED), ("Target", 45600, GREEN), ("Opening", 52500, GOLD)]
    for i, (name, v, c) in enumerate(rungs):
        ax.barh(i, v, color=c, height=0.55)
        ax.text(v + 600, i, f"₹{v:,}", va="center", color=INK)
    ax.axvline(30000, color=MUTED, ls="--", lw=1)
    ax.text(30000, 2.55, "client asks ₹30,000\n(below floor)", ha="center", va="bottom", fontsize=8, color=MUTED)
    ax.set_yticks(range(3), [r[0] for r in rungs])
    ax.set_xlim(0, 62000)
    ax.set_ylim(-0.6, 3.3)
    ax.set_xlabel("₹ (fixed price, whole project)")
    ax.set_title("Worked ladder: M=₹90,000/month, K=18 days, e=7 days, C=₹3,000, t=20%, a=15%", fontsize=9)
    fig.tight_layout()
    fig.savefig(FIG / "ladder-example.png", dpi=180)
    plt.close(fig)


def load_systems() -> dict:
    a = json.loads((RES / "baselines.json").read_text(encoding="utf-8"))["systems"]
    b = json.loads((RES / "baselines_embed.json").read_text(encoding="utf-8"))["systems"]
    return {**a, **b}


SHORT = {
    "majority": "Majority class",
    "rules": "Rules (shipped)",
    "t5_model": "T5 model (TF-IDF+LR)",
    "tfidf_lr": "TF-IDF+LR, per-head tuned",
    "tfidf_nb": "TF-IDF+Naive Bayes",
    "tfidf_svm": "TF-IDF+linear SVM",
    "word_lr": "Word n-grams+LR",
    "char_lr": "Char 3-4-grams+LR",
    "char_wb_lr": "sklearn char_wb 2-5+LR",
    "minilm_lr": "MiniLM embeddings+LR",
}


def short(name: str) -> str:
    return SHORT[name.split(" ")[0]]


def baseline_bars(systems: dict) -> None:
    names = list(systems)
    fig, axes = plt.subplots(1, 2, figsize=(10, 4.8), sharey=True)
    for ax, head in zip(axes, ("move", "objection")):
        for i, n in enumerate(names):
            t = systems[n][head]["test"]
            lo, hi = t["ci95"]
            c = GREEN if n.startswith("t5_model") else (RED if n.startswith("rules") else MUTED)
            ax.barh(i, t["macro_f1"], color=c, height=0.6)
            ax.errorbar(t["macro_f1"], i, xerr=[[t["macro_f1"] - lo], [hi - t["macro_f1"]]], fmt="none", ecolor=INK, capsize=3, lw=1)
            ax.text(min(hi + 0.02, 0.98), i, f"{t['macro_f1']:.3f}", va="center", fontsize=8)
        ax.set_xlim(0, 1.08)
        ax.set_title(f"{head} macro-F1, silver test n=60 (95% bootstrap CI)", fontsize=9)
        ax.invert_yaxis()
    axes[0].set_yticks(range(len(names)), [short(n) for n in names])
    fig.text(0.5, 0.01, "Agreement with the LLM annotator's silver labels, not accuracy on real-world messages.", ha="center", fontsize=8, color=MUTED)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(FIG / "baselines.png", dpi=180)
    plt.close(fig)


def confusions(systems: dict) -> None:
    t5 = next(v for k, v in systems.items() if k.startswith("t5_model"))
    rules = next(v for k, v in systems.items() if k.startswith("rules"))
    for head in ("move", "objection"):
        fig, axes = plt.subplots(1, 2, figsize=(11, 4.9))
        for ax, (title, s) in zip(axes, (("T5 model", t5), ("Rules", rules))):
            cm = s[head]["test"]["confusion"]
            order, m = cm["order"], cm["rows_gold_cols_pred"]
            ax.imshow(m, cmap="Greens")
            labels = [o.replace("_", "_\n") if len(o) > 9 else o for o in order]
            ax.set_xticks(range(len(order)), labels, fontsize=7, rotation=0)
            ax.set_yticks(range(len(order)), order, fontsize=7)
            mx = max(max(r) for r in m) or 1
            for i, row in enumerate(m):
                for j, v in enumerate(row):
                    if v:
                        ax.text(j, i, v, ha="center", va="center", fontsize=8, color="white" if v > mx / 2 else INK)
            ax.set_xlabel("predicted")
            ax.set_ylabel("silver label")
            f1 = s[head]["test"]["macro_f1"]
            ax.set_title(f"{title}: {head}, test n=60, macro-F1 {f1:.3f}", fontsize=9)
            for side in ("top", "right"):
                ax.spines[side].set_visible(True)
        note = " Rules' 'no move' is scored as OTHER." if head == "move" else " No objection is NONE."
        fig.text(0.5, 0.01, "Counts on the frozen silver test split (LLM-annotator labels)." + note, ha="center", fontsize=8, color=MUTED)
        fig.tight_layout(rect=(0, 0.04, 1, 1))
        fig.savefig(FIG / f"confusion-{head}.png", dpi=180)
        plt.close(fig)


def pyramid() -> None:
    layers = [
        ("Smoke against live URLs: 7 checks", 7, "#8c6d1f"),
        ("Lighthouse mobile + 360 px checks", 4, "#a0812f"),
        ("E2E site (Playwright): 27", 27, GOLD),
        ("E2E app (Playwright, incl. privacy + axe): 17", 17, "#d8ad4f"),
        ("Hand-verified examples: 13 (14 tests)", 14, GREEN),
        ("Unit + property tests (Vitest/node:test): 1,338 + boundary 6", 1344, "#2f8a72"),
    ]
    fig, ax = plt.subplots(figsize=(8, 4.2))
    n = len(layers)
    for i, (label, _, c) in enumerate(layers):
        w = 0.25 + 0.75 * (i + 1) / n
        y = n - i
        ax.fill_between([0.5 - w / 2, 0.5 + w / 2], y - 0.45, y + 0.45, color=c)
        ax.text(0.5, y, label, ha="center", va="center", color="white", fontsize=8.5)
    ax.set_xlim(0, 1)
    ax.set_ylim(0.4, n + 0.6)
    ax.axis("off")
    ax.set_title("Test layers at main 6b59550 (2026-12-09); width is not to scale", fontsize=9)
    fig.tight_layout()
    fig.savefig(FIG / "test-pyramid.png", dpi=180)
    plt.close(fig)


if __name__ == "__main__":
    FIG.mkdir(parents=True, exist_ok=True)
    ladder()
    s = load_systems()
    baseline_bars(s)
    confusions(s)
    pyramid()
    print("figures written to", FIG)
