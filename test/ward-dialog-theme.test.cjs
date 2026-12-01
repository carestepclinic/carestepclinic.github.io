const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');let server,browser,url;
before(async()=>{server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://local').pathname.replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server.close(r));});
async function fixture(t,width){
 const p=await browser.newPage({viewport:{width,height:950}});p.setDefaultTimeout(8000);const errors=[];p.on('pageerror',e=>errors.push(e.message));t.after(async()=>{assert.deepEqual(errors,[]);await p.close();});
 await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());await p.goto(url);
 await p.evaluate(()=>{
 saasMode='auth';saasToken='synthetic';saasSessionMeta={id:'local'};saasMe={role:'owner',clinic:{id:'local'},user:{id:'owner'}};
 const item={id:'review-case',patient_id:'review-patient',kind:'admission',status:'active',revision:1,created_at:new Date().toISOString(),patient:{id:'review-patient',name:'가상 환자',species:'dog',chartNumber:'TEST-001',guardianName:'가상 보호자'},body:{species:'dog',weight:5,title:'가상 입원',tasks:[],measurements:[],events:[],observations:[],infusions:[],wardChecks:[],anesthesiaSheet:{}}};
 const rooms=[{id:'room1',name:'강아지 입원실 01',kind:'dog',status:'available',revision:1},{id:'room2',name:'강아지 입원실 02',kind:'dog',status:'occupied',revision:1,patientCase:item}];window.reviewWrites=[];
 saasRequest=async(route,o={})=>{
 if(o.method&&!['GET','HEAD'].includes(o.method)){reviewWrites.push(route);throw Error('Review is read only');}
 const fallback={ok:true,items:[],members:[{id:'owner',display_name:'가상 수의사'}],courses:[],runs:[],templates:[],patients:[],canConfigure:true,canManage:true,canRecord:true,userId:'owner',manager:true,next:null,actor:{capabilities:{edit:true,review:true,manage:true}},revision:1};
 if(route.endsWith('/clinical/rooms'))return {...fallback,items:rooms};
 if(route.includes('/cases/review-case'))return {...fallback,item,events:[]};
 if(route.includes('/clinical/cases'))return {...fallback,items:[item]};
 return fallback;
 };showApp({deferFullRender:true});go('practice',{practiceTab:'ward'});
 });

 await p.locator('.cs-ward-controls').waitFor();return p;
}
async function click(p,action,id){const b=p.locator('[data-cl-action="'+action+'"]'+(id?'[data-id="'+id+'"]':'')).first();await b.evaluate(e=>{for(let a=e.parentElement;a;a=a.parentElement)if(a.tagName==='DETAILS')a.open=true;});await b.click();}
async function checkDialog(p){
 const d=p.locator('dialog[open]');await d.waitFor();
 assert.equal(await d.evaluate(e=>!!e.closest('#appView')),false);
 assert.ok(await d.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'dialog must not overflow horizontally');
 const button=d.locator('footer button[type=submit]');assert.equal(await button.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(25, 118, 110)');
 await button.scrollIntoViewIfNeeded();const r=await button.boundingBox();assert.ok(r.y>=0&&r.y+r.height<=950,'save remains reachable');
 await d.locator('[data-cl-action=close]').click();
}
for(const width of [390,768,1440]){
 test('body-mounted ward dialogs and fluid controls share theme without writes '+width,async t=>{
 const p=await fixture(t,width);
 await click(p,'room-open','room1');await click(p,'room-admit');await checkDialog(p);
 await click(p,'rooms-back');await click(p,'room-add');await checkDialog(p);
 await click(p,'room-open','room2');
 for(const action of ['care-team','ward-plan','ward-move','handoff','eff-round','ward-order','ward-medication','discharge']){await click(p,action);await checkDialog(p);}
 await click(p,'ward-tab','fluids');
 for(const b of await p.locator('#practiceRoot .cl-primary').all())assert.equal(await b.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(25, 118, 110)');
 for(const action of ['ward-infusion','ward-feed-order','ward-io']){await click(p,action);await checkDialog(p);}
 assert.deepEqual(await p.evaluate(()=>reviewWrites),[]);
 });
 test('medication values, calculation, required confirmation and failed-save retention '+width,async t=>{
 const p=await fixture(t,width);await click(p,'room-open','room2');await click(p,'ward-medication');
 const d=p.locator('dialog[open]');
 await d.locator('[name=drug]').fill('가상 약물');await d.locator('[name=dose]').fill('2');
 await d.locator('[name=strength]').fill('10');await d.locator('[name=route]').selectOption('IV');
 assert.equal(await d.locator('[name=amount]').inputValue(),'1');
 await d.locator('[name=instruction]').fill('직접 작성한 지시 유지');
 await d.locator('[name=scheduleMode]').selectOption('clock');await d.locator('[name=clockTimes]').fill('10:00, 19:00');await d.locator('[name=clockRepeat]').selectOption('admission');
 const values=()=>d.locator('[name]').evaluateAll(xs=>xs.map(e=>[e.name,e.value,e.checked]));
 const prior=await values();await d.locator('.cl-med-strength>summary').click();await d.locator('.cl-med-strength>summary').click();assert.deepEqual(await values(),prior);
 assert.equal(await d.locator('[name=confirm]').getAttribute('required'),'');
 assert.equal(await d.locator('[name=confirm]').isChecked(),false);
 await d.locator('[name=confirm]').check();await d.locator('footer button[type=submit]').click();
 await p.waitForFunction(()=>document.querySelector('dialog[open] [data-cl-error]')?.textContent.includes('Review is read only'));
 assert.equal(await d.locator('[name=drug]').inputValue(),'가상 약물');assert.equal(await d.locator('[name=instruction]').inputValue(),'직접 작성한 지시 유지');assert.equal(await d.locator('[name=clockTimes]').inputValue(),'10:00, 19:00');assert.equal(await d.locator('[name=amount]').inputValue(),'1');
 assert.equal(await p.evaluate(()=>reviewWrites.length),1);
 });
}
