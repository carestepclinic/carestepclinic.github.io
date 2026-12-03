const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
let browser;
before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();});
async function setup(t,width,mode){
 const p=await browser.newPage({viewport:{width,height:1000}});t.after(()=>p.close());
 await p.route('**/*',r=>r.abort());
 await p.setContent('<html lang="ko"><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>');
 await p.addStyleTag({path:path.join(__dirname,'../surgery-ledger.css')});
 await p.addScriptTag({path:path.join(__dirname,'../surgery-ledger.js')});
 await p.evaluate(async mode=>{
  const base='/practice/support/ledger';window.writes=[];window.loseNext=false;window.rejectNext=false;window.requestKeys=new Map();
  window.saved=mode==='existing'?{id:'entry',revision:1,status:'active',body:{record:{date:'2026-11-20',patientId:'p',patientName:'합성환자',chartNumber:'',species:'Canine',procedure:'기존 수술',weight:'4.2',drug:'기존 약물',notes:'기존 비고'}}}:null;
  const request=async(url,o={})=>{
   if(url===base+'/preferences')return {revision:1};
   if(url==='/members')return {members:[]};
   if(url.startsWith(base+'?'))return {items:saved?[structuredClone(saved)]:[],next:'',counts:{active:saved?1:0}};
   if(url.startsWith('/patient-directory?'))return {patients:[{id:'p',name:'합성환자',externalPatientId:'000123',species:'dog'}]};
   if(url==='/patients/p/workspace')return {patient:{id:mode==='mismatch'?'other':'p',name:'합성환자',species:'dog'},efriends:mode==='mapping'?{connected:true,externalPatientId:'000456'}:{connected:false},recentWeight:{value:6,date:'2026-11-01'}};
   if(o.method==='POST'&&/\/(delete|restore)$/.test(url)){writes.push({url});saved.status=url.endsWith('/delete')?'deleted':'active';saved.revision++;return {document:structuredClone(saved)};}
   if(o.method==='POST'){const body=JSON.parse(o.body);writes.push(body);if(rejectNext){rejectNext=false;throw Object.assign(Error('입력 확인'),{status:400});}if(body.requestKey&&requestKeys.has(body.requestKey))return {document:structuredClone(saved),replayed:true};if(saved&&url===base+'/entry'&&body.revision!==saved.revision)throw Object.assign(Error('다른 곳에서 변경'),{status:409});saved={id:'entry',revision:(saved?.revision||0)+1,status:'active',body:{record:body.record}};if(body.requestKey)requestKeys.set(body.requestKey,true);if(loseNext){loseNext=false;throw Error('응답 연결 끊김');}return {document:structuredClone(saved)};}
   if(url===base+'/entry')return {document:structuredClone(saved)};
   throw Error('Unexpected synthetic request '+url);
  };
  window.view=SurgeryLedger.mount(document.querySelector('#root'),{identity:()=> 'synthetic',ready:()=>true,can:()=>true,request});await view.open();
 },mode);
 return p;
}
async function ready(p){await p.waitForFunction(()=>!document.querySelector('#root').hasAttribute('aria-busy'));}
async function startSynthetic(p){await p.locator('[data-ledger=new]').click();await ready(p);await p.locator('[name=patientName]').fill('가상 환자');await p.locator('[name=procedure]').fill('가상 수술');}
for(const width of [390,1440])test('lost create response retries exact key and payload without duplicating '+width,async t=>{
 const p=await setup(t,width,'directory');await startSynthetic(p);await p.evaluate(()=>loseNext=true);await p.locator('[data-ledger=save]').click();await ready(p);
 assert.match(await p.locator('[data-ledger-message]').innerText(),/연결 끊김/);await p.locator('[data-ledger=save]').click();await ready(p);
 const r=await p.evaluate(()=>({writes,revision:saved.revision,keys:requestKeys.size}));assert.deepEqual(r.writes[0],r.writes[1]);assert.match(r.writes[0].requestKey,/^ledger-[a-f0-9]{32}$/);assert.equal(r.revision,1);assert.equal(r.keys,1);
 await p.locator('[data-ledger=save-new]').click();await ready(p);await p.locator('[name=patientName]').fill('다른 가상 환자');await p.locator('[name=procedure]').fill('다른 수술');await p.locator('[data-ledger=save]').click();await ready(p);assert.notEqual(await p.evaluate(()=>writes.at(-1).requestKey),r.writes[0].requestKey);
});
test('edits after uncertain create stay in the form and save to the existing record',async t=>{
 const p=await setup(t,1440,'directory');await startSynthetic(p);await p.evaluate(()=>loseNext=true);await p.locator('[data-ledger=save]').click();await ready(p);
 await p.locator('[name=notes]').fill('응답 실패 후 작성');await p.locator('[data-ledger=save-list]').click();await ready(p);
 assert.equal(await p.locator('[name=notes]').inputValue(),'응답 실패 후 작성');assert.match(await p.locator('[data-ledger-message]').innerText(),/이후 수정한 입력/);assert.equal(await p.evaluate(()=>saved.body.record.notes),'');
 await p.locator('[data-ledger=save]').click();await ready(p);assert.equal(await p.evaluate(()=>saved.body.record.notes),'응답 실패 후 작성');assert.equal(await p.evaluate(()=>saved.revision),2);assert.equal(await p.evaluate(()=>requestKeys.size),1);
});
test('validation rejection allows corrected creation, but remote edits are never overwritten by retry',async t=>{
 const p=await setup(t,1440,'directory');await startSynthetic(p);await p.evaluate(()=>rejectNext=true);await p.locator('[data-ledger=save]').click();await ready(p);await p.locator('[name=procedure]').fill('고친 수술');await p.evaluate(()=>loseNext=true);await p.locator('[data-ledger=save]').click();await ready(p);
 await p.evaluate(()=>{saved.revision=2;saved.body.record.notes='다른 PC 변경';});await p.locator('[name=notes]').fill('내 작성 중 내용');await p.locator('[data-ledger=save]').click();await ready(p);assert.equal(await p.locator('[name=notes]').inputValue(),'내 작성 중 내용');assert.match(await p.locator('[data-ledger-message]').innerText(),/다른 곳에서/);
 await p.locator('[data-ledger=save]').click();await ready(p);assert.equal(await p.evaluate(()=>saved.body.record.notes),'다른 PC 변경');assert.equal(await p.locator('[name=notes]').inputValue(),'내 작성 중 내용');
});
async function select(p){
 const loader=p.locator('.sl-loader');if(!await loader.evaluate(n=>n.open))await loader.locator('summary').click();
 await p.locator('[data-patient-q]').fill('합성');await p.locator('[data-ledger=patients]').click();await ready(p);
 await p.locator('[data-candidate="0"]').click();await ready(p);
}
for(const width of [1440,390])for(const mode of ['directory','mapping','existing'])test(`chart survives selection, save and reload ${mode} ${width}`,async t=>{
 const p=await setup(t,width,mode),expected=mode==='mapping'?'000456':'000123';
 await p.locator(mode==='existing'?'[data-ledger=open]':'[data-ledger=new]').click();await ready(p);
 if(mode!=='existing'){await p.locator('[name=procedure]').fill('기존 수술');await p.locator('[name=weight]').fill('4.2');}
 await select(p);assert.match(await p.locator('[data-source-field=chartNumber]').locator('..').innerText(),/차트번호/);
 assert.match(await p.locator('.sl-source-changes').innerText(),new RegExp(expected));
 await p.locator('[data-ledger=apply-source]').click();await ready(p);
 assert.equal(await p.locator('[name=chartNumber]').inputValue(),expected);
 assert.equal(await p.locator('[name=chartNumber]').evaluate(n=>n.readOnly),true);
 assert.equal(await p.locator('[name=weight]').inputValue(),'4.2');
 assert.equal(await p.locator('[name=procedure]').inputValue(),'기존 수술');
 if(mode==='existing'){assert.equal(await p.locator('[name=drug]').inputValue(),'기존 약물');assert.equal(await p.locator('[name=notes]').inputValue(),'기존 비고');}
 await p.locator('[data-ledger=save]').click();await ready(p);
 assert.equal(await p.evaluate(()=>writes.at(-1).record.chartNumber),expected);
 await p.locator('[data-ledger=back]').click();await ready(p);await p.locator('[data-ledger=open]').click();await ready(p);
 assert.equal(await p.locator('[name=chartNumber]').inputValue(),expected);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(process.env.LEDGER_SCREENSHOTS&&mode==='existing')await p.screenshot({path:path.join(process.env.LEDGER_SCREENSHOTS,'chart-'+width+'.png')});
});
test('different patient detail is rejected without modifying or saving current record',async t=>{
 const p=await setup(t,1440,'mismatch');await p.locator('[data-ledger=new]').click();await ready(p);
 await p.locator('[name=patientName]').fill('기존환자');await p.locator('[name=chartNumber]').fill('KEEP');
 await select(p);assert.match(await p.locator('[data-ledger-message]').innerText(),/환자 연결을 다시 확인/);
 assert.equal(await p.locator('[data-ledger=apply-source]').count(),0);assert.equal(await p.locator('[name=chartNumber]').inputValue(),'KEEP');assert.equal(await p.evaluate(()=>writes.length),0);
});

for(const width of [390,1440])test('restore is one action while delete confirmation and original record remain '+width,async t=>{
 const p=await setup(t,width,'existing');await p.evaluate(()=>{saved.status='deleted';window.beforeRecord=structuredClone(saved.body.record);window.dialogs=[];window.confirm=v=>{dialogs.push(v);return false;};});await p.locator('[data-ledger=open]').click();await ready(p);await p.locator('.sl-more>summary').click();await p.locator('[data-ledger=restore]').click();await ready(p);assert.equal(await p.evaluate(()=>saved.status),'active');assert.deepEqual(await p.evaluate(()=>saved.body.record),await p.evaluate(()=>beforeRecord));assert.equal(await p.evaluate(()=>dialogs.length),0);assert.equal(await p.evaluate(()=>writes.length),1);await p.locator('[data-ledger=open]').click();await ready(p);await p.locator('.sl-more>summary').click();await p.locator('[data-ledger=delete]').click();await ready(p);assert.equal(await p.evaluate(()=>dialogs.length),1);assert.equal(await p.evaluate(()=>writes.length),1);assert.equal(await p.evaluate(()=>saved.status),'active');
});
