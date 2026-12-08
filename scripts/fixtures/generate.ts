/**
 * Synthetic extraction fixtures (T1). Every name, address, message and amount below is made
 * up for testing: no real client data, ever. Writes apps/app/test/fixtures/:
 *   chats/<id>.png      fake chat screenshots: HTML bubbles captured with Playwright
 *   emails/<id>.eml     fake emails, with quoted replies and signatures
 *   texts/<id>.txt      fake pasted chats
 *   truth.json          the ground truth for each: text, sender and amounts (whole rupees)
 *
 * The expected rupees are written by hand here, not computed by the parser under test.
 * Run: node scripts/fixtures/generate.ts   (locally uses the system Edge; CI=1 uses Chromium)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const OUT = fileURLToPath(new URL('../../apps/app/test/fixtures/', import.meta.url));

export interface TruthMessage {
  sender: 'client' | 'me';
  text: string;
  /** every amount in the text, whole rupees as strings, in order */
  amounts: string[];
}
export interface Truth {
  id: string;
  kind: 'screenshot' | 'email' | 'text_file';
  file: string;
  messages: TruthMessage[];
}

interface Chat {
  id: string;
  theme: 'light' | 'dark';
  contact: string;
  date: string;
  bubbles: (TruthMessage & { time: string })[];
}

const c = (text: string, time: string, ...amounts: string[]) => ({
  sender: 'client' as const,
  text,
  time,
  amounts,
});
const m = (text: string, time: string, ...amounts: string[]) => ({
  sender: 'me' as const,
  text,
  time,
  amounts,
});

export const CHATS: Chat[] = [
  {
    id: 'chat-01-lakh-commas',
    theme: 'light',
    contact: 'Rohan (Bakery site)',
    date: '12 March 2026',
    bubbles: [
      c('Hi, saw your portfolio. Need a website for my bakery.', '10:02 am'),
      m('Sure. For 8 pages with an order form it will be ₹1,20,000.', '10:05 am', '120000'),
      c('That is too much for us. Can you do 80k?', '10:11 am', '80000'),
    ],
  },
  {
    id: 'chat-02-k-hinglish',
    theme: 'dark',
    contact: 'Priya Events',
    date: '3 April 2026',
    bubbles: [
      c('Bhai logo ka kitna loge?', '4:15 pm'),
      m('Logo plus brand kit ka 45k hoga.', '4:20 pm', '45000'),
      c('Thoda kam karo, 30 hazaar me final karte hain', '4:31 pm', '30000'),
    ],
  },
  {
    id: 'chat-03-lakh-decimal',
    theme: 'light',
    contact: 'Kabir Studio',
    date: '21 May 2026',
    bubbles: [
      c('Budget for the full app is around 1.5L', '11:40 am', '150000'),
      m('The app needs 2.4L for both platforms.', '11:52 am', '240000'),
      c('Let us meet at 2L then?', '12:03 pm', '200000'),
    ],
  },
  {
    id: 'chat-04-rs-day-rate',
    theme: 'dark',
    contact: 'Meera K',
    date: '9 June 2026',
    bubbles: [
      c('What is your day rate for editing?', '9:10 am'),
      m('Rs. 6,000 per day, minimum 3 days.', '9:14 am', '6000'),
      c('Can you do 4500 per day?', '9:20 am', '4500'),
    ],
  },
  {
    id: 'chat-05-long-wrap',
    theme: 'light',
    contact: 'Arjun Retail',
    date: '2 July 2026',
    bubbles: [
      c(
        'We liked the proposal but our finance team approved only ₹65,000 for the whole redesign including the mobile screens.',
        '3:05 pm',
        '65000',
      ),
      m('I can do ₹75,000 if we drop the blog pages.', '3:18 pm', '75000'),
    ],
  },
  {
    id: 'chat-06-hazaar-words',
    theme: 'dark',
    contact: 'Sana',
    date: '14 August 2026',
    bubbles: [
      m('Pura project 50 hazaar ka hai.', '6:40 pm', '50000'),
      c('Hum 35 hazaar tak de sakte hain, advance 10 hazaar', '6:55 pm', '35000', '10000'),
      c('Aur baaki delivery pe', '6:56 pm'),
    ],
  },
  {
    id: 'chat-07-range',
    theme: 'light',
    contact: 'Dev Patel',
    date: '30 September 2026',
    bubbles: [
      c('Our budget is 40-45k for the landing page.', '1:12 pm', '40000'),
      m('Landing page with copy is ₹55,000.', '1:30 pm', '55000'),
    ],
  },
  {
    id: 'chat-08-big-lakh',
    theme: 'dark',
    contact: 'Nikhil Infra',
    date: '5 November 2026',
    bubbles: [
      m('The 3 month retainer is ₹2,50,000 in total.', '10:20 am', '250000'),
      c('Management wants it under ₹2,00,000.', '10:45 am', '200000'),
      c('Can we split it as 1L now and 1L later?', '10:47 am', '100000', '100000'),
    ],
  },
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const chatHtml = (ch: Chat) => {
  const dark = ch.theme === 'dark';
  const bg = dark ? '#0b141a' : '#efeae2';
  const head = dark ? '#202c33' : '#008069';
  const inC = dark ? '#202c33' : '#ffffff';
  const outC = dark ? '#005c4b' : '#d9fdd3';
  const fg = dark ? '#e9edef' : '#111b21';
  const meta = dark ? '#8696a0' : '#667781';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;width:390px;min-height:760px;background:${bg};font-family:Arial,Helvetica,sans-serif;color:${fg}}
  .bar{height:24px;background:${head}}
  .head{height:52px;background:${head};color:#fff;display:flex;align-items:center;padding:0 16px;font-size:17px;font-weight:bold}
  .wrap{padding:12px 10px 80px;display:flex;flex-direction:column;gap:14px}
  .date{align-self:center;background:${dark ? '#182229' : '#ffffff'};color:${meta};font-size:13px;padding:5px 12px;border-radius:8px}
  .b{max-width:76%;padding:7px 9px 6px;border-radius:9px;font-size:16px;line-height:21px}
  .in{align-self:flex-start;background:${inC}}
  .out{align-self:flex-end;background:${outC}}
  .t{display:block;text-align:right;font-size:12px;line-height:14px;color:${meta};margin-top:2px}
  .foot{position:fixed;bottom:0;left:0;right:0;height:56px;background:${dark ? '#202c33' : '#f0f2f5'}}
  </style></head><body><div class="bar"></div><div class="head">${esc(ch.contact)}</div>
  <div class="wrap"><div class="date">${esc(ch.date)}</div>
  ${ch.bubbles
    .map(
      (b) =>
        `<div class="b ${b.sender === 'me' ? 'out' : 'in'}">${esc(b.text)}<span class="t">${b.time}</span></div>`,
    )
    .join('\n')}
  </div><div class="foot"></div></body></html>`;
};

// ---------------------------------------------------------------- emails and texts

interface Doc {
  id: string;
  kind: 'email' | 'text_file';
  body: string;
  messages: TruthMessage[];
}

export const MY_EMAIL = 'me@example.test';

export const DOCS: Doc[] = [
  {
    id: 'email-01-reply-quote',
    kind: 'email',
    body: [
      'From: Asha Rao <asha@client.example>',
      `To: Me <${MY_EMAIL}>`,
      'Subject: Re: Website quote',
      'Date: Tue, 10 Mar 2026 10:12:00 +0530',
      'Message-ID: <a1@client.example>',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      'Hi,',
      '',
      'Thanks for the quote. Our budget is ₹90,000 for everything.',
      'Can you work with that?',
      '',
      'Regards,',
      'Asha Rao',
      'Marketing Lead',
      '',
      `On Mon, 9 Mar 2026 at 18:40, Me <${MY_EMAIL}> wrote:`,
      '> Hi Asha,',
      '> The full website comes to ₹1,40,000 with 3 rounds of changes.',
      '> Thanks',
      '',
    ].join('\r\n'),
    messages: [
      {
        sender: 'me',
        text: 'Hi Asha,\nThe full website comes to ₹1,40,000 with 3 rounds of changes.',
        amounts: ['140000'],
      },
      {
        sender: 'client',
        text: 'Hi,\n\nThanks for the quote. Our budget is ₹90,000 for everything.\nCan you work with that?',
        amounts: ['90000'],
      },
    ],
  },
  {
    id: 'email-02-html-hinglish',
    kind: 'email',
    body: [
      'From: Vikram <vikram@shop.example>',
      `To: ${MY_EMAIL}`,
      'Subject: Video editing',
      'Date: Wed, 15 Apr 2026 21:05:00 +0530',
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<html><body><p>Namaste,</p><p>Reels ke liye 25k de sakte hain per month.</p><p>Sent from my iPhone</p></body></html>',
      '',
    ].join('\r\n'),
    messages: [
      {
        sender: 'client',
        text: 'Namaste,\nReels ke liye 25k de sakte hain per month.',
        amounts: ['25000'],
      },
    ],
  },
  {
    id: 'text-01-speakers',
    kind: 'text_file',
    body: [
      'Client: Hello, need 5 blog posts every month',
      'Me: Sure, ₹3,000 per post',
      'Client: 2000 per post chalega?',
      'Me: 2500 is my best for this.',
    ].join('\n'),
    messages: [
      { sender: 'client', text: 'Hello, need 5 blog posts every month', amounts: [] },
      { sender: 'me', text: 'Sure, ₹3,000 per post', amounts: ['3000'] },
      { sender: 'client', text: '2000 per post chalega?', amounts: ['2000'] },
      { sender: 'me', text: '2500 is my best for this.', amounts: ['2500'] },
    ],
  },
  {
    id: 'text-02-whatsapp-export',
    kind: 'text_file',
    body: [
      '12/03/2026, 10:15 am - Neha: Hi! App design ka quote bhejo',
      '12/03/2026, 10:40 am - You: 1.8L for 20 screens',
      '12/03/2026, 11:02 am - Neha: 1.2L max hai humara',
      'thoda adjust karo',
    ].join('\n'),
    messages: [
      { sender: 'client', text: 'Hi! App design ka quote bhejo', amounts: [] },
      { sender: 'me', text: '1.8L for 20 screens', amounts: ['180000'] },
      { sender: 'client', text: '1.2L max hai humara\nthoda adjust karo', amounts: ['120000'] },
    ],
  },
];

const main = async () => {
  for (const d of ['chats', 'emails', 'texts']) mkdirSync(join(OUT, d), { recursive: true });
  const truth: Truth[] = [];
  const browser = await chromium.launch(process.env.CI ? {} : { channel: 'msedge' });
  // each chat at phone resolution (2x) and at a harder, low resolution (1x)
  for (const scale of [2, 1]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 760 },
      deviceScaleFactor: scale,
    });
    for (const ch of CHATS) {
      await page.setContent(chatHtml(ch));
      const id = scale === 2 ? ch.id : `${ch.id}-1x`;
      const file = `chats/${id}.png`;
      await page.screenshot({ path: join(OUT, file), fullPage: false });
      truth.push({
        id,
        kind: 'screenshot',
        file,
        messages: ch.bubbles.map(({ sender, text, amounts }) => ({ sender, text, amounts })),
      });
    }
    await page.close();
  }
  await browser.close();
  for (const d of DOCS) {
    const file = d.kind === 'email' ? `emails/${d.id}.eml` : `texts/${d.id}.txt`;
    writeFileSync(join(OUT, file), d.body);
    truth.push({ id: d.id, kind: d.kind, file, messages: d.messages });
  }
  writeFileSync(
    join(OUT, 'truth.json'),
    `${JSON.stringify({ myEmail: MY_EMAIL, fixtures: truth }, null, 2)}\n`,
  );
  console.log(`wrote ${truth.length} fixtures`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
