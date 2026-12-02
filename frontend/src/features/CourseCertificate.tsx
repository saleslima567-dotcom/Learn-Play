import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Award, ExternalLink } from 'lucide-react';
import { CertificateShare } from './CertificateShare';

export function CourseCertificate({ courseId, accountName, issuedName, verificationUrl, save, share }: {
  courseId: string;
  accountName: string;
  issuedName?: string | null;
  verificationUrl?: string | null;
  save: (name: string) => Promise<string>;
  share: (method: 'PUT' | 'DELETE') => Promise<string | null>;
}) {
  const id = useId();
  const [holder, setHolder] = useState(issuedName ?? '');
  const [name, setName] = useState(issuedName ?? accountName);
  const [editing, setEditing] = useState(!issuedName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const saved = await save(name);
      setNotice(holder ? 'Nome atualizado no certificado.' : 'Certificado emitido.');
      setHolder(saved);
      setName(saved);
      setEditing(false);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="course-certificate" aria-labelledby={`${id}-heading`}>
    <h2 id={`${id}-heading`}><Award size={22} aria-hidden="true"/> Certificado de conclusão</h2>
    {editing ? <form onSubmit={submit}>
      <label htmlFor={id}>Nome completo do aluno</label>
      <p id={`${id}-hint`}>Informe seu nome e sobrenome como devem aparecer no certificado.
        {holder && ' Se houver um link compartilhado, ele também mostrará o nome atualizado.'}</p>
      <input id={id} autoComplete="name" required maxLength={100} value={name} disabled={busy}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} aria-invalid={Boolean(error)}
        onChange={event => { setName(event.target.value); setError(''); }}/>
      {error && <p id={`${id}-error`} className="error" role="alert">{error}</p>}
      <div className="certificate-actions">
        <button className="primary" disabled={busy}>{busy ? 'Salvando…' : holder ? 'Salvar nome' : 'Emitir certificado'}</button>
        {holder && <button className="back" type="button" disabled={busy} onClick={() => {
          setName(holder);
          setError('');
          setEditing(false);
        }}>Cancelar</button>}
      </div>
    </form> : <>
      <p>Emitido para <strong>{holder}</strong>.</p>
      <div className="certificate-actions">
        <a className="primary" href={`/api/v1/me/certificates/${courseId}`} target="_blank" rel="noopener noreferrer">
          Abrir certificado <ExternalLink size={15} aria-hidden="true"/>
        </a>
        <button className="back" type="button" onClick={() => { setNotice(''); setEditing(true); }}>Corrigir nome</button>
      </div>
    </>}
    {notice && <p role="status">{notice}</p>}
    {holder && <CertificateShare initialUrl={verificationUrl} update={share}/>}
  </section>;
}
