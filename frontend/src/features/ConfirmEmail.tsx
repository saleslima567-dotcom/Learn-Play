import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

export default function ConfirmEmail({ complete }: {
  complete: (token: string, name: string, password: string) => Promise<unknown>;
}) {
  const [token, setToken] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '');
  const [legacyLink] = useState(() => /^[A-Za-z0-9_-]{43}$/.test(token));
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(false);
  const staging = /^learnplay-d1-staging\.[^.]+\.workers\.dev$/.test(location.hostname);
  const validCode = /^[A-Za-z0-9_-]{43}$/.test(token.trim());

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
    if (pending) return;
    if (!validCode) { setError('Cole o código completo que chegou no e-mail.'); return; }
    if (password !== repeat) {
      setError('As senhas precisam ser iguais.');
      return;
    }
    setError('');
    setPending(true);
    try {
      await complete(token.trim(), name, password);
      if (staging) {
        setToken(''); setPassword(''); setRepeat(''); setCompleted(true);
      } else window.location.replace('/');
    } catch (failure) {
      setError((failure as Error).message);
      setPending(false);
    }
  }

  return <main className="password-reset-page">
    <section className="panel" aria-labelledby="confirm-email-title">
      <p className="eyebrow">LearnPlay</p>
      <h1 id="confirm-email-title">{completed ? 'Cadastro de teste confirmado' : 'Confirmar e-mail'}</h1>
      {staging && <p role="status">{completed ? 'Tudo certo. Você pode fechar esta página. Sua conta no LearnPlay atual não foi alterada.' : 'Ambiente de testes. Criar a conta aqui não altera sua conta no LearnPlay atual.'}</p>}
      {!completed && <form onSubmit={submit}>
        <p id="confirm-email-hint">Informe seu nome completo e crie uma senha de 10 a 128 caracteres.</p>
        {!legacyLink && <label>Código do e-mail
          <input required autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={50}
            value={token} disabled={pending} onChange={event => setToken(event.target.value)}/>
        </label>}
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
      </form>}
      {!staging && <a href="/?cadastro=1">Solicitar outro código de cadastro</a>}
    </section>
  </main>;
}
