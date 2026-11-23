import type { ReactNode } from 'react';

type Props = {
  id: string;
  kicker: string; // e.g. "P1 · linha"
  question: string;
  figure: string; // headline number, already formatted
  figureCaption: string;
  children: ReactNode;
};

/** One research question: plate + question on the left, the answer figure on the right, charts below. */
export function QuestionSection({ id, kicker, question, figure, figureCaption, children }: Props) {
  return (
    <article className="question" id={id} aria-labelledby={`${id}-title`}>
      <header className="question-head">
        <div className="question-title">
          <span className="caption">{kicker}</span>
          <h2 id={`${id}-title`}>{question}</h2>
        </div>
        <p className="question-figure">
          <b>{figure}</b>
          <span className="caption">{figureCaption}</span>
        </p>
      </header>
      {children}
    </article>
  );
}

/** Temporary slot until the chart of this view is implemented. */
export function ChartSlot({ label }: { label: string }) {
  return (
    <div className="chart-slot" role="img" aria-label={`${label} (em construção)`}>
      <span className="caption">{label} · em construção</span>
    </div>
  );
}
