import { useState } from 'react';
import type { FormEvent } from 'react';
import { moduleWorkshops } from './lessonWorkshops';

export function ModuleWorkshop({ title, storageKey, back }: {
  title: string;
  storageKey: string;
  back: () => void;
}) {
  const workshop = moduleWorkshops.get(title);
  const key = `${storageKey}:practice:${title}`;
  const [draft, setDraft] = useState(() => {
    try { return (localStorage.getItem(key) ?? '').slice(0, 4000); }
    catch { return ''; }
  });
  const [notice, setNotice] = useState('');
  if (!workshop) return null;
  return <section className="classroom-workshop" aria-labelledby="lesson-content-title">
    <div className="classroom-section-intro">
      <h2 id="lesson-content-title" tabIndex={-1}>{workshop.title}</h2>
      <p>{workshop.task}</p>
    </div>
    <div className="classroom-panel">
      <h3>Critérios para conferir seu trabalho</h3>
      <ul>{workshop.criteria.map(criterion => <li key={criterion}>{criterion}</li>)}</ul>
      <label htmlFor="workshop-draft">Seu rascunho</label>
      <textarea id="workshop-draft" maxLength={4000} rows={6} value={draft}
        onChange={event => { setDraft(event.target.value); setNotice(''); }}/>
      <p className="draft-hint">O rascunho fica neste navegador.</p>
      <button type="button" className="primary" onClick={() => {
        try {
          localStorage.setItem(key, draft);
          setNotice('Rascunho salvo neste navegador.');
        } catch {
          setNotice('O navegador não conseguiu salvar o rascunho.');
        }
      }}>Salvar rascunho</button>
      {notice && <p role="status">{notice}</p>}
    </div>
    <details className="classroom-panel workshop-model">
      <summary>Comparar com uma solução comentada</summary>
      <p className="lesson-example">{workshop.model}</p>
    </details>
    <button type="button" className="back" onClick={back}>Voltar às atividades</button>
  </section>;
}

export function FormStatesDemo() {
  const [name, setName] = useState('Ana');
  const [email, setEmail] = useState('ana@');
  const [error, setError] = useState(false);
  const [sent, setSent] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    setError(!valid);
    setSent(valid);
  }

  return <section className="classroom-panel form-states-demo" aria-labelledby="form-demo-title">
    <h3 id="form-demo-title">Protótipo interativo de inscrição</h3>
    <p>Use os dados de exemplo. Envie com o e-mail incompleto, observe o erro e tente novamente com ana@example.com.</p>
    {sent ? <>
      <div role="status" className="module-review-feedback"><strong>Inscrição simulada recebida.</strong> Na interface final, este é o ponto em que a pessoa recebe as próximas instruções.</div>
      <button type="button" className="back" onClick={() => { setName('Ana'); setEmail('ana@'); setSent(false); }}>Reiniciar protótipo</button>
    </> : <form onSubmit={submit} noValidate>
      <label htmlFor="demo-application-name">Nome fictício</label>
      <input id="demo-application-name" value={name} maxLength={80} onChange={event => setName(event.target.value)}/>
      <label htmlFor="demo-application-email">E-mail de exemplo</label>
      <input id="demo-application-email" type="email" value={email} maxLength={100} aria-invalid={error}
        aria-describedby={error ? 'demo-application-error' : undefined} onChange={event => { setEmail(event.target.value); setError(false); }}/>
      {error && <p id="demo-application-error" role="alert">Informe um endereço no formato nome@exemplo.com. Seu nome continua preenchido.</p>}
      <button type="submit" className="primary">Simular inscrição</button>
    </form>}
  </section>;
}
