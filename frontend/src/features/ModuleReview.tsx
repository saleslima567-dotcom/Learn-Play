import type { ModuleReview as Review } from './moduleReviews';

export type ReviewState = Record<number, { choice: number; checked: boolean }>;

export function readReviewStates(key: string): Record<string, ReviewState> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    return Object.fromEntries(Object.entries(saved).flatMap(([title, raw]) => {
      if (!raw || typeof raw !== 'object') return [];
      const valid = Object.entries(raw).filter(([index, value]) => /^[0-2]$/.test(index)
        && value && Number.isInteger(value.choice) && value.choice >= 0 && value.choice < 3
        && typeof value.checked === 'boolean');
      return [[title, Object.fromEntries(valid)]];
    }));
  } catch {
    return {};
  }
}

export function checkedAnswers(state: ReviewState | undefined) {
  return Object.values(state ?? {}).filter(answer => answer.checked).length;
}

export function ModuleReview({ title, review, state, change, revisit, back, focusHeading }: {
  title: string;
  review: Review;
  state: ReviewState;
  change: (value: ReviewState) => void;
  revisit: (lessonTitle: string) => void;
  back: () => void;
  focusHeading: () => void;
}) {
  const answered = review.questions.filter((_, index) => state[index]?.checked).length;
  const score = review.questions.filter((item, index) => state[index]?.checked && state[index]?.choice === item.correct).length;

  return <section className="module-review classroom-revision" aria-labelledby="lesson-content-title">
    <div className="classroom-section-intro">
      <button type="button" className="back" onClick={back}>← Todas as atividades</button>
      <h2 id="lesson-content-title" tabIndex={-1}>Questões de {title}</h2>
      <p>{review.objective}</p>
      <p role="status"><strong>{answered} de {review.questions.length} conferidas</strong>
        {answered > 0 && ` · ${score} ${score === 1 ? 'acerto' : 'acertos'}`}</p>
      <div className="question-index" role="group" aria-label="Ir para uma questão">
        {review.questions.map((item, index) => <button type="button" key={item.prompt}
          className={state[index]?.checked ? 'question-checked' : undefined}
          aria-label={`Questão ${index + 1}${state[index]?.checked ? ', conferida' : ''}`} onClick={() => {
            const question = document.getElementById(`questao-modulo-${index + 1}`);
            question?.scrollIntoView({ block: 'start' });
            question?.focus({ preventScroll: true });
          }}>{index + 1}</button>)}
      </div>
    </div>
    {review.questions.map((item, index) => {
      const answer = state[index];
      return <form className="quiz module-question" id={`questao-modulo-${index + 1}`} key={item.prompt} tabIndex={-1}
        onSubmit={event => {
          event.preventDefault();
          if (!answer || answer.checked) return;
          change({ ...state, [index]: { ...answer, checked: true } });
        }}>
        <p className="question-number">Questão {index + 1} de {review.questions.length}</p>
        <fieldset disabled={answer?.checked}>
          <legend>{item.prompt}</legend>
          {item.snippet && <pre tabIndex={0}><code>{item.snippet}</code></pre>}
          {item.options.map((option, position) => <label key={option}>
            <input type="radio" name={`module-choice-${index}`} checked={answer?.choice === position}
              onChange={() => change({ ...state, [index]: { choice: position, checked: false } })}/>
            <span>{option}</span>
          </label>)}
        </fieldset>
        {answer?.checked ? <>
          <div className="module-review-feedback" role="status">
            <p><strong>{answer.choice === item.correct ? 'Você acertou.' : 'Essa resposta não está correta.'}</strong></p>
            {answer.choice !== item.correct && <p><strong>Resposta correta.</strong> {item.options[item.correct]}</p>}
            <p>{item.feedback}</p>
          </div>
          {answer.choice !== item.correct && <button type="button" className="discovery-link" onClick={() => revisit(item.lesson)}>
            Revisar aula {item.lesson}
          </button>}
        </> : <button type="submit" className="primary" disabled={!answer}>Conferir resposta</button>}
      </form>;
    })}
    {answered > 0 && <button type="button" className="back" onClick={() => {
      change({});
      focusHeading();
    }}>Refazer questões</button>}
  </section>;
}
