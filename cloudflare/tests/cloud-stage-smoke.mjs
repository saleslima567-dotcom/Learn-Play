import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const origin=new URL(process.argv[2]).origin;
if(!/^https:\/\/learnplay-d1-staging\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw new Error("Invalid isolated staging origin");
const {gate,password}=JSON.parse(readFileSync(process.argv[3],"utf8"));
const basic={"X-LearnPlay-Staging-Key":gate};
let step="gate";
const result={};
async function call(path,{session,body,method="GET",expected=200,plain=false}={}){
 const headers=plain?{}:{...basic};
 if(session){headers.Cookie=session.cookie;headers["X-CSRF-Token"]=session.csrf;}
 if(method!=="GET")headers.Origin=origin;
 if(body!==undefined)headers["Content-Type"]="application/json";
 const started=performance.now();
 const response=await fetch(origin+path,{method,headers,redirect:"manual",signal:AbortSignal.timeout(15000),body:body===undefined?undefined:JSON.stringify(body)});
 if(process.env.LEARNPLAY_SMOKE_LOG==="1")console.error(JSON.stringify({step,method,status:response.status,ms:Math.round(performance.now()-started)}));
 assert.equal(response.status,expected,step);
 return response;
}
async function login(n){
 const r=await call("/api/v1/auth/csrf");
 const t=performance.now();
 const signed=await call("/api/v1/auth/login",{method:"POST",session:{cookie:r.headers.get("set-cookie").split(";")[0],csrf:(await r.json()).csrf_token},body:{email:"fixture"+n+"@example.invalid",password}});
 const login=await signed.json();
 result["loginMs"+n]=Math.round(performance.now()-t);
 return {cookie:signed.headers.get("set-cookie").split(";")[0],csrf:login.csrf_token,id:login.user.id};
}
try {
 await Promise.all(["/","/api/v1/health/ready","/random-not-found","/assets/example.js"].map(path=>call(path,{expected:404,plain:true})));
 const home=await call("/");assert.match(home.headers.get("content-type"),/text\/html/);
 const asset=(await home.text()).match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
 assert.ok(asset);
 await Promise.all([call(asset,{expected:404,plain:true}),call(asset)]);
 const hp=await call("/api/v1/health/ready");assert.equal((await hp.json()).scope,"gated-staging");
 assert.equal((await (await call("/api/v1/auth/password-reset/availability")).json()).enabled,false);
 step="teacher";
 const teacher=await login(2);
 // Each invocation generates its own synthetic course. No production IDs or data.
 const created=await call("/api/v1/instructor/courses",{session:teacher,method:"POST",expected:201,body:{title:"Curso fictício Cloudflare",description:"Ensaio isolado",price:17.5}});
 const course=(await created.json()).course.id, editor="/api/v1/instructor/courses/"+course, catalog="/api/v1/courses/"+course;
 const lesson=(await (await call(editor+"/editor",{session:teacher})).json()).lessons[0].id;
 await call(editor+"/lessons/"+lesson,{session:teacher,method:"PATCH",body:{status:"published"}});
 const assessment=(await (await call(editor+"/assessment",{session:teacher,method:"PUT",body:{title:"Avaliação de teste",max_attempts:2,questions:[{prompt:"Qual?",options:["a","b"],correct_option:1}]}})).json()).assessment;
 await call(editor,{session:teacher,method:"PATCH",body:{status:"published"}});
 assert.equal((await (await call(catalog)).json()).assessment.questions[0].correct_option,undefined);
 step="learning";
 const [session,foreign]=await Promise.all([login(1),login(4)]);
 const e=await call(catalog+"/enrollments",{session,method:"POST",expected:202});
 const payment="/api/v1/me/enrollments/"+(await e.json()).id;
 const selected=(await (await call(payment+"/payment",{session,method:"POST",body:{method:"pix"}})).json());
 assert.equal((await call(selected.qr_url,{session})).headers.get("content-type"),"image/png");
 await call(payment+"/payment/approve",{session,method:"POST",body:{reference:selected.reference}});
 const receipt=await call(payment+"/receipt",{session});
 assert.match(Buffer.from(await receipt.arrayBuffer()).subarray(0,5).toString(),/^%PDF-/);
 await call(payment+"/receipt",{session:foreign,expected:404});
 await call("/api/v1/lessons/"+lesson+"/completion",{session,method:"PUT"});
 const attempt=catalog+"/assessments/"+assessment.id+"/attempts";
 const errors=await Promise.all([0,1,1].map(async n=>{
  const status=await fetch(origin+attempt,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(15000),headers:{...basic,Origin:origin,Cookie:session.cookie,"X-CSRF-Token":session.csrf,"Content-Type":"application/json"},body:JSON.stringify({revision:1,answers:{[assessment.questions[0].id]:n}})});
  return status.status;
 }));
 assert.deepEqual(errors.sort(),[200,200,409]);
 const cert="/api/v1/me/certificates/"+course;
 await call(cert,{session,method:"PUT",body:{holder_name:"Pessoa Estudante"}});
 assert.match(await (await call(cert,{session})).text(),/Imprimir ou salvar em PDF/);
 const link=(await (await call(cert+"/share",{session,method:"PUT"})).json()).verification_url;
 assert.match(await (await call(link)).text(),/Certificado verificado/);
 await call(cert+"/share",{session,method:"DELETE",expected:204});
 await call(link,{expected:404});
 step="administration";
 const admin=await login(3),adminApi="/api/v1/admin/users";
 await call(adminApi,{session,expected:403});
 assert.equal((await (await call(adminApi,{session:admin})).json()).items.length,4);
 await call(adminApi+"/"+foreign.id,{session:admin,method:"PATCH",body:{status:"suspended"}});
 await call("/api/v1/me",{session:foreign,expected:401});
 await call(adminApi+"/"+foreign.id,{session:admin,method:"PATCH",body:{status:"active"}});
 console.log(JSON.stringify({...result,gate:true,assets:true,remoteD1:true,teacher:true,paidSimulation:true,receipt:true,attemptCap:true,certificate:true,admin:true}));
}catch(e){
 console.error(JSON.stringify({step,code:e.code??null,message:e.message}));
 process.exitCode=1;
}
