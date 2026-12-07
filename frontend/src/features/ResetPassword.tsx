import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

const validCode = /^[A-Za-z0-9_-]{43}$/;

export default function ResetPassword({ confirm, recoveryByCode }: {
  confirm: (token: string, password: string) => Promise<void>;
  recoveryByCode: boolean;
}) {
  const [token, setToken] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') ?? '');
  const [openedWithLink] = useState(() => validCode.test(token));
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
    const code = token.trim();
    if (!validCode.test(code)) {
      setError('Cole o código completo que chegou no e-mail.');
      return;
    }
    if (password !== repeat) {
      setError('As senhas precisam ser iguais.');
      return;
    }
    setError('');
    setPending(true);
    try {
      await confirm(code, password);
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
      </> : !openedWithLink && !recoveryByCode ? <>
        <p>Abra o link do e-mail ou solicite um novo na tela de login.</p>
        <a href="/?entrar=1">Voltar para entrar</a>
      </> : <form onSubmit={submit}>
        <p id="reset-password-hint">Use de 10 a 128 caracteres.</p>
        {!openedWithLink && <label>Código do e-mail
          <input required autoComplete="one-time-code" autoCapitalize="none" spellCheck={false}
            maxLength={50} value={token} onChange={event => setToken(event.target.value)} disabled={pending}/>
        </label>}
        <label>Nova senha
          <input type="password" autoComplete="new-password" required minLength={10} maxLength={128}
            aria-describedby="reset-password-hint" value={password}
            onChange={event => setPassword(event.target.value)} disabled={pending}/>
        </label>
        <label>Confirme a nova senha
          <input type="password" autoComplete="new-password" required maxLength={128}
            value={repeat} onChange={event => setRepeat(event.target.value)} disabled={pending}/>
        </label>
        {error && <p className="reset-error" role="alert">{error}</p>}
        <button className="primary wide" disabled={pending}>{pending ? 'Salvando…' : 'Salvar nova senha'}</button>
        <a href="/?entrar=1">Voltar para entrar</a>
      </form>}
    </section>
  </main>;
}
