import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { hasNewPasswordLength, newPasswordHint } from './passwordPolicy';

export default function ResetPassword({ confirm }: {
  confirm: (token: string, password: string) => Promise<void>;
}) {
  const [token, setToken] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    window.history.replaceState(null, '', '/redefinir-senha');
    document.title = 'Redefinir senha · LearnPlay';
    try {
      document.documentElement.dataset.theme = localStorage.getItem('learnplay-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      document.documentElement.dataset.theme = 'light';
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!hasNewPasswordLength(password)) {
      setError(newPasswordHint);
      return;
    }
    if (password !== repeat) {
      setError('As senhas precisam ser iguais.');
      return;
    }
    setError('');
    setPending(true);
    try {
      await confirm(token, password);
      setToken('');
      setPassword('');
      setRepeat('');
      setCompleted(true);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setPending(false);
    }
  }

  return <main className="password-reset-page">
    <section className="panel" aria-labelledby="reset-title">
      <p className="eyebrow">LearnPlay</p>
      <h1 id="reset-title">{completed ? 'Senha alterada' : 'Redefinir senha'}</h1>
      {completed ? <>
        <p role="status">Entre novamente com a nova senha para acessar sua conta.</p>
        <a className="primary" href="/?entrar=1">Entrar</a>
      </> : !/^[A-Za-z0-9_-]{43}$/.test(token) ? <>
        <p>Abra o link do e-mail ou solicite um novo na tela de login.</p>
        <a href="/?entrar=1">Voltar para entrar</a>
      </> : <form onSubmit={submit}>
        <p id="reset-password-hint">{newPasswordHint}</p>
        <label>Nova senha
          <input type="password" autoComplete="new-password" required
            aria-describedby="reset-password-hint" value={password}
            onChange={event => setPassword(event.target.value)} disabled={pending}/>
        </label>
        <label>Confirme a nova senha
          <input type="password" autoComplete="new-password" required
            value={repeat} onChange={event => setRepeat(event.target.value)} disabled={pending}/>
        </label>
        {error && <p className="reset-error" role="alert">{error}</p>}
        <button className="primary wide" disabled={pending}>{pending ? 'Salvando…' : 'Salvar nova senha'}</button>
        <a href="/?entrar=1">Voltar para entrar</a>
      </form>}
    </section>
  </main>;
}
