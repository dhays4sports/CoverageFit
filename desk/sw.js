// No fetch handler and no offline caching of the desk.
self.addEventListener('push',event=>{
 const test=event.data?.text()==='test';
 event.waitUntil(self.registration.showNotification(test?'CoverageFit test':'New website request',{
 body:test?'Test only. Open the desk to confirm your alert.':'Open your CoverageFit desk to review.',
 icon:'/desk/icon.png'
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const url=new URL('/desk/',self.location.origin).href;
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const desk=tabs.find(t=>t.url===url);
  if(desk){await desk.focus();desk.postMessage('refresh');return}
  await self.clients.openWindow(url);
 })());
});
