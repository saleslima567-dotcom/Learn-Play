import {test} from "node:test";
import {strict as assert} from "node:assert";
import {gradeAssessment,cleanHolder,verificationUrl} from "../student-results.mjs";
import {certificatePage,verificationPage} from "../certificate-pages.mjs";

test("grading validates complete answers and never returns the answer key",()=>{
 const rows=[{id:"q1",correct_option:1,options_count:2},{id:"q2",correct_option:0,options_count:2}];
 assert.equal(gradeAssessment(rows,{q1:"1",q2:0}),null);
 assert.equal(gradeAssessment(rows,{q1:1,q3:0}),null);
 assert.equal(gradeAssessment(rows,{q1:1,q2:2}),null);
 assert.deepEqual(gradeAssessment(rows,{q1:0,q2:0}),{score:50,incorrect:["q1"]});
 const half=Array.from({length:8},(_,i)=>({id:"q"+i,correct_option:i<5?0:1,options_count:2}));
 assert.equal(gradeAssessment(half,Object.fromEntries(half.map(q=>[q.id,0]))).score,62);
});
test("holder normalizes names and rejects markup, control chars and incomplete names",()=>{
 assert.equal(cleanHolder("  Ana D’Ávila  "),"Ana D’Ávila");
 assert.equal(cleanHolder("José"),null);
 assert.equal(cleanHolder("Ana <script>"),null);
 assert.equal(cleanHolder("Ana\u0000 Nova"),null);
 assert.equal(cleanHolder("meu pau"),null);
});
test("certificate templates escape data and refuse malformed share tokens",()=>{
 assert.equal(verificationUrl("javascript:alert(1)"),null);
 assert.equal(verificationUrl("B".repeat(32)),"/certificados/verificar/"+"B".repeat(32));
 const data={holder_name:"Ana D’Ávila",course_title:"<html sql=\"no\">",date:"06/12/2026",code:"LP-1234"};
 const pages=[certificatePage(data,"nonce-value"),verificationPage(data)];
 for(const page of pages){
  assert.match(page,/&lt;html sql=&quot;no&quot;&gt;/);
  assert.doesNotMatch(page,/<html sql=/);
 }
 assert.match(verificationPage(null),/Link indisponível/);
});

import {stagingDenied} from "../staging-gate.mjs";
test("stage refuses every unsigned request and fails closed without a configured key",()=>{
 const key="1".repeat(64),env={LEARNPLAY_STAGING_ONLY:"1",LEARNPLAY_STAGING_KEY:key};
 const req=(given={})=>new Request("https://stage.invalid/",{headers:given});
 assert.equal(stagingDenied(req(),env).status,404);
 assert.equal(stagingDenied(req({"X-LearnPlay-Staging-Key":"2".repeat(64)}),env).status,404);
 assert.equal(stagingDenied(req({"X-LearnPlay-Staging-Key":key}),{LEARNPLAY_STAGING_ONLY:"1"}).status,404);
 assert.equal(stagingDenied(req({"X-LearnPlay-Staging-Key":key}),env),null);
});

test("the staging confirmation exception opens no site or email request routes",()=>{
 const env={LEARNPLAY_STAGING_ONLY:"1",LEARNPLAY_STAGING_PUBLIC_CONFIRM:"1"};
 const request=(path,method="GET")=>new Request("https://stage.invalid"+path,{method});
 for(const [path,method] of [["/confirmar-email","GET"],["/api/v1/auth/csrf","GET"],["/api/v1/auth/register","POST"],["/assets/site-1234.js","GET"]]){
  assert.equal(stagingDenied(request(path,method),env),null);
 }
 for(const [path,method] of [["/","GET"],["/redefinir-senha","GET"],["/api/v1/auth/registration-email/request","POST"],["/api/v1/me","GET"],["/api/v1/admin/users","GET"]]){
  assert.equal(stagingDenied(request(path,method),env).status,404);
 }
});
