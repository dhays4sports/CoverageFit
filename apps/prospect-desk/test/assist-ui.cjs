// Synthetic renderer exercise. Provider answers are fixtures, never live completions.
const {chromium}=require('@playwright/test');
const {Store,buildRequest}=require('../src/core');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const tasks=[
 ['Home quote','Dwelling limit $500,000','What dwelling limit is shown?'],
 ['Auto proposal','Six months $720','Identify the policy term.'],
 ['Deductible','Water deductible 2%','Explain the displayed deductible.'],
 ['Property photograph','Roof shape visible; age unknown','What still needs confirmation?'],
 ['Underwriting','Plumbing invoice requested','Extract outstanding requirements.'],
 ['Nonrenewal','Response requested by June 12','Identify the response date.'],
 ['Competing proposal','Annual premium $1,200','Summarize the proposal.'],
 ['Customer message','Please call Friday','Draft an editable reply.'],
 ['Lender request','Evidence of insurance requested','List the lender request.'],
 ['Follow-up','Mileage missing; Monday callback suggested','Separate gaps from agreed commitments.']
];
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'assist-demo-'));
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
 try{
 for(const mode of ['legacy','compact']){
  const store=new Store(path.join(root,mode)),page=await browser.newPage({viewport:mode==='compact'?{width:440,height:474}:{width:1280,height:800}});
  let image='',answer='',submissions=0,captureCount=0;
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.exposeFunction('bridge',async(action,a={})=>{
   switch(action){
    case 'state':return {data:store.snapshot(),status:{configured:true}};
    case 'newThread':return store.newThread();
    case 'draft':store.thread(a.tid).draft=a.body;store.save();return true;
    case 'framePreview':return image;
    case 'frameDiscard':image='';return true;
    case 'attach':case 'frameAttach':store.addCapture(a.tid,a.dataUrl||image);captureCount++;return store.snapshot();
    case 'send':{submissions++;const thread=store.thread(a.tid);assert.equal(thread.prospectId,null);
     store.addMessage(a.tid,'user',a.body,a.captureIds);
     const inputs=buildRequest(store,a.tid).input.flatMap(x=>Array.isArray(x.content)?x.content:[]);
     assert.equal(inputs.filter(x=>x.type==='input_image').length,thread.captures.length);
     store.addMessage(a.tid,'assistant',answer);return store.snapshot();}
    default:throw Error('Unexpected '+action);
   }
  });
  await page.addInitScript(()=>{window.desk={call:(k,a)=>window.bridge(k,a),onCommand:f=>window.command=f,onCapture:f=>window.capture=f};});
  await page.goto('file://'+path.resolve(__dirname,'../src/index.html'));
  await page.locator('#welcomeCapture').waitFor();
  for(const [index,[title,fact,instruction]] of tasks.entries()){
   answer='Fixture answer · '+fact;
   image=await page.evaluate(({title,fact})=>{const c=document.createElement('canvas');c.width=480;c.height=100;
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,480,100);ctx.fillStyle='#222';ctx.font='18px sans-serif';
    ctx.fillText('Synthetic · '+title,12,34);ctx.fillText(fact,12,72);return c.toDataURL();},{title,fact});
   if(mode==='compact'){
    await page.evaluate(()=>window.command({type:'frame',continueThread:false}));
    await page.locator('#stagedFrame').waitFor();
   }else{
    await page.evaluate(image=>window.capture(image),image);
    await page.locator('[data-destination=new]').click();
   }
   assert.equal(submissions,index);
   await page.locator('#instruction').fill(instruction);
   if(mode==='compact'){await page.locator('#instruction').press('Shift+Enter');assert.equal(submissions,index);await page.locator('#instruction').press('Enter');}
   else await page.locator('#send').click();
   await page.getByText(answer,{exact:true}).waitFor();
   assert.equal(submissions,index+1);
   if(mode==='compact'&&index===0&&process.env.PD_DEMO_IMAGE)await page.screenshot({path:process.env.PD_DEMO_IMAGE});
  }
  assert.equal(captureCount,10);assert.equal(store.data.threads.length,10);assert.equal(store.data.tasks.length,0);
  if(mode==='compact'){
   const tid=store.data.threads[0].id;
   await page.evaluate(()=>window.command({type:'frame',continueThread:true}));
   await page.locator('#stagedFrame').waitFor();
   await page.locator('[data-workflow="1"]').click();await page.locator('#instruction').press('Enter');
   await page.waitForFunction(()=>document.querySelectorAll('.message.assistant').length===2);
   assert.equal(store.thread(tid).captures.length,2);
  }
  assert.deepEqual(errors,[]);await page.close();console.log(mode+': 10 independent cases; zero shared writes. Model calls: zero.');
 }
 }finally{await browser.close();fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
