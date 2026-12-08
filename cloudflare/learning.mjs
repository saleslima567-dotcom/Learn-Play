import {verificationUrl} from "./student-results.mjs";
import {requireAccount,readJSON,getSession} from "./auth.mjs";
import {methods,renderPayment} from "./payment-files.mjs";

const h={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Cookie"};
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...h,...extra}});
const fail=(status,detail,headers={})=>json({type:"about:blank",title:"Erro na solicitação",status,detail},status,headers);
const q=(db,s,args)=>db.prepare(s).bind(...args);
const now=()=>new Date().toISOString();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const activeIssue=()=>fail(403,"Matrícula ativa necessária");
const noEnrollment=()=>fail(404,"Matrícula não encontrada");
const noCourse=()=>fail(404,"Curso não encontrado");
const paymentChanged=()=>fail(409,"Os dados do pagamento mudaram. Escolha a forma de pagamento novamente.");
const sessionGuard=`EXISTS(SELECT 1 FROM server_session ss JOIN "user" uu ON uu.id=ss.user_id WHERE ss.id=? AND ss.user_id=?
  AND ss.revoked_at IS NULL AND julianday(ss.expires_at)>julianday('now') AND uu.status='active' AND uu.role='student')`;
const routePatterns=[
 ["enroll",/^\/api\/v1\/courses\/([^/]+)\/enrollments$/,"POST"],
 ["enrollments",/^\/api\/v1\/me\/enrollments$/,"GET"],
 ["approve",/^\/api\/v1\/me\/enrollments\/([^/]+)\/payment\/approve$/,"POST"],
 ["payment",/^\/api\/v1\/me\/enrollments\/([^/]+)\/payment$/,"GET, POST"],
 ["qr",/^\/api\/v1\/me\/enrollments\/([^/]+)\/pix\/([^/]+)\.png$/,"GET"],
 ["receipt",/^\/api\/v1\/me\/enrollments\/([^/]+)\/receipt$/,"GET"],
 ["resume",/^\/api\/v1\/me\/resume\/([^/]+)$/,"GET, PUT"],
 ["lessons",/^\/api\/v1\/courses\/([^/]+)\/lessons$/,"GET"],
 ["complete",/^\/api\/v1\/lessons\/([^/]+)\/completion$/,"PUT"],
 ["progress",/^\/api\/v1\/me\/progress\/([^/]+)$/,"GET"]
];
export function matchLearning(path){
 for(const [kind,re,methods] of routePatterns){const m=path.match(re);if(m)return {kind,id:m[1],reference:m[2],methods};}
 return null;
}
const rows=async(db,s,a)=> (await q(db,s,a).all()).results;
const enrollSql='SELECT e.id,e.student_id,e.course_id,e.status,e.created_at,e.activated_at FROM enrollment e';
const owned=async(db,id,user)=>uuid.test(id)?q(db,`SELECT e.*,c.price,c.title,c.status AS course_status,p.amount,p.course_title AS demo_title,p.reference,p.method,p.approved_at
 FROM enrollment e JOIN course c ON c.id=e.course_id LEFT JOIN demo_payment p ON p.enrollment_id=e.id
 WHERE e.id=? AND e.student_id=?`,[id,user]).first():null;
const enrolled=(db,user,course)=>q(db,"SELECT id FROM enrollment WHERE student_id=? AND course_id=? AND status='active'",[user,course]).first();
function progressValue(done,total){
 if(total===0)return 0;
 if(done===total)return 100;
 const v=done*100/total,lo=Math.floor(v);
 return Math.min(99,v-lo===0.5?lo+(lo%2):Math.round(v));
}
async function progress(db,user,id){
 const r=await q(db,`SELECT count(*) AS total,count(d.id) AS done FROM section s JOIN lesson l ON l.section_id=s.id
 LEFT JOIN lesson_completion d ON d.student_id=? AND d.lesson_id=l.id
 WHERE s.course_id=? AND l.status='published'`,[user,id]).first();
 return progressValue(Number(r.done),Number(r.total));
}
const receiptUrl=id=>"/api/v1/me/enrollments/"+id+"/receipt";
function paymentState(p){
 const approved=!!p.approved_at&&p.status==="active";
 const pending=p.status!=="active"&&p.course_status==="published"&&Number(p.price)>0;
 const current=approved||(pending&&p.reference&&Number(p.amount)===Number(p.price));
 return {enrollment_status:p.status,available:pending,course_title:current?p.demo_title:p.title,
  amount:Number(current?p.amount:p.price),method:current?p.method:null,reference:current?p.reference:null,
  qr_url:current&&p.method==="pix"&&!approved?"/api/v1/me/enrollments/"+p.id+"/pix/"+p.reference+".png":null,
  receipt_url:approved?receiptUrl(p.id):null};
}
async function handlePayment(req,db,session,route,renderer){
 const {id,kind,reference}=route,user=session.user_id;
 let p=await owned(db,id,user);if(!p)return noEnrollment();
 if(kind==="qr"){
  const current=paymentState(p);
  if(!current.available||!current.qr_url||p.reference!==reference||!uuid.test(reference))return fail(404,"QR Code indisponível");
  const bytes=await renderPayment(renderer,"qr",{reference});
  return new Response(bytes,{headers:{...h,"Content-Type":"image/png"}});
 }
 if(kind==="receipt"){
  if(!p.approved_at||p.status!=="active"||!uuid.test(p.reference))return fail(404,"Comprovante não disponível");
  return new Response(await renderPayment(renderer,"receipt",{reference:p.reference,demo_title:p.demo_title,buyer:session.name,method:p.method,amount:Number(p.amount),approved_at:p.approved_at}),{headers:{...h,"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="learnplay-comprovante-teste-'+p.reference+'.pdf"'}});
 }
 if(req.method==="GET"||p.status==="active")return json(paymentState(p));
 if(kind==="payment"&&(p.course_status!=="published"||Number(p.price)<=0))return fail(409,"Este curso está indisponível para pagamento");
 const body=await readJSON(req);if(body.error)return body.error;
 if(kind==="payment"){
  const method=body.value.method;
  if(typeof method!=="string"||!Object.hasOwn(methods,method)||Object.keys(body.value).some(x=>x!=="method"))return fail(422,"Escolha Pix, crédito ou débito");
  await q(db,`INSERT INTO demo_payment(enrollment_id,reference,amount,course_title,method)
    SELECT e.id,?,c.price,c.title,? FROM enrollment e JOIN course c ON c.id=e.course_id
     WHERE e.id=? AND e.student_id=? AND e.status<>'active' AND c.status='published' AND c.price>0 AND `+sessionGuard+`
    ON CONFLICT(enrollment_id) DO UPDATE SET reference=excluded.reference,amount=excluded.amount,course_title=excluded.course_title,method=excluded.method
     WHERE demo_payment.approved_at IS NULL AND (demo_payment.method<>excluded.method OR demo_payment.amount<>excluded.amount)`,[crypto.randomUUID(),method,id,user,session.id,user]).run();
  p=await owned(db,id,user);
  if(!p)return noEnrollment();
  if(p.status!=="active"&&!paymentState(p).available)return fail(409,"Este curso está indisponível para pagamento");
  return json(paymentState(p));
 }
 if(typeof body.value.reference!=="string"||!uuid.test(body.value.reference)||Object.keys(body.value).some(x=>x!=="reference"))return paymentChanged();
 const selection=body.value.reference,at=now();
 // Both statements are in one D1 transaction. The second only observes our exact approved reference.
 const [hit]=await db.batch([
  q(db,`UPDATE demo_payment SET approved_at=? WHERE enrollment_id=? AND reference=? AND approved_at IS NULL
   AND EXISTS(SELECT 1 FROM enrollment e JOIN course c ON c.id=e.course_id WHERE e.id=demo_payment.enrollment_id AND e.student_id=?
    AND e.status<>'active' AND c.status='published' AND c.price>0 AND c.price=demo_payment.amount) AND `+sessionGuard+
   " RETURNING enrollment_id",[at,id,selection,user,session.id,user]),
  q(db,`UPDATE enrollment SET status='active',activated_at=? WHERE id=? AND student_id=? AND status<>'active'
    AND EXISTS(SELECT 1 FROM demo_payment p WHERE p.enrollment_id=enrollment.id AND p.reference=? AND p.approved_at=?)`,[at,id,user,selection,at])
 ]);
 p=await owned(db,id,user);if(!p)return noEnrollment();
 if(!hit.results?.length&&p.status!=="active")return paymentChanged();
 return json(paymentState(p));
}
async function enroll(db,session,id,card){
 if(!uuid.test(id))return noCourse();
 const user=session.user_id,at=now();
 const result=await q(db,`INSERT INTO enrollment(id,student_id,course_id,status,created_at,activated_at)
 SELECT ?,?,c.id,CASE WHEN c.price=0 THEN 'active' ELSE 'pending_payment' END,?,CASE WHEN c.price=0 THEN ? ELSE NULL END
 FROM course c WHERE c.id=? AND c.status='published' AND `+sessionGuard+`
 ON CONFLICT(student_id,course_id) DO UPDATE SET status='active',activated_at=excluded.activated_at
 WHERE excluded.status='active' AND enrollment.status<>'active' RETURNING id,status`,
 [crypto.randomUUID(),user,at,at,id,session.id,user]).first();
 const c=await card(db,id);
 if(!c||c.status!=="published")return noCourse();
 const e=await q(db,enrollSql+" WHERE e.student_id=? AND e.course_id=?",[user,id]).first();
 if(!e)return activeIssue();
 return json({id:e.id,course_id:e.course_id,course:c,status:e.status,created_at:e.created_at,progress_percent:await progress(db,user,id)},result?(result.status==="active"?201:202):200);
}
async function listEnrollments(db,session,card){
 const user=session.user_id;
 const list=await rows(db,`SELECT e.id,e.course_id,e.status,e.created_at,
 EXISTS(SELECT 1 FROM demo_payment p WHERE p.enrollment_id=e.id AND p.approved_at IS NOT NULL) AS paid,
 (EXISTS(SELECT 1 FROM issued_certificate i WHERE i.enrollment_id=e.id) OR EXISTS(SELECT 1 FROM shared_certificate f WHERE f.enrollment_id=e.id)) AS certificate
 FROM enrollment e WHERE e.student_id=? ORDER BY e.created_at DESC,e.id`,[user]);
 const cards=await card(db,list.map(e=>e.course_id));
 const lookup=new Map(cards.map(x=>[x.id,x]));
 if(!list.length)return json({items:[]});
 const details=await rows(db,`SELECT s.course_id,l.id,l.title, CASE WHEN r.id IS NULL THEN 0 ELSE 1 END saved,
 CASE WHEN d.id IS NULL THEN 0 ELSE 1 END completed FROM enrollment e JOIN section s ON s.course_id=e.course_id JOIN lesson l ON l.section_id=s.id
 LEFT JOIN course_resume r ON r.student_id=e.student_id AND r.course_id=s.course_id AND r.lesson_id=l.id
 LEFT JOIN lesson_completion d ON d.student_id=e.student_id AND d.lesson_id=l.id
 WHERE e.student_id=? AND l.status='published' ORDER BY s.course_id,
 CASE WHEN r.id IS NOT NULL THEN 0 WHEN d.id IS NULL THEN 1 ELSE 2 END,s.position,l.position,l.id`,[user]);
 const by=new Map();
 for(const entry of details){if(!by.has(entry.course_id))by.set(entry.course_id,[]);by.get(entry.course_id).push(entry);}
 return json({items:list.filter(e=>lookup.has(e.course_id)).map(e=>{
  const ls=by.get(e.course_id)??[],first=ls[0],active=e.status==="active";
  return {id:e.id,course_id:e.course_id,course:lookup.get(e.course_id),status:e.status,created_at:e.created_at,
   progress_percent:progressValue(ls.filter(l=>l.completed).length,ls.length),
   resume_lesson:active&&first?{id:first.id,title:first.title,saved:!!first.saved}:null,
   certificate_available:active&&!!e.certificate,receipt_url:active&&e.paid?receiptUrl(e.id):null};
 })});
}
async function handleProgress(req,db,session,route){
 const {kind,id}=route,user=session.user_id;
 if(!uuid.test(id))return kind==="complete"?fail(404,"Aula não encontrada"):noCourse();
 if(kind==="progress")return json({course_id:id,progress_percent:await progress(db,user,id)});
 if(kind==="complete"){
  const l=await q(db,"SELECT s.course_id FROM lesson l JOIN section s ON s.id=l.section_id WHERE l.id=? AND l.status='published'",[id]).first();
  if(!l)return fail(404,"Aula não encontrada");
  const r=await q(db,`INSERT INTO lesson_completion(id,student_id,lesson_id,completed_at)
   SELECT ?,?,l.id,? FROM lesson l JOIN section s ON s.id=l.section_id JOIN enrollment e ON e.course_id=s.course_id AND e.student_id=?
   WHERE l.id=? AND l.status='published' AND e.status='active' AND `+sessionGuard+`
   ON CONFLICT(student_id,lesson_id) DO NOTHING RETURNING completed_at`,[crypto.randomUUID(),user,now(),user,id,session.id,user]).first();
  if(!r&&!await enrolled(db,user,l.course_id))return activeIssue();
  const date=r??await q(db,"SELECT completed_at FROM lesson_completion WHERE student_id=? AND lesson_id=?",[user,id]).first();
  if(!date)return activeIssue();
  return json({lesson_id:id,completed_at:date.completed_at,progress_percent:await progress(db,user,l.course_id)});
 }
 if(!await enrolled(db,user,id))return activeIssue();
 if(kind==="lessons"){
  const ls=await rows(db,`SELECT s.id as section_id,s.title AS section_title,l.id,l.title,l.description,l.duration_seconds,l.position,
   CASE WHEN d.id IS NULL THEN 0 ELSE 1 END AS completed FROM section s JOIN lesson l ON l.section_id=s.id
   LEFT JOIN lesson_completion d ON d.student_id=? AND d.lesson_id=l.id
   WHERE s.course_id=? AND l.status='published' ORDER BY s.position,l.position,l.id`,[user,id]);
  const sections=new Map();
  for(const {section_id,section_title,completed,...lesson} of ls){
   if(!sections.has(section_id))sections.set(section_id,{id:section_id,title:section_title,lessons:[]});
   sections.get(section_id).lessons.push({...lesson,completed:!!completed});
  }
  return json({items:[...sections.values()],progress_percent:progressValue(ls.filter(x=>x.completed).length,ls.length)});
 }
 if(req.method==="GET"){
  const r=await q(db,"SELECT lesson_id,updated_at FROM course_resume WHERE student_id=? AND course_id=?",[user,id]).first();
  return json({course_id:id,lesson_id:r?.lesson_id??null,updated_at:r?.updated_at??null});
 }
 const body=await readJSON(req);if(body.error)return body.error;
 const lesson=body.value.lesson_id;
 if(typeof lesson!=="string"||!uuid.test(lesson))return fail(404,"Aula publicada não encontrada neste curso");
 const r=await q(db,`INSERT INTO course_resume(id,student_id,course_id,lesson_id,updated_at)
 SELECT ?,?,s.course_id,l.id,? FROM lesson l JOIN section s ON s.id=l.section_id JOIN enrollment e ON e.course_id=s.course_id AND e.student_id=?
 WHERE s.course_id=? AND l.id=? AND l.status='published' AND e.status='active' AND `+sessionGuard+`
 ON CONFLICT(student_id,course_id) DO UPDATE SET lesson_id=excluded.lesson_id,updated_at=excluded.updated_at
 RETURNING course_id,lesson_id,updated_at`,[crypto.randomUUID(),user,now(),user,id,lesson,session.id,user]).first();
 return r?json(r):fail(404,"Aula publicada não encontrada neste curso");
}
export async function handleLearning(request,env,route,card){
 if(!route.methods.split(", ").includes(request.method))return fail(405,"Método não permitido.",{"Allow":route.methods});
 const {session,error}=await requireAccount(request,env.DB,request.method!=="GET",route.kind==="enrollments"?null:"student");
 if(error)return error;
 if(route.kind==="enroll")return enroll(env.DB,session,route.id,card);
 if(route.kind==="enrollments")return listEnrollments(env.DB,session,card);
 if(["approve","payment","qr","receipt"].includes(route.kind))return handlePayment(request,env.DB,session,route,env.PAYMENT_RENDER);
 return handleProgress(request,env.DB,session,route);
}
export async function accountCourseDetails(request,db,id){
 const session=await getSession(db,request);
 if(!session?.user_id||session.status!=="active")return {};
 const enrollment=await q(db,"SELECT id,status FROM enrollment WHERE student_id=? AND course_id=?",[session.user_id,id]).first();
 const completions=await rows(db,`SELECT d.lesson_id FROM lesson_completion d JOIN lesson l ON l.id=d.lesson_id
 JOIN section s ON s.id=l.section_id WHERE d.student_id=? AND s.course_id=?`,[session.user_id,id]);
 const out={enrollment_status:enrollment?.status??null,completed_lesson_ids:completions.map(x=>x.lesson_id)};
 if(enrollment?.status==="active"){
  const p=await q(db,`SELECT
    (SELECT url FROM project_achievement WHERE student_id=? AND course_id=?) AS project_url,
    coalesce((SELECT holder_name FROM issued_certificate WHERE enrollment_id=?),
             (SELECT holder_name FROM shared_certificate WHERE enrollment_id=?)) AS certificate_holder_name,
    (SELECT token FROM shared_certificate WHERE enrollment_id=?) AS token`,
   [session.user_id,id,enrollment.id,enrollment.id,enrollment.id]).first();
  out.project_url=p.project_url;out.certificate_holder_name=p.certificate_holder_name;
  out.certificate_verification_url=verificationUrl(p.token);
 }
 return out;
}
