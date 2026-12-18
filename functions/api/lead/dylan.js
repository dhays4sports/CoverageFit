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
 if(new URL(request.url).origin==='https://coveragefit.com'&&new URL(request.url).pathname==='/api/lead/dylan'&&new URL(request.url).search==='?producer-check'){
 const page=body=>new Response(body,{headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'",'X-Robots-Tag':'noindex'}});
 if(request.method==='GET')return page('<h1>CoverageFit producer check</h1><p>One test to the configured producer only. No lead or email will be created.</p><form method="post"><label>Single-use check code <input name="code" autocomplete="off" maxlength="64"></label><button>Send one test SMS</button></form>');
 if(request.method!=='POST'||request.headers.get('origin')!=='https://coveragefit.com'||Number(request.headers.get('content-length'))>120)return reply(403);
 const code=new URLSearchParams(await request.text()).get('code');
 if(!code||await sha(code)!=='b8fbf6a9ae616b1f7ad5445969848a77f0e2f6d5b65df4a96b4006486c3af3dd')return reply(403);
 return page('<h1>Producer test</h1><p>'+await notifyProducer(env,'one-send-01-6e',true)+'</p>');
 }
 if(request.method!=='POST')return reply(405);
 if(!env.DH_RECEIPT_SECRET||!env.COVERAGEFIT_DB)return reply(503);
 const stamp=request.headers.get('x-dh-time'),mac=request.headers.get('x-dh-signature');
 if(!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>120000||!/^[a-f0-9]{64}$/.test(mac))return reply(403);
 if(Number(request.headers.get('content-length'))>768)return reply(413);
 const body=await request.text();if(body.length>768)return reply(413);
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.DH_RECEIPT_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(mac.match(/../g),h=>parseInt(h,16)),encoder.encode(stamp+'.'+body)))return reply(403);
 let p;try{p=JSON.parse(body)}catch{return reply(400)}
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
 if(record&&ctx.waitUntil&&new URL(request.url).origin==="https://coveragefit.com")ctx.waitUntil(notifyProducer(env,p.id));
 return reply(record?200:409)
 }catch{return reply(503)}
}
// Internal alerts only. No caller-supplied destinations, links or message text.
const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
function number(value){
 const digits=String(value||'').replace(/\D/g,'');
 return /^1?\d{10}$/.test(digits)?'+1'+digits.slice(-10):'';
}
async function notifyProducer(env,id,test=false){
 const db=env.COVERAGEFIT_DB;
 const update=(state,ref=null)=>db.prepare('UPDATE dh_sms_v1 SET state=?,provider_id=?,updated=unixepoch() WHERE request_id=?').bind(state,ref,id).run();
 try{
 const guard=test?"name='once' AND NOT EXISTS(SELECT 1 FROM dh_sms_gate_v1 WHERE name LIKE 'check:%') AND unixepoch()-since BETWEEN 0 AND 900":
 "name='live' AND EXISTS (SELECT 1 FROM dh_receipts_v1 WHERE request_id=? AND unixepoch(created_at)>since AND unixepoch()-unixepoch(created_at) BETWEEN 0 AND 240)";
 const args=test?[id]:[id,id];
 const row=await db.prepare(`INSERT OR IGNORE INTO dh_sms_v1(request_id,state)
 SELECT ?,CASE WHEN (SELECT count(*) FROM dh_sms_v1 WHERE created>unixepoch()-600 AND state!='limited')>=10
 OR (SELECT count(*) FROM dh_sms_v1 WHERE created>unixepoch()-86400 AND state!='limited')>=40 THEN 'limited' ELSE 'reserved' END
 FROM dh_sms_gate_v1 WHERE enabled=1 AND ${guard} RETURNING state`).bind(...args).first();
 if(!row||row.state!=='reserved')return 'skipped';
 const from=number(env.RINGCENTRAL_FROM_NUMBER),to=number(env.PRODUCER_ALERT_PHONE);
 if(!from||!to||await sha(from+'|'+to)!=='73f944ca390bd108340a6693a55a7c19fe5d1dc06de7a8f1b52c4b7a0bcbb48c'||!env.RINGCENTRAL_CLIENT_ID||!env.RINGCENTRAL_CLIENT_SECRET||!env.RINGCENTRAL_JWT_TOKEN){
 await update('configuration');return 'configuration'}
 const base='https://platform.ringcentral.com';
 const post=(path,authorization,type,body)=>fetch(base+path,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(6500),headers:{Authorization:authorization,'Content-Type':type},body});
 const auth=await post('/restapi/oauth/token','Basic '+btoa(env.RINGCENTRAL_CLIENT_ID+':'+env.RINGCENTRAL_CLIENT_SECRET),'application/x-www-form-urlencoded',new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:env.RINGCENTRAL_JWT_TOKEN}).toString());
 const token=auth.ok?(await auth.json()).access_token:null;
 if(!token){await update('auth_'+auth.status);return 'auth_failed'}
 if(test){
  let check='unknown';
  try{
   const get=async path=>{const r=await fetch(base+'/restapi/v1.0/account/~/extension/~/phone-number'+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(4000),redirect:'manual'});if(!r.ok)throw Error('status_'+r.status);return r.json()};
   const numbers=await get('');
   const line=numbers.records.find(n=>number(n.phoneNumber)===from);
   if(line&&/^\d+$/.test(line.id)){
    const data=await get('/'+line.id+'/sms-configuration');
    const info=data.smsCampaignInfo||{};
    check=[data.smsBrandInfo?.status,info.status,info.registrationTier,...(info.useCases||[]).map(v=>typeof v==='string'?v:v?.name||v?.type||'unknown'),...(info.useCases?.length?[]:['NoCategories'])].filter(v=>typeof v==='string'&&/^[a-zA-Z0-9 _-]{1,60}$/.test(v)).join(',')||'unavailable';
   }
  }catch(e){if(/^status_\d+$/.test(e.message))check=e.message}
  const claim=await db.prepare("INSERT OR IGNORE INTO dh_sms_gate_v1(name) VALUES (?) RETURNING name").bind('check:'+check).first();
  if(!claim||!check.startsWith('Verified,Confirmed')){await update('registration_check');return 'blocked'}
 }
 const text=test?'TEST ONLY. CoverageFit producer alert from 408-FARMERS. No real lead. No action needed.':'New website request. Check your CoverageFit desk. https://coveragefit.com/desk/';
 const res=await post('/restapi/v1.0/account/~/extension/~/sms','Bearer '+token,'application/json',JSON.stringify({from:{phoneNumber:from},to:[{phoneNumber:to}],text}));
 const data=await res.json().catch(()=>({}));
 const state=res.ok&&data.id?(['SendingFailed','DeliveryFailed'].includes(data.messageStatus)?'failed':'accepted'):res.ok?'uncertain':'http_'+res.status;
 await update(state,data.id?String(data.id):null);return state;
 }catch{await update('uncertain').catch(()=>{});return 'uncertain'}
}
