// Compare private Wrangler JSON (file argument) to the decrypted logical
// snapshot (stdin). Print counts only. Never print customer data.
import {readFileSync} from "node:fs";
const noop=new Set(["registration_email","password_reset","server_session","rate_limit_bucket"]);
const money=new Set(["course.price","demo_payment.amount"]);
const jsonColumns=new Set(["assessment_question.options","notification_outbox.payload","payment_event.payload"]);
let table=null;
try{
 const snapshot=JSON.parse(readFileSync(0,"utf8"));
 const blocks=JSON.parse(readFileSync(process.argv[2],"utf8"));
 const remote=new Map(blocks.slice(0,-1).flatMap(b=>b.results).map(row=>[row.table_name,JSON.parse(row.payload)]));
 if(remote.size!==snapshot.tables.length||blocks.at(-1).results.length)throw Error("Missing table or broken reference");
 function stable(value){
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";
  return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stable(value[k])).join(",")+"}";
 }
 function normalize(record){
  const normalized={};
  for(const [key,v] of Object.entries(record)){
   const full=table+"."+key;
   normalized[key]=v===null?null:money.has(full)?Number(v):jsonColumns.has(full)&&typeof v==="string"?JSON.parse(v):v;
  }
  return stable(normalized);
 }
 let retained=0;
 for(const t of snapshot.tables){
  table=t.table_name;
  const expected=noop.has(table)?[]:(typeof t.payload==="string"?JSON.parse(t.payload):t.payload);
  const observed=remote.get(table);
  if(!observed||JSON.stringify(observed.map(normalize).sort())!==JSON.stringify(expected.map(normalize).sort()))
   throw Error("Content mismatch");
  retained+=observed.length;
 }
 console.log(JSON.stringify({remoteTables:remote.size,records:retained,contentMatches:true,foreignKeys:true,ephemeralExcluded:true}));
}catch(e){console.error(JSON.stringify({table,status:"verification failed",code:e.code??null}));process.exitCode=1;}
