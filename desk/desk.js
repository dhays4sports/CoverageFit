'use strict';
const $=id=>document.getElementById(id);
const labels={inbox:'Record matched',valid:'Valid',invalid:'Invalid',attempt:'First attempt',reached:'Reached',eligible:'Eligible',quoted:'Quoted',bound:'Bound',lost:'Lost',opt_out:'Stop contact'};
const tags={"see1_01":"IG · 01 · Home quote gap","see1_02":"IG · 02 · Water deductible","see1_03":"IG · 03 · Lender proof","see1_04":"IG · 04 · Nonrenewal","see1_05":"IG · 05 · Bundle math","see1_06":"IG · 06 · Cheaper auto","ig12_0a": "IG · Organic · One contact", "ig12_0b": "IG · Organic · Compare the deductible", "ig12_1a": "IG · Profile90 · One contact", "ig12_1b": "IG · Profile90 · Compare the deductible", "ig12_2a": "IG · Engaged90 · One contact", "ig12_2b": "IG · Engaged90 · Compare the deductible", "ig12_3a": "IG · Broad · One contact", "ig12_3b": "IG · Broad · Compare the deductible","rt01_r1": "FB · Renewal · Organic video", "rt01_r2": "FB · Renewal · Broad", "rt01_r3": "FB · Renewal · Form return", "rt01_r4": "FB · Renewal · Video return", "rt01_b1": "FB · Buyer · Organic video", "rt01_b2": "FB · Buyer · Broad", "rt01_b3": "FB · Buyer · Form return", "rt01_b4": "FB · Buyer · Video return",renewal_a:'Facebook · Renewal A',renewal_b:'Instagram · Renewal B',buyer_guide:'Partner · Buyer guide',buyer_qr:'Local · Buyer QR',condo_post:'Instagram · Condo',auto_search:'Google · Household',partner_link:'Partner link',unattributed:'Unattributed',unrecognized:'Unrecognized'};
const tips={inbox:'Verify the full request ID, permission and requested channel in AgencyZoom or the Farmers inbox. Acceptance alone is insufficient.',valid:'Confirm the request, permission and contact method. Check for repeats and suppression in agency records.',invalid:'Close this invalid request. Confirm the reason in agency records.',attempt:'Record only after the first permitted outreach. No message will be sent.',reached:'Confirm a two-way conversation took place.',eligible:'Record an eligibility determination already made by the producer.',quoted:'Confirm the agency produced an actual quote.',bound:'Confirm the agency recorded bound coverage. This closes the request.',lost:'Confirm the opportunity is closed without a sale.',opt_out:'Honor the stop immediately in agency records. This flag only closes this request. It cannot suppress other requests.'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const has=(r,k)=>r.events.includes(k),count=(rs,k)=>rs.filter(r=>has(r,k)).length;
const closed=r=>['opt_out','invalid','lost','bound'].some(k=>has(r,k));
const stage=r=>Object.keys(labels).reverse().find(k=>has(r,k));
const state=r=>labels[stage(r)]||(r.notification==='accepted'?'Match record':'Check delivery');
const due=r=>!closed(r)&&!['attempt','reached','eligible','quoted'].some(k=>has(r,k));
const pt=t=>new Date(t).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT';
let rows=[],token='',demo=false,selected='',report=false,filter='open',days=30,epoch=0,timer,loaded;
const active=()=>{clearTimeout(timer);if(token)timer=setTimeout(lock,15*60000)};
function lock(){
 epoch++;token='';demo=false;rows=[];selected='';report=false;filter='open';days=30;clearTimeout(timer);
 $('key').value='';$('desk').hidden=$('lock').hidden=true;$('gate').hidden=false;$('state').textContent='Private workspace';
 $('confirm').close();$('save').onclick=null;$('save').disabled=false;
 for(const id of ['output','metrics','notice','title','explain','asof'])$(id).textContent='';
}
function examples(){
 return ['','inbox','inbox,valid','inbox,valid,attempt','inbox,valid,attempt,reached,eligible,quoted','inbox,valid,attempt,reached,eligible,quoted,bound','inbox,invalid','inbox,valid,attempt,lost','inbox,valid,attempt,reached,quoted'].map((s,i)=>{
 const t=Date.now()-(i+1)**2*3600000;
 return {id:'SAMPLE-000'+i,tag:['renewal_a','buyer_guide','condo_post'][i%3],topic:['renewal','buyer','condo'][i%3],journey:i%3?'value':'review',method:['email','call','text'][i%3],timing:i<2?'urgent':'month',notification:i?'accepted':'uncertain',created:new Date(t).toISOString(),attempted:s.includes('attempt')?new Date(t+(5+i)*60000).toISOString():null,events:s?s.split(','):[]}
 })
}
async function api(data){
 const response=await fetch('/api/lead/desk',{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error(({401:'Access denied. Check the producer token.',409:'Record changed or transition unavailable. Refresh first.',507:'Pilot limit reached. Request a larger report.'})[response.status]||'Desk unavailable. Check AgencyZoom and the Farmers inbox.');
 return response.json()
}
function flagUnmatched(){
 if(!token||demo||$('desk').hidden)return;
 const missing=rows.filter(r=>!closed(r)&&!has(r,'inbox'));
 const risk=missing.filter(r=>r.notification!=='accepted'||r.timing==='urgent'||Date.now()-Date.parse(r.created)>=15*60000);
 $('notice').textContent=missing.length?
  missing.length+' awaiting record verification. Immediate review · '+risk.length+' (urgent, delivery uncertain or 15+ minutes old). Open Work queue → Match record. Compare full IDs and escalate unmatched requests before contacting anyone.':'';
}
setInterval(flagUnmatched,60000);
async function refresh(){
 const gen=++epoch;
 try{
 const data=demo?rows:(await api({})).rows.map(r=>({...r,events:r.stages?r.stages.split(','):[]}));
 if(gen!==epoch)return;rows=data;loaded=Date.now();active();
 $('desk').hidden=$('lock').hidden=false;$('gate').hidden=true;
 $('notice').textContent=demo?'Practice mode · Fictional requests only. Changes stay in this tab.':'';
 $('state').textContent=demo?'Sample data':'Live · Private';$('refresh').textContent=demo?'Reset sample':'↻ Refresh';flagUnmatched();render()
 }catch(e){if(gen===epoch){lock();$('notice').textContent=e.message}}
}
function render(){
 $('work').setAttribute('aria-pressed',!report);$('report').setAttribute('aria-pressed',report);
 $('asof').textContent='Snapshot · '+pt(loaded);
 if(report)return analytics();
 const open=rows.filter(r=>!closed(r)),urgent=r=>r.timing==='urgent';
 const groups={open,urgent:open.filter(urgent),match:open.filter(r=>!has(r,'inbox')),new:open.filter(due),follow:open.filter(r=>!due(r)),closed:rows.filter(closed),all:rows};
 metrics([['Open',open.length],['Urgent',groups.urgent.length],['Match record',groups.match.length],['Awaiting first touch',groups.new.length]]);
 const list=groups[filter].sort((a,b)=>Number(urgent(b))-Number(urgent(a))||Number(due(b))-Number(due(a))||a.created.localeCompare(b.created));
 const r=list.find(x=>x.id===selected)||list[0];selected=r?.id||'';
 $('output').innerHTML='<div class="split"><article><div class="row"><h2>Requests · '+list.length+'</h2><select aria-label="Filter requests" id="filter">'+Object.entries({open:'Open',urgent:'Urgent',match:'Match record',new:'Awaiting first touch',follow:'Follow-up',closed:'Closed',all:'All requests'}).map(([k,v])=>'<option value="'+k+'" '+(filter===k?'selected':'')+'>'+v+'</option>').join('')+'</select></div><div class="list">'+(list.map((x,i)=>'<button class="item" data-i="'+i+'" aria-pressed="'+(x===r)+'"><span class="row">'+esc(x.topic.toUpperCase())+' · '+esc(x.method)+'<span class="pill">'+esc(state(x))+'</span></span><small>'+(urgent(x)?'Urgent · ':'')+pt(x.created)+' · '+esc(x.id.slice(-7))+'</small></button>').join('')||'<p>No requests in this view.</p>')+'</div></article><article id="detail">'+(r?detail(r):'<h2>Queue clear</h2><p>Check the Farmers inbox for unmatched requests before handoff. Direct calls and texts are tracked separately.</p>')+'</article></div>';
 $('filter').onchange=e=>{filter=e.target.value;selected='';render()};
 document.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{const scroll=document.querySelector('.list').scrollTop;selected=list[b.dataset.i].id;render();document.querySelector('.list').scrollTop=scroll;if(innerWidth<=760)$('detail').scrollIntoView()});
 document.querySelectorAll('[data-stage]').forEach(b=>b.onclick=()=>confirmEvent(r,b.dataset.stage));
 if($('copy'))$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(r.id);if(selected===r.id)$('copy').textContent='Copied'}catch{$('copy').textContent='Select ID manually'}};
}
function recovery(r){
 if(demo||closed(r)||has(r,'inbox'))return '';
 const code='DH-'+r.id.slice(-12);
 return '<section aria-label="Missing notification"><h3>Missing the email?</h3><p>Search the subject for <strong>'+esc(code)+'</strong> in Farmers and check Junk separately. For older mail use the time and topic.</p><p>Authorized producer only · <a href="https://resend.com/emails" target="_blank" rel="noopener noreferrer">Open Resend sent mail</a>. Find the sent copy. Match the full request ID, recipient, permission and requested channel before using an approved agency record.</p><p class="sub">A sent copy does not confirm inbox delivery. Check duplicates and opt-outs first. If unavailable, escalate the ID. Never guess contact details.</p></section>';
}
function detail(r){
 const options=closed(r)?[]:!has(r,'inbox')?['inbox']:!has(r,'valid')?['valid','invalid']:['attempt','reached','eligible','quoted',...(has(r,'quoted')?['bound']:[]),'lost'].filter(k=>!has(r,k));
 if(!has(r,'opt_out'))options.push('opt_out');
 const hint=closed(r)?'Closed. Check agency records before any further action.':!has(r,'inbox')?tips.inbox:!has(r,'valid')?tips.valid:'Check permission, callback window and suppression in Farmers records. Record only completed actions.';
 return (r.crm?'<p><strong>AgencyZoom · '+esc(r.crm)+'</strong> · <a href="https://app.agencyzoom.com/referral/pipeline?workflowId=119381" target="_blank" rel="noopener noreferrer">Digital Acquisition</a><br>Check the lead note for the full request ID. A duplicate may leave an older lead unchanged. If missing, check email and escalate. Do not blindly resubmit.</p>':'')+'<div class="row"><span class="eyebrow">'+esc(state(r))+'</span><span class="pill">'+esc(r.timing)+'</span></div><h2>'+esc(r.topic)+' · '+esc(r.journey)+'</h2><p>'+esc(tags[r.tag]||r.tag)+'<br>Preferred contact · '+esc(r.method)+' · '+pt(r.created)+'</p><div class="id">'+esc(r.id)+'</div><button id="copy">Copy ID</button><p class="sub">Email provider · '+esc(r.notification)+'</p>'+recovery(r)+'<hr><p>'+esc(hint)+'</p><small>Recorded milestones</small><p>'+Object.keys(labels).filter(k=>has(r,k)).map(k=>labels[k]).join(' · ')+'</p><div class="buttons">'+options.map((k,i)=>'<button data-stage="'+k+'" class="'+(k==='opt_out'?'stop':i?'':'primary')+'">'+labels[k]+'</button>').join('')+'</div><p class="sub">Logging only. Nothing is sent to the prospect.</p>'
}
function confirmEvent(r,k){
 const gen=epoch;$('title').textContent=labels[k]+' · '+r.id.slice(-7);$('explain').textContent=tips[k]+' Entries are permanent in live mode.';$('confirm').showModal();
 $('save').onclick=async()=>{
 if(gen!==epoch)return;$('save').disabled=true;
 try{
 if(demo){r.events.push(k);if(k==='attempt')r.attempted=new Date().toISOString()}
 else await api({id:r.id,stage:k,version:r.events.length});
 if(gen!==epoch)return;$('confirm').close();await refresh()
 }catch(e){if(gen===epoch){$('confirm').close();$('notice').textContent='Check the latest record before retrying. '+e.message;window.scrollTo(0,0)}}
 finally{$('save').disabled=false}
 }
}
function metrics(items){$('metrics').innerHTML=items.map(([l,v])=>'<div class="metric"><small>'+l+'</small><b>'+v+'</b></div>').join('')}
function analytics(){
 const group=rows.filter(r=>!days||Date.parse(r.created)>=loaded-days*86400000),rate=(n,d)=>d?(n*100/d).toFixed(1)+'%':'—';
 const values=rs=>[rs.length,...['inbox','valid','attempt','reached','eligible','quoted','bound'].map(k=>count(rs,k)),rate(count(rs,'bound'),rs.length)];
 const times=group.filter(r=>r.attempted).map(r=>(Date.parse(r.attempted)-Date.parse(r.created))/60000).sort((a,b)=>a-b),n=times.length;
 metrics([['Requests',group.length],['Reached / requests',rate(count(group,'reached'),group.length)],['Quoted / requests',rate(count(group,'quoted'),group.length)],['Bound / requests',rate(count(group,'bound'),group.length)]]);
 const line=(label,rs)=>'<tr><td>'+esc(label)+'</td>'+values(rs).map(v=>'<td>'+v+'</td>').join('')+'</tr>';
 $('output').innerHTML='<article><div class="row"><h2>Campaign performance</h2><select id="days" aria-label="Request window">'+[7,30,90,0].map(x=>'<option value="'+x+'" '+(x===days?'selected':'')+'>'+(x?'Last '+x+' days':'All time')+'</option>').join('')+'</select></div><p class="sub">Grouped by original link. Includes all requests received in the window and milestones logged through this snapshot.</p><div class="scroll"><table><thead><tr>'+['Campaign','Requests','Matched','Valid','Attempt','Reached','Eligible','Quoted','Bound','Bind rate'].map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+[...new Set(group.map(x=>x.tag))].sort().map(t=>line(tags[t]||t,group.filter(x=>x.tag===t))).join('')+line('Total',group)+'</tbody></table></div><hr><p>Median time to logged first attempt · <b>'+(n?Math.round((times[Math.floor(n/2)]+times[Math.floor((n-1)/2)])/2)+' min':'—')+'</b> across '+n+' attempts</p><p class="sub">Late entries inflate response time. Each milestone counts independently. Missing entries do not establish a failed sale. Multiple requests may belong to one household. Profitability requires separate cost, household and commission records.</p></article>';
 $('days').onchange=e=>{days=Number(e.target.value);render()}
}
$('login').onsubmit=e=>{e.preventDefault();token=$('key').value.trim();$('key').value='';refresh()};
$('demo').onclick=()=>{lock();demo=true;rows=examples();refresh()};
$('refresh').onclick=()=>{if(demo)rows=examples();refresh()};
$('cancel').onclick=()=>$('confirm').close();$('lock').onclick=lock;
$('work').onclick=()=>{report=false;render()};$('report').onclick=()=>{report=true;render()};
for(const event of ['pointerdown','keydown'])document.addEventListener(event,active);
window.addEventListener('pagehide',lock);
