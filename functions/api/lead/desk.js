import {sha256Hex,timingSafeTextEqual} from '../../../server/runtime-crypto.mjs';
const reply=(status,data={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});
const stages=['inbox','valid','invalid','attempt','reached','eligible','quoted','bound','lost','opt_out'];
// Confirmed synthetic E02 receipts only. Preserve the audit records in D1.
const diagnostics=['b0202c82-c133-4b1d-81e7-1fc9df5ea789', '03a2e092-d8a1-412b-ae40-11a804c6c703', '0ebd8512-b70d-4a73-82de-efb546aa30e3','ae84bd00-b61d-4751-bb1c-c0f1acb994dd'];
const fields="r.request_id id,r.tag,r.topic,r.journey,r.method,r.timing,r.created_at created,r.notification,(SELECT status FROM dh_crm_dispatch_v1 WHERE request_id=r.request_id) crm,group_concat(a.stage) stages,min(CASE WHEN a.stage='attempt' THEN a.event_at END) attempted,max(a.event_at) updated";
export async function onRequest({request:r,env}){
 const u=new URL(r.url);
 if(!['https://coveragefit.com','https://www.coveragefit.com'].includes(u.origin)||r.headers.get('origin')!==u.origin||u.search)return reply(403);
 if(r.method!=='POST')return reply(405);
 const secret=env.COVERAGEFIT_PRODUCER_ACCESS_TOKEN,db=env.COVERAGEFIT_DB;
 if(!db||!secret||secret.length<20)return reply(503);
 const auth=r.headers.get('Authorization')||'';
 if(!auth.startsWith('Bearer ')||!timingSafeTextEqual(await sha256Hex(auth.slice(7)),await sha256Hex(secret)))return reply(401);
 if(r.headers.get('content-type')!=='application/json')return reply(415);
 let p;try{const s=await r.text();if(s.length>512)return reply(413);p=JSON.parse(s)}catch{return reply(400)}
 if(!p||Array.isArray(p)||typeof p!=='object')return reply(400);
 try{
 if(Object.keys(p).length===0){
 const {results}=await db.prepare('SELECT '+fields+' FROM dh_receipts_v1 r LEFT JOIN dh_actions_v1 a USING(request_id) WHERE r.request_id NOT IN (?,?,?,?) GROUP BY r.request_id ORDER BY r.created_at DESC LIMIT 1001').bind(...diagnostics).all();
 if(results.length>1000)return reply(507);
 return reply(200,{rows:results})
 }
 if(Object.keys(p).sort().join()!=='id,stage,version'||typeof p.id!=='string'||!/^[a-f0-9-]{36}$/.test(p.id)||!stages.includes(p.stage)||!Number.isInteger(p.version))return reply(400);
 if(diagnostics.includes(p.id))return reply(409);
 const result=await db.prepare(`INSERT INTO dh_actions_v1(request_id,stage)
 SELECT request_id,? FROM dh_receipts_v1 WHERE request_id=?
 AND (SELECT count(*) FROM dh_actions_v1 WHERE request_id=?)=?
 AND NOT EXISTS(SELECT 1 FROM dh_actions_v1 WHERE request_id=? AND stage=?)
 RETURNING stage`).bind(p.stage,p.id,p.id,p.version,p.id,p.stage).first();
 return reply(result?200:409)
 }catch(e){return reply(/closed|confirm inbox|validate first|record quote first|review classification|constraint/i.test(e.message)?409:503)}
}
