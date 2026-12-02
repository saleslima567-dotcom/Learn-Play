import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

export default function ConfirmEmail({ complete }: {
  complete: (token: string, name: string, password: string) => Promise<unknown>;
}) {
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const hasLink = /^[A-Za-z0-9_-]{43}$/.test(token);

  useEffect(() => {
    window.history.replaceState(null, '', '/confirmar-email');
    document.title = 'Confirmar e-mail · LearnPlay';
    try {
      document.documentElement.dataset.theme = localStorage.getItem('learnplay-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      document.documentElement.dataset.theme = 'light';
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !hasLink) return;
    if (password !== repeat) {
      setError('As senhas precisam ser iguais.');
      return;
    }
    setError('');
    setPending(true);
    try {
      await complete(token, name, password);
      window.location.replace('/');
    } catch (failure) {
      setError((failure as Error).message);
      setPending(false);
    }
  }

  return <main className="password-reset-page">
    <section className="panel" aria-labelledby="confirm-email-title">
      <p className="eyebrow">LearnPlay</p>
      <h1 id="confirm-email-title">{hasLink ? 'Concluir cadastro' : 'Confirmar e-mail'}</h1>
      {hasLink ? <form onSubmit={submit}>
        <p id="confirm-email-hint">Informe seu nome completo e crie uma senha de 10 a 128 caracteres.</p>
        <label>Nome completo
          <input required autoComplete="name" minLength={2} maxLength={100} value={name}
            disabled={pending} onChange={event => setName(event.target.value)}/>
        </label>
        <label>Senha
          <input required autoComplete="new-password" type="password" minLength={10} maxLength={128} value={password}
            disabled={pending} aria-describedby="confirm-email-hint" onChange={event => setPassword(event.target.value)}/>
        </label>
        <label>Confirmar senha
          <input required autoComplete="new-password" type="password" maxLength={128} value={repeat}
            disabled={pending} onChange={event => setRepeat(event.target.value)}/>
        </label>
        {error && <p className="reset-error" role="alert">{error}</p>}
        <button className="primary wide" disabled={pending}>
          {pending ? 'Criando conta…' : 'Confirmar e-mail e criar conta'}
        </button>
      </form> : <p>Abra o link que o LearnPlay enviou ao seu e-mail para criar a conta.</p>}
      <a href="/?cadastro=1">Solicitar outro link de cadastro</a>
    </section>
  </main>;
}
