// Renders docs/report/figures/*.mmd to PNG with Mermaid in headless Chromium (Playwright).
// Usage: node docs/report/build/render-mermaid.mjs <path to mermaid.min.js>
import { chromium } from '@playwright/test';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const figs = join(dirname(fileURLToPath(import.meta.url)), '..', 'figures');
const mermaidJs = readFileSync(process.argv[2], 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1400, height: 900 } });
await page.setContent('<html><body style="margin:0;background:#fff"><div id="o"></div></body></html>');
await page.addScriptTag({ content: mermaidJs });
for (const f of readdirSync(figs).filter((n) => n.endsWith('.mmd'))) {
  const src = readFileSync(join(figs, f), 'utf8');
  await page.evaluate(async (s) => {
    // eslint-disable-next-line no-undef
    mermaid.initialize({ startOnLoad: false, theme: 'neutral', fontFamily: 'Segoe UI, Arial, sans-serif', flowchart: { htmlLabels: true } });
    // eslint-disable-next-line no-undef
    const { svg } = await mermaid.render('g' + Math.random().toString(36).slice(2), s);
    document.getElementById('o').innerHTML = svg;
  }, src);
  const el = await page.$('#o svg');
  const png = await el.screenshot({ omitBackground: false });
  writeFileSync(join(figs, f.replace(/\.mmd$/, '.png')), png);
  console.log('rendered', f);
}
await browser.close();
