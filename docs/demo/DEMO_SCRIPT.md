# MolBhav: 4-minute judge walkthrough

**The one link:** https://molbhav-es8.pages.dev

**Before you start**
- Open the link once on the demo phone or laptop while online. The app works offline after its first load, and the sample conversation needs no upload or internet.
- If the venue Wi-Fi drops: the sample still runs end to end. "Improve wording with AI" then shows a one-line "Offline wording" note and keeps the template draft. Nothing else changes.
- Every number on screen carries a label: FACT, CALCULATION, ESTIMATE or USER DECISION. Point at them.

## 0:00–0:30 · The problem

> "Freelancers in India get a WhatsApp message like *'Budget thoda tight hai, ₹30,000 mein ho jayega?'* and answer on gut feel, often below what the job costs them. MolBhav works out the lowest price you can accept from your own costs, reads the client's message on your phone, and plans a reply that never goes below that floor."

**Click:** on the site, scroll once past the hero to **THE FLOOR HOLDS**. The offers fall; the two below ₹38,000 stop at the gold line. The line is a CALCULATION from the example deal, not a market rate.

## 0:30–1:00 · Into the app with the sample

**Click:** **Try the sample** (hero). The app opens on **Check what was read** (step 3 of 7). A dashed "Sample data" line confirms that the chat is invented and built in.

> "This is an invented chat about a bakery logo and brand kit. A real user adds screenshots, emails or pasted text instead (step 1), which the app reads on the phone with on-device OCR. The sample skips the upload so the demo never depends on the network."

Optional: press **Back** to show step 1, **Add the conversation**, with its one-line note: "Your chat is read on this device only. It is never uploaded or stored." To return, press **Back** again, then **Try a sample conversation** on the welcome screen.

## 1:00–1:30 · Review the amount (S3)

**Click:** **Confirm** next to ₹30,000 (and any other amount it asks about), then **Continue**.

> "Nothing is worked out from a number you haven't confirmed. If the OCR misread it, you'd press **Correct it**."

## 1:30–2:00 · Understand (S4)

The **What they're saying** screen: "In short: They name a price or ask for one… Their number: ₹30,000", each part labelled ESTIMATE, with a confidence.

> "This is a rule-based analyser running in a Web Worker on the phone. It may be wrong, so you can change any line with **Not right? Pick it yourself**."

**Click:** **Why this?** next to one line to show the explanation. Close it. Then **See my playbook**.

## 2:00–2:45 · Playbook and "Why this?" (S5, S6)

The **Your playbook** screen shows the situation, your position (opening ₹52,500, target ₹45,600, floor ₹38,000, each a CALCULATION) and 2 to 4 prepared replies.

**Click:** **Why this? Floor (for you only)**.

> "Every number can be opened. The floor is computed from your days, your costs and the money you need, with exact rupee arithmetic, and the drawer shows each step. The client never sees the floor."

Close the drawer.

## 2:45–3:30 · Draft and the number check (S7)

**Click:** **Draft this reply** on the first option. The **Draft your reply** screen shows a template draft in English or Hinglish, with a tone choice.

> "Every draft passes a fail-closed number check: it may only contain the numbers this reply allows. Type a lower price into the draft and the check blocks copying."

**Click:** **Improve wording with AI**. The exact JSON brief appears: enumerated fields and confirmed numbers, never the client's message.

**Click:** **Send this brief**. Online, the reworded draft comes back and passes the same number check. Offline or on a timeout, an "Offline wording" note appears and the template stays.

## 3:30–4:00 · Privacy and close

**Click:** **Settings and privacy** (top bar): delete everything on this device in one step.

> "No account. The chat is read on the device and never stored. The only thing that can ever leave is that structured brief, and only when you press send. MolBhav doesn't give you a market rate. It gives you your own floor and a reply that respects it."

## If something goes wrong

| Symptom | Do this |
|---|---|
| No internet at all | Use **Try the sample**, or open the app and press **Try a sample conversation**. Skip the AI step or show the offline fallback. |
| The site doesn't load | Go straight to https://molbhav-app.pages.dev/#sample |
| A screenshot reads badly | That is the honest limit of on-device OCR: show **Correct it** on the review screen. |
