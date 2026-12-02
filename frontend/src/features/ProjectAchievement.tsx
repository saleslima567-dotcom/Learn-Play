import { useId, useState } from 'react';
import type { FormEvent } from 'react';

export function ProjectAchievement({ title, saved, save }: {
  title: string; saved?: string | null; save: (url: string) => Promise<string>;
}) {
  const id = useId();
  const [link, setLink] = useState(saved ?? '');
  const [savedLink, setSavedLink] = useState(saved ?? '');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus('');
    setError('');
    try {
      const url = await save(link.trim());
      setSavedLink(url);
      setLink(url);
      setStatus('Link salvo.');
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <details className="project-achievement">
    <summary>Meu projeto <span>{savedLink ? 'Link salvo' : 'Opcional'}</span></summary>
    <p><strong>{title}</strong></p>
    <p id={`${id}-hint`}>Guarde o link do seu trabalho para abrir depois. Só você vê o link aqui.
      Você pode emitir o certificado sem preencher este campo.</p>
    <form onSubmit={submit}>
      <label htmlFor={id}>Link do projeto</label>
      <input id={id} type="url" placeholder="https://…" value={link} maxLength={2048} required disabled={busy}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} aria-invalid={Boolean(error)}
        onChange={event => { setLink(event.target.value); setError(''); setStatus(''); }}/>
      {error && <p id={`${id}-error`} className="error" role="alert">{error}</p>}
      <div className="certificate-actions">
        <button className="primary" disabled={busy || link.trim() === savedLink}>
          {busy ? 'Salvando…' : savedLink ? 'Atualizar link' : 'Salvar link'}
        </button>
        {savedLink && <a className="discovery-link" href={savedLink} target="_blank" rel="noopener noreferrer">Abrir meu projeto</a>}
      </div>
    </form>
    {status && <p role="status">{status}</p>}
  </details>;
}
