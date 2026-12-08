import {stagingDenied} from "./staging-gate.mjs";
import {matchInstructor,handleInstructor} from "./instructor.mjs";
import {matchesAdministration,handleAdministration} from "./administration.mjs";
import {matchStudentResults,handleStudentResults} from "./student-results.mjs";
export {PaymentRenderer} from "./payment-files.mjs";
import {matchLearning,handleLearning,accountCourseDetails} from "./learning.mjs";
export {PasswordVerifier} from "./auth.mjs";
import {handlesAuth,handleAuth,requireStudent} from "./auth.mjs";
import {demoInstructors} from "./catalog-instructors.mjs";
const headers = {"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const problem=(message,status)=>json({type:"about:blank",title:"Erro na solicitação",status,detail:message},status);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const cursorFor=(title,id)=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify([title,id])))).replaceAll("+","-").replaceAll("/","_");
function readCursor(raw){
 if(raw===null)return null;
 if(raw.length>1536||!/^[a-zA-Z0-9_-]+={0,2}$/.test(raw))throw Error("cursor");
 const a=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(raw.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0))));
 if(!Array.isArray(a)||a.length!==2||typeof a[0]!=="string"||!a[0].length||[...a[0]].length>140||a[0].includes("\0")||typeof a[1]!=="string"||!uuid.test(a[1]))throw Error("cursor");
 return a;
}
const all=async(db,s,b=[])=>{const q=db.prepare(s);return (await (b.length?q.bind(...b):q).all()).results};
const first=async(db,s,b=[])=>{const q=db.prepare(s);return await (b.length?q.bind(...b):q).first()};
const courseSQL=`SELECT c.id,c.title,c.description,c.category,c.level,c.price,c.status,c.cover_color,u.name AS instructor, u.email='professor@learnplay.local' AS demo_origin FROM course c JOIN "user" u ON u.id=c.instructor_id`;
const baseCourse=({demo_origin,...c},l)=>{const name=demo_origin?demoInstructors[c.category+"|"+c.title]:null;return {...c,instructor:name??c.instructor,price:Number(c.price),instructor_is_demo:!!name,lesson_count:l.length,duration_minutes:Math.floor(l.reduce((sum,x)=>sum+Number(x.duration_seconds),0)/60)};};
const latinLower=[..."ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ"].reduce((expr,c)=>"replace("+expr+",'"+c+"','"+c.toLowerCase()+"')","lower(c.title)");
const lessonFields='l.id,l.title,l.description,l.duration_seconds,l.position';
async function catalog(db,params){
 let cursor;
 try{cursor=readCursor(params.get("cursor"));}catch{return problem("Página do catálogo inválida.",422);}
 const raw=(params.get("limit")??"").trim();
 const limit=/^[+-]?\d+$/.test(raw)?Math.min(100,Math.max(1,Number(raw))):20;
 const search=(params.get("search")??"").trim().slice(0,100);
 const ext=[];const values=[];
 if(search){ext.push("instr("+latinLower+",?) > 0");values.push(search.toLowerCase());}
 if(cursor){ext.push("(c.title>? OR (c.title=? AND c.id>?))");values.push(cursor[0],cursor[0],cursor[1]);}
 // D1 accepts at most 100 bound parameters: fetch the lookahead without a LIMIT binding
 // and split the related-lessons lookup into batches of at most 50 IDs.
 const rows=await all(db,courseSQL+" WHERE c.status='published'"+(ext.length?" AND "+ext.join(" AND "):"")+" ORDER BY c.title,c.id LIMIT "+(limit+1),values);
 const courses=rows.slice(0,limit),byId=new Map(courses.map(c=>[c.id,[]]));
 const ids=Array.from(byId.keys());
 for(let i=0;i<ids.length;i+=50){
  const batch=ids.slice(i,i+50);
  const ls=await all(db,"SELECT s.course_id,l.title,l.duration_seconds FROM lesson l JOIN section s ON s.id=l.section_id WHERE l.status='published' AND s.course_id IN ("+batch.map(()=>"?").join(",")+") ORDER BY s.position,l.position,l.id",batch);
  for(const x of ls)byId.get(x.course_id)?.push(x);
 }
 const last=courses.at(-1);
 return json({items:courses.map(c=>{const l=byId.get(c.id);return {...baseCourse(c,l),lesson_titles:l.map(x=>x.title)}}),next_cursor:rows.length>limit&&last?cursorFor(last.title,last.id):null});
}
async function detail(db,id,request){
 if(!uuid.test(id))return problem("Curso não encontrado",404);
 const c=await first(db,courseSQL+" WHERE c.status='published' AND c.id=?",[id]);
 if(!c)return problem("Curso não encontrado",404);
 const lessons=await all(db,"SELECT "+lessonFields+" FROM lesson l JOIN section s ON s.id=l.section_id WHERE s.course_id=? AND l.status='published' ORDER BY s.position,l.position,l.id",[id]);
 const a=await first(db,"SELECT id,title,passing_score,max_attempts,revision FROM assessment WHERE course_id=?",[id]);
 if(a){
  const qs=await all(db,"SELECT id,prompt,options FROM assessment_question WHERE assessment_id=? ORDER BY position,id",[a.id]);
  a.questions=qs.map(q=>({...q,options:typeof q.options==="string"?JSON.parse(q.options):q.options}));
 }
 return json({...baseCourse(c,lessons),lessons,assessment:a??null,...await accountCourseDetails(request,db,id)});
}

const fbase="/api/v1/me/favorites";
const authorizedNow=`EXISTS(SELECT 1 FROM server_session s JOIN "user" a ON a.id=s.user_id
  WHERE s.id=? AND s.user_id=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday('now')
    AND a.status='active' AND a.role='student')`;
const countFields=`(SELECT count(*) FROM lesson l JOIN section sec ON sec.id=l.section_id
 WHERE sec.course_id=c.id AND l.status='published') AS n_lessons,
 (SELECT coalesce(sum(l.duration_seconds),0) FROM lesson l JOIN section sec ON sec.id=l.section_id
 WHERE sec.course_id=c.id AND l.status='published') AS seconds`;
function favoriteCourse({n_lessons,seconds,demo_origin,...c}){
 const name=demo_origin?demoInstructors[c.category+"|"+c.title]:null;
 return {...c,instructor:name??c.instructor,price:Number(c.price),instructor_is_demo:!!name,lesson_count:Number(n_lessons),duration_minutes:Math.floor(Number(seconds)/60)};
}
async function cardsForLearning(db,ids){
 const one=typeof ids==="string",keys=one?[ids]:Array.from(new Set(ids));
 const stmt=courseSQL.replace(" FROM course c",", "+countFields+" FROM course c");
 const out=[];
 for(let i=0;i<keys.length;i+=50){
  const slice=keys.slice(i,i+50);
  const got=await all(db,stmt+" WHERE c.id IN ("+slice.map(()=>"?").join(",")+")",slice);
  out.push(...got.map(favoriteCourse));
 }
 return one?(out[0]??null):out;
}
async function favorites(request,env,path){
 const writing=path!==fbase;
 const method=request.method;
 if((!writing&&method!=="GET")||(writing&&!["POST","DELETE"].includes(method)))return problem("Método não permitido.",405);
 const {session,error}=await requireStudent(request,env.DB,writing);
 if(error)return error;
 const db=env.DB;
 const source=courseSQL.replace(" FROM course c",", "+countFields+" FROM course c");
 if(!writing){
  const courses=await all(db,source+" JOIN favorite f ON f.course_id=c.id WHERE f.student_id=? AND c.status='published' ORDER BY f.created_at DESC,f.id",[session.user_id]);
  return json({items:courses.map(favoriteCourse)});
 }
 const courseId=path.slice(fbase.length+1);
 if(!uuid.test(courseId))return method==="DELETE"?new Response(null,{status:204,headers}):problem("Curso não encontrado",404);
 if(method==="DELETE"){
  await db.prepare("DELETE FROM favorite WHERE student_id=? AND course_id=? AND "+authorizedNow)
   .bind(session.user_id,courseId,session.id,session.user_id).run();
  return new Response(null,{status:204,headers});
 }
 const c=await first(db,source+" WHERE c.id=? AND c.status='published'",[courseId]);
 if(!c)return problem("Curso não encontrado",404);
 await db.prepare(`INSERT INTO favorite(id,student_id,course_id,created_at)
   SELECT ?,?,c.id,? FROM course c WHERE c.id=? AND c.status='published' AND `+authorizedNow+
   " ON CONFLICT(student_id,course_id) DO NOTHING")
   .bind(crypto.randomUUID(),session.user_id,new Date().toISOString(),courseId,session.id,session.user_id).run();
 return json({course:favoriteCourse(c)},201);
}

export default {
 async fetch(request,env,context){
  const denial=stagingDenied(request,env);if(denial)return denial;
  const u=new URL(request.url),p=u.pathname;
  if(p==="/api/v1/health/live"&&request.method==="GET")return json({status:"ok"});
  if(p==="/api/v1/health/ready"&&request.method==="GET"){
   try{await first(env.DB,"SELECT 1 FROM course LIMIT 1");return json({status:"ready",database:"ok",scope:env.LEARNPLAY_STAGING_ONLY==="1"?"gated-staging":"worker"});}
   catch{return problem("Banco indisponível.",503);}
  }
  if(handlesAuth(p)){
   try{return await handleAuth(request,env,context);}catch{return problem("Serviço temporariamente indisponível.",503);}
  }
  if(p===fbase||p.startsWith(fbase+"/")){
   try{return await favorites(request,env,p);}catch{return problem("Serviço temporariamente indisponível.",503);}
  }
  const teacher=matchInstructor(p);
  if(teacher){
   try{return await handleInstructor(request,env,teacher);}catch{return problem("Serviço temporariamente indisponível.",503);}
  }
  if(matchesAdministration(p)){
   try{return await handleAdministration(request,env,p);}catch{return problem("Serviço temporariamente indisponível.",503);}
  }
  const sr=matchStudentResults(p);
  if(sr){
   try{return await handleStudentResults(request,env,sr);}catch{return problem("Serviço temporariamente indisponível.",503);}
  }
  const lr=matchLearning(p);
  if(lr){
   try{return await handleLearning(request,env,lr,cardsForLearning);}catch{return problem("Serviço temporariamente indisponível.",503);}
  }
  if(p.startsWith("/api/")||p.startsWith("/certificados/")){
   if(request.method!=="GET")return problem("Esta versão de teste ainda não aceita alterações.",501);
   try{
    if(p==="/api/v1/courses")return await catalog(env.DB,u.searchParams);
    const match=p.match(/^\/api\/v1\/courses\/([^/]+)$/);
    if(match)return await detail(env.DB,match[1],request);
    return problem("Rota ainda não migrada.",501);
   }catch{return problem("Serviço temporariamente indisponível.",503);}
  }
  return env.ASSETS?env.ASSETS.fetch(request):problem("Interface não disponível.",404);
 }
};
