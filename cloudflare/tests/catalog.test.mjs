import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker.mjs';
const schema=readFileSync(new URL('../migrations/0001_schema.sql',import.meta.url),'utf8');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON;'+schema);
 sql.prepare('INSERT INTO "user" VALUES (?,?,?,?,?,?,?)').run(id(1),'Docente de teste','docente@example.invalid','não-é-credencial','instructor','active','2026-01-01');
 const course=sql.prepare('INSERT INTO course VALUES (?,?,?,?,?,?,?,?,?)');
 for(let j=10;j<115;j++)course.run(id(j),id(1),j===10?'Álgebra':j===12?'Arquivado':'Curso '+String(j).padStart(3,'0'),'Texto','Geral','Iniciante',19.9,j===12?'draft':'published','violet');
 sql.prepare('INSERT INTO section VALUES (?,?,?,?)').run(id(201),id(10),'Primeira seção',1);
 const lesson=sql.prepare('INSERT INTO lesson VALUES (?,?,?,?,?,?,?,?)');
 lesson.run(id(301),id(201),'Introdução','Apresentação',95,1,'published',null);
 lesson.run(id(302),id(201),'Rascunho','Não público',999,2,'draft',null);
 sql.prepare('INSERT INTO assessment VALUES (?,?,?,?,?,?)').run(id(401),id(10),'Avaliação',70,3,1);
 sql.prepare('INSERT INTO assessment_question VALUES (?,?,?,?,?,?)').run(id(501),id(401),'Pergunta','["A","B"]',1,1);
 const DB={prepare(text){const q=sql.prepare(text);function f(args){if(args.length>100)throw Error('D1 bind limit');return {bind:(...v)=>f(v),first:async()=>q.get(...args)??null,all:async()=>({results:q.all(...args)})};}return f([]);}};
 return {DB,close:()=>sql.close()};
}
const req=(p,method='GET')=>new Request('https://example.invalid'+p,{method});
test('schema aplica, prontidão falha sem D1 e passa após migração',async()=>{
 const f=fixture();try{
 assert.equal((await worker.fetch(req('/api/v1/health/ready'),{})).status,503);
 assert.equal((await (await worker.fetch(req('/api/v1/health/ready'),f)).json()).database,'ok');
 }finally{f.close();}
});
test('páginas sem duplicação e sem cursos rascunho, mesmo com 100 resultados',async()=>{
 const f=fixture();try{
 const p=await (await worker.fetch(req('/api/v1/courses?limit=100'),f)).json();
 assert.equal(p.items.length,100);assert(p.next_cursor);
 const p2=await (await worker.fetch(req('/api/v1/courses?limit=100&cursor='+encodeURIComponent(p.next_cursor)),f)).json();
 assert.equal(p2.items.length,4);assert.equal(p2.next_cursor,null);
 assert.equal(new Set([...p.items,...p2.items].map(x=>x.id)).size,104);
 assert(![...p.items,...p2.items].some(x=>x.id===id(12)||'demo_origin' in x||'email' in x||'password_hash' in x));
 }finally{f.close();}
});
test('busca ignora caixa nos acentos testados e registra só aulas públicas',async()=>{
 const f=fixture();try{
 const p=await (await worker.fetch(req('/api/v1/courses?search=%C3%A1LGEBRA'),f)).json();
 assert.equal(p.items.length,1);assert.deepEqual(p.items[0].lesson_titles,['Introdução']);
 assert.equal(p.items[0].lesson_count,1);assert.equal(p.items[0].duration_minutes,1);
 }finally{f.close();}
});
test('detalhe não revela gabarito nem aula rascunho',async()=>{
 const f=fixture();try{
 const r=await worker.fetch(req('/api/v1/courses/'+id(10)),f);assert.equal(r.status,200);
 const x=await r.json();assert.equal(x.lessons.length,1);assert.deepEqual(x.assessment.questions[0].options,['A','B']);assert(!('correct_option' in x.assessment.questions[0]));
 assert.equal((await worker.fetch(req('/api/v1/courses/'+id(12)),f)).status,404);
 }finally{f.close();}
});
test('cursor inválido, escrita e API não implementada retornam erro explícito e nunca HTML',async()=>{
 const f=fixture();try {
 assert.equal((await worker.fetch(req('/api/v1/courses?cursor=%%%'),f)).status,422);
 assert.equal((await worker.fetch(req('/api/v1/unfinished','POST'),f)).status,501);
 assert.equal((await worker.fetch(req('/api/v1/admin/users'),f)).status,401);
 const fake={...f,ASSETS:{fetch:async()=>new Response('<html>')}};
 assert.equal(await (await worker.fetch(req('/'),fake)).text(),'<html>');
 }finally{f.close();}
});
