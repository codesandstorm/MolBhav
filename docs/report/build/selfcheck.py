"""Self-check for docs/report/TECHNICAL_REPORT.md.

    python docs/report/build/selfcheck.py

1. Every repository path the report writes in backticks or as a link target exists.
   A token counts as a path when it starts with a top-level folder of the repository
   (apps/, packages/, ml/, docs/, scripts/, .github/) or is a known root file.
   Placeholders (<dir>, <url>, ...), globs (*) and git-ignored outputs are skipped.
2. Every row of the command table in section 17.1 says whether it was run.
3. Every Evidence-table row (Appendix A) has a non-empty source column.

Prints each problem and exits 1 if there is any. Reads only the report and the file system.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
REPORT = ROOT / "docs" / "report" / "TECHNICAL_REPORT.md"
PREFIXES = ("apps/", "packages/", "ml/", "docs/", "scripts/", ".github/")
ROOT_FILES = {"package.json", "package-lock.json", "tracks.json"}
# outputs that are git-ignored or private on purpose: named in the text, never committed
IGNORED = ("ml/gold/data", "data/raw", "ml/scripts/audit/_out", "apps/app/dist", "apps/site/dist")


def candidate_paths(text: str) -> set[str]:
    toks = set(re.findall(r"`([^`\n]+)`", text)) | set(re.findall(r"\]\(([^)\s]+)\)", text))
    out = set()
    for t in toks:
        for part in re.split(r"[\s,;]+", t):
            part = part.strip("()'\"").rstrip(".:")
            part = re.sub(r"(:\d+)$", "", part)  # file.ts:12
            part = part.split("#")[0]
            if part.startswith("figures/"):
                part = "docs/report/" + part
            if not part.startswith(PREFIXES):
                continue
            if any(c in part for c in "<>*{}…") or part.startswith(IGNORED):
                continue
            out.add(part)
    return out


def main() -> int:
    text = REPORT.read_text(encoding="utf-8")
    problems = []
    paths = candidate_paths(text)
    for p in sorted(paths):
        if not (ROOT / p).exists():
            problems.append(f"missing path: {p}")

    sec = text.split("### 17.1", 1)[1].split("###", 1)[0] if "### 17.1" in text else ""
    rows = [r for r in sec.splitlines() if r.startswith("| ") and not r.startswith("| Layer") and "---" not in r]
    for r in rows:
        last = r.rstrip(" |").rsplit("|", 1)[-1].strip()
        if not last:
            problems.append(f"command row without a run status: {r[:80]}")

    ev = text.split("## Appendix A.", 1)[1].split("## Appendix B.", 1)[0]
    n_ev = 0
    for r in ev.splitlines():
        if re.match(r"^\| \d+[a-z]? \|", r):
            n_ev += 1
            cells = [c.strip() for c in r.strip().strip("|").split("|")]
            if len(cells) < 4 or not cells[3]:
                problems.append(f"evidence row without a source: {r[:80]}")

    for p in problems:
        print(p)
    print(f"{len(paths)} paths checked, {len(rows)} command rows, {n_ev} evidence rows, {len(problems)} problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
