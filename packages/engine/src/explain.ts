/**
 * "Why this?" for the price ladder (sprint T3): turns a LadderOk into an ExplanationSet of the
 * `@molbhav/explain` trace format. Every result string is the engine's own trace result, so the
 * drawer shows exactly the numbers on screen. Counterfactuals re-run computeLadder with one input
 * changed and show only what it returns: nothing is estimated. Pure: reads the ladder, never
 * changes it, and never changes a number (docs/product/19_sprint_contract.md §1 rule 1).
 */
import {
  bi,
  explanation,
  type Bilingual,
  type Counterfactual,
  type EpistemicLabel,
  type ExplainedNumber,
  type Explanation,
  type ExplanationSet,
  type TraceInput,
} from '@molbhav/explain';
import { formatDecimal, formatINR, formatINRExact } from './format.ts';
import { computeLadder, type ExactInputs, type LadderInput, type LadderOk } from './ladder.ts';
import { Rational as R, type Rational } from './rational.ts';

/** which of t and a the user left at the recommended default (spec 13 D-L2: RECOMMENDATION) */
export interface LadderChoices {
  tSuggested?: boolean;
  aSuggested?: boolean;
}

export const ENGINE_IDS = {
  buffered: 'engine.buffered',
  labour: 'engine.labour',
  total: 'engine.total',
  perHour: 'engine.per_hour',
  rate: 'engine.rate',
  floor: 'engine.floor',
  target: 'engine.target',
  opening: 'engine.opening',
  room: 'engine.room',
  quote: 'engine.quote',
} as const;

/** The validated inputs written back as a LadderInput, so the engine can be re-run on them. */
export const ladderInputOf = (x: ExactInputs): LadderInput => {
  const out: LadderInput = {
    u: x.u,
    eu: x.eu,
    K: x.K.toFixedHalfUp(2),
    M: x.M.n.toString(),
    C: x.C.n.toString(),
    b: x.b.toString(),
    t: x.t.toString(),
    a: x.a.toString(),
  };
  // e and K have at most 2 decimal places (validation), so toFixedHalfUp(2) is exact
  if (x.e !== undefined) out.e = x.e.toFixedHalfUp(2);
  return out;
};

const dec = (r: Rational): string => {
  const f = formatDecimal(r);
  return (f.approx ? '≈ ' : '') + f.text;
};
const money = (r: Rational): string => {
  const f = formatINRExact(r);
  return (f.approx ? '≈ ' : '') + f.text;
};
const perOf = (u: ExactInputs['u']): string =>
  u === 'hour' ? '/hour' : u === 'month' ? '/month' : '';

/** the smallest whole ₹1,000 that is at least a tenth of x, and at least ₹1,000 */
const tenthStep = (x: bigint): bigint => {
  const tenth = (x + 9n) / 10n;
  const k = ((tenth + 999n) / 1000n) * 1000n;
  return k < 1000n ? 1000n : k;
};

type Rung = 'floor' | 'target' | 'opening' | 'room';

const signed = (d: bigint): string =>
  d === 0n ? 'no change' : d > 0n ? `+${formatINR(d)}` : formatINR(d);

/** re-run the engine with a change; null when the engine rejects the changed input */
const rerun = (base: ExactInputs, change: Partial<LadderInput>): LadderOk | null => {
  const r = computeLadder({ ...ladderInputOf(base), ...change });
  return r.ok ? r : null;
};

const rungText = (r: LadderOk, rung: Rung, was: LadderOk): string => {
  if (rung === 'room')
    return r.opening === r.target ? 'no room at this price' : `${r.concessionRoomPct}%`;
  const per = perOf(r.unit);
  return `${formatINR(r[rung])}${per} (${signed(r[rung] - was[rung])})`;
};

interface Change {
  change: Bilingual;
  input: Partial<LadderInput>;
}

/** the one-input changes each rung is tested against; each becomes a counterfactual only if the engine accepts it */
const changesFor = (x: ExactInputs, rung: Rung): Change[] => {
  const out: Change[] = [];
  const days = x.eu === 'hour' ? 'hours' : 'days';
  const din = x.eu === 'hour' ? 'ghante' : 'din';
  const more = x.eu === 'hour' ? 10n : 2n;
  if (rung === 'floor' || rung === 'target' || rung === 'opening') {
    const dM = tenthStep(x.M.n);
    out.push({
      change: bi(
        `If your monthly need were ${formatINR(dM)} more (${formatINR(x.M.n + dM)})`,
        `Agar aapki mahine ki zaroorat ${formatINR(dM)} zyada hoti (${formatINR(x.M.n + dM)})`,
      ),
      input: { M: (x.M.n + dM).toString() },
    });
    if (x.e !== undefined) {
      const e2 = x.e.add(R.of(more));
      out.push({
        change: bi(
          x.u === 'month'
            ? `If this client took ${more} more ${days} a month (${dec(e2)} ${days})`
            : `If this took ${more} more ${days} (${dec(e2)} ${days})`,
          x.u === 'month'
            ? `Agar yeh client har mahine ${more} ${din} zyada leta (${dec(e2)} ${din})`
            : `Agar is kaam mein ${more} ${din} zyada lagte (${dec(e2)} ${din})`,
        ),
        input: { e: e2.toFixedHalfUp(2) },
      });
      const dC = tenthStep(x.C.n);
      out.push({
        change: bi(
          `If your direct costs were ${formatINR(dC)} more (${formatINR(x.C.n + dC)})`,
          `Agar seedhe kharche ${formatINR(dC)} zyada hote (${formatINR(x.C.n + dC)})`,
        ),
        input: { C: (x.C.n + dC).toString() },
      });
    }
    const K2 = x.K.sub(R.of(more));
    out.push({
      change: bi(
        `If you could bill only ${dec(K2)} ${days} a month (${more} fewer)`,
        `Agar aap mahine mein sirf ${dec(K2)} ${din} bill kar paate (${more} kam)`,
      ),
      input: { K: K2.toFixedHalfUp(2) },
    });
    out.push({
      change: bi(
        `If your buffer were ${x.b + 10n}% instead of ${x.b}%`,
        `Agar buffer ${x.b}% ki jagah ${x.b + 10n}% hota`,
      ),
      input: { b: (x.b + 10n).toString() },
    });
  }
  if (rung === 'target' || rung === 'opening' || rung === 'room') {
    for (const d of [5n, -5n])
      out.push({
        change: bi(
          `If your target margin were ${x.t + d}% instead of ${x.t}%`,
          `Agar target margin ${x.t}% ki jagah ${x.t + d}% hota`,
        ),
        input: { t: (x.t + d).toString() },
      });
  }
  if (rung === 'opening' || rung === 'room') {
    for (const d of [5n, -5n])
      out.push({
        change: bi(
          `If your opening room were ${x.a + d}% instead of ${x.a}%`,
          `Agar opening room ${x.a}% ki jagah ${x.a + d}% hota`,
        ),
        input: { a: (x.a + d).toString() },
      });
  }
  return out;
};

const counterfactualsFor = (r: LadderOk, rung: Rung): Counterfactual[] => {
  const out: Counterfactual[] = [];
  for (const c of changesFor(r.inputs, rung)) {
    const alt = rerun(r.inputs, c.input);
    if (alt) out.push({ change: c.change, result: rungText(alt, rung, r) });
  }
  return out;
};

const FLOOR_CHANGERS = (x: ExactInputs): Bilingual[] => {
  const out: Bilingual[] = [
    bi(
      'What you need to earn in a month: more need, higher floor.',
      'Mahine ki zaroorat: zaroorat zyada, floor upar.',
    ),
    bi(
      'How many days (or hours) you can bill in a month: more billable time, lower floor.',
      'Mahine mein kitne din (ya ghante) bill kar sakte ho: zyada samay, floor neeche.',
    ),
    bi(
      'Your buffer for revisions and unbilled time: a bigger buffer raises the floor.',
      'Revisions aur bina bill ke samay ka buffer: buffer bada, floor upar.',
    ),
  ];
  if (x.e !== undefined) {
    out.unshift(
      bi(
        x.u === 'hour'
          ? 'The total hours: more hours spread your costs thinner, so the hourly floor drops.'
          : 'How long the work takes: more time, higher floor.',
        x.u === 'hour'
          ? 'Kul ghante: zyada ghante, kharcha har ghante par kam, toh floor neeche.'
          : 'Kaam kitna time lega: zyada time, floor upar.',
      ),
    );
    out.push(
      bi(
        'Direct costs for this work (tools, stock, subcontracting): every rupee of cost is added.',
        'Is kaam ke seedhe kharche (tools, stock, subcontracting): har rupaya floor mein judta hai.',
      ),
    );
  }
  return out;
};

const userInputs = (x: ExactInputs, choices: LadderChoices) => {
  const days = x.eu === 'hour' ? 'hours' : 'days';
  const din = x.eu === 'hour' ? 'ghante' : 'din';
  const tLabel: EpistemicLabel = choices.tSuggested ? 'RECOMMENDATION' : 'USER DECISION';
  const aLabel: EpistemicLabel = choices.aSuggested ? 'RECOMMENDATION' : 'USER DECISION';
  return {
    M: {
      name: bi('Monthly need (before income tax)', 'Mahine ki zaroorat (income tax se pehle)'),
      value: formatINR(x.M.n),
      label: 'USER DECISION',
    } satisfies TraceInput,
    K: {
      name: bi(`Billable ${days} in a month`, `Mahine mein bill hone wale ${din}`),
      value: `${dec(x.K)} ${days}`,
      label: 'USER DECISION',
    } satisfies TraceInput,
    e:
      x.e === undefined
        ? null
        : ({
            name:
              x.u === 'month'
                ? bi(
                    `${cap(days)} this client takes each month`,
                    `Yeh client har mahine kitne ${din} leta hai`,
                  )
                : x.u === 'hour'
                  ? bi('Total hours for this work', 'Is kaam ke kul ghante')
                  : bi(`How long this work takes (${days})`, `Kaam kitne ${din} ka hai`),
            value: `${dec(x.e)} ${days}`,
            label: 'USER DECISION',
          } satisfies TraceInput),
    C: {
      name:
        x.u === 'month'
          ? bi('Direct costs per month', 'Har mahine ke seedhe kharche')
          : bi('Direct costs for this work', 'Is kaam ke seedhe kharche'),
      value: x.C.n === 0n ? 'No costs' : formatINR(x.C.n),
      label: 'USER DECISION',
    } satisfies TraceInput,
    b: {
      name: bi(
        'Buffer for revisions and unbilled time',
        'Revisions aur bina bill ke samay ka buffer',
      ),
      value: `${x.b}%`,
      label: 'USER DECISION',
    } satisfies TraceInput,
    t: {
      name: bi('Target margin above floor', 'Floor ke upar target margin'),
      value: `${x.t}%`,
      label: tLabel,
    } satisfies TraceInput,
    a: {
      name: bi('Opening room above target', 'Target ke upar opening room'),
      value: `${x.a}%`,
      label: aLabel,
    } satisfies TraceInput,
  };
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The ladder as an ExplanationSet. Ids: engine.buffered, engine.labour, engine.total and
 * engine.per_hour (or engine.rate for an hourly rate with no total hours), then engine.floor,
 * engine.target, engine.opening, engine.room, and engine.quote when a valid quote was given.
 */
export const explainLadder = (r: LadderOk, choices: LadderChoices = {}): ExplanationSet => {
  const x = r.inputs;
  const step = r.trace.reduce<Record<string, string>>((m, s) => ((m[s.id] = s.result), m), {});
  const res = (id: string): string => {
    const v = step[id];
    if (v === undefined) throw new Error(`ladder trace has no step ${id}`);
    return v;
  };
  const days = x.eu === 'hour' ? 'hours' : 'days';
  const din = x.eu === 'hour' ? 'ghante' : 'din';
  const per = perOf(r.unit);
  const u = userInputs(x, choices);
  const set: ExplanationSet = {};
  const put = (e: Explanation) => (set[e.id] = e);
  const calc = (name: Bilingual, id: string, from: string): TraceInput => ({
    name,
    value: res(id),
    label: 'CALCULATION',
    from,
  });

  let exactFrom: string;
  let exactName: Bilingual;
  if (x.e === undefined) {
    put(
      explanation({
        id: ENGINE_IDS.rate,
        label: 'CALCULATION',
        title: bi('Your hourly rate before rounding', 'Rounding se pehle aapka ghante ka rate'),
        inputs: [u.M, u.K, u.b],
        formula: bi(
          'monthly need ÷ billable hours in a month × (1 + buffer)',
          'mahine ki zaroorat ÷ mahine ke billable ghante × (1 + buffer)',
        ),
        result: res('rate'),
        plain: bi(
          'Your monthly need shared over the hours you can bill, plus your buffer.',
          'Mahine ki zaroorat ko billable ghanton mein baanto, phir buffer jodo.',
        ),
      }),
    );
    exactFrom = ENGINE_IDS.rate;
    exactName = bi('Hourly rate before rounding', 'Rounding se pehle ka rate');
  } else {
    put(
      explanation({
        id: ENGINE_IDS.buffered,
        label: 'CALCULATION',
        title: bi(`Buffered ${days}`, `Buffer ke saath ${din}`),
        inputs: [u.e!, u.b],
        formula: bi(`${days} × (1 + buffer)`, `${din} × (1 + buffer)`),
        result: res('buffered'),
        plain: bi(
          'The time the work takes, plus room for revisions and time you cannot bill.',
          'Kaam ka samay, plus revisions aur bina bill ke samay ki jagah.',
        ),
      }),
    );
    put(
      explanation({
        id: ENGINE_IDS.labour,
        label: 'CALCULATION',
        title: bi('What your time is worth for this work', 'Is kaam mein aapke samay ki keemat'),
        inputs: [
          u.M,
          calc(bi(`Buffered ${days}`, `Buffer ke saath ${din}`), 'buffered', ENGINE_IDS.buffered),
          u.K,
        ],
        formula: bi(
          `monthly need × buffered ${days} ÷ billable ${days} in a month`,
          `mahine ki zaroorat × buffer wale ${din} ÷ mahine ke billable ${din}`,
        ),
        result: res('labour'),
        plain: bi(
          `Your monthly need, shared over the ${days} you can bill, for the ${days} this work takes.`,
          `Mahine ki zaroorat ko billable ${din} mein baanto, phir is kaam ke ${din} se guna karo.`,
        ),
        because: [ENGINE_IDS.buffered],
      }),
    );
    put(
      explanation({
        id: ENGINE_IDS.total,
        label: 'CALCULATION',
        title: bi('Time plus costs', 'Samay plus kharche'),
        inputs: [
          calc(
            bi('Your time for this work', 'Is kaam mein aapka samay'),
            'labour',
            ENGINE_IDS.labour,
          ),
          u.C,
        ],
        formula: bi('your time + direct costs', 'aapka samay + seedhe kharche'),
        result: res('total'),
        plain: bi(
          'Costs are added as they are; the buffer applies to time only.',
          'Kharche jaise hain waise jude; buffer sirf samay par lagta hai.',
        ),
        because: [ENGINE_IDS.labour],
      }),
    );
    exactFrom = ENGINE_IDS.total;
    exactName = bi('Floor before rounding', 'Rounding se pehle ka floor');
    if (x.u === 'hour') {
      put(
        explanation({
          id: ENGINE_IDS.perHour,
          label: 'CALCULATION',
          title: bi('Per hour, before rounding', 'Har ghante ka, rounding se pehle'),
          inputs: [
            calc(bi('Time plus costs', 'Samay plus kharche'), 'total', ENGINE_IDS.total),
            u.e!,
          ],
          formula: bi('time plus costs ÷ total hours', 'samay plus kharche ÷ kul ghante'),
          result: res('per_hour'),
          plain: bi(
            'The whole amount spread over the hours, so each hour carries its share of the costs.',
            'Poori rakam ko ghanton mein baanto, taaki har ghanta apne hisse ka kharcha uthaye.',
          ),
          because: [ENGINE_IDS.total],
        }),
      );
      exactFrom = ENGINE_IDS.perHour;
      exactName = bi('Hourly floor before rounding', 'Rounding se pehle ka ghante ka floor');
    }
  }
  const exactInput: TraceInput = {
    name: exactName,
    value: set[exactFrom]!.result,
    label: 'CALCULATION',
    from: exactFrom,
  };
  const stepInput: TraceInput = {
    name: bi('Rounding step', 'Rounding ka step'),
    value: formatINR(r.step),
    label: 'FACT',
  };

  put(
    explanation({
      id: ENGINE_IDS.floor,
      label: 'CALCULATION',
      title: bi('Your floor (walk-away price)', 'Aapka floor (isse neeche nahi)'),
      inputs: [exactInput, stepInput],
      formula: bi(
        `floor before rounding, rounded up to the next ${formatINR(r.step)}`,
        `rounding se pehle ka floor, agle ${formatINR(r.step)} tak upar round`,
      ),
      result: res('floor'),
      plain: bi(
        'The lowest price at which this work still pays what you need for the time it takes, plus its costs. Below it, you earn less than you need. Only you see this number.',
        'Sabse kam daam jisme yeh kaam aapki zaroorat aur kharche poore karta hai. Isse neeche aapki kamaai zaroorat se kam. Yeh number sirf aap dekhte ho.',
      ),
      because: [exactFrom],
      counterfactuals: counterfactualsFor(r, 'floor'),
      changers: FLOOR_CHANGERS(x),
    }),
  );
  put(
    explanation({
      id: ENGINE_IDS.target,
      label: 'CALCULATION',
      title: bi('Your target (where you aim to settle)', 'Aapka target (jahan deal karni hai)'),
      inputs: [exactInput, u.t, stepInput],
      formula: bi(
        `floor before rounding × (1 + target margin), rounded up to the next ${formatINR(r.step)}`,
        `rounding se pehle ka floor × (1 + target margin), agle ${formatINR(r.step)} tak upar round`,
      ),
      result: res('target'),
      plain: bi(
        'Your floor plus the margin you chose. This is the price to aim for.',
        'Floor plus aapka chuna hua margin. Is daam par deal karne ka lakshya rakho.',
      ),
      because: [exactFrom, ENGINE_IDS.floor],
      counterfactuals: counterfactualsFor(r, 'target'),
      changers: [
        bi(
          'Your target margin: a bigger margin, a higher target.',
          'Target margin: margin bada, target upar.',
        ),
        ...FLOOR_CHANGERS(x),
      ],
    }),
  );
  const targetExact: TraceInput = {
    name: bi('Target before rounding', 'Rounding se pehle ka target'),
    value: money(r.exact.target),
    label: 'CALCULATION',
    from: ENGINE_IDS.target,
  };
  put(
    explanation({
      id: ENGINE_IDS.opening,
      label: 'CALCULATION',
      title: bi('Your opening (where you start)', 'Aapka opening price (shuruaat ka daam)'),
      inputs: [targetExact, u.a, stepInput],
      formula: bi(
        `target before rounding × (1 + opening room), rounded up to the next ${formatINR(r.step)}`,
        `rounding se pehle ka target × (1 + opening room), agle ${formatINR(r.step)} tak upar round`,
      ),
      result: res('opening'),
      plain: bi(
        'Your target plus room to give a concession or two and still land on your target.',
        'Target plus thodi jagah, taaki ek-do baar kam karke bhi target par pahuncho.',
      ),
      because: [ENGINE_IDS.target],
      counterfactuals: counterfactualsFor(r, 'opening'),
      changers: [
        bi(
          'Your opening room: more room, a higher opening.',
          'Opening room: zyada room, opening upar.',
        ),
        bi(
          'Your target margin and everything that moves the floor.',
          'Target margin, aur jo bhi floor ko badle.',
        ),
      ],
    }),
  );
  put(
    explanation({
      id: ENGINE_IDS.room,
      label: 'CALCULATION',
      title: bi('How far you can come down', 'Aap kitna neeche aa sakte ho'),
      inputs: [
        {
          name: bi('Opening', 'Opening'),
          value: res('opening'),
          label: 'CALCULATION',
          from: ENGINE_IDS.opening,
        },
        {
          name: bi('Target', 'Target'),
          value: res('target'),
          label: 'CALCULATION',
          from: ENGINE_IDS.target,
        },
      ],
      formula: bi(
        '(opening − target) ÷ opening, as a whole percent, rounded down',
        '(opening − target) ÷ opening, poore percent mein, neeche round',
      ),
      result: res('room'),
      plain:
        r.opening === r.target
          ? bi(
              'No room at this price: your opening and target are the same.',
              'Is daam par koi room nahi: opening aur target ek hi hain.',
            )
          : bi(
              `You can come down up to ${r.concessionRoomPct}% from your opening and still reach your target.`,
              `Opening se ${r.concessionRoomPct}% tak kam karke bhi aap target par pahunch jaoge.`,
            ),
      because: [ENGINE_IDS.opening, ENGINE_IDS.target],
      counterfactuals: counterfactualsFor(r, 'room'),
      changers: [
        bi('Your opening room and target margin.', 'Opening room aur target margin.'),
        bi(
          `Rounding: both prices are rounded up to ${formatINR(r.step)}, so small prices can have no room.`,
          `Rounding: dono daam ${formatINR(r.step)} tak upar round hote hain, isliye chhote daam mein room nahi bachta.`,
        ),
      ],
    }),
  );
  if (r.quote !== null && 'position' in r.quote) {
    const q = r.quote;
    const pos: Record<typeof q.position, Bilingual> = {
      below_floor: bi('below your floor', 'aapke floor se neeche'),
      floor_to_target: bi('between your floor and target', 'floor aur target ke beech'),
      target_to_opening: bi('between your target and opening', 'target aur opening ke beech'),
      at_or_above_opening: bi('at or above your opening', 'opening par ya usse upar'),
    };
    const Q = q.differenceFromFloor + r.floor;
    put(
      explanation({
        id: ENGINE_IDS.quote,
        label: 'CALCULATION',
        title: bi('Where your quote sits', 'Aapka quote kahan hai'),
        inputs: [
          {
            name: bi('Your quote', 'Aapka quote'),
            value: formatINR(Q) + per,
            label: 'USER DECISION',
          },
          {
            name: bi('Floor', 'Floor'),
            value: res('floor'),
            label: 'CALCULATION',
            from: ENGINE_IDS.floor,
          },
          {
            name: bi('Target', 'Target'),
            value: res('target'),
            label: 'CALCULATION',
            from: ENGINE_IDS.target,
          },
          {
            name: bi('Opening', 'Opening'),
            value: res('opening'),
            label: 'CALCULATION',
            from: ENGINE_IDS.opening,
          },
        ],
        formula: bi(
          'quote compared with each rung; difference = quote − floor',
          'quote ko har rung se milao; antar = quote − floor',
        ),
        result: `${q.position.replace(/_/g, ' ')} (${signed(q.differenceFromFloor)})`,
        plain: bi(`Your quote is ${pos[q.position].en}.`, `Aapka quote ${pos[q.position].hi} hai.`),
        because: [ENGINE_IDS.floor, ENGINE_IDS.target, ENGINE_IDS.opening],
      }),
    );
  }
  return set;
};

/** The numbers a ladder shows, each tied to its explanation. `untraced` on these must be empty. */
export const ladderNumbers = (r: LadderOk): ExplainedNumber[] => {
  const per = perOf(r.unit);
  const out: ExplainedNumber[] = [
    {
      value: r.floor,
      display: formatINR(r.floor) + per,
      label: 'CALCULATION',
      explanationId: ENGINE_IDS.floor,
    },
    {
      value: r.target,
      display: formatINR(r.target) + per,
      label: 'CALCULATION',
      explanationId: ENGINE_IDS.target,
    },
    {
      value: r.opening,
      display: formatINR(r.opening) + per,
      label: 'CALCULATION',
      explanationId: ENGINE_IDS.opening,
    },
    {
      value: r.concessionRoomPct,
      display: `${r.concessionRoomPct}%`,
      label: 'CALCULATION',
      explanationId: ENGINE_IDS.room,
    },
  ];
  if (r.quote !== null && 'position' in r.quote)
    out.push({
      value: r.quote.differenceFromFloor,
      display: signed(r.quote.differenceFromFloor),
      label: 'CALCULATION',
      explanationId: ENGINE_IDS.quote,
    });
  return out;
};
