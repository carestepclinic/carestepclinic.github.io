const {before,after,test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
let server,browser,origin;
before(async()=>{
 server=http.createServer((req,res)=>{
  const file=path.join(root,new URL(req.url,'http://localhost').pathname);
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[path.extname(file)]||'application/octet-stream');
  res.end(fs.readFileSync(file));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});
});
after(async()=>{await browser?.close();server?.closeAllConnections();if(server)await new Promise(resolve=>server.close(resolve));});

async function setup(t,width,existing=false){
 const page=await browser.newPage({viewport:{width:Math.max(800,width),height:950}});
 t.after(()=>page.close());page.setDefaultTimeout(6000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
 await page.goto(origin+'/test/consent-flow-browser.html');
 await page.locator('#width').selectOption(String(width));
 const frame=page.frameLocator('#fixture-frame');
 const fixture=(fn,arg)=>page.evaluate(fn,arg);
 await frame.locator('[data-act=new]').waitFor();
 await page.waitForFunction(()=>!document.querySelector('#fixture-frame').contentDocument.querySelector('.su').hasAttribute('aria-busy'));
 await fixture(async()=>{const f=document.querySelector('#fixture-frame').contentWindow.ConsentFixture;
  f.replacePrefs({revision:2,doctors:[],templates:[{name:'합성 질환 병원 서식',species:'dog',body:{kind:'surgery',title:'합성 원내 교정술',method:'원내 수술 설명'}}]});
  await f.reset();f.autoMode('source-picker');
  const signed=f.docs.find(doc=>doc.id==='signed');
  signed.body.signatures={doctor:'합성 수의사 서명',guardian:'합성 보호자 서명'};
 });
 await frame.locator(existing?'[data-consent=draft]':'[data-act=new]').click();
 const field=name=>frame.locator('[name="'+name+'"]');
 const write=(name,text)=>field(name).evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},text);
 const read=name=>field(name).inputValue();
 const search=async text=>{await frame.locator('[data-consent-auto-query]').fill(text);await frame.locator('[data-act=auto-consent-fill]').click();await frame.locator('[data-consent-auto-choices] article').first().waitFor();};
 const getRecords=()=>fixture(()=>{const f=document.querySelector('#fixture-frame').contentWindow.ConsentFixture;return {draft:f.docs.find(doc=>doc.id==='draft'),signed:f.docs.find(doc=>doc.id==='signed'),writes:f.calls.filter(call=>call.method==='POST')};});
 const status=frame.locator('[data-consent-auto-status]');
 const results=frame.locator('[data-consent-auto-choices]');
 const preview=frame.locator('.su-source-preview');
 const other=results.locator('details').filter({hasText:'다른 종류·관련 설명'});
 const target=other.getByRole('button',{name:/입원 계획/});
 const openOther=async()=>{if(!await other.evaluate(node=>node.open))await other.locator('summary').first().click();await target.click();await preview.waitFor();};
 t.after(()=>assert.deepEqual(errors,[]));
 return {page,frame,field,write,read,search,getRecords,status,results,preview,openOther,target,fixture};
}

for(const width of [390,1200])test('consent results prioritize species and kind and keep alternatives grouped '+width,async t=>{
 const {frame,write,read,search,getRecords,results}=await setup(t,width);
 await write('species','개');
 const original=await read('method');
 await search('합성 질환');
 const titles=await results.locator('[data-consent-auto-choice]:visible b').allTextContents();
 assert.equal(titles.length,3);
 assert.ok(titles.includes('합성 교정술'));
 assert.ok(!titles.some(title=>/입원|퇴원|고양이|미지정/.test(title)));
 const visible=await results.locator('article:visible').allTextContents();

 assert.ok(visible.some(text=>/승인 설명/.test(text)));
 assert.equal(await results.locator('details[open]').count(),0);
 await results.getByText('같은 종류 더 보기',{exact:false}).click();
 assert.ok(await results.locator('article:visible').count()>3);
 assert.match(await results.getByRole('button',{name:/합성 원내 교정술/}).innerText(),/병원 서식/);
 assert.equal(await results.getByText('합성 고양이 교정술',{exact:true}).count(),0);
 await search('합성 교정술');
 assert.equal(await results.locator('[data-consent-auto-choice]:visible b').first().innerText(),'합성 교정술');
 assert.equal(await read('method'),original);
 assert.equal((await getRecords()).writes.length,0);
 assert.ok(await frame.locator('html').evaluate(el=>el.scrollWidth<=innerWidth+1));
});

for(const width of [390,1200])test('different kind previews safely and opens a new draft only after confirmation '+width,async t=>{
 const {frame,write,read,search,getRecords,preview,openOther,target}=await setup(t,width,true);
 const {draft,signed}=await getRecords();
 await write('cost','작성 중인 비용 메모');
 await write('method','작성 중인 수술 설명');
 await search('합성 질환');
 await openOther();
 assert.match(await preview.innerText(),/가상 입원 원문/);
 assert.equal(await read('kind'),'surgery');
 assert.equal(await read('method'),'작성 중인 수술 설명');
 assert.equal(await read('cost'),'작성 중인 비용 메모');
 assert.equal((await getRecords()).writes.length,0);
 assert.equal(await frame.locator('dialog[open]').count(),0);
 await preview.getByRole('button',{name:'미리보기 닫기'}).click();
 assert.equal(await target.evaluate(button=>button===document.activeElement),true);
 await openOther();
 await preview.getByRole('button',{name:'입원 동의서 새로 작성'}).click();
 let confirm=frame.getByRole('dialog',{name:'동의서 종류를 바꿔 작성할까요?'});
 await confirm.getByRole('button',{name:'계속 작성'}).click();
 assert.equal(await read('cost'),'작성 중인 비용 메모');
 assert.equal((await getRecords()).writes.length,0);
 await preview.getByRole('button',{name:'입원 동의서 새로 작성'}).click();
 confirm=frame.getByRole('dialog',{name:'동의서 종류를 바꿔 작성할까요?'});
 await confirm.getByRole('button',{name:'현재 초안 저장 후 새로 작성'}).click();
 await frame.locator('[name=kind]').locator('option:checked').filter({hasText:'입원 동의서'}).waitFor({state:'attached'});
 assert.equal(await read('kind'),'admission');
 assert.match(await read('method'),/가상 입원 원문/);
 assert.equal(await read('patientName'),draft.body.patientName);
 const saved=await getRecords();
 assert.equal(saved.writes.length,1);
 assert.match(saved.writes[0].path,/\/consents\/draft$/);
 assert.equal(saved.draft.body.kind,'surgery');
 assert.equal(saved.draft.body.cost,'작성 중인 비용 메모');
 assert.equal(saved.draft.body.method,'작성 중인 수술 설명');
 assert.deepEqual(saved.signed,signed);
});

test('changing kind preserves a new unsaved draft as its own saved record',async t=>{
 const {frame,write,read,search,getRecords,preview,openOther}=await setup(t,390);
 await write('species','개');
 await write('patientName','합성 환자');
 await write('cost','새 초안 비용');
 await search('합성 질환');
 await openOther();
 await preview.getByRole('button',{name:'입원 동의서 새로 작성'}).click();
 await frame.getByRole('button',{name:'현재 초안 저장 후 새로 작성'}).click();
 await frame.locator('[name=kind]').locator('option:checked').filter({hasText:'입원 동의서'}).waitFor({state:'attached'});
 const records=await getRecords();
 assert.equal(records.writes.length,1);
 assert.ok(records.writes[0].path.endsWith('/consents'));
 assert.equal(records.writes[0].body.body.kind,'surgery');
 assert.equal(records.writes[0].body.body.cost,'새 초안 비용');
 assert.equal(await read('patientName'),'합성 환자');
 assert.equal(await read('cost'),'');
});
test('failed saving leaves the preview and original draft available for retry',async t=>{
 const {frame,write,read,search,getRecords,status,preview,openOther,fixture}=await setup(t,390,true);
 await write('cost','저장 실패에도 보존할 비용');
 await search('합성 질환');
 await openOther();
 await fixture(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.fail(true));
 await preview.getByRole('button',{name:'입원 동의서 새로 작성'}).click();
 await frame.getByRole('button',{name:'현재 초안 저장 후 새로 작성'}).click();
 await status.filter({hasText:'현재 초안을 저장하지 못했습니다'}).waitFor();
 assert.equal(await read('kind'),'surgery');
 assert.equal(await read('cost'),'저장 실패에도 보존할 비용');
 assert.equal((await getRecords()).draft.body.cost,'합성 비용');
 assert.equal(await preview.isVisible(),true);
 await fixture(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.fail(false));
 await preview.getByRole('button',{name:'입원 동의서 새로 작성'}).click();
 await frame.getByRole('button',{name:'현재 초안 저장 후 새로 작성'}).click();
 await frame.locator('[name=kind]').locator('option:checked').filter({hasText:'입원 동의서'}).waitFor({state:'attached'});
 assert.equal((await getRecords()).draft.body.cost,'저장 실패에도 보존할 비용');
});

test('a changed source must be previewed again before switching and search changes clear the preview',async t=>{
 const {frame,read,search,status,preview,openOther,fixture,getRecords}=await setup(t,390,true);
 await search('합성 질환');
 await openOther();
 await fixture(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.autoMode('source-picker-updated'));
 await preview.getByRole('button',{name:'입원 동의서 새로 작성'}).click();
 await frame.getByRole('button',{name:'새 동의서 작성',exact:true}).click();
 await status.filter({hasText:'설명이 변경되었습니다'}).waitFor();
 assert.match(await preview.innerText(),/최신 가상 입원 원문/);
 assert.equal(await read('kind'),'surgery');
 assert.equal((await getRecords()).writes.length,0);
 await frame.locator('[data-consent-auto-query]').fill('합성 교정술');
 assert.equal(await preview.count(),0);
});

test('selecting an exact same-kind result continues through comparison without any kind confirmation',async t=>{
 const {frame,write,read,search,results,getRecords}=await setup(t,390,true);
 await write('cost','새로 적은 비용');
 await search('합성 교정술');
 assert.equal(await read('method'),'합성 방법');
 await results.getByRole('button',{name:/합성 교정술.*이 설명 불러오기/}).first().click();
 const change=frame.locator('[data-act=apply-consent-replacement]');
 await change.waitFor();
 assert.equal(await frame.locator('dialog[open]').count(),0);
 const risk=frame.locator('.su-replace-row').filter({hasText:'후유증·부작용'}).locator('input');
 await risk.uncheck();
 await change.click();
 assert.match(await read('method'),/자동 방법/);
 assert.equal(await read('risks'),'합성 위험');
 assert.equal(await read('cost'),'새로 적은 비용');
 assert.equal((await getRecords()).writes.length,0);
});


test('a saved search result selects the same template after another screen reorders templates',async t=>{
 const {frame,search,read,status,fixture,results,getRecords}=await setup(t,390);
 await fixture(async()=>{
  const f=document.querySelector('#fixture-frame').contentWindow.ConsentFixture,p=f.prefs();
  p.templates.push({name:'다른 병원 서식',species:'dog',body:{kind:'surgery',title:'다른 수술',method:'선택하지 않은 수술 문구'}});
  f.replacePrefs(p);await f.reset();
 });
 await frame.locator('[data-act=new]').click();
 await search('합성 원내 교정술');
 const card=results.getByRole('button',{name:/합성 원내 교정술.*이 설명 불러오기/});
 const settings=frame.locator('[data-consent-form] .su-toolbar [data-act=consent-operations]');
 const original=await getRecords();
 await fixture(()=>{
  const f=document.querySelector('#fixture-frame').contentWindow.ConsentFixture,p=f.prefs();
  f.replacePrefs({...p,revision:p.revision+1,templates:p.templates.reverse()});
 });
 await settings.click();
 await frame.locator('[data-operation-fresh]').filter({hasText:'버전 3'}).waitFor();
 await frame.locator('[data-operation-close]').click();
 await card.click();
 assert.equal(await read('title'),'합성 원내 교정술');
 assert.equal(await read('method'),'원내 수술 설명');
 assert.deepEqual(await getRecords(),original);

 await search('합성 원내 교정술');
 await fixture(()=>{
  const f=document.querySelector('#fixture-frame').contentWindow.ConsentFixture,p=f.prefs();
  p.templates.find(t=>t.name==='합성 질환 병원 서식').body.method='다른 PC에서 바꾼 설명';
  f.replacePrefs({...p,revision:p.revision+1});
 });
 await settings.click();
 await frame.locator('[data-operation-fresh]').filter({hasText:'버전 4'}).waitFor();
 await frame.locator('[data-operation-close]').click();
 await card.click();
 assert.match(await status.innerText(),/서식이 변경되었습니다/);
 assert.equal(await read('method'),'원내 수술 설명');
 assert.deepEqual(await getRecords(),original);
});

test('closing a long mobile preview restores visibility, focus, search and expanded results',async t=>{
 const {page,frame,search,fixture,preview,openOther,target,results,getRecords}=await setup(t,390,true);
 await page.locator('#fixture-frame').evaluate(el=>el.style.height='560px');
 await fixture(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.autoMode('source-picker-long-preview'));
 const original=await getRecords(),query='합성 질환';
 await search(query);
 await results.getByText('같은 종류 더 보기',{exact:false}).click();
 await openOther();
 const openBefore=await results.locator('details[open] summary').allTextContents();
 assert.equal(openBefore.length,2);
 const body=preview.locator('.su-source-preview-body');
 assert.ok(await body.evaluate(el=>el.scrollHeight>el.clientHeight));
 const scroll=await body.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;});
 await fixture(()=>{
  const f=document.querySelector('#fixture-frame').contentWindow.ConsentFixture,p=f.prefs();
  p.templates[0].body.method='현재 승인 설명과 무관한 병원 서식 수정';
  f.replacePrefs({...p,revision:p.revision+1});
 });
 await frame.locator('[data-consent-form] .su-toolbar [data-act=consent-operations]').click();
 await frame.locator('[data-operation-fresh]').filter({hasText:'버전 3'}).waitFor();
 await frame.locator('[data-operation-close]').click();
 assert.equal(await body.evaluate(el=>el.scrollTop),scroll);
 await preview.getByRole('button',{name:'미리보기 닫기'}).click();
 assert.equal(await frame.locator('[data-consent-auto-query]').inputValue(),query);
 assert.deepEqual(await results.locator('details[open] summary').allTextContents(),openBefore);
 assert.ok(await target.evaluate(el=>{const r=el.getBoundingClientRect();return document.activeElement===el&&r.bottom>0&&r.top<innerHeight;}));
 assert.deepEqual(await getRecords(),original);
});

test('operations merge different fields and matching edits before an explicit save',async t=>{
 const {frame,fixture,getRecords}=await setup(t,390,true);
 const old={emergencyContact:'기존 연락 안내',inpatientUpdates:'기존 입원 안내',standardProcedures:'기존 지침'};
 const shared='두 곳에서 같은 내용으로 고친 지침';
 await fixture((operations)=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.externalPrefs(operations),old);
 const original=await getRecords();
 await frame.locator('[data-consent-form] .su-toolbar [data-act=consent-operations]').click();
 const field=key=>frame.locator('[data-operation="'+key+'"]');
 const save=frame.locator('[data-operation-save]'),panel=frame.locator('[data-operation-conflict]');
 const merged={...old,emergencyContact:'내가 작성한 연락 안내',inpatientUpdates:'다른 PC의 입원 안내',standardProcedures:shared};
 await field('emergencyContact').fill(merged.emergencyContact);
 await field('standardProcedures').fill(shared);
 await fixture(operations=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.externalPrefs(operations),{...merged,emergencyContact:old.emergencyContact});
 await save.click();
 await frame.locator('[data-operation-status]').filter({hasText:'충돌'}).waitFor();
 const attempts=(await getRecords()).writes.length;
 await frame.locator('[data-operation-retry]').click();
 await frame.locator('[data-operation-status]').filter({hasText:'내 입력과 최신 설정을 반영했습니다'}).waitFor();
 assert.equal(await panel.isVisible(),false);
 assert.equal((await getRecords()).writes.length,attempts);
 for(const [key,value] of Object.entries(merged))assert.equal(await field(key).inputValue(),value);
 await save.click();
 await frame.locator('[data-consent-operations-dialog]').waitFor({state:'detached'});
 const saved=await fixture(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.prefs().operations);
 for(const [key,value] of Object.entries(merged))assert.equal(saved[key],value);
 const after=await getRecords();
 assert.deepEqual(after.draft,original.draft);
 assert.deepEqual(after.signed,original.signed);
});

for(const width of [390,1200])test('search reads current hospital templates and waits for selections before applying revised text '+width,async t=>{
 const {frame,search,read,fixture,results,status,getRecords}=await setup(t,width);
 const initial=await getRecords(),query='합성 원내 교정술';
 const refresh=frame.locator('[data-act=refresh-consent-sources]');
 await search(query);
 await fixture(()=>{
  const f=document.querySelector('#fixture-frame').contentWindow.ConsentFixture,p=f.prefs();
  p.templates[0].body.method='다른 PC에서 저장한 최신 원내 설명';
  f.replacePrefs({...p,revision:p.revision+1});
 });
 const method=await read('method');
 await search(query);
 const card=results.getByRole('button',{name:/합성 원내 교정술.*서식 변경됨.*미리보기/});
 await card.waitFor();
 await refresh.click();
 await card.click();
 const panel=frame.locator('[data-consent-replacement]');
 const choice=panel.locator('.su-replace-row').filter({hasText:'다른 PC에서 저장한 최신 원내 설명'}).locator('[data-replace-field]');
 assert.match(await panel.innerText(),/병원 서식 본문이 변경되었습니다/);
 assert.equal(await choice.isChecked(),false);
 assert.equal(await panel.getByRole('button',{name:'선택 항목 적용'}).isDisabled(),true);
 assert.equal(await read('method'),method);
 await choice.check();
 await panel.getByRole('button',{name:'선택 항목 적용'}).click();
 assert.equal(await read('method'),'다른 PC에서 저장한 최신 원내 설명');
 assert.deepEqual(await getRecords(),initial);

 await fixture(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.prefsFail(true));
 await refresh.click();
 await status.filter({hasText:'병원 서식 조회 실패'}).waitFor();
 assert.equal(await card.count(),0);
 assert.equal(await read('method'),'다른 PC에서 저장한 최신 원내 설명');
 await fixture(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.prefsFail(false));
 await search(query);
 assert.equal(await card.count(),0);
 assert.match(await results.innerText(),/합성 원내 교정술/);
 assert.deepEqual(await getRecords(),initial);
});

test('identical operation edits and reverted changes cannot be saved again',async t=>{
 const {frame,fixture,getRecords}=await setup(t,390,true);
 const old={emergencyContact:'기존 연락 안내'};
 const shared={emergencyContact:'양쪽에서 함께 입력한 연락 안내'};
 await fixture(ops=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.externalPrefs(ops),old);
 const initial=await getRecords();
 await frame.locator('[data-consent-form] .su-toolbar [data-act=consent-operations]').click();
 const field=frame.locator('[data-operation=emergencyContact]'),save=frame.locator('[data-operation-save]');
 assert.equal(await save.isDisabled(),true);
 await field.fill('  기존 연락 안내  ');
 assert.equal(await save.isDisabled(),true);
 await field.fill(shared.emergencyContact);
 assert.equal(await save.isEnabled(),true);
 await fixture(ops=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.externalPrefs(ops),shared);
 await save.click();
 await frame.locator('[data-operation-status]').filter({hasText:'충돌'}).waitFor();
 const snapshot=await getRecords();
 await frame.locator('[data-operation-retry]').click();
 await frame.locator('[data-operation-status]').filter({hasText:'이미 최신 설정입니다.'}).waitFor();
 assert.equal(await frame.locator('[data-operation-choice]').count(),0);
 assert.equal(await field.inputValue(),shared.emergencyContact);
 assert.equal(await save.isDisabled(),true);
 await field.fill('이후 추가로 수정한 연락 안내');
 assert.equal(await save.isEnabled(),true);
 await field.fill(shared.emergencyContact);
 assert.equal(await save.isDisabled(),true);
 await frame.locator('[data-operation-close]').click();
 assert.deepEqual(await getRecords(),snapshot);
 assert.deepEqual(snapshot.draft,initial.draft);
 assert.deepEqual(snapshot.signed,initial.signed);
});
