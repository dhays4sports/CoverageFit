(()=>{
const panel=$('pushBox'),note=$('pushNote'),test=$('pushTest'),off=$('pushOff'),confirmBtn=$('pushConfirm');
let pub,reg,endpoint='',busy=false;
const standalone=()=>navigator.standalone||matchMedia('(display-mode: standalone)').matches;
const rpc=async(action,extra={})=>{
 const result=await fetch('/api/lead/push',{method:'POST',credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...extra})});
 if(!result.ok)throw Error('Reconnect to the live desk and try again.');
 const data=await result.json();
 if(data.error)throw Error(data.error);
 return data;
};
async function run(fn){
 if(!token||demo||busy)return;
 busy=true;test.disabled=off.disabled=confirmBtn.disabled=true;
 try{await fn()}catch(e){note.textContent=e.message||'Check notification permissions.'}
 finally{busy=false;test.disabled=off.disabled=confirmBtn.disabled=false}
}
async function init(){
 panel.hidden=demo||!token;
 if(panel.hidden)return;
 test.hidden=off.hidden=confirmBtn.hidden=true;
 note.textContent='Checking alert settings…';
 await run(async()=>{
 const ready=standalone()&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 if(ready){
 await navigator.serviceWorker.register('/desk/sw.js',{scope:'/desk/'});
 reg=await navigator.serviceWorker.ready;
 endpoint=(await reg.pushManager.getSubscription())?.endpoint||'';
 }
 const d=await rpc('status',{endpoint});pub=d.pub;
 off.hidden=!d.enabled&&!d.tested;
 test.hidden=!ready||(d.enabled&&!d.match);
 confirmBtn.hidden=!(d.tested&&d.match&&!d.enabled);
 note.textContent=d.enabled?(d.match?'Live alerts are on for this iPhone.':'Alerts are paired to another installation. Turn them off to switch phones.'):
 !ready?'In iPhone Safari, tap Share → Add to Home Screen. Open the new icon and sign in.':
 d.match&&d.tested?'If you saw the test, confirm below within ten minutes.':'Send a test to this iPhone. Only a generic alert appears on your lock screen.';
 });
}
test.onclick=()=>run(async()=>{
 const permission=await Notification.requestPermission();
 if(permission!=='granted')throw Error('Allow notifications for CoverageFit in iPhone Settings, then retry.');
 const key=Uint8Array.from(atob(pub.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
 let sub=await reg.pushManager.getSubscription();
 if(sub&&sub.options.applicationServerKey&&key.some((n,i)=>new Uint8Array(sub.options.applicationServerKey)[i]!==n)){await sub.unsubscribe();sub=null}
 sub=sub||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 endpoint=sub.endpoint;
 const result=await rpc('test',{subscription:sub.toJSON()});
 if(!result.tested)throw Error('Test interrupted. Please retry.');
 note.textContent='Look for “CoverageFit test” in Notification Center. Confirm only if you saw it.';
 confirmBtn.hidden=off.hidden=false;
});
confirmBtn.onclick=()=>run(async()=>{
 const d=await rpc('confirm',{endpoint});
 if(!d.enabled)throw Error('Send a fresh test before confirming.');
 note.textContent='Live alerts are on for this iPhone.';confirmBtn.hidden=true;off.hidden=false;
});
off.onclick=()=>run(async()=>{
 if(!window.confirm('Stop producer push alerts on the paired phone?'))return;
 await rpc('off');off.hidden=confirmBtn.hidden=true;
 note.textContent='Live alerts are off.';test.hidden=!reg;
 if(reg)await (await reg.pushManager.getSubscription())?.unsubscribe();
});
new MutationObserver(()=>{if(!$('desk').hidden)init();else panel.hidden=true}).observe($('desk'),{attributes:true,attributeFilter:['hidden']});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data==='refresh'&&token&&!demo&&!$('confirm').open)refresh()});
})();
