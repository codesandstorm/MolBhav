import { flow } from './copy.ts';

/** S1–S7: where the user is in the flow. Navigation text, not a claim (data-rule). */
export type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export function Stepper({ current }: { current: Step }) {
  const total = flow.steps.length;
  return (
    <nav className="stepper" aria-label={flow.progressLabel} data-rule="">
      <p className="stepper-now">
        <span className="stepper-count">{flow.stepOf(current, total)}</span>
        <span className="stepper-sep" aria-hidden="true">
          ·
        </span>
        <span>{flow.steps[current - 1]}</span>
      </p>
      <ol className="stepper-list">
        {flow.steps.map((name, i) => {
          const n = i + 1;
          const state = n < current ? 'done' : n === current ? 'current' : 'todo';
          return (
            <li
              key={name}
              className={`stepper-item stepper-${state}`}
              aria-current={n === current ? 'step' : undefined}
            >
              <span className="stepper-dot" aria-hidden="true" />
              <span className="stepper-name">{name}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
