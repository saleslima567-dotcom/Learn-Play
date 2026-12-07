import React, { useEffect, useState } from 'react';
import { GraduationCap, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const authSchema=z.object({email:z.email('Informe um e-mail válido.').max(254,'O e-mail deve ter até 254 caracteres.'),password:z.string().max(128,'A senha deve ter até 128 caracteres.')});
type AuthFields=z.infer<typeof authSchema>;
type AuthProps = {
  mode: string;
  close: () => void;
  submit: (email: string, password: string) => Promise<void>;
  requestRegistration: (email: string) => Promise<string>;
  recentAccountEmail: string;
  setMode: (mode: string) => void;
  requestReset: (email: string) => Promise<string>;
  recoveryByCode: boolean;
  recoveryStatus: 'loading' | 'available' | 'unavailable' | 'error';
  retryRecovery: () => void;
};

const recoveryDescriptions: Record<AuthProps['recoveryStatus'], string> = {
  loading: 'Verificando a recuperação por e-mail…',
  available: 'Informe o e-mail usado no cadastro.',
  unavailable: 'A recuperação por e-mail ainda não está disponível.',
  error: 'Não foi possível verificar a recuperação por e-mail.',
};

export default function Auth({mode, close, submit, setMode, requestRegistration, requestReset, recoveryByCode, recoveryStatus, retryRecovery, recentAccountEmail}: AuthProps) {
  const [notice, setNotice] = useState('');
  const [recognizedAccount, setRecognizedAccount] = useState(false);
  const opener = React.useRef<HTMLElement | null>(null);
  const title = React.useRef<HTMLHeadingElement>(null);
  const recovering = mode === 'forgot';
  const registering = mode === 'register';
  const signingIn = mode === 'login';
  const canRequestReset = recoveryStatus === 'available';
  const{register,handleSubmit,setFocus,setError,clearErrors,formState:{errors,isSubmitting}}=useForm<AuthFields>({resolver:zodResolver(authSchema),defaultValues:{email:'',password:''}});
  useEffect(() => {
    clearErrors();
    setNotice('');
    setRecognizedAccount(false);
  }, [mode, clearErrors]);
  useEffect(() => {
    if (recovering && !canRequestReset) {
      title.current?.focus();
    } else {
      setFocus('email');
    }
  }, [mode, recovering, canRequestReset, setFocus]);
  useEffect(() => {
    if (notice || recognizedAccount) title.current?.focus();
  }, [notice, recognizedAccount]);

  const go=async(values:AuthFields)=>{
    if (recovering) {
      if (!canRequestReset) return;
      try{setNotice(await requestReset(values.email))}
      catch(x){setError('root',{message:(x as Error).message})}
      return;
    }
    if (registering) {
      if (recentAccountEmail && values.email.trim().toLowerCase() === recentAccountEmail.trim().toLowerCase()) {
        setRecognizedAccount(true);
        return;
      }
      try { setNotice(await requestRegistration(values.email)); }
      catch (failure) { setError('root', { message: (failure as Error).message }); }
      return;
    }
    if (!values.password) {
      setError('password', { message: 'Informe a senha.' });
      return;
    }
    try { await submit(values.email, values.password); }
    catch (failure) { setError('root', { message: (failure as Error).message }); }
  };
  const registrationResult = registering && (Boolean(notice) || recognizedAccount);
  const heading = recovering ? 'Recuperar senha' : signingIn ? 'Bem-vindo de volta'
    : recognizedAccount ? 'Você já tem uma conta' : notice ? 'Próximo passo' : 'Criar conta';
  const description = recovering ? recoveryDescriptions[recoveryStatus] : signingIn ? 'Entre para acessar seus cursos.'
    : recognizedAccount ? 'Você usou esse e-mail para entrar no LearnPlay nesta página.'
    : notice ? notice : 'Informe seu e-mail para receber o link de cadastro.';

  return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal><Dialog.Overlay className="veil" onClick={event => {
      if (event.target === event.currentTarget) close();
    }}><Dialog.Content className="modal"
      onOpenAutoFocus={event => {
        event.preventDefault();
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (recovering && !canRequestReset) title.current?.focus();
        else setFocus('email');
      }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        const trigger = opener.current;
        const target = trigger?.isConnected && trigger.getClientRects().length ? trigger : document.querySelector<HTMLElement>('header .brand');
        target?.focus();
      }}>
    <button className="close" type="button" aria-label="Fechar" onClick={close}><X/></button><i aria-hidden="true"><GraduationCap/></i>
    <small className="eyebrow">sua próxima conquista começa aqui</small>
    <Dialog.Title ref={title} tabIndex={-1}>{heading}</Dialog.Title>
    <Dialog.Description aria-live={recovering ? 'polite' : undefined}>{description}</Dialog.Description>
    {registrationResult ? <div className="auth-recovery-actions">
        <button type="button" className="auth-reset-link" onClick={() => setMode('login')}>Entrar na minha conta</button>
        <button type="button" className="auth-reset-link" onClick={() => setMode('forgot')}>Recuperar senha</button>
        <button type="button" className="auth-reset-link" onClick={() => {
          setNotice('');
          setRecognizedAccount(false);
          requestAnimationFrame(() => setFocus('email'));
        }}>{recognizedAccount ? 'Cadastrar com outro e-mail' : 'Alterar e-mail ou solicitar outro link'}</button>
      </div>
      : recovering && notice ? <p role="status">{notice}</p>
      : (!recovering || canRequestReset) && <form noValidate onSubmit={handleSubmit(go)}>
      <label>E-mail<input required type="email" maxLength={254} autoComplete="email" aria-invalid={!!errors.email} {...register('email')}/>{errors.email&&<small className="error" role="alert">{errors.email.message}</small>}</label>
      {signingIn && <label>Senha<input required type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')}/>{errors.password&&<small className="error" role="alert">{errors.password.message}</small>}</label>}
      {mode === 'login' && <button type="button" className="auth-reset-link auth-reset-link--login"
        onClick={() => setMode('forgot')}>Esqueci minha senha</button>}
      {errors.root&&<small className="error" role="alert">{errors.root.message}</small>}
      <button className="primary wide" disabled={isSubmitting}>{isSubmitting ? 'Aguarde…' : signingIn ? 'Entrar' : recovering && recoveryByCode ? 'Enviar código' : 'Enviar link'}　→</button>
    </form>}
    {recovering && <div className="auth-recovery-actions">
      {recoveryByCode && notice && <a className="auth-reset-link" href="/redefinir-senha">Inserir código</a>}
      {recoveryStatus === 'error' && <button type="button" className="auth-reset-link"
        onClick={retryRecovery}>Tentar novamente</button>}
      <button type="button" className="auth-reset-link" disabled={isSubmitting}
        onClick={() => setMode('login')}>Voltar para entrar</button>
    </div>}
    {!recovering && !registrationResult && <small className="switch">{mode==='login'?'ainda não tem conta?':'já tem conta?'} <button type="button" onClick={()=>setMode(mode==='login'?'register':'login')}>{mode==='login'?'crie agora':'entrar'}</button></small>}
    {['localhost','127.0.0.1'].includes(window.location.hostname)&&<div className="demo"><b>contas para teste local</b><span>aluno: aluna@learnplay.local · Aluno12345!</span><span>professor: professor@learnplay.local · Professor123!</span><span>admin: admin@learnplay.local · Admin123456!</span></div>}
  </Dialog.Content></Dialog.Overlay></Dialog.Portal>
  </Dialog.Root>
}
