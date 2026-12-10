import type { ReactNode } from 'react';

type Props = {
  id: string;
  kicker: string; // e.g. "Principal 1 de 3"
  question: string;
  figure: string; // headline number, already formatted
  figureCaption: string;
  /** One or two sentences on how to read the figure, read before the chart. */
  howTo: string;
  /** What the filters change here, and what they do not (the data's own scope). */
  scope: string;
  children: ReactNode;
};

/** One research question: the text column is read first (question, answer, how to read), the figure follows on the right. */
export function QuestionSection({
  id,
  kicker,
  question,
  figure,
  figureCaption,
  howTo,
  scope,
  children,
}: Props) {
  return (
    <article className="question" id={id} aria-labelledby={`${id}-title`}>
      <header className="question-text">
        <span className="caption">{kicker}</span>
        <h2 id={`${id}-title`}>{question}</h2>
        <p className="question-figure">
          <b>{figure}</b>
          <span className="caption">{figureCaption}</span>
        </p>
        <p className="question-how">
          <span className="caption">Como ler</span>
          {howTo}
        </p>
        <p className="question-scope">{scope}</p>
      </header>
      <div className="question-visual">{children}</div>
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
