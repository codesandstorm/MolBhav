/**
 * The rule baseline's predictions for the T5 evaluation, from the real TypeScript analyser.
 * Run with node (type stripping): `node ml/model/rules_predict.ts < rows.jsonl`.
 *
 * stdin: one JSON object per line, {"id", "text", "quote_sent": true | false | null}.
 * stdout: one JSON object per line, {"id", "move", "objection", "abstained"}.
 *
 * Scoring convention: when the rules find no move evidence they return null and the user picks
 * by hand; for scoring, that counts as OTHER ("none of the above", GUIDELINES §1), and
 * `abstained` records it. A null objection is NONE. Nothing is logged: message text never
 * leaves this process except as the label it produced.
 */
import { analyse } from '../../packages/analyser/src/index.ts';

interface Row {
  id: string;
  text: string;
  quote_sent: boolean | null;
}

const chunks: Buffer[] = [];
for await (const c of process.stdin) chunks.push(c as Buffer);
const lines = Buffer.concat(chunks).toString('utf8').split('\n');

const out: string[] = [];
for (const line of lines) {
  if (line.trim() === '') continue;
  const row = JSON.parse(line) as Row;
  const a = analyse(row.text, { quoteSent: row.quote_sent });
  out.push(
    JSON.stringify({
      id: row.id,
      move: a.move ?? 'OTHER',
      objection: a.objection ?? 'NONE',
      abstained: a.move === null,
    }),
  );
}
process.stdout.write(out.join('\n') + (out.length ? '\n' : ''));
