import {sha256Hex,timingSafeTextEqual} from '../../../server/runtime-crypto.mjs';
import {manage} from '../../../server/desk-push.mjs';
export async function onRequest({env,request:r}){
 const reply=(code,data={})=>Response.json(data,{status:code,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 const origin='https://coveragefit.com',token=env.COVERAGEFIT_PRODUCER_ACCESS_TOKEN;
 if(r.method!=='POST'||r.url!==origin+'/api/lead/push'||r.headers.get('origin')!==origin||r.headers.get('content-type')!=='application/json')return reply(403);
 if(!token||token.length<20||!env.DH_RECEIPT_SECRET||!env.COVERAGEFIT_DB)return reply(503);
 const auth=r.headers.get('authorization')||'';
 if(!auth.startsWith('Bearer ')||!timingSafeTextEqual(await sha256Hex(auth.slice(7)),await sha256Hex(token)))return reply(401);
 try{
 const raw=await r.text();if(raw.length>2400)return reply(413);
 const p=JSON.parse(raw);
 if(!['status','off','test','confirm'].includes(p?.action))return reply(400);
 return reply(200,await manage(env,p));
 }catch{return reply(503)}
}
