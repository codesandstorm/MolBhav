"""Export docs/report/TECHNICAL_REPORT.md to HTML (intermediate), PDF and DOCX.

    pip install markdown python-docx       # plus the repo's Playwright Chromium for the PDF
    python docs/report/build/export.py

PDF: Markdown -> HTML (python-markdown) -> printed by headless Chromium (export-pdf.mjs).
DOCX: a small Markdown subset (headings, paragraphs, lists, tables, code, quotes, images)
written with python-docx. Figures are the PNGs in docs/report/figures/ (Mermaid diagrams are
pre-rendered by render-mermaid.mjs).
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

import markdown

HERE = Path(__file__).resolve().parent
REPORT = HERE.parent
SRC = REPORT / "TECHNICAL_REPORT.md"

CSS = """
@page { size: A4; margin: 18mm 16mm 18mm 16mm; }
body { font-family: 'Segoe UI', 'IBM Plex Sans', Arial, sans-serif; font-size: 10pt; line-height: 1.45; color: #1f2a27; }
h1 { font-size: 20pt; color: #0f3d33; border-bottom: 2px solid #c9962e; padding-bottom: 4px; }
h2 { font-size: 14.5pt; color: #0f3d33; margin-top: 22px; break-after: avoid; }
h3 { font-size: 11.5pt; color: #1f6f5c; break-after: avoid; }
table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 8.4pt; break-inside: auto; }
th, td { border: 1px solid #c8cfcb; padding: 3px 5px; vertical-align: top; }
th { background: #eef3f0; }
tr { break-inside: avoid; }
code { font-family: Consolas, 'Courier New', monospace; font-size: 8.6pt; background: #f3f5f4; padding: 0 2px; }
pre { background: #f3f5f4; padding: 7px 9px; border-left: 3px solid #1f6f5c; font-size: 8.2pt; white-space: pre-wrap; break-inside: avoid; }
pre code { background: none; padding: 0; }
blockquote { border-left: 4px solid #c9962e; background: #fbf7ee; margin: 10px 0; padding: 4px 12px; }
img { max-width: 100%; display: block; margin: 8px auto 2px; break-inside: avoid; }
p > em:only-child { display: block; text-align: center; font-size: 8.5pt; color: #5d6763; }
hr { border: none; border-top: 1px solid #c8cfcb; }
a { color: #1f6f5c; }
"""


LIST = re.compile(r"^(\s*)([-*]|\d+\.)\s+")


def gfm_lists(md: str) -> str:
    """python-markdown wants a blank line before a list and 4-space nesting; GitHub does not."""
    out: list[str] = []
    fence = False
    for line in md.splitlines():
        if line.startswith("```"):
            fence = not fence
        m = None if fence else LIST.match(line)
        if m:
            if m.group(1):
                line = "    " * (len(m.group(1)) // 2) + line.lstrip()
            prev = out[-1] if out else ""
            if prev.strip() and not LIST.match(prev) and not prev.startswith("    "):
                out.append("")
        out.append(line)
    return "\n".join(out) + "\n"


def to_html() -> Path:
    md = gfm_lists(SRC.read_text(encoding="utf-8"))
    body = markdown.markdown(md, extensions=["tables", "fenced_code", "sane_lists"])
    body = body.replace('src="figures/', 'src="../figures/')  # the HTML lives in build/
    html = f"<!DOCTYPE html><html><head><meta charset='utf-8'><title>MolBhav: Technical Report</title><style>{CSS}</style></head><body>{body}</body></html>"
    out = REPORT / "build" / "TECHNICAL_REPORT.html"
    out.write_text(html, encoding="utf-8")
    return out


def to_pdf(html: Path) -> None:
    pdf = REPORT / "TECHNICAL_REPORT.pdf"
    subprocess.run(["node", str(HERE / "export-pdf.mjs"), str(html), str(pdf)], check=True)


# ---------------------------------------------------------------- DOCX

INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)]+\))")


def add_runs(par, text: str) -> None:
    from docx.shared import Pt

    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            par.add_run(part[2:-2]).bold = True
        elif part.startswith("`") and part.endswith("`"):
            r = par.add_run(part[1:-1])
            r.font.name = "Consolas"
            r.font.size = Pt(8.5)
        elif part.startswith("[") and "](" in part:
            label, url = part[1:-1].split("](", 1)
            par.add_run(label if label == url else f"{label} ({url})")
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            par.add_run(part[1:-1]).italic = True
        else:
            par.add_run(part)


def to_docx() -> None:
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Cm, Pt

    doc = Document()
    sec = doc.sections[0]
    sec.left_margin = sec.right_margin = Cm(1.8)
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(10)
    lines = SRC.read_text(encoding="utf-8").splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            j = i + 1
            buf = []
            while j < len(lines) and not lines[j].startswith("```"):
                buf.append(lines[j])
                j += 1
            p = doc.add_paragraph()
            r = p.add_run("\n".join(buf))
            r.font.name = "Consolas"
            r.font.size = Pt(8)
            i = j + 1
            continue
        if line.startswith(">"):
            buf = []
            while i < len(lines) and lines[i].startswith(">"):
                buf.append(lines[i].lstrip(">").strip())
                i += 1
            if any(b.startswith("|") for b in buf):
                add_table(doc, [b for b in buf if b.startswith("|")])
                rest = [b for b in buf if b and not b.startswith("|")]
            else:
                rest = [b for b in buf if b]
            for b in rest:
                p = doc.add_paragraph(style="Intense Quote")
                add_runs(p, b)
            continue
        m = re.match(r"^(#{1,4})\s+(.*)", line)
        if m:
            doc.add_heading(m.group(2), level=min(len(m.group(1)) - 1, 3) if len(m.group(1)) > 1 else 0)
            i += 1
            continue
        if line.startswith("|"):
            buf = []
            while i < len(lines) and lines[i].startswith("|"):
                buf.append(lines[i])
                i += 1
            add_table(doc, buf)
            continue
        m = re.match(r"^!\[[^\]]*\]\(([^)]+)\)", line)
        if m:
            doc.add_picture(str(REPORT / m.group(1)), width=Cm(16.5))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
            i += 1
            continue
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)", line)
        if m:
            style = "List Number" if m.group(2)[0].isdigit() else "List Bullet"
            if len(m.group(1)) >= 2:
                style += " 2"
            p = doc.add_paragraph(style=style)
            add_runs(p, m.group(3))
            i += 1
            continue
        if line.strip() in ("", "---"):
            i += 1
            continue
        p = doc.add_paragraph()
        add_runs(p, line)
        if line.startswith("*") and line.endswith("*"):
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        i += 1
    doc.save(REPORT / "TECHNICAL_REPORT.docx")


def add_table(doc, rows: list[str]) -> None:
    from docx.shared import Pt

    cells = [[c.strip() for c in r.strip().strip("|").split("|")] for r in rows]
    cells = [r for r in cells if not all(re.fullmatch(r":?-{2,}:?", c) for c in r if c)]
    if not cells:
        return
    width = max(len(r) for r in cells)
    t = doc.add_table(rows=len(cells), cols=width)
    t.style = "Table Grid"
    for ri, r in enumerate(cells):
        for ci in range(width):
            par = t.cell(ri, ci).paragraphs[0]
            add_runs(par, r[ci] if ci < len(r) else "")
            for run in par.runs:
                run.font.size = Pt(8)
                if ri == 0:
                    run.bold = True


if __name__ == "__main__":
    html = to_html()
    to_pdf(html)
    try:
        to_docx()
    except ImportError:
        print("python-docx not installed: DOCX skipped", file=sys.stderr)
    print("exported PDF and DOCX to", REPORT)
