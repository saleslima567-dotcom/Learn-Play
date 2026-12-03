import type { ModuleReview as Review } from './moduleReviews';

export type ReviewAnswer = { choice: number; checked: boolean };
export type ReviewState = Record<number, ReviewAnswer>;

const answerPrefix = (key: string) => `${key}:answer:`;
const validIndex = (index: string) => /^[0-2]$/.test(index);
const validAnswer = (value: unknown): value is ReviewAnswer => {
  if (!value || typeof value !== 'object' || !('choice' in value) || !('checked' in value)) return false;
  return typeof value.choice === 'number' && Number.isInteger(value.choice) && value.choice >= 0 && value.choice < 3
    && typeof value.checked === 'boolean';
};

export function readReviewStates(key: string): Record<string, ReviewState> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    const states: Record<string, ReviewState> = Object.fromEntries(Object.entries(saved ?? {}).flatMap(([title, raw]) => {
      if (!raw || typeof raw !== 'object') return [];
      return [[title, Object.fromEntries(Object.entries(raw).filter(([index, value]) => validIndex(index) && validAnswer(value)))]];
    }));
    const prefix = answerPrefix(key);
    for (let i = 0; i < localStorage.length; i += 1) {
      const name = localStorage.key(i);
      if (!name?.startsWith(prefix)) continue;
      try {
        const [title, index] = JSON.parse(name.slice(prefix.length));
        if (typeof title !== 'string' || !validIndex(String(index))) continue;
        const answer = JSON.parse(localStorage.getItem(name) ?? 'null');
        const state = { ...(Object.hasOwn(states, title) ? states[title] : {}) };
        if (validAnswer(answer)) state[index] = answer;
        else if (answer === null) delete state[index];
        Object.defineProperty(states, title, { value: state, enumerable: true, configurable: true });
      } catch { /* Ignore an invalid stored entry. */ }
    }
    return states;
  } catch {
    return {};
  }
}

export function saveReviewAnswer(key: string, title: string, index: number, answer: ReviewAnswer | null) {
  localStorage.setItem(`${answerPrefix(key)}${JSON.stringify([title, index])}`, JSON.stringify(answer));
}

export function changedReviewStorage(key: string, event: StorageEvent) {
  return event.storageArea === localStorage && (event.key === key || event.key === null || event.key.startsWith(answerPrefix(key)));
}

export function checkedAnswers(state: ReviewState | undefined) {
  return Object.values(state ?? {}).filter(answer => answer.checked).length;
}

export function ModuleReview({ title, review, state, change, reset, revisit, back, focusHeading }: {
  title: string;
  review: Review;
  state: ReviewState;
  change: (index: number, answer: ReviewAnswer) => void;
  reset: () => void;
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
          change(index, { ...answer, checked: true });
        }}>
        <p className="question-number">Questão {index + 1} de {review.questions.length}</p>
        <fieldset disabled={answer?.checked}>
          <legend>{item.prompt}</legend>
          {item.snippet && <pre tabIndex={0}><code>{item.snippet}</code></pre>}
          {item.options.map((option, position) => <label key={option}>
            <input type="radio" name={`module-choice-${index}`} checked={answer?.choice === position}
              onChange={() => change(index, { choice: position, checked: false })}/>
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
      reset();
      focusHeading();
    }}>Refazer questões</button>}
  </section>;
}
