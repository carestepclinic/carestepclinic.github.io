const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');let browser,server,url;
before(async()=>{server=http.createServer((req,res)=>{const file=path.resolve(root,new URL(req.url,'http://local').pathname.slice(1)||'index.html');if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({executablePath:process.env.HQ_TEST_BROWSER,headless:true});});
after(async()=>{await browser?.close();server?.closeAllConnections();await new Promise(r=>server?.close(r));});
async function fixture(t,width=1200){const p=await browser.newPage({viewport:{width:Math.max(width,800),height:1000}});p.setDefaultTimeout(7000);t.after(()=>p.close());const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());await p.goto(url+'/test/consent-flow-browser.html');await p.locator('#width').selectOption(String(width));const f=p.frameLocator('#fixture-frame');await f.locator('[data-act=new]').waitFor();await ready(p);t.after(()=>assert.deepEqual(errors,[]));return {p,f};}
async function ready(p){await p.waitForFunction(()=>!document.querySelector('#fixture-frame').contentDocument.querySelector('.su').hasAttribute('aria-busy'));}
async function draft(p,f,template,options={}){await p.evaluate(({template,options})=>{const w=document.querySelector('#fixture-frame').contentWindow,F=w.ConsentFixture,b=F.docs.find(d=>d.id==='draft').body;b.method=options.text||template;b.anesthesiaPlan='none';b.generalAnesthesia=false;b.explanationSources={method:{sourceId:'synthetic-approved',revision:2,title:'승인된 합성 설명',text:template}};b.patientReviewFields=['method'];if(options.collapse){b.necessity='승인된 합성 목적';b.explanationSources.necessity={sourceId:'synthetic-approved',revision:2,title:'승인된 합성 설명',text:b.necessity};}}, {template,options});await f.locator('[data-consent=draft]').click();await ready(p);}

const input=f=>f.locator('[data-surgery-key=method][data-surgery-part=base]');
const anesthesia=f=>f.locator('[data-surgery-key=method][data-surgery-part=anesthesia]');
const saved=p=>p.evaluate(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.docs.find(d=>d.id==='draft'));
async function signedSnapshot(p){return p.evaluate(()=>{const d=document.querySelector('#fixture-frame').contentWindow.ConsentFixture.docs.find(d=>d.id==='signed');d.signedAt='2026-11-18T00:00:00Z';d.body.signatures={doctor:[[[.1,.2],[.3,.4]]],guardian:[[[.4,.3],[.2,.1]]]};d.audit=[{action:'consent.sign',created_at:d.signedAt}];return JSON.stringify(d);});}
async function signedUnchanged(p,before){assert.equal(await p.evaluate(()=>JSON.stringify(document.querySelector('#fixture-frame').contentWindow.ConsentFixture.docs.find(d=>d.id==='signed'))),before);assert.equal(await p.evaluate(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.calls.some(c=>c.method!=='GET'&&(c.path.endsWith('/sign')||c.path.includes('/consents/signed')))),false);}
async function fillRemaining(f){for(const n of await f.locator('textarea[data-combined-explanation]').all()){if(await n.isVisible()){const text=await n.inputValue();if(/\[입력\s*:/.test(text))await n.fill(text.replace(/\[입력\s*:[^\]]*\]/g,'합성 환자별 확인 내용'));}}}
for(const width of [390,1200])test('combined approved prose keeps pending guidance, saves exact edits and reaches unsigned review '+width,async t=>{
 const {p,f}=await fixture(t,width),signed=await signedSnapshot(p),template='승인된 합성 수술 설명';
 const original=template+'\n\n이번 환자에서 확인한 내용\n수술 부위·좌우: [입력: 부위]\n실제 수술 범위: [입력: 범위]\n별도 상담: [입력: 확인 내용]\n병원 운영 · 응급·야간 연락: [입력: 병원 안내]';
 await draft(p,f,template,{text:original});
 await f.locator('[data-anesthesia-plan]').selectOption('general');await ready(p);
 assert.equal(await input(f).count(),1);assert.equal(await input(f).isVisible(),true);assert.equal(await input(f).inputValue(),original);
 assert.equal(await f.locator('[data-default-summary]:visible,[data-short-key=method]:visible').count(),0);
 assert.equal(await anesthesia(f).count(),1);await anesthesia(f).fill('합성 마취 계획');
 await f.locator('[name=plannedAt]').fill('');await f.locator('[data-act=save-consent-draft]').click();await ready(p);
 const before=await saved(p);assert.ok(before.body.method.includes(original));assert.ok(before.body.method.includes('합성 마취 계획'));
 await f.locator('[data-act=back]').click();await f.locator('[data-consent=draft]').click();await ready(p);
 assert.equal(await input(f).inputValue(),original);assert.equal(await anesthesia(f).inputValue(),'합성 마취 계획');
 await f.locator('[type=submit]').click();await ready(p);assert.equal(await f.locator('.su-document').count(),0);
 assert.equal(await input(f).evaluate(n=>n===document.activeElement),true);
 assert.equal(await input(f).getAttribute('data-pending-input'),'method');
 assert.equal(await f.locator('[name=plannedAt]').getAttribute('data-pending-input'),'plannedAt');
 assert.match(await f.locator('.su-consent-dock [data-consent-save-status]').innerText(),/진료 방법·내용/);
 assert.equal(await f.locator('[data-consent-issues]').isVisible(),false);
 assert.equal(await input(f).inputValue(),original);
 const edited=original.replace('[입력: 부위]','합성 좌측 부위').replace('[입력: 범위]','합성 시행 범위').replace('[입력: 확인 내용]','합성 환자별 확인 내용').replace('[입력: 병원 안내]','합성 병원 연락 안내');
 await input(f).fill(edited);await fillRemaining(f);
 await f.locator('[name=plannedAt]').fill(await p.evaluate(()=>document.querySelector('#fixture-frame').contentWindow.ConsentFixture.future()));
 assert.equal(await f.locator('[data-pending-input]').count(),0);
 await f.locator('[type=submit]').click();await ready(p);assert.equal(await f.locator('.su-document').count(),1);
 const report=await f.locator('.su-document').innerText();for(const text of [template,'합성 마취 계획','합성 환자별 확인 내용','합성 병원 연락 안내'])assert.ok(report.includes(text));assert.doesNotMatch(report,/\[입력:/);
 const after=await saved(p);assert.equal(after.status,'draft');assert.equal(after.body.signatures,undefined);assert.deepEqual(after.body.patientReviewFields,[]);
 assert.ok(after.body.method.includes(edited));for(const key of ['patientName','guardianName','diagnosis','cost'])assert.equal(after.body[key],before.body[key]);
 assert.equal(await f.locator('[data-sign]').count(),2);
 await signedUnchanged(p,signed);
 assert.ok(await f.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
test('remaining placeholders in one combined field stay required until both are completed',async t=>{
 const {p,f}=await fixture(t),signed=await signedSnapshot(p),original='수정된 문장: [입력: 하나] 및 [입력: 둘]';
 await draft(p,f,'원래 합성 설명',{text:original});
 await f.locator('[data-anesthesia-plan]').selectOption('general');await ready(p);await anesthesia(f).fill('작성된 합성 계획');
 assert.equal(await input(f).count(),1);assert.equal(await input(f).inputValue(),original);
 await f.locator('[type=submit]').click();await ready(p);
 assert.equal(await input(f).evaluate(n=>n===document.activeElement),true);assert.equal(await input(f).getAttribute('data-pending-input'),'method');
 assert.ok((await saved(p)).body.method.includes(original));assert.equal(await f.locator('[data-sign]').count(),0);
 const partial=original.replace('[입력: 하나]','합성 첫 답변');await input(f).fill(partial);
 await f.locator('[type=submit]').click();await ready(p);
 assert.equal(await input(f).getAttribute('data-pending-input'),'method');assert.equal(await input(f).inputValue(),partial);assert.equal(await f.locator('[data-sign]').count(),0);
 const complete=partial.replace('[입력: 둘]','합성 둘째 답변');await input(f).fill(complete);await fillRemaining(f);
 await f.locator('[type=submit]').click();await ready(p);
 assert.equal(await f.locator('.su-document').count(),1);assert.ok((await f.locator('.su-document').innerText()).includes(complete));
 const after=await saved(p);assert.equal(after.status,'draft');assert.equal(after.body.signatures,undefined);assert.ok(after.body.method.includes(complete));assert.ok(after.body.method.includes('작성된 합성 계획'));
 assert.equal(await f.locator('[data-sign]').count(),2);await signedUnchanged(p,signed);
});
