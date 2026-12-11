window.capture.onImage(data => document.querySelector('#screen').src = data);
const selection = document.querySelector('#selection');
let start, finished = false;
function rectangle(event) {
 const x=Math.min(innerWidth,Math.max(0,event.clientX)), y=Math.min(innerHeight,Math.max(0,event.clientY));
 return {x:Math.min(start.x,x),y:Math.min(start.y,y),width:Math.abs(start.x-x),height:Math.abs(start.y-y)};
}
function finish(rect) {
 if(finished)return;
 finished=true;
 window.capture.finish(rect).catch(()=>{ finished=false; });
}
document.addEventListener('pointerdown',event=>{
 if(event.button!==0 || !event.isPrimary)return;
 start={x:event.clientX,y:event.clientY};selection.style.display='none';
 document.body.setPointerCapture(event.pointerId);
});
document.addEventListener('pointermove',event=>{
 if(!start || !event.isPrimary)return;
 const r=rectangle(event);
 Object.assign(selection.style,{display:'block',left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});
});
document.addEventListener('pointerup',event=>{
 if(!start || !event.isPrimary)return;
 const r=rectangle(event);start=null;
 if(r.width>2 && r.height>2)finish({...r,viewWidth:innerWidth,viewHeight:innerHeight});
});
document.addEventListener('pointercancel',()=>{start=null;selection.style.display='none';});
document.addEventListener('keydown',event=>{if(event.key==='Escape')finish(null);});
