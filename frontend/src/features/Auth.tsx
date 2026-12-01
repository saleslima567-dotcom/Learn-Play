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
export default function Auth({mode,close,submit,setMode,requestReset,resetAvailable}:{mode:string;close:()=>void;submit:(e:string,p:string,n?:string)=>Promise<void>;setMode:(s:string)=>void;requestReset:(email:string)=>Promise<string>;resetAvailable:boolean}){
  const [notice, setNotice] = useState('');
  const opener = React.useRef<HTMLElement | null>(null);
  const{register,handleSubmit,setFocus,setError,clearErrors,formState:{errors,isSubmitting}}=useForm<AuthFields>({resolver:zodResolver(authSchema),defaultValues:{name:'',email:'',password:''}});
  useEffect(() => {
    clearErrors();
    setNotice('');
    setFocus(mode === 'register' ? 'name' : 'email');
  }, [mode, clearErrors, setFocus]);
  const go=async(values:AuthFields)=>{
    if(mode==='forgot'){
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
        setFocus(mode === 'register' ? 'name' : 'email');
      }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        const trigger = opener.current;
        const target = trigger?.isConnected && trigger.getClientRects().length ? trigger : document.querySelector<HTMLElement>('header .brand');
        target?.focus();
      }}>
    <button className="close" type="button" aria-label="Fechar" onClick={close}><X/></button><i><GraduationCap/></i>
    <small className="eyebrow">sua próxima conquista começa aqui</small>
    <Dialog.Title>{mode==='forgot'?'Recuperar senha':mode==='login'?'bem-vindo de volta.':'crie sua conta.'}</Dialog.Title>
    <Dialog.Description>{mode==='forgot'?'Informe o e-mail usado no cadastro.':'aprenda no seu ritmo com a LearnPlay.'}</Dialog.Description>
    {notice ? <p role="status">{notice}</p> : <form noValidate onSubmit={handleSubmit(go)}>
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
      {errors.root&&<small className="error" role="alert">{errors.root.message}</small>}
      <button className="primary wide" disabled={isSubmitting}>{isSubmitting?'aguarde...':mode==='forgot'?'Enviar link':mode==='login'?'entrar':'criar minha conta'}　→</button>
    </form>}
    {mode==='login'&&resetAvailable&&<button type="button" className="back auth-reset-link" onClick={()=>setMode('forgot')}>Esqueci minha senha</button>}
    {mode==='forgot'&&<button type="button" className="back auth-reset-link" onClick={()=>setMode('login')}>Voltar para entrar</button>}
    {mode!=='forgot'&&<small className="switch">{mode==='login'?'ainda não tem conta?':'já tem conta?'} <button type="button" onClick={()=>setMode(mode==='login'?'register':'login')}>{mode==='login'?'crie agora':'entrar'}</button></small>}
    {['localhost','127.0.0.1'].includes(window.location.hostname)&&<div className="demo"><b>contas para teste local</b><span>aluno: aluna@learnplay.local · Aluno12345!</span><span>professor: professor@learnplay.local · Professor123!</span><span>admin: admin@learnplay.local · Admin123456!</span></div>}
  </Dialog.Content></Dialog.Overlay></Dialog.Portal>
  </Dialog.Root>
}
