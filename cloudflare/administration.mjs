import {requireAccount,readJSON} from "./auth.mjs";
const base="/api/v1/admin/users";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const headers={"Cache-Control":"no-store","Vary":"Cookie","X-Content-Type-Options":"nosniff"};
const json=(x,status=200,extra={})=>Response.json(x,{status,headers:{...headers,...extra}});
const fail=(status,detail,extra)=>json({type:"about:blank",title:"Erro na solicitação",status,detail},status,extra);
const stmt=(db,s,a)=>db.prepare(s).bind(...a);
const adminGuard=`EXISTS(SELECT 1 FROM server_session ss JOIN "user" actor ON actor.id=ss.user_id
 WHERE ss.id=? AND ss.user_id=? AND ss.revoked_at IS NULL AND julianday(ss.expires_at)>julianday('now')
 AND actor.status='active' AND actor.role='admin')`;
const disallowed=()=>fail(403,"Perfil sem permissão para esta operação");
const columns="id,name,email,role,status";
export const matchesAdministration=path=>path===base||path.startsWith(base+"/");
export async function handleAdministration(request,env,path){
 const id=path===base?null:path.slice(base.length+1),method=request.method,db=env.DB;
 const allow=id===null?["GET"]:["PATCH","DELETE"];
 if(!allow.includes(method))return fail(405,"Método não permitido.",{Allow:allow.join(", ")});
 const {error,session}=await requireAccount(request,db,method!=="GET","admin");
 if(error)return error;
 const who=[session.id,session.user_id];
 if(id===null){
  const [guard,rows]=await db.batch([
   stmt(db,"SELECT "+adminGuard+" AS authorized",who),
   stmt(db,`SELECT ${columns} FROM "user" WHERE ${adminGuard} ORDER BY name,id`,who)
  ]);
  return guard.results[0]?.authorized?json({items:rows.results}):disallowed();
 }
 if(!uuid.test(id))return fail(404,"Usuário não encontrado");
 const target=()=>stmt(db,`SELECT ${columns},EXISTS(SELECT 1 FROM course WHERE instructor_id="user".id) AS has_courses
  FROM "user" WHERE id=? AND ${adminGuard}`,[id,...who]);
 if(method==="DELETE"){
  const [prior,removed]=await db.batch([
   target(),
   stmt(db,`DELETE FROM "user" WHERE id=? AND id<>? AND role='student'
    AND NOT EXISTS(SELECT 1 FROM course WHERE instructor_id="user".id) AND ${adminGuard} RETURNING id`,[id,session.user_id,...who])
  ]);
  if(removed.results.length)return new Response(null,{status:204,headers});
  const row=prior.results[0];
  if(!row)return fail(404,"Usuário não encontrado");
  if(row.role!=="student")return fail(409,"Somente contas de alunos podem ser excluídas por esta ação");
  if(row.has_courses)return fail(409,"Transfira os cursos vinculados antes de excluir esta conta");
  return disallowed();
 }
 const body=await readJSON(request);if(body.error)return body.error;
 const v=body.value,hasRole=Object.hasOwn(v,"role"),hasStatus=Object.hasOwn(v,"status");
 if(hasRole&&!["student","instructor","admin"].includes(v.role))return fail(422,"Perfil inválido");
 if(hasStatus&&!["active","suspended"].includes(v.status))return fail(422,"Estado inválido");
 const role=hasRole?v.role:null,status=hasStatus?v.status:null;
 const [prior,updated]=await db.batch([
  target(),
  stmt(db,`UPDATE "user" SET role=coalesce(?1,role),status=coalesce(?2,status)
   WHERE id=?3 AND id<>?4 AND (role<>coalesce(?1,role) OR status<>coalesce(?2,status))
    AND (role<>'admin' OR status<>'active' OR (coalesce(?1,role)='admin' AND coalesce(?2,status)='active')
     OR EXISTS(SELECT 1 FROM "user" other WHERE other.id<>"user".id AND other.role='admin' AND other.status='active'))
    AND ${adminGuard} RETURNING ${columns}`,[role,status,id,session.user_id,...who])
 ]);
 if(updated.results.length)return json({user:updated.results[0]});
 const row=prior.results[0];if(!row)return fail(404,"Usuário não encontrado");
 if((role??row.role)===row.role&&(status??row.status)===row.status){
  const {has_courses,...publicUser}=row;return json({user:publicUser});
 }
 if(id===session.user_id)return fail(409,"Você não pode alterar o acesso da própria conta administrativa");
 return fail(409,"A plataforma precisa manter ao menos um administrador ativo");
}
