import {alertDesk} from '../../../server/desk-push.mjs';
// Private write-only, per-site endpoint. No CRM projection or access to customer records.
const reply=status=>Response.json({ok:status===200},{status,headers:{'cache-control':'no-store'}});
const valid=p=>p&&Object.keys(p).sort().join(',')==='id,journey,method,notification,permission,tag,timing,topic'
 &&typeof p.id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(p.id)
 &&['ig12_0a','see1_01','see1_02','see1_03','see1_04','see1_05','see1_06','ig12_0b','ig12_1a','ig12_1b','ig12_2a','ig12_2b','ig12_3a','ig12_3b','rt01_r1','rt01_r2','rt01_r3','rt01_r4','rt01_b1','rt01_b2','rt01_b3','rt01_b4','renewal_a','renewal_b','condo_post','buyer_qr','buyer_guide','auto_search','unrecognized','unattributed','partner_link'].includes(p.tag)
 &&['renewal','buyer','condo','bundle','life','business','rental','rush'].includes(p.topic)
 &&['review','quote','value'].includes(p.journey)&&(['renewal','buyer','condo','bundle'].includes(p.topic)||p.journey==='review')
 &&['email','call','text'].includes(p.method)&&['urgent','month','later','unsure','unknown'].includes(p.timing)
 &&p.permission==='DH-01'&&['pending','accepted','uncertain','failed'].includes(p.notification);
const encoder=new TextEncoder();
export async function onRequest(ctx){
 const {request,env}=ctx;
 if(request.method!=='POST')return reply(405);
 if(!env.DH_RECEIPT_SECRET||!env.COVERAGEFIT_DB)return reply(503);
 const stamp=request.headers.get('x-dh-time'),mac=request.headers.get('x-dh-signature');
 if(!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>120000||!/^[a-f0-9]{64}$/.test(mac))return reply(403);
 if(Number(request.headers.get('content-length'))>768)return reply(413);
 const body=await request.text();if(body.length>768)return reply(413);
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.DH_RECEIPT_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(mac.match(/../g),h=>parseInt(h,16)),encoder.encode(stamp+'.'+body)))return reply(403);
 let p;try{p=JSON.parse(body)}catch{return reply(400)}
 const crm=p?.crm;
 if(crm!==undefined){
   if(!['reserve','accepted','failed','uncertain'].includes(crm)||!['call','text'].includes(p.method))return reply(400);
   delete p.crm;
 }
 if(!valid(p))return reply(400);
 try{
 const record=await env.COVERAGEFIT_DB.prepare(`
 INSERT INTO dh_receipts_v1 (request_id,tag,topic,journey,method,timing,permission_version,notification)
 VALUES (?,?,?,?,?,?,?,?)
 ON CONFLICT(request_id) DO UPDATE SET
 notification=CASE WHEN notification='accepted' OR excluded.notification='pending' THEN notification ELSE excluded.notification END,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE tag=excluded.tag AND topic=excluded.topic AND journey=excluded.journey AND method=excluded.method AND timing=excluded.timing
 RETURNING request_id`).bind(p.id,p.tag,p.topic,p.journey,p.method,p.timing,p.permission,p.notification).first();
 if(record&&crm){
   const db=env.COVERAGEFIT_DB;
   if(crm==='reserve'){
     const claim=await db.prepare("INSERT INTO dh_crm_dispatch_v1(request_id,status) VALUES (?,'reserved') ON CONFLICT DO NOTHING RETURNING request_id").bind(p.id).first();
     const prior=claim?null:await db.prepare("SELECT status FROM dh_crm_dispatch_v1 WHERE request_id=?").bind(p.id).first();
     return Response.json({ok:true,dispatch:claim?'send':prior?.status||'uncertain'},{headers:{'Cache-Control':'no-store'}});
   }
   await db.prepare("UPDATE dh_crm_dispatch_v1 SET status=? WHERE request_id=? AND status='reserved'").bind(crm,p.id).run();
 }
 if(record&&ctx.waitUntil&&new URL(request.url).origin==="https://coveragefit.com")ctx.waitUntil(alertDesk(env,p.id));
 return reply(record?200:409)
 }catch{return reply(503)}
}
