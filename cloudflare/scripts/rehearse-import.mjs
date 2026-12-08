// Read a JSON logical snapshot from stdin. Production rows are never printed.
// This verification uses a fresh in-memory database and does not deploy anything.
import {readFileSync,readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
const dir=new URL("../migrations/",import.meta.url);
const migrations=readdirSync(dir).sort().map(name=>readFileSync(new URL(name,dir),"utf8"));
const ephemeral=new Set(["server_session","password_reset","registration_email","rate_limit_bucket"]);
const options=process.argv.slice(2);
const db=new DatabaseSync(":memory:");
const emit=options.includes("--emit-import-sql");
if(emit&&options.includes("--include-ephemeral"))throw Error("Cannot emit authentication or temporary records");
db.exec("PRAGMA foreign_keys=ON");
const id=value=>'"'+value.replaceAll('"','""')+'"';
const value=(x)=>{
 if(x===null||typeof x==="string"||typeof x==="number")return x;
 if(typeof x==="boolean")return Number(x);
 if(typeof x==="object")return JSON.stringify(x);
 throw new Error("Unsupported source value");
};
let phase="input",table=null;
try{
 const data=JSON.parse(readFileSync(0,"utf8"));
 if(!Array.isArray(data.tables)||migrations.length<6)throw new Error("Invalid snapshot");
 phase="base";
 db.exec(migrations[0]);
 const target=new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x=>x.name));
 const imported=new Set(),expected=new Map(), insertRows=new Map();
 db.exec("BEGIN; PRAGMA defer_foreign_keys=ON;");
 for(const t of data.tables){
  table=t.table_name;phase="import";
  if(!target.has(table)||imported.has(table))throw new Error("Unexpected or duplicated table");
  imported.add(table);
  const src=typeof t.payload==="string"?JSON.parse(t.payload):t.payload;
  if(!Array.isArray(src)||src.length!==t.row_count)throw new Error("Source count mismatch");
  const rows=options.includes("--include-ephemeral")||!ephemeral.has(table)?src:[];
  const schema=db.prepare("PRAGMA table_info("+id(table)+")").all();
  const columns=schema.map(x=>x.name);
  if(rows.some(r=>Object.keys(r).length!==columns.length||columns.some(c=>!Object.hasOwn(r,c))))throw new Error("Unexpected source columns");
  const insert=db.prepare("INSERT INTO "+id(table)+"("+columns.map(id).join(",")+") VALUES ("+columns.map(()=>"?").join(",")+")");
  const normalize=(r)=>JSON.stringify(columns.map((c,i)=>{
   const x=value(r[c]);
   return (schema[i].type==="NUMERIC"&&x!==null)?Number(x):x;
  }));
  for(const row of rows)insert.run(...columns.map(c=>value(row[c])));
  if(emit)insertRows.set(table,{columns,rows});
  expected.set(table,{columns,normalize,content:rows.map(normalize).sort()});
 }
 phase="validate-relationships";table=null;
 db.exec("COMMIT");
 if(imported.size!==target.size)throw new Error("Missing source tables");
 if(db.prepare("PRAGMA foreign_key_check").all().length)throw new Error("Invalid foreign keys");
 phase="apply-migrations";
 for(const s of migrations.slice(1))db.exec(s);
 phase="validate-content";
 for(const [name,t] of expected){
  table=name;
  const observed=db.prepare("SELECT "+t.columns.map(id).join(",")+" FROM "+id(name)).all().map(t.normalize).sort();
  if(JSON.stringify(observed)!==JSON.stringify(t.content))throw new Error("Destination content differs");
 }
 table=null;
 if(db.prepare("PRAGMA foreign_key_check").all().length)throw new Error("Invalid post-migration foreign keys");
 const seen=data.tables.reduce((n,t)=>n+t.row_count,0);
 const included=[...expected.values()].reduce((n,t)=>n+t.content.length,0);
 if(!emit)console.log(JSON.stringify({tables:imported.size,read:seen,restored:included,excluded:seen-included,migrations:migrations.length,verifiedContent:true,verifiedForeignKeys:true}));
 else{
  const ordered=[],done=new Set(),visiting=new Set();
  function visit(name){
   if(done.has(name))return;
   if(visiting.has(name))throw Error("Cyclic references");
   visiting.add(name);
   for(const {table:dep} of db.prepare("PRAGMA foreign_key_list("+id(name)+")").all())visit(dep);
   visiting.delete(name);done.add(name);ordered.push(name);
  }
  const literal=x=>{
   const v=value(x);
   if(v===null)return "NULL";
   if(typeof v==="number"){
    if(!Number.isFinite(v))throw new Error("Invalid number");
    return String(v);
   }
   // Text as UTF-8 hex avoids escaping and keeps original text even with newlines.
   return "CAST(X'"+Buffer.from(v,"utf8").toString("hex")+"' AS TEXT)";
  };
  for(const name of imported)visit(name);
  const out=[];
  for(const name of ordered){
   const batch=insertRows.get(name);
   if(!batch)throw new Error("Missing mapped rows");
   for(const row of batch.rows)out.push("INSERT INTO "+id(name)+" ("+batch.columns.map(id).join(",")+") VALUES ("+batch.columns.map(c=>literal(row[c])).join(",")+");");
  }
  console.log(out.join("\n"));
 }
}catch(e){
 console.error(JSON.stringify({phase,table,code:e.code??null}));
 process.exitCode=1;
}finally{db.close();}
