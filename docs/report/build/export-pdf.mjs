// Prints an HTML file to PDF with Playwright's Chromium: node export-pdf.mjs <in.html> <out.pdf>
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';

const [, , input, output] = process.argv;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(input).href, { waitUntil: 'load' });
await page.pdf({
  path: output,
  format: 'A4',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate:
    '<div style="font-size:7pt;width:100%;text-align:center;color:#6b7570">MolBhav technical report · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
  margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' },
});
await browser.close();
console.log('wrote', output);
