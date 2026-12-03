import type { ModuleReview as Review } from './moduleReviews';

export type ReviewState = {
  answers: number[];
  choice?: number;
  showingFeedback: boolean;
};

export const initialReviewState: ReviewState = { answers: [], showingFeedback: false };

export function ModuleReview({ title, review, state, change, revisit, focusHeading }: {
  title: string;
  review: Review;
  state: ReviewState;
  change: (value: ReviewState) => void;
  revisit: (lessonTitle: string) => void;
  focusHeading: () => void;
}) {
  const { answers, choice, showingFeedback } = state;
  const index = answers.length - Number(showingFeedback);
  const item = review.questions[index];
  const chosen = showingFeedback ? answers[index] : choice;
  const score = review.questions.filter((question, position) => answers[position] === question.correct).length;
  const isCorrect = showingFeedback && chosen === item?.correct;

  return <section className="quiz module-review" aria-labelledby="lesson-content-title">
    <h2 id="lesson-content-title" tabIndex={-1}>Revisão — {title}</h2>

    {!item ? <>
      <p className="module-review-summary" role="status">
        <strong>{score} de {review.questions.length} acertos</strong>
      </p>
      {score < review.questions.length && <div className="module-review-related">
        <h3>Aulas para revisar</h3>
        {[...new Set(review.questions.filter((question, position) => answers[position] !== question.correct)
          .map(question => question.lesson))].map(lesson => <button type="button" key={lesson}
            className="discovery-link" onClick={() => revisit(lesson)}>{lesson}</button>)}
      </div>}
      <button type="button" className="primary" onClick={() => {
        change(initialReviewState);
        focusHeading();
      }}>Refazer revisão</button>
    </> : <>
      <p>{review.objective}</p>
      <p className="module-review-count">Questão {index + 1} de {review.questions.length}</p>
      <form onSubmit={event => {
        event.preventDefault();
        if (showingFeedback || choice === undefined) return;
        change({ answers: [...answers, choice], showingFeedback: true });
      }}>
        <fieldset disabled={showingFeedback}>
          <legend>{item.prompt}</legend>
          {item.snippet && <pre tabIndex={0}><code>{item.snippet}</code></pre>}
          {item.options.map((option, position) => <label key={option}>
            <input type="radio" name="module-review-choice" checked={chosen === position}
              onChange={() => change({ ...state, choice: position })}/>
            <span>{option}</span>
          </label>)}
        </fieldset>
        {showingFeedback ? <>
          <div className="module-review-feedback" role="status">
            <p><strong>{isCorrect ? 'Você acertou.' : 'Essa resposta não está correta.'}</strong></p>
            {!isCorrect && <p><strong>Resposta correta.</strong> {item.options[item.correct]}</p>}
            <p>{item.feedback}</p>
          </div>
          {!isCorrect && <button type="button" className="discovery-link" onClick={() => revisit(item.lesson)}>
            Revisar aula {item.lesson}
          </button>}
          <div className="module-review-actions">
            <button type="button" className="primary" onClick={() => {
              change({ answers, showingFeedback: false });
              focusHeading();
            }}>{answers.length === review.questions.length ? 'Ver resultado' : 'Próxima questão'}</button>
          </div>
        </> : <button type="submit" className="primary" disabled={choice === undefined}>Conferir resposta</button>}
      </form>
    </>}
  </section>;
}
