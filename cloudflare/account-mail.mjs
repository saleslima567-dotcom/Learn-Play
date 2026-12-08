const BREVO = "https://api.brevo.com/v3/smtp/email";
const allowedAddress=/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/i;
export function mailConfig(env,request) {
 const key=env.BREVO_API_KEY?.trim(),sender=env.PASSWORD_RESET_FROM_EMAIL?.trim();
 try{
  const origin=new URL(env.PUBLIC_APP_ORIGIN);
  if(!key||!sender||!allowedAddress.test(sender)||origin.protocol!=="https:"||
      origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash||
      origin.origin!==new URL(request.url).origin)return null;
  const stageRecipient=env.LEARNPLAY_STAGING_ONLY==="1"?env.LEARNPLAY_STAGING_MAIL_TO?.trim().toLowerCase():null;
  if(env.LEARNPLAY_STAGING_ONLY==="1"&&!allowedAddress.test(stageRecipient??""))return null;
  return {key,sender,origin:origin.origin,transport:env.ACCOUNT_MAIL,stageRecipient};
 }catch{return null;}
}
const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export async function sendAccountMail(conf,email,kind,raw,minutes){
 const signup=kind==="signup";
 const subject=signup?"Confirme seu e-mail no LearnPlay":"Redefina sua senha no LearnPlay";
 const path=signup?"/confirmar-email":"/redefinir-senha";
 const link=conf.origin+path;
 const action=signup?"Confirmar e-mail e criar conta":"Redefinir minha senha";
 const hint="Abra a página de "+(signup?"confirmação":"redefinição de senha")+" do LearnPlay e cole o código abaixo.";
 const expiration="O código expira em "+minutes+" minutos e só pode ser usado uma vez. Se você não fez a solicitação, ignore a mensagem.";
 const payload={
  sender:{name:"LearnPlay",email:conf.sender},to:[{email}],subject,
  textContent:hint+"\n"+action+": "+link+"\n\nCódigo: "+raw+"\n\n"+expiration,
  htmlContent:'<p>'+escape(hint)+'</p><p><a href="'+escape(link)+'">'+escape(action)+'</a></p><p>Código: <strong>'+escape(raw)+'</strong></p><p>'+escape(expiration)+'</p>'
 };
 const count=signup?1:2;
 for(let i=0;i<count;i++){
  try{
   const req=new Request(BREVO,{method:"POST",headers:{"api-key":conf.key,"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(payload),redirect:"manual",signal:AbortSignal.timeout(5000)});
   const res=await (conf.transport?conf.transport.fetch(req):fetch(req));
   if(res.body)await res.body.cancel();
   if(res.status===201)return true;
   if(![500,502,503,504].includes(res.status))return false;
  }catch{/* Provider result may be unknown, keep the same link if retrying. */}
 }
 return false;
}
