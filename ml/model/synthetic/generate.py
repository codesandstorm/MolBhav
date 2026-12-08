"""SYNTHETIC smoke-test set for the T5 pipeline. NOT gold, NOT real, NOT for any claim.

Writes ml/model/synthetic/messages.jsonl (about 60 template-made rows) and labels_alt.jsonl
(a second, made-up "rater" with seeded flips, only to exercise the kappa code). The first
line of each file is a SYNTHETIC banner object; readers skip it. Seeded (42): re-running
writes the same bytes.

Run: python ml/model/synthetic/generate.py
"""

from __future__ import annotations

import json
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
SEED = 42
BANNER = {
    "SYNTHETIC": (
        "Template-generated smoke-test rows for the T5 pipeline. Not gold, not real client "
        "messages, never used for any claim. Scores on this file are printed to the console only."
    )
}

AMOUNTS = ["45k", "₹38,000", "40 hazaar", "1.5L", "30 hajar", "Rs 25,000", "35k", "50,000"]
WORK = ["website", "logo", "landing page", "app", "site redesign"]

# (template, objection, language). {a} = an amount, {w} = a piece of work.
TEMPLATES: dict[str, list[tuple[str, str, str]]] = {
    "PRICE_POSITION": [
        ("Can you do the {w} for {a}? That's what we planned.", "NONE", "en"),
        ("What's your best price for the {w}?", "NONE", "en"),
        ("Final rate kya hoga aapka is {w} ka?", "NONE", "hinglish"),
        ("Our budget is {a} for this, can you work with that?", "BUDGET", "en"),
        ("{a} mein ho jayega kya {w}?", "NONE", "hinglish"),
        ("Bhai {a} final, isse zyada nahi.", "BUDGET", "hinglish"),
    ],
    "PUSHBACK": [
        ("That's way more than we expected for a simple {w}.", "SCOPE", "en"),
        ("Bhai itna jyada? Thoda kam karo.", "BUDGET", "hinglish"),
        ("Too expensive, others on Fiverr charge half.", "COMPETITOR", "en"),
        ("This is out of our budget, not possible right now.", "BUDGET", "en"),
        ("Bahut mehenga hai yaar, kum karo please.", "BUDGET", "hinglish"),
        ("Dusre designer isse sasta kar rahe hain.", "COMPETITOR", "hinglish"),
    ],
    "CONCESSION": [
        ("Okay, I can stretch to {a} if it's live by the 20th.", "TIMELINE", "en"),
        ("Theek hai, advance 50% de dete hain.", "PAYMENT_TERMS", "hinglish"),
        ("Fine, we can skip the blog part of the {w}.", "SCOPE", "en"),
        ("Chalo {a} de denge, bas jaldi chahiye.", "TIMELINE", "hinglish"),
        ("Alright, you can take two more days.", "NONE", "en"),
        ("We can go up to {a}, that's our limit.", "BUDGET", "en"),
    ],
    "INFO_REQUEST": [
        ("How many revisions are included, and do you handle hosting?", "NONE", "en"),
        ("Kitne din lagenge poora karne mein?", "TIMELINE", "hinglish"),
        ("Can you share some past work for a {w}?", "TRUST", "en"),
        ("Portfolio dikhao pehle, phir baat karte hain.", "TRUST", "hinglish"),
        ("When can you start, and how long will the {w} take?", "TIMELINE", "en"),
        ("Hosting aur domain bhi include hai kya?", "SCOPE", "hinglish"),
    ],
    "ACCEPT": [
        ("Sounds good, let's go ahead. Send me the invoice.", "NONE", "en"),
        ("Done hai, kal se start karo.", "NONE", "hinglish"),
        ("Perfect, that works for us. Please start.", "NONE", "en"),
        ("Deal. Payment details bhej do.", "NONE", "hinglish"),
        ("Agreed, let's finalise the {w}.", "NONE", "en"),
        ("Pakka, shuru kar do.", "NONE", "hinglish"),
    ],
    "OTHER": [
        ("Thanks for the quote, will discuss with my partner and revert.", "NONE", "en"),
        ("Hi, kal baat karte hain, abhi meeting mein hoon.", "NONE", "hinglish"),
        ("Hello! Hope you're doing well.", "NONE", "en"),
        ("Shukriya, main bata dunga.", "NONE", "hinglish"),
        ("Let me check with the team and get back to you.", "NONE", "en"),
        ("Busy hoon aaj, baad mein baat karte hain.", "NONE", "hinglish"),
    ],
}
PER_MOVE = 10
TEST_PER_MOVE = 3
OPENERS = ["", "Hi, ", "Ok so ", "Hey, ", ""]


def build() -> tuple[list[dict], list[dict]]:
    r = random.Random(SEED)
    rows: list[dict] = []
    for move, templates in TEMPLATES.items():
        made = []
        for i in range(PER_MOVE):
            tpl, objection, language = templates[i % len(templates)]
            text = tpl.format(a=r.choice(AMOUNTS), w=r.choice(WORK))
            if i >= len(templates):
                text = r.choice(OPENERS) + text[0].lower() + text[1:] if r.random() < 0.6 else text
            made.append(
                {
                    "text": text,
                    "quote_sent": r.choice([True, True, False]),
                    "move": move,
                    "objection": objection,
                    "language": language,
                }
            )
        r.shuffle(made)
        for j, row in enumerate(made):
            row["split"] = "test" if j < TEST_PER_MOVE else "train"
        rows.extend(made)
    for k, row in enumerate(rows, start=1):
        row["id"] = f"syn{k:03d}"
        row["source"] = "synthetic"
    moves = list(TEMPLATES)
    objections = ["NONE", "BUDGET", "SCOPE", "TIMELINE", "PAYMENT_TERMS", "TRUST", "COMPETITOR"]
    alt = []
    for row in rows:
        move = row["move"] if r.random() > 0.15 else r.choice(moves)
        objection = row["objection"] if r.random() > 0.2 else r.choice(objections)
        alt.append({"id": row["id"], "source": "synthetic", "move": move, "objection": objection})
    return rows, alt


def _write(path: Path, rows: list[dict]) -> None:
    keyed = [{**BANNER}] + [
        {k: row[k] for k in ("id", "source", "split", "text", "quote_sent", "move", "objection", "language") if k in row}
        for row in rows
    ]
    path.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in keyed), encoding="utf-8", newline="\n")


def main() -> None:
    rows, alt = build()
    _write(HERE / "messages.jsonl", rows)
    _write(HERE / "labels_alt.jsonl", alt)
    print(f"SYNTHETIC: wrote {len(rows)} rows to messages.jsonl and labels_alt.jsonl")


if __name__ == "__main__":
    main()
