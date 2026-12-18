const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync,mkdirSync}=require('node:fs'),{resolve,extname}=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const root=resolve(__dirname,'..');let browser,server,origin;
before(async()=>{server=http.createServer((req,res)=>{try{const name=new URL(req.url,'http://local').pathname.slice(1)||'index.html';res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'})[extname(name)]||'application/octet-stream');res.end(readFileSync(resolve(root,name)));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
async function setup(t,width=1280){const p=await browser.newPage({viewport:{width,height:1000}});p.setDefaultTimeout(15000);t.after(()=>p.close());await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await p.goto(origin);return p;}
async function printCopy(p){await p.evaluate(()=>{document.getElementById('printTest')?.remove();const copy=document.getElementById('pdfDocument').cloneNode(true);copy.id='printTest';copy.style.zoom='';copy.className='pdf-document print-only';copy.style.display='block';document.body.append(copy);document.getElementById('appView').style.display='none';document.getElementById('loginView').style.display='none';});await p.emulateMedia({media:'print'});}
async function fits(p){const failures=await p.locator('#printTest .pdf-page').evaluateAll(pages=>pages.flatMap((page,i)=>{const footer=page.querySelector('.pdf-footer').getBoundingClientRect(),box=page.getBoundingClientRect();return [...page.querySelectorAll('.guardian-page-body,.guardian-page-body *')].filter(n=>n.getBoundingClientRect().bottom>footer.top-10||n.scrollWidth>n.clientWidth+2).map(n=>({page:i,tag:n.tagName,cls:n.className,text:n.textContent.slice(0,40),bottom:n.getBoundingClientRect().bottom-box.top,footer:footer.top-box.top}));}));assert.deepEqual(failures,[]);}
test('all built-in guardian templates stay inside the footer',async t=>{const p=await setup(t);const ids=await p.evaluate(()=>templates.map(t=>t.id));for(const id of ids){await p.evaluate(id=>{currentTemplateId=id;renderAdvancedPdf();},id);await printCopy(p);await fits(p);}assert.ok(ids.length>=20);});
for(const width of [390,1280])test('long instructions continue with every item intact at '+width,async t=>{const p=await setup(t,width);const count=await p.evaluate(()=>{const t=templates[0];t.sections=[['처방약과 예방약 관리',Array.from({length:20},(_,i)=>'항목'+String(i).padStart(2,'0')+' '+('담당 수의사의 지시에 따라 확인하고 관찰 결과를 기록해주세요. ').repeat(5))],['생활 관리',['식사와 활동을 확인해주세요.']],['재검 준비',['기록을 지참해주세요.']]];currentTemplateId=t.id;renderAdvancedPdf();return document.querySelectorAll('#pdfDocument .pdf-page').length;});assert.ok(count>8);await printCopy(p);await fits(p);const content=await p.locator('#printTest').innerText();for(let i=0;i<20;i++)assert.ok(content.includes('항목'+String(i).padStart(2,'0')));assert.match(content,/이어서/);const before=await p.locator('#pdfDocument').innerHTML();await p.evaluate(()=>paginateGuardianDocument(document.getElementById('pdfDocument'),true));assert.equal(await p.locator('#pdfDocument').innerHTML(),before);});
test('single very long paragraph is split without losing text',async t=>{const p=await setup(t);const expected='수의사와 상의하여 관찰 내용을 기록합니다. '.repeat(300);await p.evaluate(text=>{const r=document.getElementById('pdfDocument');r.innerHTML='<div class="pdf-page">'+pdfHeader('긴 지시','확인사항')+'<section class="pdf-section"><h2>관리 지시</h2><p>'+text+'</p></section>'+pdfFooter()+'</div>';paginateGuardianDocument(r);},expected);assert.ok(await p.locator('#pdfDocument .pdf-page').count()>1);assert.equal(await p.locator('#pdfDocument .guardian-page-body p').allTextContents().then(a=>a.join('')),expected);await printCopy(p);await fits(p);});
test('long individual discharge instructions and medication tables retain content',async t=>{const p=await setup(t);await p.evaluate(()=>{document.querySelector('#patientName').value='검증 환자';hospital.name='검증 병원';medications=Array.from({length:4},(_,i)=>({name:'검증약 '+i,dose:'처방 라벨의 용량을 확인합니다. '.repeat(8),times:'08:00, 20:00',duration:'28',frequency:'하루 2회'}));renderMedicationSheet();});await printCopy(p);await fits(p);for(let i=0;i<4;i++)assert.match(await p.locator('#printTest').innerText(),new RegExp('검증약 '+i));});
test('representative care example produces readable pages and a matching print PDF',async t=>{const p=await setup(t);await p.evaluate(()=>{currentTemplateId=templates[0].id;renderAdvancedPdf();});await printCopy(p);await fits(p);const dir=resolve(root,'../guardian-print-review');mkdirSync(dir,{recursive:true});await p.locator('#printTest .pdf-page').nth(2).screenshot({path:resolve(dir,'guardian-care-page.png')});await p.pdf({path:resolve(dir,'guardian-care.pdf'),format:'A4',preferCSSPageSize:true,printBackground:true});});
test('summary, daily card and staff sheet fit after pagination',async t=>{const p=await setup(t);for(const name of ['renderDischargeSummary','renderCheckCard','renderStaffSheet']){await p.evaluate(name=>window[name](1),name);await printCopy(p);await fits(p);assert.ok(await p.locator('#printTest .pdf-page').count()>0);}});
test('print window uses the same complete pages and footer clearance',async t=>{
 const p=await setup(t);
 const opened=p.waitForEvent('popup');
 await p.evaluate(()=>{
  currentOutput='pdf';renderCurrentOutput();
  const open=window.open.bind(window);
  window.open=(...args)=>{
   const popup=open(...args);
   popup.print=()=>{popup.document.body.dataset.printReady='true';};
   return popup;
  };
  void printCurrent();
 });
 const print=await opened;
 t.after(()=>print.close());
 await print.emulateMedia({media:'print'});
 await print.locator('body[data-print-ready]').waitFor({state:'attached'});
 await print.evaluate(()=>{document.querySelector('.pdf-document').id='printTest';});
 await fits(print);
 assert.equal(await print.locator('.pdf-page').count(),await p.locator('#pdfDocument .pdf-page').count());
});
