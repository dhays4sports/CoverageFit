const {app,BrowserWindow,ipcMain,globalShortcut,desktopCapturer,screen,clipboard,dialog,safeStorage,Tray,Menu,nativeImage,net}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const crypto = require('node:crypto');
const { model: pilotModel, reservePilotRequest } = require('./pilot-budget');
const ownerOrigin = 'https://coveragefit.com';
const ownerWorkspace = 'virginia-tam:dylan-haysbert';
const {Store,buildRequest,responseText}=require('./core');
const {SharedProfiles,origin:profileOrigin}=require('./shared-profile');
let win,tray,store,shared,quitting=false,capturing=false,captureSession=null,busy=new Set();
const {frameSelection,panelBounds}=require('./selection');
let workspaceBounds, workspaceMaximized, compact=false, pendingFrame=null;
function expand(){
 if(capturing&&!captureSession?.finished)return;
 if(compact){
  win.setAlwaysOnTop(false);win.setMinimumSize(980,650);win.setBounds(workspaceBounds);
  if(workspaceMaximized)win.maximize();
  compact=false;win.webContents.send('command','workspace');
 }
 show();
}
function floatAt(bounds){
 if(!compact){workspaceMaximized=win.isMaximized();workspaceBounds=win.getNormalBounds();}
 if(win.isMaximized())win.unmaximize();
 win.setMinimumSize(1,1);win.setBounds(bounds);win.setAlwaysOnTop(true);compact=true;
}
const appDir=()=>app.getPath('userData');
function key(){const file=path.join(appDir(),'credential.bin');if(!fs.existsSync(file))return process.env.OPENAI_API_KEY||'';if(!safeStorage.isEncryptionAvailable())throw Error('Windows credential encryption is unavailable.');return safeStorage.decryptString(fs.readFileSync(file));}
function sharedConfig(){const origin=store.data.settings.profileOrigin||'';const file=path.join(appDir(),origin===ownerOrigin?'owner-profile-credential.bin':'profile-credential.bin');if(!origin||!fs.existsSync(file))return {origin,token:''};if(!safeStorage.isEncryptionAvailable())throw Error('Secure credential storage is unavailable.');const c=JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));return {origin,token:c.origin===origin?c.token:''};}
function ownerCredential() {
 const file = path.join(appDir(), 'owner-profile-credential.bin');
 if (!safeStorage.isEncryptionAvailable()) throw Error('Secure Windows credential storage is unavailable.');
 if (fs.existsSync(file)) return JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
 const value = { origin: ownerOrigin, token: crypto.randomBytes(32).toString('hex') };
 fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify(value)), { mode: 0o600, flag: 'wx' });
 return value;
}

async function connectOwnerWorkspace() {
 const credential = ownerCredential();
 const client = new SharedProfiles(() => credential, (...args) => net.fetch(...args));
 const result = await client.search();
 if (result.workspace !== ownerWorkspace) throw Error('CoverageFit returned an unexpected workspace.');
 store.data.settings.profileOrigin = ownerOrigin;
 store.save();
 return status();
}
async function previewSignIn(value){
 const backend=profileOrigin(value);if(!new URL(backend).hostname.endsWith('.coveragefit.pages.dev'))throw Error('Preview sign-in requires your isolated CoverageFit Pages preview origin.');
 const signIn=new BrowserWindow({width:760,height:850,parent:win,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});signIn.setMenu(null);signIn.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 let checking=false,done=false;
 signIn.webContents.on('will-navigate',(event,url)=>{try{const u=new URL(url);if(u.origin!==backend&&u.origin!=='https://coveragefit-pages.cloudflareaccess.com')event.preventDefault();}catch{event.preventDefault();}});
 return new Promise((resolve,reject)=>{signIn.on('closed',()=>{if(!done)reject(Error('Preview sign-in closed without a confirmed connection. Existing drafts and credentials are preserved.'));});
 signIn.webContents.on('did-finish-load',async()=>{if(checking||done)return;let u;try{u=new URL(signIn.webContents.getURL());}catch{return;}if(u.origin!==backend)return;checking=true;try{
 const response=await net.fetch(backend+'/api/shared-workspace-connect',{credentials:'include',redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)return;const data=await response.json();if(data.ok!==true||data.origin!==backend||!data.workspace?.startsWith('preview:shared-workspace:')||typeof data.desktopToken!=='string'||data.desktopToken.length<32)return;
 if(!safeStorage.isEncryptionAvailable())throw Error('Secure Windows credential storage is unavailable.');fs.writeFileSync(path.join(appDir(),'profile-credential.bin'),safeStorage.encryptString(JSON.stringify({origin:backend,token:data.desktopToken})),{mode:0o600});store.data.settings.profileOrigin=backend;store.save();done=true;signIn.close();resolve(status());
 }catch{if(!signIn.isDestroyed())signIn.setTitle('Preview connection unavailable — close and retry');}finally{checking=false;}});
 signIn.loadURL(backend+'/agent/workspace/?example=1').catch(()=>{if(!done){done=true;signIn.close();reject(Error('Preview sign-in could not load. Existing drafts are preserved.'));}});
 });
}
function show(){if(capturing&&!captureSession?.finished)return;win.show();win.focus();}
function ready(){if(!win.isDestroyed())win.webContents.send('command','refresh');}
function status(){return {configured:!!(process.env.OPENAI_API_KEY||fs.existsSync(path.join(appDir(),'credential.bin'))),model:store.data.settings.model,dataPath:appDir(),profileOrigin:store.data.settings.profileOrigin||'',profileConfigured:!!sharedConfig().token,shortcut:globalShortcut.isRegistered('CommandOrControl+Shift+Space')};}
function guard(event){const f=event.senderFrame;if(event.sender!==win.webContents||f!==win.webContents.mainFrame||!f||f.url!==require('node:url').pathToFileURL(path.join(__dirname,'index.html')).href)throw Error('Unauthorized window.');}
async function capture(mode='legacy'){
 if(capturing||busy.size||pendingFrame)return;
 if(BrowserWindow.getAllWindows().some(other=>other!==win&&other.isVisible()))return;
 capturing=true;const wasVisible=win.isVisible();win.hide();
 try {
  await new Promise(r=>setTimeout(r,220));
  const display=screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:Math.round(display.size.width*display.scaleFactor),height:Math.round(display.size.height*display.scaleFactor)}});
  const source=sources.find(s=>s.display_id===String(display.id))||(sources.length===1&&screen.getAllDisplays().length===1?sources[0]:null);if(!source||source.thumbnail.isEmpty())throw Error('Screen capture is unavailable. Try Win+Shift+S, then Paste image.');
  const image=source.thumbnail;
  const overlay=new BrowserWindow({x:display.bounds.x,y:display.bounds.y,width:display.bounds.width,height:display.bounds.height,frame:false,alwaysOnTop:true,skipTaskbar:true,resizable:false,webPreferences:{preload:path.join(__dirname,'capture-preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  const session={overlay,image,display,wasVisible,mode};captureSession=session;
  overlay.on('closed',()=>{if(captureSession===session){captureSession=null;capturing=false;}});
  overlay.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  overlay.webContents.on('will-navigate',event=>event.preventDefault());overlay.setMenu(null);overlay.setBounds(display.bounds);await overlay.loadFile(path.join(__dirname,'capture.html'));overlay.focus();
  overlay.webContents.send('screen-image',image.toDataURL());
 }catch(e){captureSession?.overlay.destroy();captureSession=null;capturing=false;if(wasVisible)show();dialog.showErrorBox('Screenshot unavailable',e.message);}
}
ipcMain.handle('capture-result',(event,rect)=>{
 const s=captureSession;if(!s||event.sender!==s.overlay.webContents||event.senderFrame!==event.sender.mainFrame||s.finished)throw Error('Invalid capture.');
 if(!rect){s.finished=true;s.overlay.close();if(s.wasVisible)show();return;}
 const current=screen.getAllDisplays().find(d=>d.id===s.display.id);
 if(!current||current.scaleFactor!==s.display.scaleFactor||JSON.stringify(current.bounds)!==JSON.stringify(s.display.bounds)||
    rect.viewWidth!==s.display.bounds.width||rect.viewHeight!==s.display.bounds.height){
  s.finished=true;s.overlay.close();if(s.wasVisible)show();throw Error('Display layout changed. Capture again.');
 }
 const selection=frameSelection(rect,s.display.bounds,s.image.getSize());
 const dataUrl=s.image.crop(selection.pixels).toDataURL();
 s.finished=true;s.overlay.close();
 if(s.mode==='legacy'){expand();win.webContents.send('capture-ready',dataUrl);return;}
 pendingFrame={dataUrl,selection};
 floatAt(panelBounds(selection.region,s.display.workArea));
 win.webContents.send('command',{type:'frame',continueThread:s.mode==='add'});show();
});
async function analyze(tid,review){
 if(busy.has(tid))throw Error('This thread is already processing.');const apiKey=key();if(!apiKey)throw Error('Open Settings to connect your existing OpenAI key.');
 busy.add(tid);try{const t=store.thread(tid);if(t.reviews.some(r=>r.status==='pending'&&r.sharedAttempt))throw Error('Resolve the pending shared-profile approval before continuing this thread.');if(review&&!t.prospectId)throw Error('Choose a prospect before reviewing profile updates.');if(t.prospectId&&store.prospect(t.prospectId).shared)await shared.refresh(store,store.prospect(t.prospectId),t.sharedOpportunityId||null);if(review&&t.prospectId&&store.prospect(t.prospectId).shared&&!t.sharedOpportunityId)throw Error('Select the policy or opportunity this update belongs to in the shared profile panel.');if(t.sharedOpportunityId&&!store.prospect(t.prospectId).sharedContext.links.some(l=>l.opportunityId===t.sharedOpportunityId))throw Error('This thread’s opportunity link changed. Select the correct opportunity before continuing.');const payload=buildRequest(store,tid,review);
 let settlePilotUsage;
 if (sharedConfig().origin === ownerOrigin) {
  payload.model = pilotModel;
  settlePilotUsage = reservePilotRequest(appDir(), payload);
 }
 const res=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(120000),redirect:'error'});
 if(!res.ok){const messages={401:'Your OpenAI key was not accepted. Check Settings.',403:'Your OpenAI project does not have access.',429:'OpenAI usage or rate limit reached. Check your API billing or retry later.'};throw Error(messages[res.status]||`OpenAI request failed (${res.status}). Your inputs are saved. Check the model name and try again.`);}
 const body=await res.json();settlePilotUsage?.(body.usage);const answer=responseText(body);if(review){let parsed;try{parsed=JSON.parse(answer);}catch{throw Error('Could not read the proposed updates. Please retry.');}const reviewRecord=store.makeReview(tid,parsed.items);if(t.prospectId&&store.prospect(t.prospectId).shared){reviewRecord.sharedVersion=store.prospect(t.prospectId).shared.version;reviewRecord.sharedOpportunityId=t.sharedOpportunityId;store.save();}}else store.addMessage(tid,'assistant',answer);
 return store.snapshot();
 }catch(e){if(e.name==='TimeoutError'||e.name==='AbortError')throw Error('Request timed out. Your screenshot and instruction are saved. Retry when ready.');throw e;}finally{busy.delete(tid);}
}
ipcMain.handle('desk',async(event,action,a={})=>{
 guard(event);switch(action){
 case 'frameDiscard':pendingFrame=null;return true;
 case 'framePreview':return pendingFrame?.dataUrl;
 case 'frameAttach':{
  if(!pendingFrame||busy.has(a.tid))throw Error('No available frame.');
  const {dataUrl,selection}=pendingFrame;
  store.addCapture(a.tid,dataUrl,'Framed screenshot',selection);
  pendingFrame=null;return store.snapshot();
 }
 case 'addFrame':await capture('add');return true;
 case 'expand':expand();return true;
 case 'state':return {data:store.snapshot(),status:status()};
 case 'newProspect':if(store.data.settings.profileOrigin)throw Error('Create or link customers in CoverageFit, then use Find shared prospect. Local profile creation is disabled for this connected workspace.');store.newProspect(a.name,a.details);return store.snapshot();
 case 'newThread':return store.newThread(a.title,a.prospectId);
 case 'link':if(busy.has(a.tid))throw Error('Wait for this thread to finish processing.');store.link(a.tid,a.pid);return store.snapshot();
 case 'draft':{const t=store.thread(a.tid);if(typeof a.body!=='string'||a.body.length>40000)throw Error('Instruction is too long.');t.draft=a.body;store.save();return true;}
 case 'attach':store.addCapture(a.tid,a.dataUrl,a.label);return store.snapshot();
 case 'copy':{if(typeof a.body!=='string'||a.body.length>100000)throw Error('Invalid clipboard text.');clipboard.writeText(a.body);return true;}
 case 'paste':{const image=clipboard.readImage();if(image.isEmpty())throw Error('No image on clipboard. Use Win+Shift+S first.');return image.toDataURL();}
 case 'pickImage':{const pick=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Images',extensions:['png','jpg','jpeg','webp']}]});if(pick.canceled)return null;const f=pick.filePaths[0];if(fs.statSync(f).size>12000000)throw Error('Choose an image under 12 MB.');const image=nativeImage.createFromPath(f);if(image.isEmpty())throw Error('Could not read that image.');return image.toDataURL();}
 case 'capture':await capture();return true;
 case 'send':{if(busy.has(a.tid))throw Error('This thread is already processing.');store.addMessage(a.tid,'user',a.body,a.captureIds||[]);return analyze(a.tid,false);}
 case 'retry':return analyze(a.tid,false);
 case 'review':return analyze(a.tid,true);
 case 'approve':if(store.prospect(store.thread(a.tid).prospectId).shared)return shared.approve(store,a.tid,a.rid,a.edits);store.approve(a.tid,a.rid,a.edits);return store.snapshot();
 case 'dismiss':store.dismiss(a.tid,a.rid);return store.snapshot();
 case 'task':if(a.pid&&store.prospect(a.pid).shared)throw Error('For a shared prospect, ask for the task in its thread and select it in the profile review. It will then appear in CoverageFit too.');store.task(a.title,a.due,a.tid,a.pid);return store.snapshot();
 case 'itemStatus':{const p=store.prospect(a.pid);if(p.shared)throw Error('Shared evidence is immutable. Add a correction in the thread and approve a new reviewed entry.');const item=p.items.find(i=>i.id===a.id);if(!item||!['verified','tentative','unverified','stale','failed'].includes(a.confidence))throw Error('Invalid item status.');item.statusHistory=item.statusHistory||[];item.statusHistory.push({from:item.confidence,to:a.confidence,at:new Date().toISOString()});item.confidence=a.confidence;store.save();return store.snapshot();}
 case 'toggleTask':{const task=store.data.tasks.find(x=>x.id===a.id);if(!task)throw Error('Task not found.');if(task.shared)throw Error('Complete shared tasks in CoverageFit Producer Workspace, then refresh here.');task.completed=!task.completed;store.save();return store.snapshot();}
 case 'profileQueues':return shared.queues(a.view||'today',a.after||'');
 case 'profileSearch':return shared.search(a.query||'',a.after||'');
 case 'profileChoose':{const p=await shared.choose(store,a.customerId,a.opportunityId);return {pid:p.id,data:store.snapshot()};}
 case 'profileOpportunity':{if(busy.has(a.tid))throw Error('Wait for this thread to finish.');const t=store.thread(a.tid),p=store.prospect(t.prospectId);if(!p.shared||!p.sharedContext.links.some(l=>l.opportunityId===a.opportunityId))throw Error('Choose a valid linked opportunity.');await shared.refresh(store,p,a.opportunityId);store.invalidateReview(t);t.sharedOpportunityId=a.opportunityId;store.save();return store.snapshot();}
 case 'profileRefresh':{await shared.refresh(store,store.prospect(a.pid),a.opportunityId||null);return store.snapshot();}
 case 'profileEvidence':return shared.evidence(store.prospect(a.pid),a.requestId);
 case 'copyOwnerFingerprint': {
  const { token } = ownerCredential();
  clipboard.writeText(crypto.createHash('sha256').update(token).digest('hex'));
  return true;
 }
 case 'connectOwnerWorkspace': return connectOwnerWorkspace();
 case 'profileSignIn':return previewSignIn(a.origin);
 case 'profileSettings':{const origin=profileOrigin(a.origin);if(origin===ownerOrigin)return connectOwnerWorkspace();if(a.token){if(typeof a.token!=='string'||a.token.length<32||a.token.length>1000)throw Error('Enter the dedicated desktop-profile access token, not your producer or OpenAI key.');if(a.token.startsWith('sk-'))throw Error('Use the desktop-profile token, not an OpenAI key.');if(!safeStorage.isEncryptionAvailable())throw Error('Secure credential storage is unavailable.');fs.writeFileSync(path.join(appDir(),'profile-credential.bin'),safeStorage.encryptString(JSON.stringify({origin,token:a.token})),{mode:0o600});}store.data.settings.profileOrigin=origin;store.save();return status();}
 case 'legacyShortcut':store.data.settings.legacyShortcut=a.enabled===true;store.save();return true;
 case 'settings':{if(typeof a.model!=='string'||!/^[a-zA-Z0-9._:-]{1,100}$/.test(a.model))throw Error('Enter a valid model ID.');if(a.key){if(typeof a.key!=='string'||!a.key.startsWith('sk-')||a.key.length>1000)throw Error('Enter your existing OpenAI API key.');if(!safeStorage.isEncryptionAvailable())throw Error('Secure credential storage is unavailable. Key was not saved.');fs.writeFileSync(path.join(appDir(),'credential.bin'),safeStorage.encryptString(a.key),{mode:0o600});}store.data.settings.model=a.model;store.save();return status();}
 case 'export':{const out=await dialog.showSaveDialog(win,{defaultPath:'Prospect-Desk-backup.json',filters:[{name:'Workspace backup',extensions:['json']}]});if(out.canceled)return false;fs.writeFileSync(out.filePath,JSON.stringify(store.snapshot(),null,2));return true;}
 default:throw Error('Unknown action.');
 }
});
if(!app.requestSingleInstanceLock())app.quit();else{
 app.on('second-instance',()=>{if(win)expand();});
 app.whenReady().then(()=>{
  try{store=new Store(appDir());shared=new SharedProfiles(sharedConfig,(url,options)=>net.fetch(url,{...options,credentials:'include'}));}catch(e){dialog.showErrorBox('Workspace needs attention',e.message);app.quit();return;}
  win=new BrowserWindow({width:1360,height:900,minWidth:980,minHeight:650,title:'Prospect Desk',backgroundColor:'#f5f4f0',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.setMenu(null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.session.setPermissionRequestHandler((wc,permission,cb)=>cb(false));
  win.loadFile(path.join(__dirname,'index.html'));
  win.on('close',e=>{if(!quitting){e.preventDefault();win.hide();if(compact){pendingFrame=null;win.webContents.send('command','closed-assist');}}});
  const icon=nativeImage.createFromPath(path.join(__dirname,'tray.png'));tray=new Tray(icon);tray.setToolTip('Prospect Desk • Ctrl+Shift+Space');tray.setContextMenu(Menu.buildFromTemplate([{label:'Open Prospect Desk',click:expand},{label:'Capture screenshot',click:()=>capture('legacy')},{label:'Quit',click:()=>{quitting=true;app.quit();}}]));tray.on('double-click',expand);
  const registered=globalShortcut.register('CommandOrControl+Shift+Space',()=>capture(store.data.settings.legacyShortcut?'legacy':'quick'));if(!registered)win.webContents.once('did-finish-load',()=>win.webContents.send('command','shortcut-unavailable'));
 });app.on('before-quit',()=>{quitting=true;globalShortcut.unregisterAll();});
}
