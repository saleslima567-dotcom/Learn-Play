import {rejectedContent} from "./moderation-client.mjs";
import {mailConfig,sendAccountMail} from "./account-mail.mjs";
import {cleanEmail,validName,validPassword} from "./account-fields.mjs";
import {randomBytes,createHash,createHmac,scrypt,timingSafeEqual} from "node:crypto";
import demoFingerprints from "./legacy-demo-fingerprints.mjs";

const COOKIE="learnplay_session";
const SESSION_SECONDS=12*60*60;
const WINDOW=600;
const BODY_LIMIT=128*1024;
const hash=x=>createHash("sha256").update(x,"utf8").digest("hex");
const csrfFor=x=>createHmac("sha256",x).update("learnplay-csrf-v1").digest("hex");
const token=()=>randomBytes(32).toString("base64url");
const safeEq=(a,b)=>typeof a==="string"&&typeof b==="string"&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const spec={N:32768,r:8,p:1,maxmem:64*1024*1024};
const dummy="scrypt:32768:8:1$nonexistent-acct$"+"0".repeat(128);
const routeMethods=new Map([
 ["/api/v1/auth/csrf","GET"],["/api/v1/auth/login","POST"],["/api/v1/auth/logout","POST"],
 ["/api/v1/me","GET"],["/api/v1/auth/password-reset/availability","GET"],
 ["/api/v1/auth/registration-email/request","POST"],["/api/v1/auth/register","POST"],
 ["/api/v1/auth/password-reset/request","POST"],["/api/v1/auth/password-reset/confirm","POST"]
]);
export const handlesAuth=p=>routeMethods.has(p);
const fail=(message,status,headers={})=>response({type:"about:blank",title:"Erro na solicitação",status,detail:message},status,headers);
const denied=()=>fail("E-mail ou senha inválidos",401);
const anonymous=()=>fail("Autenticação necessária",401);
const csrfError=()=>fail("Token CSRF ausente ou inválido",403);
function response(x,status=200,more={}){
 return new Response(x===null?null:JSON.stringify(x),{status,headers:{
  "content-type":"application/json; charset=utf-8","cache-control":"no-store","vary":"Cookie",
  "x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY",...more}});
}
const nativeDerive=(password,salt)=>new Promise((resolve,reject)=>scrypt(password,salt,64,spec,(e,key)=>e?reject(e):resolve(key)));
export async function verifyLegacyPassword(stored,password){
 const m=typeof stored==="string"&&stored.match(/^scrypt:32768:8:1\$([\w-]{8,64})\$([a-f0-9]{128})$/);
 const derived=await nativeDerive(password,m?m[1]:"nonexistent-acct");
 return !!m&&timingSafeEqual(derived,Buffer.from(m[2],"hex"));
}
// The public Worker never performs the expensive hash. This class is reachable
// only through its private Durable Object binding, not a public HTTP route.
export class PasswordVerifier {
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(req.method!=="POST"||!["/check","/hash"].includes(path))return new Response(null,{status:404});
  const {stored,password}=await req.json();
  if(path==="/hash"){
   if(!validPassword(password))return new Response(null,{status:400});
   const salt=randomBytes(12).toString("base64url");
   const digest=await nativeDerive(password,salt);
   return Response.json({stored:"scrypt:32768:8:1$"+salt+"$"+digest.toString("hex")},{headers:{"cache-control":"no-store"}});
  }
  if(typeof password!=="string"||!password||[...password].length>128||
       typeof stored!=="string"||stored.length>256)return new Response(null,{status:400});
  const valid=await verifyLegacyPassword(stored,password);
  return Response.json({valid},{headers:{"cache-control":"no-store"}});
 }
}
async function checkPassword(binding,email,stored,password){
 if(!binding)throw Error("Password verifier unavailable");
 const verifier=binding.get(binding.idFromName("v1-"+hash(email).slice(0,1)));
 const response=await verifier.fetch("https://password-check.invalid/check",{
  method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({stored,password})
 });
 if(!response.ok)throw Error("Password verifier unavailable");
 return (await response.json()).valid===true;
}
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const now=()=>new Date().toISOString();
const expiry=()=>new Date(Date.now()+SESSION_SECONDS*1000).toISOString();
const cookie=(raw,seconds=SESSION_SECONDS)=>COOKIE+"="+raw+"; Path=/; Max-Age="+seconds+"; HttpOnly; Secure; SameSite=Lax";
const usershape=x=>({id:x.user_id??x.id,name:x.name,email:x.email,role:x.role,status:x.status});
function rawCookie(req){
 const fields=(req.headers.get("Cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+"="));
 if(fields.length!==1)return null;
 const raw=fields[0].slice(COOKIE.length+1);
 return /^[A-Za-z0-9_-]{43}$/.test(raw)?raw:null;
}
export async function getSession(db,req){
 const raw=rawCookie(req);
 if(!raw)return null;
 const row=await stmt(db,`SELECT s.id,s.user_id,s.csrf_hash,u.name,u.email,u.role,u.status
    FROM server_session s LEFT JOIN "user" u ON s.user_id=u.id
    WHERE s.id=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday(?)`,[hash(raw),now()]).first();
 return row?{...row,raw}:null;
}
async function rate(db,scope,subject,limit){
 const stamp=Math.floor(Date.now()/1000);
 const window=stamp-(stamp%WINDOW);
 const key=hash(scope+":"+subject);
 const res=await stmt(db,`INSERT INTO rate_limit_bucket("key","window",count) VALUES(?,?,1)
 ON CONFLICT("key","window") DO UPDATE SET count=count+1 WHERE count<? RETURNING count`,[key,window,limit]).first();
 return !!res;
}
const limited=()=>fail("Muitas solicitações. Tente novamente mais tarde.",429,{"Retry-After":String(WINDOW-Math.floor(Date.now()/1000)%WINDOW)});
const address=req=>{const ip=req.headers.get("CF-Connecting-IP")??"";return /^[\da-fA-F:.]{1,45}$/.test(ip)?ip:"unknown";};
function acceptedOrigin(req){
 const provided=req.headers.get("Origin");
 return provided!==null?provided===new URL(req.url).origin:req.headers.get("Sec-Fetch-Site")==="same-origin";
}
export async function readJSON(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")??"")||!req.body)return {error:fail("Requisição inválida",400)};
 if(Number(req.headers.get("Content-Length"))>BODY_LIMIT)return {error:fail("Requisição muito grande",413)};
 const reader=req.body.getReader(),decode=new TextDecoder("utf-8",{fatal:true});
 let size=0,raw="";
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>BODY_LIMIT){await reader.cancel();return {error:fail("Requisição muito grande",413)};}
   raw+=decode.decode(value,{stream:true});
  }
  raw+=decode.decode();
  const value=JSON.parse(raw);
  return value&&typeof value==="object"&&!Array.isArray(value)?{value}:{error:fail("O corpo JSON deve ser um objeto",422)};
 }catch{return {error:fail("Requisição inválida",400)};}
 finally{reader.releaseLock();}
}
async function bootstrap(db,req){
 if(!await rate(db,"csrf-ip",address(req),60))return limited();
 const present=await getSession(db,req);
 if(present){
  const csrf_token=csrfFor(present.raw);
  if(!safeEq(hash(csrf_token),present.csrf_hash))return csrfError();
  return response({csrf_token});
 }
 const raw=token(),csrf_token=csrfFor(raw);
 await stmt(db,"INSERT INTO server_session(id,csrf_hash,expires_at) VALUES(?,?,?)",[hash(raw),hash(csrf_token),expiry()]).run();
 return response({csrf_token},200,{"Set-Cookie":cookie(raw)});
}
async function login(db,req,binding){
 if(!acceptedOrigin(req))return csrfError();
 const x=await readJSON(req);if(x.error)return x.error;
 const input=x.value;
 const email=typeof input.email==="string"?input.email.trim().toLowerCase():"";
 const password=input.password;
 if(!await rate(db,"login-ip",address(req),30)||!await rate(db,"login-account",email.slice(0,254),10))return limited();
 const session=await getSession(db,req);
 const csrf=req.headers.get("X-CSRF-Token");
 if(!session||!csrf||!/^[0-9a-f]{64}$/.test(csrf)||!safeEq(hash(csrf),session.csrf_hash))return csrfError();
 if(!email||email.length>254||typeof password!=="string"||!password||[...password].length>128)return denied();
 const row=await stmt(db,'SELECT id,name,email,role,status,password_hash FROM "user" WHERE email=?',[email]).first();
 const valid=await checkPassword(binding,email,row?.password_hash??dummy,password);
 if(!valid||row?.status!=="active"||safeEq(hash(password),demoFingerprints[email]))return denied();
 const raw=token(),newHash=hash(raw),csrf_token=csrfFor(raw),at=now();
 // Atomic D1 batch: rotate only if the account remains valid and the old session is still usable.
 const [ins]=await db.batch([
  stmt(db,`INSERT INTO server_session(id,user_id,csrf_hash,expires_at)
  SELECT ?,u.id,?,? FROM "user" u
  WHERE u.id=? AND u.password_hash=? AND u.status='active'
    AND EXISTS (SELECT 1 FROM server_session s WHERE s.id=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday(?))
  RETURNING user_id`,[newHash,hash(csrf_token),expiry(),row.id,row.password_hash,session.id,at]),
  stmt(db,"UPDATE server_session SET revoked_at=? WHERE id=? AND EXISTS(SELECT 1 FROM server_session WHERE id=?)",[at,session.id,newHash])
 ]);
 if(ins.results?.length!==1)return denied();
 return response({user:usershape(row),csrf_token},200,{"Set-Cookie":cookie(raw)});
}

const signupInvalid="O código de cadastro é inválido, expirou ou já foi usado. Solicite outro código.";
const resetInvalid="O código é inválido, expirou ou já foi usado. Solicite outro código.";
const signupMessage="Para uma conta nova, procure o código de cadastro na caixa de entrada ou no spam. Se você já tem conta, entre ou use a recuperação de senha.";
const resetMessage="Se o e-mail estiver cadastrado e a conta puder ser recuperada, você receberá um código. Confira também o spam.";
const tokenShape=t=>typeof t==="string"&&/^[A-Za-z0-9_-]{43}$/.test(t);
const deadline=(minutes)=>new Date(Date.now()+minutes*60*1000).toISOString();
async function newPasswordHash(env,identity,password){
 const service=env.AUTH_CRYPTO;
 if(!service)throw Error("Password encoder unavailable");
 const target=service.get(service.idFromName("v1-"+hash(identity).slice(0,1)));
 const r=await target.fetch("https://password-check.invalid/hash",{
  method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})
 });
 if(!r.ok)throw Error("Password encoder rejected the request");
 const verified=(await r.json()).stored;
 if(typeof verified!=="string"||!/^scrypt:32768:8:1\$[\w-]{16}\$[a-f0-9]{128}$/.test(verified))throw Error("Invalid encoded password");
 return verified;
}
async function requestAccountEmail(req,env,context,signup,email){
 const conf=mailConfig(env,req);
 if(!conf||typeof context?.waitUntil!=="function")return fail(signup?"O envio de códigos para cadastro está temporariamente indisponível.":"A recuperação por e-mail ainda não está disponível.",503);
 if(conf.stageRecipient&&conf.stageRecipient!==email)return response({message:signup?signupMessage:resetMessage},202);
 const minutes=signup?60:30,db=env.DB;
 context.waitUntil((async()=>{
  const user=await stmt(db,'SELECT id,status FROM "user" WHERE email=?',[email]).first();
  if(signup?!!user:(!user||user.status!=="active"||Object.hasOwn(demoFingerprints,email)))return;
  const raw=token(),digest=hash(raw),expires=deadline(minutes);
  if(signup){
   // Only a successful resend replaces the previous valid link.
   if(!await sendAccountMail(conf,email,"signup",raw,minutes))return;
   await stmt(db,`INSERT INTO registration_email(email,token_digest,expires_at)
      SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM "user" WHERE email=?)
      ON CONFLICT(email) DO UPDATE SET token_digest=excluded.token_digest,expires_at=excluded.expires_at
      WHERE julianday(registration_email.expires_at)<julianday(excluded.expires_at)`,[email,digest,expires,email]).run();
   return;
  }
  await stmt(db,"INSERT INTO password_reset(token_digest,user_id,expires_at) VALUES(?,?,?)",[digest,user.id,expires]).run();
  if(!await sendAccountMail(conf,email,"reset",raw,minutes)){
   await stmt(db,"DELETE FROM password_reset WHERE token_digest=?",[digest]).run();
  }
 })().catch(()=>{/* Same response for all addresses; never log tokens or recipient. */}));
 return response({message:signup?signupMessage:resetMessage},202);
}
async function registrationComplete(env,session,input){
 const raw=input.token,name=typeof input.name==="string"?input.name.trim():"",pass=input.password;
 if(!tokenShape(raw))return fail(signupInvalid,400);
 if(!validName(name)||!validPassword(pass))return fail("Informe seu nome completo e uma senha válida entre 10 e 128 caracteres.",422);

 const db=env.DB,digest=hash(raw);
 const pending=await stmt(db,"SELECT email FROM registration_email WHERE token_digest=? AND julianday(expires_at)>julianday(?)",[digest,now()]).first();
 if(!pending||(env.LEARNPLAY_STAGING_ONLY==="1"&&pending.email!==env.LEARNPLAY_STAGING_MAIL_TO?.trim().toLowerCase()))return fail(signupInvalid,400);
 if(await rejectedContent(env,{text:name,credential:false},{text:pass,credential:true}))return fail("Escolha nome e senha sem termos ofensivos.",422);
 const passwordHash=await newPasswordHash(env,pending.email,pass);
 const uid=crypto.randomUUID(),sessionToken=token(),csrf_token=csrfFor(sessionToken),at=now();
 const sid=hash(sessionToken);
 const [created]=await db.batch([
  stmt(db,`INSERT INTO "user"(id,name,email,password_hash,role,status,created_at)
   SELECT ?,?,r.email,?,'student','active',? FROM registration_email r
   WHERE r.token_digest=? AND julianday(r.expires_at)>julianday(?)
   AND EXISTS(SELECT 1 FROM server_session s WHERE s.id=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday(?))
   ON CONFLICT(email) DO NOTHING RETURNING id,name,email,role,status`,[uid,name,passwordHash,at,digest,at,session.id,at]),
  stmt(db,'INSERT INTO server_session(id,user_id,csrf_hash,expires_at) SELECT ?,id,?,? FROM "user" WHERE id=?',[sid,hash(csrf_token),expiry(),uid]),
  stmt(db,'UPDATE server_session SET revoked_at=? WHERE id=? AND EXISTS(SELECT 1 FROM server_session WHERE id=?)',[at,session.id,sid]),
  stmt(db,'DELETE FROM registration_email WHERE token_digest=? AND EXISTS(SELECT 1 FROM "user" WHERE id=?)',[digest,uid])
 ]);
 const user=created.results?.[0];
 if(!user)return fail(signupInvalid,400);
 return response({user:usershape(user),csrf_token},201,{"Set-Cookie":cookie(sessionToken)});
}
async function resetComplete(env,session,input){
 const raw=input.token,pass=input.password;
 if(!validPassword(pass))return fail("Informe uma senha válida entre 10 e 128 caracteres.",422);

 if(!tokenShape(raw))return fail(resetInvalid,400);
 const db=env.DB,digest=hash(raw);
 const previous=await stmt(db,`SELECT u.id,u.email,u.password_hash FROM "user" u JOIN password_reset p ON p.user_id=u.id
  WHERE p.token_digest=? AND u.status='active' AND julianday(p.expires_at)>julianday(?)`,[digest,now()]).first();
 if(!previous||Object.hasOwn(demoFingerprints,previous.email))return fail(resetInvalid,400);
 if(await rejectedContent(env,{text:pass,credential:true}))return fail("Escolha uma senha sem termos ofensivos.",422);
 const encoded=await newPasswordHash(env,previous.email,pass),at=now();
 // The update trigger consumes all links and logs out sessions atomically.
 const updated=await stmt(db,`UPDATE "user" SET password_hash=? WHERE id=? AND status='active' AND password_hash=?
  AND EXISTS(SELECT 1 FROM password_reset p WHERE p.user_id="user".id AND p.token_digest=? AND julianday(p.expires_at)>julianday(?))
  AND EXISTS(SELECT 1 FROM server_session s WHERE s.id=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday(?))
  RETURNING id`,[encoded,previous.id,previous.password_hash,digest,at,session.id,at]).first();
 if(!updated)return fail(resetInvalid,400);
 return response(null,204,{"Set-Cookie":cookie("",0)});
}
async function accountAction(req,env,context,p){
 if(!acceptedOrigin(req))return csrfError();
 const db=env.DB,parsed=await readJSON(req);
 if(parsed.error)return parsed.error;
 const session=await getSession(db,req),csrf=req.headers.get("X-CSRF-Token");
 if(!session||!csrf||!/^[0-9a-f]{64}$/.test(csrf)||!safeEq(hash(csrf),session.csrf_hash))return csrfError();
 const data=parsed.value;
 if(p==="/api/v1/auth/register"){
  if(!await rate(db,"register-ip",address(req),10))return limited();
  return registrationComplete(env,session,data);
 }
 if(p==="/api/v1/auth/password-reset/confirm"){
  if(!await rate(db,"reset-confirm-ip",address(req),15))return limited();
  return resetComplete(env,session,data);
 }
 const signup=p==="/api/v1/auth/registration-email/request";
 const email=cleanEmail(data.email);
 if(!email)return fail("Informe um e-mail válido.",422);
 const key=signup?"registration-request":"reset-request";
 if(!await rate(db,key+"-ip",address(req),15)||!await rate(db,key+"-email",email,3))return limited();
 if(signup&&await rejectedContent(env,{text:email.split("@")[0],credential:true}))return fail("Use um e-mail sem termos ofensivos antes do @.",422);
 return requestAccountEmail(req,env,context,signup,email);
}
export async function handleAuth(req,env,context){
 const p=new URL(req.url).pathname,db=env.DB;
 if(req.method!==routeMethods.get(p))return fail("Método não permitido.",405,{"Allow":routeMethods.get(p)});
 if(p==="/api/v1/auth/csrf")return bootstrap(db,req);
 if(p==="/api/v1/auth/login")return login(db,req,env.AUTH_CRYPTO);
 if(p==="/api/v1/auth/password-reset/availability")return response({enabled:!!mailConfig(env,req)});
 if(req.method==="POST"&&p!=="/api/v1/auth/logout")return accountAction(req,env,context,p);
 const session=await getSession(db,req);
 if(p==="/api/v1/auth/logout"){
  const csrf=req.headers.get("X-CSRF-Token");
  if(!acceptedOrigin(req)||!session||!csrf||!/^[0-9a-f]{64}$/.test(csrf)||!safeEq(hash(csrf),session.csrf_hash))return csrfError();
  if(session.status!=="active"||!session.user_id)return anonymous();
  await stmt(db,"UPDATE server_session SET revoked_at=? WHERE id=? AND revoked_at IS NULL",[now(),session.id]).run();
  return response(null,204,{"Set-Cookie":cookie("",0)});
 }
 return session?.user_id&&session.status==="active"?response({user:usershape(session)}):anonymous();
}

export async function requireAccount(req,db,writing=false,role=null){
 if(writing&&!acceptedOrigin(req))return {error:csrfError()};
 const session=await getSession(db,req);
 if(writing){
  const csrf=req.headers.get("X-CSRF-Token");
  if(!session||!csrf||!/^[0-9a-f]{64}$/.test(csrf)||!safeEq(hash(csrf),session.csrf_hash))return {error:csrfError()};
 }
 if(!session?.user_id||session.status!=="active")return {error:anonymous()};
 if(role&&session.role!==role)return {error:fail("Perfil sem permissão para esta operação",403)};
 return {session};
}

export const requireStudent=(req,db,writing=false)=>requireAccount(req,db,writing,"student");
