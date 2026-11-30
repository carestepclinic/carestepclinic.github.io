const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');let browser;before(async()=>{browser=await chromium.launch({headless:true,...(process.env.HQ_TEST_BROWSER?{executablePath:process.env.HQ_TEST_BROWSER}:{})});});after(async()=>browser?.close());
async function fixture(t,{width=1440,closed=false,historyError=false,long=false,medical=true,canRecord=true,configured=false,onePage=false,recordState='recovery'}={}){
 const p=await browser.newPage({viewport:{width,height:900}});t.after(()=>p.close());const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:'<html lang="ko"><meta charset="utf-8"><body class="clinic-calm" style="margin:12px;font-family:sans-serif"><div id="practiceRoot"><main id="root"></main></div></body></html>'}));await p.goto('http://localhost/');
 await p.addStyleTag({path:path.resolve(__dirname,'../anesthesia-record.css')});await p.addStyleTag({path:path.resolve(__dirname,'../clinical-care-ui.css')});await p.addStyleTag({path:path.resolve(__dirname,'../clinic-calm.css')});
 await p.addStyleTag({content:'@font-face{font-family:Pretendard;src:url(data:font/woff2;base64,'+require("node:fs").readFileSync(path.resolve(__dirname,"../pretendard-variable-1.3.9.woff2")).toString("base64")+') format("woff2");font-weight:100 900}body{font-family:Pretendard,sans-serif}'});await p.evaluate(()=>document.fonts.ready);
 for(const f of ['clinical-compact.js','anesthesia-efficiency.js','anesthesia-dashboard.js','anesthesia-record.js'])await p.addScriptTag({path:path.resolve(__dirname,'..',f)});
 await p.evaluate(({closed,historyError,long,medical,canRecord,configured,onePage,recordState})=>{
  const base=Date.parse('2026-10-20T03:25:00Z'),date=m=>new Date(base+m*60000).toISOString();
  const row=(id,m,body)=>({id,revision:m+50,kind:'anesthesia.entry',recorded_at:date(m),body:{recordId:id,observedAt:date(m),recorder:{id:'staff',name:'합성 수행자'},...body}});
  window.fixtureEvents=[row('prior',-5,{type:'marker',marker:'medication',note:'전처치',administration:{name:'합성 전처치',amount:1,unit:'mL',route:'IM'}}),row('start',0,{type:'marker',marker:'anesthesiaStart'}),row('m1',1,{type:'measurement',values:{heartRate:100}}),row('m2',38,{type:'measurement',values:{heartRate:95}}),row('end',long?480:40,{type:'marker',marker:'anesthesiaEnd'})];
  for(let i=0;i<10;i++)window.fixtureEvents.push(row('measure'+i,i*5,{type:'measurement',values:{heartRate:110-i*2,respiratoryRate:24-i%3,meanPressure:75-i%4,spo2:98,etco2:36+i%3,temperature:38.2,systolic:110,diastolic:65}}));
  if(configured){const prep={id:'prep1',name:'합성 약물',product:'합성 제품',strength:10,strengthUnit:'mg/mL',route:'IV'};window.fixtureEvents.push(row('settings',5,{type:'marker',marker:'settings',settings:{agent:'합성 마취제',concentration:1.5,ventilation:'assisted',oxygen:'2 L/min'}}),row('given',6,{type:'marker',marker:'medication',administration:{name:prep.name,amount:.5,unit:'mL',route:'IV',preparation:prep}}));}if(recordState==='prep')window.fixtureEvents=window.fixtureEvents.filter(e=>e.body.marker==='medication');else if(recordState==='live')window.fixtureEvents=window.fixtureEvents.filter(e=>e.body.marker!=='anesthesiaEnd');window.saved=[];window.printed='';window.requested=[];window.failHistory=historyError;
  const item=window.testItem={id:'synthetic',revision:600,status:closed?'closed':'active',patient:{name:'합성 마취 기록'},body:{species:'dog',weight:5,anesthesiaPreparation:configured?[{id:'prep1',name:'합성 약물',product:'합성 제품',strength:10,strengthUnit:'mg/mL',route:'IV'}]:[]}};
  window.open=()=>({document:{open(){},write(s){window.printed=s;},close(){}}});
  const workspace=document.createElement('section');workspace.className='cl-anesthesia-page';document.getElementById('root').before(workspace);workspace.innerHTML='<div class="cl-toolbar"><div></div><div><button data-cl-action="anesthesia-list">기록 목록</button></div></div>';workspace.append(document.getElementById('root'));window.listClicks=0;window.originalListButton=workspace.querySelector('[data-cl-action=anesthesia-list]');originalListButton.onclick=()=>listClicks++;
  AnesthesiaRecord.mount(document.getElementById('root'),{item,onePage,phaseAction:mode=>window.phaseAction=mode,medical,canRecord,view:window.testView={},valid:()=>true,performer:()=> 'staff',members:[{id:'staff',name:'합성 수행자'}],caseHistory:{events:[],hasMoreEvents:true,next:100},
   api:async url=>{window.requested.push(url);if(url==='/workflows')return {items:configured?[{body:{kind:'anesthesia-template',measurementOrder:['systolic','temperature'],reviewMinutes:5}}]:[]};if(url.includes('?before=')){if(window.failHistory)throw Error('연결 실패');return {events:[{id:'plan',kind:'calculation',revision:2,recorded_at:date(-10),body:{calculator:'anesthesia',summary:'Propofol · 합성 계획 1 mL'}}],hasMoreEvents:false};}return {events:window.fixtureEvents,hasMore:false};},presets:async()=>({items:[]}),reload(){},
   modal:(title,html,submit)=>{const d=document.createElement('section');d.className='test-dialog';d.innerHTML='<h2>'+title+'</h2><form>'+html+'<button type="submit">저장</button><p role="status"></p></form>';document.body.append(d);const f=d.querySelector('form');f.onsubmit=async e=>{e.preventDefault();try{await submit(f);d.remove();}catch(err){f.querySelector('[role=status]').textContent=err.message;}};return d;},
   save:async(kind,data,revision,recorder,key)=>{if(window.holdSave)await new Promise(resolve=>window.releaseSave=resolve);if(window.failSave)throw Error('Synthetic offline');window.saved.push({kind,data,revision,recorder,key});}});
 },{closed,historyError,long,medical,canRecord,configured,onePage,recordState});await p.locator('.ar-medication').waitFor({state:'attached'});await p.waitForFunction(()=>document.getElementById('root').textContent.includes('Propofol')||document.querySelector('.ar-medication [role=alert]'));return {p,errors};
}


for(const width of [390,1440])for(const state of ['prep','live','recovery','closed'])test('record list control survives asynchronous dashboard renders '+width+' '+state,async t=>{
 const {p,errors}=await fixture(t,{width,onePage:true,recordState:state==='closed'?'recovery':state,closed:state==='closed'});
 await p.locator('[data-ar=display][data-key=table]').evaluate(e=>e.click());
 const button=p.locator('[data-cl-action=anesthesia-list]');
 assert.equal(await button.count(),1);assert.equal(await button.innerText(),'기록 목록으로');assert.equal(await button.isVisible(),true);
 assert.equal(await button.evaluate(e=>e===originalListButton),true);
 assert.equal(await button.locator('xpath=ancestor::details[not(@open)]').count(),0);
 await button.click();assert.equal(await p.evaluate(()=>listClicks),1);
 assert.equal(await p.evaluate(()=>saved.length),0);
 await p.screenshot({path:path.resolve(__dirname,'../../anesthesia-return-'+width+'-'+state+'.png'),fullPage:true});assert.deepEqual(errors,[]);
});
