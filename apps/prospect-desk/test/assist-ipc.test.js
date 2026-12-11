const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const url=require('node:url');
const src=path.resolve(__dirname,'../src');

test('Electron handlers isolate frames, cancel, stage one local crop and persist one source',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assist-ipc-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const handlers={},windows=[],calls=[],display={id:1,scaleFactor:1,size:{width:1200,height:800},bounds:{x:0,y:0,width:1200,height:800},workArea:{x:0,y:0,width:1200,height:760}};
 class Window extends EventEmitter{
  static getAllWindows(){return windows.filter(w=>!w.closed);}
  constructor(){super();windows.push(this);this.visible=true;this.webContents=new EventEmitter();Object.assign(this.webContents,{mainFrame:{},send:(...args)=>calls.push(args),session:{setPermissionRequestHandler(){}},setWindowOpenHandler(){}});}
  async loadFile(file){this.webContents.mainFrame.url=url.pathToFileURL(file).href;}
  setMenu(){} focus(){} hide(){this.visible=false;}show(){this.visible=true;}isVisible(){return this.visible;}
  close(){this.closed=true;this.emit('closed');}setBounds(){}setAlwaysOnTop(){}setMinimumSize(){}isMaximized(){return false;}getNormalBounds(){return display.bounds;}
 }
 const image={isEmpty:()=>false,getSize:()=>display.size,toDataURL:()=>'full desktop',crop:rect=>{calls.push(['crop',rect]);return {toDataURL:()=>'data:image/png;base64,YQ=='};}};
 let shortcut;
 const app=Object.assign(new EventEmitter(),{requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve(),getPath:()=>dir});
 class Tray extends EventEmitter {setContextMenu(){}setToolTip(){}}
 const electron={app,BrowserWindow:Window,Tray,Menu:{buildFromTemplate:x=>x},nativeImage:{createFromPath:()=>({})},
 ipcMain:{handle:(k,fn)=>handlers[k]=fn},globalShortcut:{register:(k,fn)=>{shortcut=fn;return true;},isRegistered:()=>true},
 screen:{getDisplayNearestPoint:()=>display,getAllDisplays:()=>[display],getCursorScreenPoint:()=>({x:5,y:5})},
 desktopCapturer:{getSources:async()=>{assert.equal(windows[0].visible,false);return [{display_id:'1',thumbnail:image}];}}};
 const localRequire=require('node:module').createRequire(path.join(src,'main.js'));
 vm.runInNewContext(fs.readFileSync(path.join(src,'main.js'),'utf8'),{require:id=>id==='electron'?electron:localRequire(id),__dirname:src,process,setTimeout,URL,fetch:()=>assert.fail('unexpected model call')});
 await Promise.resolve();
 const event=w=>({sender:w.webContents,senderFrame:w.webContents.mainFrame});
 const desk=(action,args)=>handlers.desk(event(windows[0]),action,args);
 await shortcut();
 assert.throws(()=>handlers['capture-result'](event(windows[0]),null),/Invalid/);
 handlers['capture-result'](event(windows.at(-1)),null);
 assert.equal(windows[0].visible,true);assert.equal(await desk('framePreview'),undefined);
 await shortcut();
 const overlay=event(windows.at(-1));
 await assert.rejects(handlers.desk(overlay,'state'),/Unauthorized/);
 await assert.rejects(handlers.desk({...event(windows[0]),senderFrame:{url:windows[0].webContents.mainFrame.url}},'state'),/Unauthorized/);
 handlers['capture-result'](overlay,{x:30,y:40,width:40,height:50,viewWidth:1200,viewHeight:800});
 assert.throws(()=>handlers['capture-result'](overlay,null));
 const tid=(await desk('newThread',{})).id;
 await desk('frameAttach',{tid});await assert.rejects(desk('frameAttach',{tid}));
 const thread=(await desk('state')).data.threads[0];
 assert.equal(thread.prospectId,null);assert.equal(thread.captures.length,1);assert.equal(thread.captures[0].selection.kind,'frame');
 assert.equal(thread.captures[0].dataUrl,'data:image/png;base64,YQ==');assert.equal(thread.messages.length,0);
});
