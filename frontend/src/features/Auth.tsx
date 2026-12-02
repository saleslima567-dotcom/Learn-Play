import React, { useEffect, useState } from 'react';
import { GraduationCap, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { hasNewPasswordLength, maximumPasswordLength, newPasswordHint } from './passwordPolicy';

const authSchema = z.object({
  name: z.string().optional(),
  email: z.email('Informe um e-mail válido.').max(254, 'O e-mail deve ter até 254 caracteres.'),
  password: z.string().refine(value => [...value].length <= maximumPasswordLength,
    `A senha deve ter até ${maximumPasswordLength} caracteres.`),
});
type AuthFields=z.infer<typeof authSchema>;
type AuthProps = {
  mode: string;
  close: () => void;
  submit: (email: string, password: string, name?: string) => Promise<void>;
  setMode: (mode: string) => void;
  requestReset: (email: string) => Promise<string>;
  recoveryStatus: 'loading' | 'available' | 'unavailable' | 'error';
  retryRecovery: () => void;
};

const recoveryDescriptions: Record<AuthProps['recoveryStatus'], string> = {
  loading: 'Verificando a recuperação por e-mail…',
  available: 'Informe o e-mail usado no cadastro.',
  unavailable: 'A recuperação por e-mail ainda não está disponível.',
  error: 'Não foi possível verificar a recuperação por e-mail.',
};

export default function Auth({mode, close, submit, setMode, requestReset, recoveryStatus, retryRecovery}: AuthProps) {
  const [notice, setNotice] = useState('');
  const opener = React.useRef<HTMLElement | null>(null);
  const title = React.useRef<HTMLHeadingElement>(null);
  const recovering = mode === 'forgot';
  const canRequestReset = recoveryStatus === 'available';
  const{register,handleSubmit,setFocus,setError,clearErrors,formState:{errors,isSubmitting}}=useForm<AuthFields>({resolver:zodResolver(authSchema),defaultValues:{name:'',email:'',password:''}});
  useEffect(() => {
    clearErrors();
    setNotice('');
  }, [mode, clearErrors]);
  useEffect(() => {
    if (recovering && !canRequestReset) {
      title.current?.focus();
    } else {
      setFocus(mode === 'register' ? 'name' : 'email');
    }
  }, [mode, recovering, canRequestReset, setFocus]);
  const go=async(values:AuthFields)=>{
    if (recovering) {
      if (!canRequestReset) return;
      try{setNotice(await requestReset(values.email))}
      catch(x){setError('root',{message:(x as Error).message})}
      return;
    }
    if(mode==='login'&&!values.password){
      setError('password',{message:'Informe a senha.'});return;
    }
    if(mode==='register'&&(!values.name||values.name.trim().length<2)){
      setError('name',{message:'Informe seu nome com pelo menos 2 caracteres.'});return;
    }
    if(mode==='register'&&!hasNewPasswordLength(values.password)){
      setError('password',{message:newPasswordHint});return;
    }
    try{await submit(values.email,values.password,mode==='register'?values.name:undefined)}
    catch(x){setError('root',{message:(x as Error).message})}
  };
  return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal><Dialog.Overlay className="veil" onClick={event => {
      if (event.target === event.currentTarget) close();
    }}><Dialog.Content className="modal"
      onOpenAutoFocus={event => {
        event.preventDefault();
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (recovering && !canRequestReset) title.current?.focus();
        else setFocus(mode === 'register' ? 'name' : 'email');
      }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        const trigger = opener.current;
        const target = trigger?.isConnected && trigger.getClientRects().length ? trigger : document.querySelector<HTMLElement>('header .brand');
        target?.focus();
      }}>
    <button className="close" type="button" aria-label="Fechar" onClick={close}><X/></button><i aria-hidden="true"><GraduationCap/></i>
    <small className="eyebrow">sua próxima conquista começa aqui</small>
    <Dialog.Title ref={title} tabIndex={-1}>{recovering?'Recuperar senha':mode==='login'?'bem-vindo de volta.':'crie sua conta.'}</Dialog.Title>
    <Dialog.Description aria-live={recovering ? 'polite' : undefined}>
      {recovering ? recoveryDescriptions[recoveryStatus] : 'aprenda no seu ritmo com a LearnPlay.'}
    </Dialog.Description>
    {recovering && notice ? <p role="status">{notice}</p>
      : (!recovering || canRequestReset) && <form noValidate onSubmit={handleSubmit(go)}>
      {mode==='register'&&<label>nome<input required minLength={2} maxLength={100} autoComplete="name" aria-invalid={!!errors.name} {...register('name')}/>{errors.name&&<small className="error" role="alert">{errors.name.message}</small>}</label>}
      <label>e-mail<input required type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')}/>{errors.email&&<small className="error" role="alert">{errors.email.message}</small>}</label>
      {mode !== 'forgot' && <label>senha
        <input required type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          aria-describedby={errors.password ? 'auth-password-error' : mode === 'register' ? 'register-password-hint' : undefined}
          aria-invalid={!!errors.password} {...register('password')}/>
        {errors.password
          ? <small id="auth-password-error" className="error" role="alert">{errors.password.message}</small>
          : mode === 'register' && <small id="register-password-hint">{newPasswordHint}</small>}
      </label>}
      {mode === 'login' && <button type="button" className="auth-reset-link auth-reset-link--login"
        onClick={() => setMode('forgot')}>Esqueci minha senha</button>}
      {errors.root&&<small className="error" role="alert">{errors.root.message}</small>}
      <button className="primary wide" disabled={isSubmitting}>{isSubmitting?'aguarde...':mode==='forgot'?'Enviar link':mode==='login'?'entrar':'criar minha conta'}　→</button>
    </form>}
    {recovering && <div className="auth-recovery-actions">
      {recoveryStatus === 'error' && <button type="button" className="auth-reset-link"
        onClick={retryRecovery}>Tentar novamente</button>}
      <button type="button" className="auth-reset-link" disabled={isSubmitting}
        onClick={() => setMode('login')}>Voltar para entrar</button>
    </div>}
    {mode!=='forgot'&&<small className="switch">{mode==='login'?'ainda não tem conta?':'já tem conta?'} <button type="button" onClick={()=>setMode(mode==='login'?'register':'login')}>{mode==='login'?'crie agora':'entrar'}</button></small>}
  </Dialog.Content></Dialog.Overlay></Dialog.Portal>
  </Dialog.Root>
}
