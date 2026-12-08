import {rejectedContent} from "./moderation-client.mjs";
import {requireAccount,readJSON} from "./auth.mjs";
import {knownOffensive} from "./account-fields.mjs";
import {certificatePage,verificationPage} from "./certificate-pages.mjs";

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const publicToken=/^[A-Za-z0-9_-]{32}$/;
const secure={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow"};
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{...secure,...extra}});
const fail=(status,detail,headers)=>json({type:"about:blank",title:"Erro na solicitação",status,detail},status,headers);
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const guard=`EXISTS(SELECT 1 FROM server_session ss JOIN "user" u ON u.id=ss.user_id WHERE ss.id=? AND ss.user_id=?
  AND u.role='student' AND u.status='active' AND ss.revoked_at IS NULL AND julianday(ss.expires_at)>julianday('now'))`;
const enrolled=`SELECT id FROM enrollment WHERE student_id=? AND course_id=? AND status='active'`;
const assessmentAllowed=()=>fail(403,"Avaliação indisponível sem matrícula ativa");
const revisionConflict=()=>fail(409,"A avaliação foi atualizada. Reabra a sala de aula para ver a nova versão.");
const limited=()=>fail(409,"Limite de tentativas atingido");
const needsName=()=>fail(409,"Confirme seu nome completo na página do curso para emitir o certificado");
const routes=[
 ["attempt",/^\/api\/v1\/courses\/([^/]+)\/assessments\/([^/]+)\/attempts$/,["POST"]],
 ["certificate",/^\/api\/v1\/me\/certificates\/([^/]+)$/,["GET","PUT"]],
 ["project",/^\/api\/v1\/me\/projects\/([^/]+)$/,["PUT"]],
 ["share",/^\/api\/v1\/me\/certificates\/([^/]+)\/share$/,["PUT","DELETE"]],
 ["verify",/^\/certificados\/verificar\/([^/]+)$/,["GET"]]
];
export function matchStudentResults(path){
 for(const [kind,re,methods] of routes){const m=path.match(re);if(m)return {kind,id:m[1],assessment:m[2],methods};}
 return null;
}
export function gradeAssessment(questions,answers){
 if(!answers||typeof answers!=="object"||Array.isArray(answers)||Object.keys(answers).length!==questions.length)return null;
 if(!questions.every(q=>Object.hasOwn(answers,q.id)&&Number.isInteger(answers[q.id])&&answers[q.id]>=0&&answers[q.id]<q.options_count))return null;
 const incorrect=questions.filter(q=>q.correct_option!==answers[q.id]).map(q=>q.id);
 const exact=questions.length?100*(questions.length-incorrect.length)/questions.length:0,lo=Math.floor(exact);
 return {score:exact-lo===0.5?lo+(lo%2):Math.round(exact),incorrect};
}
async function assessment(request,db,session,id,aid){
 const user=session.user_id;
 if(!uuid.test(id)||!uuid.test(aid))return assessmentAllowed();
 const [initial,questions]=await db.batch([
  stmt(db,`SELECT a.revision,a.max_attempts,a.passing_score FROM assessment a JOIN enrollment e
   ON e.course_id=a.course_id AND e.student_id=? AND e.status='active' WHERE a.id=? AND a.course_id=?`,[user,aid,id]),
  stmt(db,`SELECT id,correct_option,json_array_length(options) AS options_count FROM assessment_question
   WHERE assessment_id=? AND EXISTS(${enrolled}) ORDER BY position,id`,[aid,user,id])
 ]);
 const settings=initial.results[0];if(!settings)return assessmentAllowed();
 const body=await readJSON(request);if(body.error)return body.error;
 if(Object.hasOwn(body.value,"revision")&&body.value.revision!==settings.revision)return revisionConflict();
 const result=gradeAssessment(questions.results,body.value.answers);if(!result)return fail(422,"Responda todas as questões");
 const attemptId=crypto.randomUUID();
 // A single write computes the next number and checks the limit on the same
 // D1 primary. Teacher edits must change the revision in the same transaction.
 const [insert,meta]=await db.batch([
  stmt(db,`WITH prior AS (
    SELECT coalesce(max(attempt_number),0) AS last,count(*) AS total FROM assessment_attempt
    WHERE assessment_id=?1 AND student_id=?2 AND revision=?3)
   INSERT INTO assessment_attempt(id,assessment_id,student_id,attempt_number,score,submitted_at,revision)
   SELECT ?4,a.id,?2,prior.last+1,?5,?6,a.revision FROM assessment a,prior
   WHERE a.id=?1 AND a.course_id=?7 AND a.revision=?3 AND prior.total<a.max_attempts
    AND EXISTS(SELECT 1 FROM enrollment WHERE student_id=?2 AND course_id=?7 AND status='active')
    AND EXISTS(SELECT 1 FROM server_session ss JOIN "user" u ON u.id=ss.user_id WHERE ss.id=?8 AND ss.user_id=?2
     AND u.role='student' AND u.status='active' AND ss.revoked_at IS NULL AND julianday(ss.expires_at)>julianday('now'))
   RETURNING attempt_number`,[aid,user,settings.revision,attemptId,result.score,new Date().toISOString(),id,session.id]),
  stmt(db,`SELECT a.revision,a.max_attempts,a.passing_score, (SELECT max(score) FROM assessment_attempt t
    WHERE t.assessment_id=a.id AND t.student_id=? AND t.revision=a.revision) AS best_score,
    (SELECT count(*) FROM assessment_attempt t WHERE t.assessment_id=a.id AND t.student_id=? AND t.revision=a.revision) AS used
   FROM assessment a WHERE a.id=? AND a.course_id=? AND EXISTS(${enrolled}) AND ${guard}`,[user,user,aid,id,user,id,session.id,user])
 ]);
 const policy=meta.results[0];if(!policy)return assessmentAllowed();
 if(policy.revision!==settings.revision)return revisionConflict();
 const saved=insert.results[0];if(!saved)return limited();
 return json({attempt_number:saved.attempt_number,score:result.score,passed:result.score>=policy.passing_score,
  best_score:policy.best_score,attempts_remaining:policy.max_attempts-policy.used,incorrect_question_ids:result.incorrect});
}

function randomToken(){
 return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll("+","-").replaceAll("/","_");
}
export const verificationUrl=token=>publicToken.test(token??"")?"/certificados/verificar/"+token:null;
export function cleanHolder(raw){
 if(typeof raw!=="string"||[...raw.trim()].length>100||/[\p{Cc}\p{Cs}]/u.test(raw))return null;
 const name=raw.normalize("NFC").trim().replace(/\s+/gu," ");
 if([...name].length>100||name.split(" ").length<2||!name.split(" ").every(part=>/\p{L}/u.test(part))||/[^\p{L}\p{M} ’'.-]/u.test(name)||knownOffensive(name))return null;
 return name;
}
const certificateSelect=`SELECT e.student_id,e.course_id,coalesce(i.holder_name,s.holder_name) AS holder_name,
 coalesce(i.course_title,s.course_title) AS course_title,coalesce(i.issued_at,s.issued_at) AS issued_at,
 coalesce(i.duration_minutes,0) AS duration_minutes,s.token
 FROM enrollment e JOIN "user" u ON u.id=e.student_id
 LEFT JOIN issued_certificate i ON i.enrollment_id=e.id LEFT JOIN shared_certificate s ON s.enrollment_id=e.id
 WHERE e.status='active' AND u.status='active' AND u.role='student'`;
async function present(row){
 const ns=Uint8Array.from([0x6b,0xa7,0xb8,0x11,0x9d,0xad,0x11,0xd1,0x80,0xb4,0x00,0xc0,0x4f,0xd4,0x30,0xc8]);
 const label=new TextEncoder().encode("learnplay:certificate:"+row.student_id+":"+row.course_id);
 const input=new Uint8Array(ns.length+label.length);input.set(ns);input.set(label,ns.length);
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-1",input)); // legacy UUIDv5 identifier, not authentication
 bytes[6]=(bytes[6]&15)|80;
 const code="LP-"+Array.from(bytes.slice(0,8),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
 const date=String(row.issued_at).slice(0,10).split("-").reverse().join("/");
 const minutes=Number(row.duration_minutes),hours=Math.floor(minutes/60),rem=minutes%60;
 const duration=[hours?hours+" h":"",rem?rem+" min":""].filter(Boolean).join(" ");
 return {...row,code,date,duration,link:verificationUrl(row.token)};
}
function html(body,status,nonce=null,filename=null){
 return new Response(body,{status,headers:{...secure,"Content-Type":"text/html; charset=utf-8",
  "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src "+(nonce?"'nonce-"+nonce+"'":"'none'"),
  ...(filename?{"Content-Disposition":'inline; filename="'+filename+'"'}:{})}});
}
async function ownCertificate(request,env,session,{kind,id}){
 const db=env.DB;
 const user=session.user_id;
 if(!uuid.test(id))return fail(404,"Curso ou matrícula ativa não encontrada");
 const e=await stmt(db,enrolled,[user,id]).first();
 if(!e)return fail(404,"Curso ou matrícula ativa não encontrada");
 if(kind==="certificate"&&request.method==="GET"){
  const row=await stmt(db,certificateSelect+" AND e.id=? AND e.student_id=?",[e.id,user]).first();
  if(!row?.holder_name)return needsName();
  const data=await present(row),nonce=randomToken();
  return html(certificatePage(data,nonce),200,nonce,"certificado-learnplay-"+data.code+".html");
 }
 if(kind==="certificate"){
  const body=await readJSON(request);if(body.error)return body.error;
  const name=cleanHolder(body.value.holder_name);if(!name)return fail(422,"Informe seu nome e sobrenome como devem aparecer no certificado.");
  if(await rejectedContent(env,{text:name,credential:false}))return fail(422,"Informe um nome completo sem termos ofensivos.");
  const lessons=`FROM lesson l JOIN section ls ON ls.id=l.section_id WHERE ls.course_id=e.course_id AND l.status='published'`;
  const [insert]=await db.batch([
   stmt(db,`INSERT INTO issued_certificate(enrollment_id,holder_name,course_title,duration_minutes,issued_at)
    SELECT e.id,?,coalesce(s.course_title,c.title),
      CASE WHEN s.enrollment_id IS NOT NULL THEN 0 ELSE CAST((SELECT coalesce(sum(l.duration_seconds),0) ${lessons})/60 AS INTEGER) END,
      coalesce(s.issued_at,?) FROM enrollment e JOIN course c ON c.id=e.course_id
    LEFT JOIN shared_certificate s ON s.enrollment_id=e.id
    WHERE e.id=? AND e.student_id=? AND e.status='active' AND ${guard}
     AND (s.enrollment_id IS NOT NULL OR EXISTS(SELECT 1 FROM issued_certificate i WHERE i.enrollment_id=e.id)
      OR (EXISTS(SELECT 1 ${lessons}) AND NOT EXISTS(SELECT 1 ${lessons}
       AND NOT EXISTS(SELECT 1 FROM lesson_completion d WHERE d.lesson_id=l.id AND d.student_id=e.student_id))))
    ON CONFLICT(enrollment_id) DO UPDATE SET holder_name=excluded.holder_name RETURNING holder_name`,
   [name,new Date().toISOString(),e.id,user,session.id,user]),
   stmt(db,`UPDATE shared_certificate SET holder_name=? WHERE enrollment_id=? AND ${guard}
    AND EXISTS(SELECT 1 FROM enrollment WHERE id=? AND student_id=? AND status='active')
    AND EXISTS(SELECT 1 FROM issued_certificate i WHERE i.enrollment_id=shared_certificate.enrollment_id AND i.holder_name=?)`,
   [name,e.id,session.id,user,e.id,user,name])
  ]);
  return insert.results.length?json({holder_name:name}):fail(409,"Conclua todas as aulas antes de emitir o certificado");
 }
 if(request.method==="DELETE"){
  await db.batch([
   stmt(db,`INSERT INTO issued_certificate(enrollment_id,holder_name,course_title,duration_minutes,issued_at)
    SELECT s.enrollment_id,s.holder_name,s.course_title,0,s.issued_at FROM shared_certificate s
    JOIN enrollment e ON e.id=s.enrollment_id WHERE e.id=? AND e.student_id=? AND e.status='active' AND ${guard}
    ON CONFLICT(enrollment_id) DO NOTHING`,[e.id,user,session.id,user]),
   stmt(db,`DELETE FROM shared_certificate WHERE enrollment_id=? AND ${guard}
     AND EXISTS(SELECT 1 FROM enrollment e WHERE e.id=shared_certificate.enrollment_id AND e.student_id=? AND e.status='active')`,[e.id,session.id,user,user])
  ]);
  return new Response(null,{status:204,headers:secure});
 }
 const [,link]=await db.batch([
  stmt(db,`INSERT INTO shared_certificate(enrollment_id,token,holder_name,course_title,issued_at)
   SELECT i.enrollment_id,?,i.holder_name,i.course_title,i.issued_at FROM issued_certificate i
   JOIN enrollment e ON e.id=i.enrollment_id WHERE e.id=? AND e.student_id=? AND e.status='active' AND ${guard}
   ON CONFLICT(enrollment_id) DO NOTHING`,[randomToken(),e.id,user,session.id,user]),
  stmt(db,certificateSelect+" AND e.id=? AND e.student_id=? AND "+guard,[e.id,user,session.id,user])
 ]);
 const path=verificationUrl(link.results[0]?.token);
 return path?json({verification_url:path}):fail(409,"Emita o certificado antes de gerar o link de verificação");
}
export function cleanProjectURL(raw){
 if(typeof raw!=="string"||[...raw].length>2048)return null;
 const text=raw.trim();
 if(!/^https:\/\/[^/]/i.test(text)||/[\p{White_Space}\p{Cc}\\]/u.test(text))return null;
 try{
  const url=new URL(text);
  return url.protocol==="https:"&&url.hostname&&!url.username&&!url.password&&
   !text.slice(8).split(/[/?#]/,1)[0].includes("@")?text:null;
 }catch{return null;}
}
async function saveProject(request,db,session,id){
 const user=session.user_id;
 if(!uuid.test(id)||!await stmt(db,`SELECT e.id FROM enrollment e JOIN course c ON c.id=e.course_id
   WHERE e.student_id=? AND e.course_id=? AND e.status='active' AND c.status='published'`,[user,id]).first())
  return fail(403,"Matrícula ativa necessária");
 const body=await readJSON(request);if(body.error)return body.error;
 const url=cleanProjectURL(body.value.url);if(!url)return fail(422,"Informe um link HTTPS válido");
 const row=await stmt(db,`INSERT INTO project_achievement(student_id,course_id,url)
  SELECT e.student_id,e.course_id,? FROM enrollment e JOIN course c ON c.id=e.course_id
   WHERE e.student_id=? AND e.course_id=? AND e.status='active' AND c.status='published' AND ${guard}
    AND EXISTS(SELECT 1 FROM lesson l JOIN section s ON s.id=l.section_id WHERE s.course_id=e.course_id AND l.status='published')
    AND NOT EXISTS(SELECT 1 FROM lesson l JOIN section s ON s.id=l.section_id
      WHERE s.course_id=e.course_id AND l.status='published'
       AND NOT EXISTS(SELECT 1 FROM lesson_completion d WHERE d.student_id=e.student_id AND d.lesson_id=l.id))
  ON CONFLICT(student_id,course_id) DO UPDATE SET url=excluded.url RETURNING url`,[url,user,id,session.id,user]).first();
 return row?json({project_url:row.url}):fail(409,"Conclua todas as aulas antes de registrar a entrega");
}
export async function handleStudentResults(request,env,route){
 const {kind,id,methods}=route,db=env.DB;
 if(!methods.includes(request.method))return fail(405,"Método não permitido.",{Allow:methods.join(", ")});
 if(kind==="verify"){
  const row=publicToken.test(id)?await stmt(db,certificateSelect+" AND s.token=?",[id]).first():null;
  return html(verificationPage(row?await present(row):null),row?200:404);
 }
 const {session,error}=await requireAccount(request,db,request.method!=="GET","student");
 if(error)return error;
 if(kind==="attempt")return assessment(request,db,session,id,route.assessment);
 if(kind==="project")return saveProject(request,db,session,id);
 return ownCertificate(request,env,session,route);
}
