import {readJSON,requireAccount} from "./auth.mjs";
import {demoInstructors} from "./catalog-instructors.mjs";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const headers={"Cache-Control":"no-store","Vary":"Cookie","X-Content-Type-Options":"nosniff"};
const json=(x,status=200,extra={})=>Response.json(x,{status,headers:{...headers,...extra}});
const fail=(status,detail,extra)=>json({type:"about:blank",title:"Erro na solicitação",status,detail},status,extra);
const stmt=(db,s,a)=>db.prepare(s).bind(...a);
const guard=(courseOwner=null)=>`EXISTS(SELECT 1 FROM server_session ss JOIN "user" actor ON actor.id=ss.user_id
 WHERE ss.id=? AND ss.user_id=? AND ss.revoked_at IS NULL AND julianday(ss.expires_at)>julianday('now')
 AND actor.status='active' AND (actor.role='admin' OR (actor.role='instructor'${courseOwner?" AND "+courseOwner+"=actor.id":""})))`;
const forbidden=()=>fail(403,"Perfil sem permissão para esta operação");
const courseMissing=()=>fail(404,"Curso não encontrado");
const lessonMissing=()=>fail(404,"Aula não encontrada");
const anyStatus=["draft","published","archived"];
const lessonCols="l.id,l.title,l.description,l.duration_seconds,l.position";
const assessmentCols="a.id,a.title,a.passing_score,a.max_attempts,a.revision";
const has=(o,k)=>Object.hasOwn(o,k);
class Invalid extends Error{}
function text(v,label,min,max){
 if(typeof v!=="string"||v.includes("\0")||/\p{Cs}/u.test(v)||[...v.trim()].length<min||[...v.trim()].length>max)
  throw new Invalid(label+": informe de "+min+" a "+max+" caracteres");
 return v.trim();
}
function integer(v,label,min,max){
 const n=typeof v==="string"&&/^\d{1,10}$/.test(v.trim())?Number(v.trim()):v;
 if(!Number.isInteger(n)||n<min||n>max)throw new Invalid(label+": informe um valor de "+min+" a "+max);
 return n;
}
function price(v){
 const raw=typeof v==="number"?String(v):typeof v==="string"?v.trim():"";
 if(raw.length<=40&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d{1,3})?$/i.test(raw)){
  const wanted=Number(raw),rounded=Math.round((wanted+Number.EPSILON)*100)/100;
  if(wanted>=0&&rounded<=99999999.99)return rounded;
 }
 throw new Invalid("Informe um preço válido em reais");
}
function state(v,allowed=anyStatus){
 if(!allowed.includes(v))throw new Invalid("Estado inválido");
 return v;
}
const routes=[
 ["courses",/^\/api\/v1\/instructor\/courses$/,["GET","POST"]],
 ["course",/^\/api\/v1\/instructor\/courses\/([^/]+)$/,["PATCH"]],
 ["editor",/^\/api\/v1\/instructor\/courses\/([^/]+)\/editor$/,["GET"]],
 ["assessment",/^\/api\/v1\/instructor\/courses\/([^/]+)\/assessment$/,["PUT"]],
 ["lesson",/^\/api\/v1\/instructor\/courses\/([^/]+)\/lessons(?:\/([^/]+))?$/,null]
];
export function matchInstructor(path){
 for(const [kind,re,methods] of routes){const m=path.match(re);if(m)return {kind,id:m[1],lesson:m[2],methods:methods??[m[2]?"PATCH":"POST"]};}
 return null;
}
const readOwned=(db,id,who)=>stmt(db,`SELECT c.id FROM course c WHERE c.id=? AND ${guard("c.instructor_id")}`,[id,...who]).first();
const courseFields="c.id,c.title,c.description,c.category,c.level,c.price,c.status,c.cover_color,u.name AS instructor,u.email='professor@learnplay.local' AS is_demo";
const detailsOf=async(db,who,id=null,editor=false)=>{
 const filter=id?"c.id=? AND ":"",args=id?[id,...who]:who,access=filter+guard("c.instructor_id");
 const [courseRes,lessonRes,assessmentRes,questionRes]=await db.batch([
  stmt(db,`SELECT ${courseFields} FROM course c JOIN "user" u ON u.id=c.instructor_id WHERE ${access} ORDER BY c.title,c.id`,args),
  stmt(db,`SELECT c.id AS course_id,${lessonCols}${editor?",l.status":""} FROM course c JOIN section s ON s.course_id=c.id
   JOIN lesson l ON l.section_id=s.id WHERE ${access}${editor?"":" AND l.status='published'"} ORDER BY s.position,l.position,l.id`,args),
  stmt(db,`SELECT c.id AS course_id,${assessmentCols} FROM course c JOIN assessment a ON a.course_id=c.id WHERE ${access}`,args),
  stmt(db,`SELECT a.id AS assessment_id,q.id,q.prompt,q.options${editor?",q.correct_option":""}
   FROM course c JOIN assessment a ON a.course_id=c.id JOIN assessment_question q ON q.assessment_id=a.id
   WHERE ${access} ORDER BY q.position,q.id`,args)
 ]);
 const ls=new Map(),as=new Map();
 for(const {course_id,...lesson} of lessonRes.results){
  if(!ls.has(course_id))ls.set(course_id,[]);
  ls.get(course_id).push(lesson);
 }
 const qs=new Map();
 for(const {assessment_id,options,...q} of questionRes.results){
  if(!qs.has(assessment_id))qs.set(assessment_id,[]);
  qs.get(assessment_id).push({...q,options:JSON.parse(options)});
 }
 for(const {course_id,...a} of assessmentRes.results)as.set(course_id,{...a,questions:qs.get(a.id)??[]});
 const items=courseRes.results.map(({is_demo,...c})=>{
  const lessons=ls.get(c.id)??[],name=is_demo?demoInstructors[c.category+"|"+c.title]:null;
  return {...c,instructor:name??c.instructor,instructor_is_demo:!!name,price:Number(c.price),lessons,
   lesson_count:lessons.length,duration_minutes:Math.floor(lessons.reduce((sum,l)=>sum+l.duration_seconds,0)/60),assessment:as.get(c.id)??null};
 });
 return id?(items[0]??null):items;
};
function courseChange(v,create=false){
 const result={};
 for(const [key,label,min,max,fallback] of [
  ["title","Título",4,140,null],["description","Descrição",1,20000,null],["category","Categoria",1,60,"Geral"],["level","Nível",1,30,"Iniciante"]
 ]){
  if(create||has(v,key))result[key]=text(has(v,key)?v[key]:fallback,label,min,max);
 }
 if(create||has(v,"price"))result.price=price(has(v,"price")?v.price:0);
 if(!create&&has(v,"status"))result.status=state(v.status);
 return result;
}
const dataFor=(v,keys)=>keys.map(key=>v[key]??null);
async function courses(db,v,who){
 const c=courseChange(v,true),id=crypto.randomUUID(),sec=crypto.randomUUID(),lesson=crypto.randomUUID();
 const [out]=await db.batch([
  stmt(db,`INSERT INTO course(id,instructor_id,title,description,category,level,price,status,cover_color)
   SELECT ?,?,?,?,?,?,?,'draft','violet' WHERE ${guard()} RETURNING id`,[id,who[1],...dataFor(c,["title","description","category","level","price"]),...who]),
  stmt(db,`INSERT INTO section(id,course_id,title,position) SELECT ?,c.id,'Comece por aqui',1
   FROM course c WHERE c.id=? AND ${guard("c.instructor_id")}`,[sec,id,...who]),
  stmt(db,`INSERT INTO lesson(id,section_id,title,description,duration_seconds,position,status)
   SELECT ?,s.id,'Boas-vindas','Apresente o objetivo do curso.',300,1,'draft' FROM section s JOIN course c ON c.id=s.course_id
   WHERE s.id=? AND c.id=? AND ${guard("c.instructor_id")}`,[lesson,sec,id,...who])
 ]);
 return out.results.length?json({course:await detailsOf(db,who,id)},201):forbidden();
}
async function changeCourse(db,v,id,who){
 const c=courseChange(v);
 const row=await stmt(db,`UPDATE course SET title=coalesce(?,title),description=coalesce(?,description),category=coalesce(?,category),
   level=coalesce(?,level),price=coalesce(?,price),status=coalesce(?,status)
   WHERE id=? AND ${guard("course.instructor_id")} AND (coalesce(?,'')<>'published'
    OR EXISTS(SELECT 1 FROM section s JOIN lesson l ON l.section_id=s.id WHERE s.course_id=course.id AND l.status='published'))
   RETURNING id`,[...dataFor(c,["title","description","category","level","price","status"]),id,...who,c.status??null]).first();
 if(!row)return await readOwned(db,id,who)?fail(422,"Publique ao menos uma aula antes de publicar o curso"):courseMissing();
 return json({course:await detailsOf(db,who,id)});
}
function lessonChange(v,create){
 const out={};
 if(create||has(v,"title"))out.title=text(v.title,"Título da aula",3,140);
 if(create||has(v,"description"))out.description=text(has(v,"description")?v.description:"","Descrição da aula",0,20000);
 if(create||has(v,"duration_seconds"))out.duration_seconds=integer(has(v,"duration_seconds")?v.duration_seconds:600,"Duração em segundos",60,14400);
 if(create||has(v,"status"))out.status=state(has(v,"status")?v.status:"draft",create?["draft","published"]:anyStatus);
 return out;
}
async function saveLesson(db,v,id,lid,who){
 const l=lessonChange(v,!lid);
 let row;
 if(lid){
  row=await stmt(db,`UPDATE lesson SET title=coalesce(?,title),description=coalesce(?,description),duration_seconds=coalesce(?,duration_seconds),status=coalesce(?,status)
   WHERE id=? AND EXISTS(SELECT 1 FROM section s JOIN course c ON c.id=s.course_id
    WHERE s.id=lesson.section_id AND c.id=? AND ${guard("c.instructor_id")})
   RETURNING id,title,description,duration_seconds,position,status`,[...dataFor(l,["title","description","duration_seconds","status"]),lid,id,...who]).first();
 }else{
  const [,created]=await db.batch([
   stmt(db,`INSERT INTO section(id,course_id,title,position) SELECT ?,c.id,'Conteúdo do curso',1 FROM course c WHERE c.id=?
    AND ${guard("c.instructor_id")} AND NOT EXISTS(SELECT 1 FROM section s WHERE s.course_id=c.id)`,[crypto.randomUUID(),id,...who]),
   stmt(db,`INSERT INTO lesson(id,section_id,title,description,duration_seconds,position,status)
    SELECT ?,s.id,?,?,?,(SELECT coalesce(max(position),0)+1 FROM lesson prior WHERE prior.section_id=s.id),?
    FROM course c JOIN section s ON s.course_id=c.id WHERE c.id=? AND ${guard("c.instructor_id")}
     ORDER BY s.position,s.id LIMIT 1 RETURNING id,title,description,duration_seconds,position,status`,
   [crypto.randomUUID(),...dataFor(l,["title","description","duration_seconds","status"]),id,...who])
  ]);
  row=created.results[0];
 }
 if(!row)return lid?lessonMissing():courseMissing();
 const {status,...lesson}=row;return json({lesson,status},lid?200:201);
}
function parseQuestions(v){
 if(!Array.isArray(v)||v.length<1||v.length>30)throw new Invalid("Informe de 1 a 30 questões");
 return v.map(q=>{
  if(!Array.isArray(q?.options)||q.options.length<2||q.options.length>10)throw new Invalid("Informe de 2 a 10 alternativas por questão");
  return {prompt:text(q.prompt,"Enunciado",1,400),options:q.options.map(x=>text(x,"Alternativa",1,400)),
   correct_option:integer(q.correct_option,"Alternativa correta",0,q.options.length-1)};
 });
}
async function saveAssessment(db,v,id,who){
 const questions=parseQuestions(v.questions),pass=integer(has(v,"passing_score")?v.passing_score:70,"Nota mínima",0,100),
  attempts=integer(has(v,"max_attempts")?v.max_attempts:3,"Tentativas",1,10);
 const [old,oldQuestions]=await db.batch([
  stmt(db,`SELECT ${assessmentCols},a.editor_write_id FROM course c LEFT JOIN assessment a ON a.course_id=c.id
    WHERE c.id=? AND ${guard("c.instructor_id")}`,[id,...who]),
  stmt(db,`SELECT q.prompt,q.options,q.correct_option FROM course c JOIN assessment a ON a.course_id=c.id
    JOIN assessment_question q ON q.assessment_id=a.id WHERE c.id=? AND ${guard("c.instructor_id")} ORDER BY q.position,q.id`,[id,...who])
 ]);
 const current=old.results[0];if(!current)return courseMissing();
 const title=text(has(v,"title")?v.title:(current.title??"Avaliação"),"Título",1,140);
 const priorQuestions=oldQuestions.results.map(q=>({...q,options:JSON.parse(q.options)}));
 const changed=JSON.stringify(questions)!==JSON.stringify(priorQuestions);
 const bump=changed||pass!==current.passing_score||attempts!==current.max_attempts;
 const attemptWrite=crypto.randomUUID(),aid=current.id??crypto.randomUUID();
 const work=[];
 if(current.id){
  work.push(stmt(db,`UPDATE assessment SET title=?,passing_score=?,max_attempts=?,revision=revision+?,editor_write_id=?
   WHERE id=? AND editor_write_id IS ? AND EXISTS(SELECT 1 FROM course c WHERE c.id=assessment.course_id AND c.id=?
    AND ${guard("c.instructor_id")}) RETURNING id,title,passing_score,max_attempts,revision`,
   [title,pass,attempts,bump?1:0,attemptWrite,aid,current.editor_write_id,id,...who]));
 }else{
  work.push(stmt(db,`INSERT INTO assessment(id,course_id,title,passing_score,max_attempts,revision,editor_write_id)
   SELECT ?,c.id,?,?,?,1,? FROM course c WHERE c.id=? AND ${guard("c.instructor_id")}
   ON CONFLICT(course_id) DO NOTHING RETURNING id,title,passing_score,max_attempts,revision`,[aid,title,pass,attempts,attemptWrite,id,...who]));
 }
 if(changed){
  work.push(stmt(db,`DELETE FROM assessment_question WHERE assessment_id=? AND EXISTS(SELECT 1 FROM assessment a
    WHERE a.id=assessment_question.assessment_id AND a.editor_write_id=?)`,[aid,attemptWrite]));
  for(const [idx,q] of questions.entries())work.push(stmt(db,`INSERT INTO assessment_question(id,assessment_id,prompt,options,correct_option,position)
    SELECT ?,a.id,?,?,?,? FROM assessment a WHERE a.id=? AND a.editor_write_id=?`,[crypto.randomUUID(),q.prompt,JSON.stringify(q.options),q.correct_option,idx+1,aid,attemptWrite]));
 }
 work.push(stmt(db,`SELECT q.id,q.prompt,q.options FROM assessment a JOIN assessment_question q ON q.assessment_id=a.id
   WHERE a.id=? AND a.editor_write_id=? ORDER BY q.position,q.id`,[aid,attemptWrite]));
 const results=await db.batch(work),saved=results[0].results[0];
 if(!saved)return await readOwned(db,id,who)?fail(409,"A avaliação mudou em outra sessão. Reabra o editor e tente novamente."):courseMissing();
 return json({assessment:{...saved,questions:results.at(-1).results.map(q=>({...q,options:JSON.parse(q.options)}))}});
}
export async function handleInstructor(request,env,route){
 const {kind,id,lesson,methods}=route,db=env.DB,m=request.method;
 if(!methods.includes(m))return fail(405,"Método não permitido.",{Allow:methods.join(", ")});
 const {session,error}=await requireAccount(request,db,m!=="GET");
 if(error)return error;
 if(!["instructor","admin"].includes(session.role))return forbidden();
 const who=[session.id,session.user_id];
 if(id!==undefined&&(!uuid.test(id)||!await readOwned(db,id,who)))return kind==="lesson"&&lesson?lessonMissing():courseMissing();
 if(lesson!==undefined&&!uuid.test(lesson))return lessonMissing();
 if(m==="GET"){
  const data=await detailsOf(db,who,id,kind==="editor");
  return kind==="editor"?(data?json({lessons:data.lessons,assessment:data.assessment}):courseMissing()):json({items:data});
 }
 const body=await readJSON(request);if(body.error)return body.error;
 try{
  if(kind==="courses")return await courses(db,body.value,who);
  if(kind==="course")return await changeCourse(db,body.value,id,who);
  if(kind==="lesson")return await saveLesson(db,body.value,id,lesson,who);
  if(kind==="assessment")return await saveAssessment(db,body.value,id,who);
 }catch(e){if(e instanceof Invalid)return fail(422,e.message);throw e;}
}
