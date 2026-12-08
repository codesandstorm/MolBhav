/**
 * What the model sees. It is built on the Worker from the brief alone: the planner's template
 * draft for that brief (fillTemplate: enumerated fields and confirmed numbers, already through
 * checkDraft) plus fixed instructions. No client text exists here to include.
 */
import type { Draft, DraftRequest } from '@molbhav/planner';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

const LANG: Record<DraftRequest['lang'], string> = {
  en: 'plain Indian English',
  hinglish: 'Hinglish written only in Roman (Latin) letters, never Devanagari',
};

const TONE: Record<DraftRequest['tone'], string> = {
  polite: 'warm and polite',
  firm: 'calm and firm',
};

const SYSTEM = [
  'You reword short replies that an Indian freelancer sends to a client about price.',
  'Rewrite the draft so it reads naturally. Keep its meaning and every commitment.',
  'Copy every amount, percentage and number exactly as written, including the ₹ sign and commas.',
  'Do not add any other number, amount, percentage, date, count or number word.',
  'Keep every part in square brackets exactly as written, brackets included.',
  'Do not mention tax, GST or anything legal. Do not add a greeting name or a signature.',
  'Answer with the reworded reply only: one short paragraph, no quotes, no notes.',
].join(' ');

/** the messages for one draft: fixed instructions and the template text, nothing else */
export const promptFor = (
  brief: DraftRequest,
  template: Extract<Draft, { ok: true }>,
): ChatMessage[] => [
  { role: 'system', content: SYSTEM },
  {
    role: 'user',
    content: `Language: ${LANG[brief.lang]}. Tone: ${TONE[brief.tone]}.\nDraft:\n${template.text}`,
  },
];
