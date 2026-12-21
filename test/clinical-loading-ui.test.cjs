const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');let browser;
before(async()=>browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER}));after(async()=>browser?.close());
async function fixture(t,{width=1440,resume=false}={}){const p=await browser.newPage({viewport:{width,height:900}}),errors=[];p.setDefaultTimeout(5000);p.on('pageerror',e=>errors.push(e.message));await p.route('http://localhost/**',r=>r.fulfill({body:'<!doctype html><meta charset="utf-8"><main id="root"></main>',contentType:'text/html'}));await p.goto('http://localhost/');await p.unroute('http://localhost/**');await p.route('**/*',r=>r.abort());for(const f of ['clinical-workspace.css','clinical-care-ui.css'])await p.addStyleTag({content:fs.readFileSync(path.join(root,f),'utf8')});for(const f of ['clinic-inpatients.js','clinical-workspace.js'])await p.addScriptTag({content:fs.readFileSync(path.join(root,f),'utf8')});await p.evaluate(({resume})=>{
 window.calls=[];window.gates={};window.release={};window.failed={};window.identity='a';window.gate=key=>gates[key]=new Promise(r=>release[key]=r);
 window.item={id:'cc_test',revision:1,kind:'surgery',status:'active',patient:{name:'합성 환자',breed:'합성 품종'},body:{species:'dog',weight:5,tasks:[],orders:[],wardChecks:[],infusions:[],anesthesiaSheet:{},careTeam:{},patientDemographics:{}}};
 window.AnesthesiaRecord={sexLabel:()=>'',ageAt:()=>'',mount:(root,a)=>{root.innerHTML='<h3>'+a.item.patient.name+'</h3><button data-record '+(!a.canRecord?'disabled':'')+'>합성 기록</button>';}};
 if(resume)sessionStorage.setItem('carestep.anesthesia.resume:a',JSON.stringify({id:item.id,at:Date.now(),draft:{}}));
 window.app=ClinicalWorkspace.mount(document.querySelector('#root'),{ready:()=>true,identity:()=>identity,preferencesIdentity:()=>identity,medical:()=>true,can:()=>true,patient:()=>null,request:async(url,o={})=>{calls.push(url);if(gates[url])await gates[url];if(failed[url])throw Error('합성 조회 실패');if(url.endsWith('/members'))return {members:[],userId:'staff'};if(url.endsWith('/rooms'))return {canConfigure:true,items:[{id:'r',kind:'dog',name:'합성 입원실',care_state:'ready',patientCase:structuredClone(item)}]};if(url.endsWith('/cases/cc_test'))return {item:structuredClone(item),events:[],canRecord:true,canManage:true};if(url.includes('/anesthesia?'))return {events:[],hasMore:false};return {items:[structuredClone(item)],canManage:true};}});
 },{resume});t.after(async()=>{await p.evaluate(()=>{Object.values(release).forEach(r=>r());app.dispose();});await p.close();assert.deepEqual(errors,[]);});return p;}
test('surgery load skips rooms and switching to ward still fetches its own board',async t=>{const p=await fixture(t);await p.evaluate(()=>{gate('/practice/clinical/rooms');return app.open('surgery');});assert.equal(await p.evaluate(()=>calls.some(x=>x.endsWith('/rooms'))),false);await p.evaluate(()=>{window.pending=app.open('ward');});await p.waitForFunction(()=>calls.some(x=>x.endsWith('/rooms')));await p.evaluate(async()=>{release['/practice/clinical/rooms']();await pending;});assert.ok(await p.locator('.cl-room').isVisible());});
test('ward overview displays admitted patients while the staff list is pending',async t=>{
 const p=await fixture(t,{width:390});
 await p.evaluate(()=>{item.kind='admission';gate('/practice/clinical/members');void app.open('ward');});
 await p.locator('.cl-ward-overview').waitFor();
 assert.match(await p.locator('.cl-ward-overview').innerText(),/합성 환자/);
 await p.locator('[data-ward-roster-status]').waitFor();
 const room=p.locator('.cl-ward-overview [data-cl-action=room-open]').first();
 assert.equal(await room.isEnabled(),true);
 await room.click();
 await p.locator('.cl-ward-patient').waitFor();
 assert.match(await p.locator('.cl-ward-patient').innerText(),/합성 환자/);
 await p.waitForFunction(()=>calls.includes('/practice/clinical/cases/cc_test'));
 assert.equal(await p.locator('[data-cl-action=ward-medication]').count(),0);
 assert.equal(await p.locator('[data-cl-action=discharge]').count(),0);
 await p.evaluate(()=>release['/practice/clinical/members']());
 await p.locator('[data-ward-roster-status]').waitFor({state:'detached'});
 await p.locator('.cl-ward-patient [data-cl-action=ward-medication]').waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.endsWith('/cases/cc_test')).length),1);
});
test('failed staff verification keeps ward detail read-only until retry succeeds',async t=>{
 const p=await fixture(t,{width:390});
 await p.evaluate(()=>{item.kind='admission';failed['/practice/clinical/members']=true;return app.open('ward');});
 await p.locator('.cl-room.occupied').click();
 await p.locator('.cl-ward-patient').waitFor();
 assert.match(await p.locator('[data-ward-roster-status]').innerText(),/읽기 전용/);
 assert.equal(await p.locator('[data-cl-action=ward-medication]').count(),0);
 await p.evaluate(()=>{failed['/practice/clinical/members']=false;});
 await p.getByRole('button',{name:'담당자 목록 다시 확인'}).click();
 await p.locator('.cl-ward-patient [data-cl-action=ward-medication]').waitFor();
 assert.equal(await p.evaluate(()=>calls.filter(path=>path.endsWith('/cases/cc_test')).length),1);
});
test('anesthesia search input survives the roster arriving after the list',async t=>{
 const p=await fixture(t);
 await p.evaluate(()=>{gate('/practice/clinical/members');void app.open('surgery');});
 await p.locator('[data-cl-case=cc_test]').waitFor();
 const query=p.locator('[data-anesthesia-search] [name=query]');
 await query.fill('합성');
 await p.evaluate(()=>release['/practice/clinical/members']());
 await p.locator('[data-ward-roster-status]').waitFor({state:'detached'});
 assert.equal(await query.inputValue(),'합성');
 assert.equal(await query.evaluate(input=>input===document.activeElement),true);
});
test('restored case fetch starts alongside members and case list rather than after them',async t=>{const p=await fixture(t,{resume:true});await p.evaluate(()=>{gate('/practice/clinical/members');window.pending=app.open('surgery');});await p.waitForFunction(()=>calls.some(x=>x.endsWith('/cases/cc_test')));assert.equal(await p.evaluate(()=>calls.filter(x=>x.endsWith('/cases/cc_test')).length),1);assert.ok(await p.evaluate(()=>calls.some(x=>x.endsWith('/cases?closed=1'))));await p.evaluate(async()=>{release['/practice/clinical/members']();await pending;});assert.ok(await p.locator('[data-record]').isEnabled());});
for(const width of [390,1440])test('patient summary appears before slow detail, but recording waits for fresh response '+width,async t=>{const p=await fixture(t,{width});await p.evaluate(()=>{item.kind='admission';return app.open('ward');});await p.evaluate(()=>{gate('/practice/clinical/cases/cc_test');window.pending=app.openPatient('cc_test');});await p.waitForFunction(()=>calls.some(x=>x.endsWith('/cases/cc_test')));assert.match(await p.locator('.cl-ward-patient').innerText(),/합성 환자/);assert.equal(await p.locator('[data-cl-action=ward-medication]').count(),0);await p.evaluate(async()=>{release['/practice/clinical/cases/cc_test']();await pending;});assert.ok(await p.locator('[data-cl-action=ward-medication]').isVisible());});
test('failed detail keeps preview read only, and retry fetches fresh authorized detail',async t=>{const p=await fixture(t);await p.evaluate(()=>{item.kind='admission';failed['/practice/clinical/cases/cc_test']=true;return app.open('ward');});await p.evaluate(()=>app.openPatient('cc_test'));assert.match(await p.locator('.cl-ward-patient').innerText(),/합성 환자/);assert.equal(await p.locator('[data-cl-action=ward-medication]').count(),0);await p.evaluate(()=>{failed['/practice/clinical/cases/cc_test']=false;return app.openPatient('cc_test');});assert.ok(await p.locator('[data-cl-action=ward-medication]').isVisible());});
test('slow surgery response cannot replace a later ward navigation',async t=>{const p=await fixture(t,{resume:true});await p.evaluate(()=>{gate('/practice/clinical/cases/cc_test');window.pending=app.open('surgery');});await p.waitForFunction(()=>calls.some(x=>x.endsWith('/cases/cc_test')));await p.evaluate(()=>app.open('ward'));await p.evaluate(async()=>{release['/practice/clinical/cases/cc_test']();await pending;});assert.equal(await p.locator('[data-record]').count(),0);assert.ok(await p.locator('.cl-room').isVisible());});
test('failed restored record retains the fetched patient list for recovery',async t=>{const p=await fixture(t,{resume:true});await p.evaluate(()=>{failed['/practice/clinical/cases/cc_test']=true;return app.open('surgery');});assert.match(await p.locator('#root').innerText(),/합성 환자/);assert.equal(await p.locator('[data-record]').count(),0);await p.evaluate(()=>{failed['/practice/clinical/cases/cc_test']=false;});await p.locator('[data-cl-case=cc_test]').click();await p.waitForFunction(()=>document.querySelector('[data-record]')?.disabled===false);});

test('failed anesthesia history leaves the editor read-only until the same record is rechecked',async t=>{
 const p=await fixture(t,{width:390});
 const read='/practice/clinical/cases/cc_test/anesthesia?after=0&through=1';
 await p.addScriptTag({content:fs.readFileSync(path.join(root,'anesthesia-record.js'),'utf8')});
 await p.evaluate(read=>{failed[read]=true;return app.open('surgery');},read);
 await p.locator('[data-cl-case=cc_test]').click();
 await p.locator('.ar-sync-status').filter({hasText:'최신 기록 확인 실패'}).waitFor();
 assert.equal(await p.locator('[data-ar=sheet]').isDisabled(),true);
 assert.equal(await p.locator('[data-ar-tube]').count(),0);
 await p.evaluate(read=>{failed[read]=false;},read);
 await p.locator('[data-ar=refresh]').click();
 await p.waitForFunction(()=>document.querySelector('[data-ar=sheet]')?.disabled===false);
 assert.equal(await p.locator('[data-ar-tube]').count(),1);
 assert.equal(await p.evaluate(read=>calls.filter(url=>url===read).length,read),2);
});
