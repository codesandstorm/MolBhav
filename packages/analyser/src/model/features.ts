/**
 * Normalisation and n-gram features for the learned analyser: a line-for-line port of
 * ml/model/features.py. packages/analyser/test/model.test.ts checks both give the same tokens
 * and feature counts on the exported fixtures; change the two files together.
 *
 * Case is ignored and the Roman-Hindi spelling variants the rules treat as one word
 * (rules.ts: ZYADA, NAHI, KAM, KITNA, …) map to one token. Every number becomes "0".
 */

/** spelling variants → one canonical token (same table as features.py VARIANT_GROUPS) */
export const VARIANT_GROUPS: Readonly<Record<string, readonly string[]>> = {
  zyada: ['jyada', 'jada', 'zada', 'zyaada', 'jyaada', 'ziada'],
  nahi: ['nahin', 'nai', 'nhi', 'nahee'],
  kam: ['kum'],
  kitna: ['kitni', 'kitne'],
  mehnga: ['mehenga'],
  bahut: ['bohot', 'bahot', 'bhot'],
  theek: ['thik'],
  kyun: ['kyon', 'kyu'],
  kaafi: ['kafi'],
  chhota: ['chota'],
  dusra: ['dusre', 'doosra', 'doosre'],
  bharosa: ['bharose', 'bhrosa', 'bhrose'],
  dhanyavaad: ['dhanyawad'],
  hazaar: ['hajar', 'hazar', 'hazzar'],
  lakh: ['lac', 'lakhs', 'lacs'],
  rs: ['inr', 'rupees', 'rupee', 'rupaye', 'rupay', 'rupiya'],
  please: ['pls', 'plz'],
};

const VARIANTS = new Map<string, string>(
  Object.entries(VARIANT_GROUPS).flatMap(([k, vs]) => vs.map((v) => [v, k] as const)),
);

export const WORD_NGRAMS = [1, 2] as const;
export const CHAR_NGRAMS = [3, 4] as const;

const QUOTES: Readonly<Record<string, string>> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '₹': ' rs ',
};
const QUOTE_RE = /[‘’“”₹]/g;
const UPPER = /[A-Z]/g;
const NUMBER = /[0-9][0-9,.]*[0-9]|[0-9]/g;
const WORD = /[a-z0-9]+/g;

/** NFKC, ASCII lower case, every number → "0", ASCII word runs, spelling variants merged. */
export const tokens = (text: string): string[] => {
  const s = text
    .normalize('NFKC')
    .replace(QUOTE_RE, (c) => QUOTES[c] ?? c)
    .replace(UPPER, (c) => c.toLowerCase())
    .replace(NUMBER, '0');
  return (s.match(WORD) ?? []).map((w) => VARIANTS.get(w) ?? w);
};

export const normalise = (text: string): string => tokens(text).join(' ');

/** Feature names for one message: word n-grams ("w:") and in-word char n-grams ("c:"). */
export const analyzer = (text: string): string[] => {
  const toks = tokens(text);
  const out: string[] = [];
  for (let n = WORD_NGRAMS[0]; n <= WORD_NGRAMS[1]; n++)
    for (let i = 0; i + n <= toks.length; i++) out.push('w:' + toks.slice(i, i + n).join(' '));
  for (const tok of toks) {
    const padded = ' ' + tok + ' ';
    for (let n = CHAR_NGRAMS[0]; n <= CHAR_NGRAMS[1]; n++)
      for (let i = 0; i + n <= padded.length; i++) out.push('c:' + padded.slice(i, i + n));
  }
  return out;
};

export const counts = (text: string): Map<string, number> => {
  const m = new Map<string, number>();
  for (const f of analyzer(text)) m.set(f, (m.get(f) ?? 0) + 1);
  return m;
};
