// RFC 8291, 8188 and 8292. Only Apple Web Push is accepted.
const C=crypto.subtle,bytes=s=>new TextEncoder().encode(s),rand=n=>crypto.getRandomValues(new Uint8Array(n));
const join=(...a)=>new Uint8Array(a.flatMap(b=>[...b]));
const enc=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const dec=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
const digest=async s=>enc(await C.digest('SHA-256',bytes(s)));
const ec={name:'ECDSA',namedCurve:'P-256'},dh={name:'ECDH',namedCurve:'P-256'};
async function derive(key,salt,info,n){
 const base=await C.importKey('raw',key,'HKDF',false,['deriveBits']);
 return new Uint8Array(await C.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},base,n*8));
}
async function protect(env,kind,input,read=false){
 const key=await C.importKey('raw',await derive(bytes(env.DH_RECEIPT_SECRET),bytes('coveragefit.com/desk/'),bytes('push-v1/'+kind),32),'AES-GCM',false,['encrypt','decrypt']);
 const raw=read?dec(input):rand(12),iv=raw.slice(0,12),params={name:'AES-GCM',iv};
 if(read)return JSON.parse(new TextDecoder().decode(await C.decrypt(params,key,raw.slice(12))));
 return enc(join(iv,new Uint8Array(await C.encrypt(params,key,bytes(JSON.stringify(input))))));
}
const get=db=>db.prepare('SELECT * FROM dh_push_device_v1 WHERE slot=1').first();
async function setup(env){
 const db=env.COVERAGEFIT_DB;
 let row=await get(db);
 if(!row){
  const pair=await C.generateKey(ec,true,['sign','verify']);
  const signing=await protect(env,'key',{secret:await C.exportKey('jwk',pair.privateKey),pub:enc(await C.exportKey('raw',pair.publicKey))});
  await db.prepare('INSERT OR IGNORE INTO dh_push_device_v1(slot,signing) VALUES(1,?)').bind(signing).run();
  row=await get(db);
 }
 return row;
}
function valid(s){
 return typeof s?.endpoint==='string'&&/^https:\/\/(?:[a-z0-9-]+\.)*push\.apple\.com\/[A-Za-z0-9_~.\/-]{12,1024}$/.test(s.endpoint)
 &&/^[\w-]{87}$/.test(s.keys?.p256dh)&&dec(s.keys.p256dh)[0]===4&&/^[\w-]{22}$/.test(s.keys?.auth);
}
async function send(env,row,sub,kind){
 if(!valid(sub))throw Error('device');
 const signer=await protect(env,'key',row.signing,true);
 const privateKey=await C.importKey('jwk',signer.secret,ec,false,['sign']);
 const aud=new URL(sub.endpoint).origin;
 const input=[{typ:'JWT',alg:'ES256'},{aud,exp:Math.floor(Date.now()/1000)+3600,sub:'mailto:dylan@dylanhaysbert.com'}].map(x=>enc(bytes(JSON.stringify(x)))).join('.');
 const jwt=input+'.'+enc(await C.sign({name:'ECDSA',hash:'SHA-256'},privateKey,bytes(input)));
 const ua=dec(sub.keys.p256dh),peer=await C.importKey('raw',ua,dh,false,[]);
 const pair=await C.generateKey(dh,true,['deriveBits']),pub=new Uint8Array(await C.exportKey('raw',pair.publicKey));
 const secret=await C.deriveBits({name:'ECDH',public:peer},pair.privateKey,256);
 const ikm=await derive(secret,dec(sub.keys.auth),join(bytes('WebPush: info\0'),ua,pub),32);
 const salt=rand(16),info=s=>bytes('Content-Encoding: '+s+'\0');
 const cek=await C.importKey('raw',await derive(ikm,salt,info('aes128gcm'),16),'AES-GCM',false,['encrypt']);
 const iv=await derive(ikm,salt,info('nonce'),12);
 const cipher=await C.encrypt({name:'AES-GCM',iv},cek,join(bytes(kind),[2]));
 const body=join(salt,[0,0,16,0,65],pub,new Uint8Array(cipher));
 const res=await fetch(sub.endpoint,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{
 'Content-Type':'application/octet-stream','Content-Encoding':'aes128gcm','TTL':kind==='test'?'120':'1800','Urgency':'high',
 Authorization:'vapid t='+jwt+', k='+signer.pub},body});
 return res.status;
}
export async function manage(env,p){
 const db=env.COVERAGEFIT_DB,row=await setup(env);
 if(p.action==='off'){
  await db.prepare('UPDATE dh_push_device_v1 SET device=NULL,digest=NULL,enabled=NULL,tested=NULL WHERE slot=1').run();
  return {off:true};
 }
 if(p.action==='status')return {pub:(await protect(env,'key',row.signing,true)).pub,enabled:!!row.enabled,match:!!row.digest&&row.digest===await digest(p.endpoint||''),tested:!!row.tested};
 if(p.action==='confirm'){
  const result=await db.prepare('UPDATE dh_push_device_v1 SET enabled=unixepoch() WHERE slot=1 AND digest=? AND tested>=unixepoch()-600 RETURNING slot').bind(await digest(p.endpoint||'')).first();
  return {enabled:!!result};
 }
 if(p.action!=='test'||!valid(p.subscription))return {error:'Use the CoverageFit Home Screen app on iPhone.'};
 const sub=p.subscription,id=await digest(sub.endpoint);
 if(row.enabled&&row.digest!==id)return {error:'Turn off the previous device before switching phones.'};
 const slot=await db.prepare('UPDATE dh_push_device_v1 SET last_test=unixepoch() WHERE slot=1 AND (last_test IS NULL OR last_test<=unixepoch()-30) AND (enabled IS NULL OR digest=?) RETURNING last_test').bind(id).first();
 if(!slot)return {error:'Please wait 30 seconds before testing again.'};
 const status=await send(env,row,sub,'test');
 if(status!==201&&status!==202)return {error:'Apple did not accept the test. Check permissions and try again.'};
 const saved=await db.prepare('UPDATE dh_push_device_v1 SET device=?,digest=?,tested=unixepoch() WHERE slot=1 AND last_test=? RETURNING slot').bind(await protect(env,'device',{endpoint:sub.endpoint,keys:{p256dh:sub.keys.p256dh,auth:sub.keys.auth}}),id,slot.last_test).first();
 return {tested:!!saved};
}
export async function alertDesk(env,id){
 const db=env.COVERAGEFIT_DB;
 try{
 const row=await get(db);
 if(!row?.enabled)return;
 const claim=await db.prepare(`INSERT OR IGNORE INTO dh_push_log_v1(request_id)
 SELECT request_id FROM dh_receipts_v1 WHERE request_id=? AND unixepoch(created_at)>=? AND unixepoch(created_at)>=unixepoch()-240
 AND (SELECT count(*) FROM dh_push_log_v1 WHERE stamp>unixepoch()-600)<10 RETURNING request_id`).bind(id,row.enabled).first();
 if(!claim)return;
 let state='unknown';
 try{
 const status=await send(env,row,await protect(env,'device',row.device,true),'lead');
 state=[201,202].includes(status)?'accepted':'http_'+status;
 if([404,410].includes(status))await db.prepare('UPDATE dh_push_device_v1 SET device=NULL,digest=NULL,tested=NULL,enabled=NULL WHERE slot=1 AND digest=?').bind(row.digest).run();
 }catch{}
 await db.prepare('UPDATE dh_push_log_v1 SET state=? WHERE request_id=?').bind(state,id).run();
 }catch{console.warn('Desk push unavailable')}
}
