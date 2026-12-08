import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,scryptSync} from 'node:crypto';
import worker from '../worker.mjs';
import {PaymentRenderer} from '../payment-files.mjs';
import {verifyLegacyPassword,PasswordVerifier} from '../auth.mjs';
const SCHEMA=['0001_schema.sql','0002_account_email.sql','0003_learning.sql','0004_completion_documents.sql','0005_administration.sql','0006_instructor.sql'].map(p=>readFileSync(new URL('../migrations/'+p,import.meta.url),'utf8')).join('\n');
const origin='https://preview.example.invalid',mail='aluna@example.invalid',password='Senha fictícia longa 2026!';
const digest=(s,p)=>'scrypt:32768:8:1$'+s+'$'+scryptSync(p,s,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex');
const hash=digest('SaltSynthetic2026',password);
function setup(mailEnv={}){
 const sql=new DatabaseSync(':memory:');
 sql.exec('PRAGMA foreign_keys=ON;'+SCHEMA);
 sql.prepare('INSERT INTO "user" VALUES (?,?,?,?,?,?,?)').run('test-user','Aluna de Teste',mail,hash,'student','active','2026-01-01');
 const compile=(query,params)=>({
  bind:(...args)=>compile(query,args),
  first:async()=>sql.prepare(query).get(...params)??null,
  all:async()=>({results:sql.prepare(query).all(...params)}),
  run:async()=>({meta:{changes:sql.prepare(query).run(...params).changes}}),
  evaluate(){const s=sql.prepare(query);return {results:(/^\s*SELECT\b/i.test(query)||query.includes('RETURNING'))?s.all(...params):(s.run(...params),[])};}
 });
 const DB={prepare:query=>compile(query,[]),async batch(xs){sql.exec('BEGIN');try{const data=xs.map(x=>x.evaluate());sql.exec('COMMIT');return data;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const verifier=new PasswordVerifier();
 const AUTH_CRYPTO={idFromName:x=>x,get:()=>({fetch:(url,init)=>verifier.fetch(new Request(url,init))})};
 const pending=[];
 const render=new PaymentRenderer();
 const PAYMENT_RENDER={idFromName:x=>x,get:()=>({fetch:(url,init)=>render.fetch(new Request(url,init))})};
 const req=(path, opts={})=>worker.fetch(new Request(origin+path,{method:opts.method??'GET',headers:{'CF-Connecting-IP':'192.0.2.21',...opts.headers},body:opts.body}),{DB,AUTH_CRYPTO,PAYMENT_RENDER,...mailEnv},{waitUntil:p=>pending.push(p)});
 return {sql,req,flush:()=>Promise.all(pending.splice(0))};
}
async function boot(req){
 const r=await req('/api/v1/auth/csrf');
 assert.equal(r.status,200);const c=r.headers.get('Set-Cookie');
 assert.match(c,/HttpOnly; Secure; SameSite=Lax/);
 return {cookie:c.split(';')[0],csrf:(await r.json()).csrf_token};
}
function post(req,auth,input={email:mail,password}, overrides={}){
 return req('/api/v1/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:auth.cookie,'X-CSRF-Token':auth.csrf,...overrides},body:JSON.stringify(input)});
}
test('confere hash scrypt existente e rejeita formato desconhecido',async()=>{
 assert(await verifyLegacyPassword(hash,password));
 assert(!await verifyLegacyPassword(hash,'incorreta'));
 assert(!await verifyLegacyPassword('desconhecido',password));
});
test('login rotaciona a sessão e só armazena o hash do cookie',async()=>{
 const {req,sql}=setup();try{
  const anon=await boot(req),r=await post(req,anon);
  assert.equal(r.status,200);
  const logged=r.headers.get('Set-Cookie').split(';')[0],res=await r.json();
  assert.notEqual(logged,anon.cookie);
  assert.equal(res.user.email,mail);assert(!('password_hash' in res.user));
  const raw=logged.split('=')[1],stored=sql.prepare('SELECT id FROM server_session WHERE user_id=?').get('test-user').id;
  assert.equal(stored,createHash('sha256').update(raw).digest('hex'));assert.notEqual(stored,raw);
  assert.equal((await req('/api/v1/me',{headers:{Cookie:logged}})).status,200);
  assert.equal((await req('/api/v1/me',{headers:{Cookie:anon.cookie}})).status,401);
  assert.equal((await post(req,anon)).status,403);
  const logout=await req('/api/v1/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:logged,'X-CSRF-Token':res.csrf_token}});
  assert.equal(logout.status,204);assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0/);
  assert.equal((await req('/api/v1/me',{headers:{Cookie:logged}})).status,401);
 }finally{sql.close();}
});
test('rejeita origem incorreta, ausência de CSRF e cookie duplicado',async()=>{
 const {req,sql}=setup();try{
  const a=await boot(req);
  assert.equal((await post(req,a,undefined,{Origin:'https://outro.invalid'})).status,403);
  assert.equal((await post(req,{...a,csrf:'x'})).status,403);
  assert.equal((await post(req,{...a,cookie:a.cookie+'; '+a.cookie})).status,403);
 }finally{sql.close();}
});
test('credencial errada, usuário ausente e conta desativada têm a mesma resposta',async()=>{
 const {req,sql}=setup();try{
  const a=await boot(req);
  const denied=await post(req,a,{email:mail,password:'errada'});
  const missing=await post(req,a,{email:'nao-existe@example.invalid',password});
  sql.prepare('UPDATE "user" SET status=? WHERE id=?').run('inactive','test-user');
  const disabled=await post(req,a);
  assert.equal(denied.status,401);assert.equal(disabled.status,401);
  assert.deepEqual(await denied.json(),await missing.json());
  assert.equal(sql.prepare('SELECT count(*) n FROM server_session WHERE user_id IS NOT NULL').get().n,0);
 }finally{sql.close();}
});
test('limite de tentativas por conta não pode ser ultrapassado',async()=>{
 const {req,sql}=setup();try{
  const a=await boot(req);
  // Use o CSRF inválido para exercitar o contador sem chamar a derivação de senha.
  for(let i=0;i<10;i++)assert.equal((await post(req,{...a,csrf:''})).status,403);
  const blocked=await post(req,a);
  assert.equal(blocked.status,429);assert(Number(blocked.headers.get('Retry-After'))>0);
 }finally{sql.close();}
});
test('CSRF não muda ao abrir outra aba, e recuperação fica indisponível até a integração',async()=>{
 const {req,sql}=setup();try{
  const a=await boot(req);
  const r=await req('/api/v1/auth/csrf',{headers:{Cookie:a.cookie}});
  assert.equal((await r.json()).csrf_token,a.csrf);
  assert.deepEqual(await (await req('/api/v1/auth/password-reset/availability')).json(),{enabled:false});
 }finally{sql.close();}
});
test('favoritos exigem estudante, são isolados por conta e inclusão repetida é idempotente',async()=>{
 const {req,sql}=setup();try{
  const id='10000000-0000-4000-8000-000000000033';
  sql.prepare('INSERT INTO course VALUES (?,?,?,?,?,?,?,?,?)').run(id,'test-user','Curso de teste','Texto','Geral','Iniciante',0,'published','violet');
  assert.equal((await req('/api/v1/me/favorites')).status,401);
  const a=await boot(req), r=await post(req,a);
  const C=r.headers.get('Set-Cookie').split(';')[0],j=await r.json();
  const opts={method:'POST',headers:{Origin:origin,Cookie:C,'X-CSRF-Token':j.csrf_token}};
  const p='/api/v1/me/favorites',item=p+'/'+id;
  assert.equal((await req(item,{method:'POST',headers:{Origin:origin,Cookie:C}})).status,403);
  assert.equal((await req(item,opts)).status,201);
  assert.equal((await req(item,opts)).status,201);
  assert.equal(sql.prepare('SELECT count(*) n FROM favorite').get().n,1);
  assert.equal((await (await req(p,{headers:{Cookie:C}})).json()).items[0].id,id);
  sql.prepare('INSERT INTO "user" VALUES (?,?,?,?,?,?,?)').run('other-user','Outra Aluna','outra@example.invalid',hash,'student','active','2026-01-01');
  const anon2=await boot(req),other=await post(req,anon2,{email:'outra@example.invalid',password});
  const otherCookie=other.headers.get('Set-Cookie').split(';')[0];
  assert.deepEqual((await (await req(p,{headers:{Cookie:otherCookie}})).json()).items,[]);
  sql.prepare('UPDATE "user" SET role=? WHERE id=?').run('instructor','test-user');
  assert.equal((await req(p,{headers:{Cookie:C}})).status,401);
  const next=await post(req,await boot(req)), nextCookie=next.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await req(p,{headers:{Cookie:nextCookie}})).status,403);
  sql.prepare('UPDATE "user" SET role=? WHERE id=?').run('student','test-user');
  const again=await post(req,await boot(req)), fresh=again.headers.get('Set-Cookie').split(';')[0], data=await again.json();
  assert.equal((await req(item,{...opts,method:'DELETE',headers:{...opts.headers,Cookie:fresh,'X-CSRF-Token':data.csrf_token}})).status,204);
  assert.deepEqual((await (await req(p,{headers:{Cookie:fresh}})).json()).items,[]);
 }finally{sql.close();}
});

const signupPath='/api/v1/auth/registration-email/request';
const registerPath='/api/v1/auth/register';
const resetPath='/api/v1/auth/password-reset/request';
const confirmPath='/api/v1/auth/password-reset/confirm';
function inboxFixture(){
 const delivered=[],codes=[];
 const options={
  BREVO_API_KEY:'test-only-no-network',
  PASSWORD_RESET_FROM_EMAIL:'contato@example.invalid',
  PUBLIC_APP_ORIGIN:origin,
  ACCOUNT_MAIL:{async fetch(request){
   assert.equal(request.url,'https://api.brevo.com/v3/smtp/email');
   assert.equal(request.headers.get('api-key'),'test-only-no-network');
   const details=await request.json(),status=codes.shift()??201;
   delivered.push({...details,responseStatus:status});
   return new Response(null,{status});
  }}
 };
 return {...setup(options),delivered,codes};
}
const action=(req,path,auth,data)=>req(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:auth.cookie,'X-CSRF-Token':auth.csrf},body:JSON.stringify(data)});
const tokenFrom=sent=>sent.textContent.match(/Código: ([A-Za-z0-9_-]{43})/)?.[1];

test('cadastro confirma e-mail sem enviar nova mensagem para conta existente e sem revelar existência',async()=>{
 const {req,sql,flush,delivered}=inboxFixture();try{
  const a=await boot(req),email='novo@example.invalid';
  const existing=await action(req,signupPath,a,{email:mail});
  const fresh=await action(req,signupPath,a,{email});
  assert.equal(existing.status,202); assert.equal(fresh.status,202);
  assert.deepEqual(await existing.json(),await fresh.json());
  await flush();assert.deepEqual(delivered.map(x=>x.to[0].email),[email]);
  assert.match(delivered[0].textContent,/60 minutos/);
  const t=tokenFrom(delivered[0]);assert(t);
  assert.equal(sql.prepare('SELECT count(*) n FROM registration_email WHERE token_digest=?').get(t).n,0);
  const r=await action(req,registerPath,a,{token:t,name:'Rafa Lima',password:'Mina de carvão 2040.'});
  assert.equal(r.status,201); assert.equal((await r.json()).user.email,email);
  const b=await boot(req);
  assert.equal((await action(req,registerPath,b,{token:t,name:'Rafa Lima',password:'Mina de carvão 2040.'})).status,400);
 }finally{sql.close();}
});
test('falha no reenvio não estraga link anterior e termo conhecido é barrado',async()=>{
 const {req,sql,flush,delivered,codes}=inboxFixture();try{
  const a=await boot(req),email='reenvio@example.invalid';
  await action(req,signupPath,a,{email});await flush();
  const first=tokenFrom(delivered[0]);assert(first);
  codes.push(503);
  await action(req,signupPath,a,{email});await flush();
  assert.equal(delivered.length,2);
  assert.equal((await action(req,registerPath,a,{token:first,name:'meu pau',password:'Texto neutro longo 2027'})).status,422);
  assert.equal((await action(req,registerPath,a,{token:first,name:'Paulo Pinto',password:'Texto neutro longo 2027'})).status,201);
 }finally{sql.close();}
});
test('redefinição repete erro temporário, usa um token uma vez, revoga sessões e aceita só senha nova',async()=>{
 const {req,sql,flush,delivered,codes}=inboxFixture();try{
  const a=await boot(req),old=await post(req,a);
  const oldCookie=old.headers.get('Set-Cookie').split(';')[0];
  const b=await boot(req),newPassword='Novo acesso fictício 2026!';
  codes.push(503,201);
  const accepted=await action(req,resetPath,b,{email:mail});
  assert.equal(accepted.status,202);await flush();
  assert.equal(delivered.length,2);assert.match(delivered[1].textContent,/30 minutos/);
  const t=tokenFrom(delivered[0]);assert(t);assert.equal(t,tokenFrom(delivered[1]));
  const done=await action(req,confirmPath,b,{token:t,password:newPassword});
  assert.equal(done.status,204);
  assert.equal((await req('/api/v1/me',{headers:{Cookie:oldCookie}})).status,401);
  assert.equal((await action(req,confirmPath,b,{token:t,password:newPassword})).status,400);
  const c=await boot(req);
  assert.equal((await post(req,c)).status,401);
  assert.equal((await post(req,c,{email:mail,password:newPassword})).status,200);
 }finally{sql.close();}
});
test('link expirado não altera a senha e ausência de configuração não envia nada',async()=>{
 const {req,sql,flush,delivered}=inboxFixture();try{
  const a=await boot(req);
  await action(req,resetPath,a,{email:mail});await flush();
  sql.exec("UPDATE password_reset SET expires_at='2020-01-01T00:00:00Z'");
  assert.equal((await action(req,confirmPath,a,{token:tokenFrom(delivered[0]),password:'Texto neutro longo 2027'})).status,400);
  assert.equal((await post(req,a)).status,200);
 }finally{sql.close();}
 const noMail=setup();
 try{const a=await boot(noMail.req);assert.equal((await action(noMail.req,signupPath,a,{email:'novo@example.invalid'})).status,503);}
 finally{noMail.sql.close();}
});
test('duas confirmações concorrentes criam só uma conta',async()=>{
 const {req,sql,flush,delivered}=inboxFixture();try{
  const a=await boot(req),b=await boot(req),email='corrida@example.invalid';
  await action(req,signupPath,a,{email});await flush();
  const input={token:tokenFrom(delivered[0]),name:'Aluna da Corrida',password:'Senha seguro fictícia 2026'};
  const outcomes=await Promise.all([action(req,registerPath,a,input),action(req,registerPath,b,input)]);
  assert.deepEqual(outcomes.map(r=>r.status).sort(),[201,400]);
  assert.equal(sql.prepare('SELECT count(*) n FROM "user" WHERE email=?').get(email).n,1);
 }finally{sql.close();}
});

const testId=n=>'21000000-0000-4000-8000-'+String(n).padStart(12,'0');
function coursesFixture(sql){
 sql.prepare('INSERT INTO "user" VALUES (?,?,?,?,?,?,?)').run('teacher','Docente fictícia','prof@example.invalid',hash,'instructor','active','2026-01-01');
 sql.prepare('INSERT INTO "user" VALUES (?,?,?,?,?,?,?)').run('other-user','Outra Aluna','outra@example.invalid',hash,'student','active','2026-01-01');
 const row=sql.prepare('INSERT INTO course VALUES (?,?,?,?,?,?,?,?,?)');
 row.run(testId(1),'teacher','Curso gratuito','Conteúdo','Geral','Iniciante',0,'published','violet');
 row.run(testId(2),'teacher','Curso pago','Conteúdo','Geral','Iniciante',39.90,'published','violet');
 row.run(testId(3),'teacher','Curso oculto','Conteúdo','Geral','Iniciante',0,'draft','violet');
 sql.prepare('INSERT INTO section VALUES (?,?,?,?)').run(testId(11),testId(1),'Capítulo A',1);
 sql.prepare('INSERT INTO section VALUES (?,?,?,?)').run(testId(12),testId(2),'Capítulo B',1);
 const lesson=sql.prepare('INSERT INTO lesson VALUES (?,?,?,?,?,?,?,?)');
 lesson.run(testId(21),testId(11),'Primeira','Exercício',60,1,'published',null);
 lesson.run(testId(22),testId(11),'Segunda','Exercício',60,2,'published',null);
 lesson.run(testId(23),testId(11),'Rascunho','Privado',60,3,'draft',null);
 lesson.run(testId(24),testId(12),'Aula paga','Exercício',120,1,'published',null);
}
async function signed(req,email=mail){
 const first=await boot(req),r=await post(req,first,{email,password});
 assert.equal(r.status,200);
 return {cookie:r.headers.get('Set-Cookie').split(';')[0],csrf:(await r.json()).csrf_token};
}
const browse=(req,p,a)=>req(p,{headers:{Cookie:a.cookie}});
const set=(req,p,a,value,method='POST')=>req(p,{method,headers:{Origin:origin,'X-CSRF-Token':a.csrf,Cookie:a.cookie,...(value===undefined?{}:{'Content-Type':'application/json'})},...(value===undefined?{}:{body:JSON.stringify(value)})});
const coursePath=n=>'/api/v1/courses/'+testId(n);

test('matrícula grátis é ativada somente uma vez e não é compartilhada com outra conta',async()=>{
 const {req,sql}=setup();try{
  coursesFixture(sql);const a=await signed(req),b=await signed(req,'outra@example.invalid');
  const p=coursePath(1)+'/enrollments';
  assert.equal((await set(req,coursePath(3)+'/enrollments',a)).status,404);
  const result=await Promise.all([set(req,p,a),set(req,p,a)]);
  assert.deepEqual(result.map(r=>r.status).sort(),[200,201]);
  const own=await (await browse(req,'/api/v1/me/enrollments',a)).json();
  assert.equal(own.items.length,1);assert.equal(own.items[0].status,'active');
  assert.deepEqual(own.items[0].resume_lesson,{id:testId(21),title:'Primeira',saved:false});
  assert.deepEqual((await (await browse(req,'/api/v1/me/enrollments',b)).json()).items,[]);
  assert.equal(sql.prepare("SELECT count(*) n FROM notification_outbox WHERE event_type='enrollment_confirmed'").get().n,1);
 }finally{sql.close();}
});
test('checkout não cobra, invalida referência antiga e emite QR e PDF apenas para titular',async()=>{
 const {req,sql}=setup();try{
  coursesFixture(sql);const a=await signed(req),b=await signed(req,'outra@example.invalid');
  const enroll=await set(req,coursePath(2)+'/enrollments',a);
  assert.equal(enroll.status,202);
  const {id}=await enroll.json(),base='/api/v1/me/enrollments/'+id,p=base+'/payment';
  assert.equal((await browse(req,coursePath(2)+'/lessons',a)).status,403);
  assert.equal((await browse(req,p,b)).status,404);
  assert.equal((await set(req,p,a,{method:'credit',card:'não deve ser enviado'})).status,422);
  const px=await (await set(req,p,a,{method:'pix'})).json();
  const png=await browse(req,px.qr_url,a);assert.equal(png.status,200);assert.equal(png.headers.get('Content-Type'),'image/png');
  assert.equal((await browse(req,px.qr_url,b)).status,404);
  assert.deepEqual(new Uint8Array(await png.arrayBuffer()).slice(0,8),new Uint8Array([137,80,78,71,13,10,26,10]));
  const next=await (await set(req,p,a,{method:'debit'})).json();
  assert.notEqual(next.reference,px.reference);
  assert.equal((await set(req,p+'/approve',a,{reference:px.reference})).status,409);
  const ok=await Promise.all([set(req,p+'/approve',a,{reference:next.reference}),set(req,p+'/approve',a,{reference:next.reference})]);
  for(const r of ok){assert.equal(r.status,200);assert.equal((await r.json()).enrollment_status,'active');}
  assert.equal((await browse(req,coursePath(2)+'/lessons',a)).status,200);
  const pdf=await browse(req,base+'/receipt',a);
  assert.equal(pdf.headers.get('Content-Type'),'application/pdf');
  assert.equal(new TextDecoder().decode(new Uint8Array(await pdf.arrayBuffer()).slice(0,4)),'%PDF');
  assert.equal((await browse(req,base+'/receipt',b)).status,404);
  assert.equal(sql.prepare("SELECT count(*) n FROM demo_payment WHERE approved_at IS NOT NULL").get().n,1);
  assert.equal(sql.prepare("SELECT count(*) n FROM notification_outbox WHERE event_type='enrollment_confirmed'").get().n,1);
 }finally{sql.close();}
});
test('progresso ignora rascunhos, não duplica conclusão e guarda retomada no curso certo',async()=>{
 const {req,sql}=setup();try{
  coursesFixture(sql);const a=await signed(req);
  await set(req,coursePath(1)+'/enrollments',a);
  const resume='/api/v1/me/resume/'+testId(1);
  assert.equal((await set(req,resume,a,{lesson_id:testId(24)},'PUT')).status,404);
  assert.equal((await set(req,resume,a,{lesson_id:testId(22)},'PUT')).status,200);
  const complete=n=>set(req,'/api/v1/lessons/'+testId(n)+'/completion',a,undefined,'PUT');
  assert.equal((await complete(23)).status,404);
  const duplicates=await Promise.all([complete(21),complete(21)]);
  for(const r of duplicates)assert.equal((await r.json()).progress_percent,50);
  let data=await (await browse(req,'/api/v1/me/enrollments',a)).json();
  assert.equal(data.items[0].resume_lesson.id,testId(22));assert.equal(data.items[0].resume_lesson.saved,true);
  assert.equal((await (await complete(22)).json()).progress_percent,100);
  const l=await (await browse(req,coursePath(1)+'/lessons',a)).json();
  assert.equal(l.items[0].lessons.length,2);assert.equal(l.progress_percent,100);
  const c=await (await browse(req,coursePath(1),a)).json();
  assert.equal(c.enrollment_status,'active');assert.equal(c.completed_lesson_ids.length,2);
  assert.equal(sql.prepare("SELECT count(*) n FROM notification_outbox WHERE event_type='course_completed' ").get().n,1);
 }finally{sql.close();}
});
