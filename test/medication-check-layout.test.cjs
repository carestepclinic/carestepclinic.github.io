const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync,mkdirSync}=require('node:fs'),{resolve,extname}=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const root=resolve(__dirname,'..');let browser,server,origin;
before(async()=>{server=http.createServer((req,res)=>{try{const name=new URL(req.url,'http://local').pathname.slice(1)||'index.html';res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'})[extname(name)]||'application/octet-stream');res.end(readFileSync(resolve(root,name)));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true,executablePath:process.env.HQ_TEST_BROWSER});});
after(async()=>{await browser?.close();await new Promise(r=>server.close(r));});
const med=(patch={})=>({name:'검증약 A',dose:'1/2정',frequency:'하루 2회',times:'08:00, 20:00',duration:'28',meal:'식후',...patch});
async function sheet(t,meds,width=1200,options={}){
 const p=await browser.newPage({viewport:{width,height:1200}});
 p.setDefaultTimeout(8000);
 t.after(()=>p.close());
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 await p.clock.install({time:new Date(options.now||'2026-11-07T07:00:00Z')});
 await p.goto(origin);
 await p.evaluate(async({ms,date})=>{
  await document.fonts.load('10px "Carestep Pretendard"','투약');
  hospital.name='검증 병원';hospital.phone='02-000-0000';
  $('patientName').value='검증 환자';$('guardianName').value='검증 보호자';$('dischargeDate').value=date;$('recheckMode').value='';
  medications=ms;
  renderMedicationCheckSheet();
  const copy=$('pdfDocument').cloneNode(true);
  copy.id='printTest';copy.style.zoom='';copy.className='pdf-document print-only';copy.style.display='block';
  document.body.append(copy);
  $('appView').style.display='none';$('loginView').style.display='none';
 },{ms:meds,date:options.date||'2026-11-05'});
 await p.emulateMedia({media:'print'});
 return {p,errors};
}
async function checkFits(p){const checks=await p.locator('#printTest .pdf-page').evaluateAll(pages=>pages.map(page=>{const footer=page.querySelector('.pdf-footer').getBoundingClientRect();const tail=page.querySelector('.med-check-recheck');return {width:page.getBoundingClientRect().width,height:page.getBoundingClientRect().height,overlap:tail?tail.getBoundingClientRect().bottom>footer.top-3:false,wide:page.scrollWidth>page.clientWidth+1,clipped:page.scrollHeight>page.clientHeight+1};}));assert.ok(checks.every(v=>v.width===794&&v.height===1123&&!v.overlap&&!v.wide&&!v.clipped),JSON.stringify(checks));}
for(const width of [390,1200])test('downloaded medication PDF freezes the preview line breaks and keeps the draft '+width,async t=>{
 const longName='가상 검증용 긴 약품 이름으로 줄바꿈을 확인하는 약품 8';
 const unbrokenName='나'.repeat(26);
 const longDose='가상 용량 1/2단위 · 이 문구의 줄바꿈 위치 검증 확인';
 const longWord='아'.repeat(26);
 const meds=[med({dose:'1포',frequency:'하루 3회',times:'00:00, 08:00, 16:00',meal:'식사와 무관'}),
  med({name:longName,dose:longDose,frequency:'하루 4회 · 시험 출력에서 각 입력 문장 보존 확인',duration:'7'}),
  med({name:unbrokenName,dose:longWord,duration:'7'})];
 const {p,errors}=await sheet(t,meds,width,{date:'2026-12-18',now:'2026-12-18T03:35:00Z'});
 await p.evaluate(()=>document.fonts.ready);
 const result=await p.evaluate(async()=>{
  // Read the browser's visual lines independently of the PDF renderer.
  const fields='.med-check-med > b,.med-check-med > span';
  const reference=$('printTest').cloneNode(true);
  reference.removeAttribute('id');
  reference.style.position='absolute';
  reference.style.left='-10000px';
  document.body.append(reference);
  const referenceFields=[...reference.querySelectorAll(fields)];
  const expected=referenceFields.map(field=>{
   field.classList.remove('med-check-fixed-lines');
   field.textContent=field.textContent;
   const range=document.createRange(),lines=new Map(),text=field.firstChild;
   for(let i=0;i<text.length;i++){
    range.setStart(text,i);range.setEnd(text,i+1);
    const box=range.getBoundingClientRect(),line=Math.round(box.top);
    if(box.width)lines.set(line,(lines.get(line)||'')+text.data[i]);
   }
   return [...lines.values()].map(line=>line.replace(/\s+/g,' ').trim());
  });
  const medicationField=(index,tag)=>{
   const field=reference.querySelector('tr[data-med-index="'+index+'"] .med-check-med > '+tag);
   return {text:field.textContent,lines:expected[referenceFields.indexOf(field)]};
  };
  const names=[medicationField(1,'b'),medicationField(2,'b')];
  const descriptions=[medicationField(1,'span'),medicationField(2,'span')];
  reference.remove();
  const rendered=[];
  CarestepOutputLibraries.ensure=async()=>{};
  window.html2pdf=()=>{
   let node;
   const job={set:()=>job,from:el=>(node=el,job),toPdf:()=>job,toCanvas:()=>job,get:async kind=>{
    if(kind==='pdf')return {internal:{pageSize:{getWidth:()=>595,getHeight:()=>842}},addImage(){},addPage(){},getNumberOfPages:()=>$('printTest').querySelectorAll('.pdf-page').length,output:()=>new Blob(['synthetic PDF'])};
    for(const field of node.querySelectorAll(fields)){
     const lines=[''];
     for(const child of field.childNodes){
      if(child.nodeName==='BR')lines.push('');
      else lines[lines.length-1]+=child.textContent;
     }
     rendered.push({lines:lines.map(line=>line.replace(/\s+/g,' ').trim()),wrapping:getComputedStyle(field).whiteSpace});
    }
    const canvas=document.createElement('canvas');canvas.width=canvas.height=2;return canvas;
   }};
   return job;
  };
  const before=$('pdfDocument').innerHTML;
  $('caseExtra').value='PDF를 저장해도 유지할 작성 내용';
  await exportPdfElement('synthetic.pdf',{save:false,silent:true});
  return {expected,rendered,names,descriptions,draft:$('caseExtra').value,medications,sourceUnchanged:before===$('pdfDocument').innerHTML};
 });
 assert.ok(result.expected.some(lines=>lines.length>2));
 const [spaced,unbroken]=result.descriptions;
 assert.ok(spaced.lines.length>1);
 assert.equal(spaced.lines.join(' '),spaced.text);
 const wordFragments=unbroken.lines.flatMap(line=>line.match(/아+/g)||[]);
 assert.ok(wordFragments.length>1);
 assert.equal(wordFragments.join(''),longWord);
 const [spacedName,unbrokenNameOutput]=result.names;
 assert.ok(spacedName.lines.length>1);
 assert.equal(spacedName.lines.join(' '),longName);
 assert.ok(unbrokenNameOutput.lines.length>1);
 assert.equal(unbrokenNameOutput.lines.join(''),unbrokenName);
 assert.deepEqual(result.rendered.map(field=>field.lines),result.expected);
 assert.ok(result.rendered.every(field=>field.wrapping==='nowrap'));
 assert.equal(result.draft,'PDF를 저장해도 유지할 작성 내용');
 assert.deepEqual(result.medications,meds);
 assert.equal(result.sourceUnchanged,true);
 assert.deepEqual(errors,[]);
});
for(const [width,duration] of [[1200,'28'],[390,'90']])test('medication checklist print window keeps preview geometry and A4 pages '+width,async t=>{
 const meds=[med({dose:'1포',frequency:'하루 3회',times:'00:00, 08:00, 16:00',duration,meal:'식사와 무관'})];
 const {p,errors}=await sheet(t,meds,width,{date:'2026-12-18',now:'2026-12-18T03:35:00Z'});
 const layout=(page,root)=>page.locator(root+' .med-check-page').evaluateAll(pages=>pages.map(sheet=>{
  const pageBox=sheet.getBoundingClientRect();
  const section=sheet.querySelector('.med-check-week');
  const table=section.querySelector('table');
  const medicine=table.querySelector('.med-check-med');
  const checkbox=section.querySelector('.med-check-box');
  const bounds=element=>[element.offsetWidth,element.offsetHeight];
  return {
   width:sheet.offsetWidth,height:sheet.offsetHeight,
   brand:getComputedStyle(sheet.querySelector('.pdf-brandline')).backgroundColor,
   font:getComputedStyle(medicine).fontFamily,tableBounds:bounds(table),medicineBounds:bounds(medicine),
   border:getComputedStyle(table.querySelector('th')).borderBottomWidth,
   doses:sheet.querySelectorAll('.med-check-box').length,
   checkbox:bounds(checkbox),layout:getComputedStyle(checkbox.parentElement).display,
   inside:sheet.querySelector('.med-check-recheck').getBoundingClientRect().bottom<=sheet.querySelector('.pdf-footer').getBoundingClientRect().top&&sheet.scrollWidth<=pageBox.width+1
  };
 }));
 await p.emulateMedia({media:'screen'});
 await p.evaluate(()=>document.fonts.ready);
 const expected=await layout(p,'#printTest');
 const popupEvent=p.waitForEvent('popup');
 await p.evaluate(()=>{
  currentOutput='medcheck';
  const open=window.open.bind(window);
  window.open=(...args)=>{
   const popup=open(...args);
   popup.print=()=>{popup.document.body.dataset.printReady='true';};
   return popup;
  };
  void printCurrent();
  medications[0].name='인쇄 시작 후 수정한 가상 약품';
  renderMedicationCheckSheet();
 });
 const popup=await popupEvent;
 t.after(()=>popup.close());
 await popup.emulateMedia({media:'print'});
 await popup.locator('body[data-print-ready]').waitFor({state:'attached'});
 await popup.evaluate(()=>document.fonts.ready);
 const actual=await layout(popup,'.pdf-document');
 assert.equal(expected.reduce((count,page)=>count+page.doses,0),Number(duration)*3);
 assert.ok(expected.every(page=>page.inside&&page.medicineBounds[0]>=185&&page.checkbox[0]===14&&page.checkbox[1]===14));
 assert.deepEqual(actual,expected);
 assert.match(await p.locator('#pdfDocument .med-check-med').first().textContent(),/인쇄 시작 후 수정한 가상 약품/);
 assert.match(await popup.locator('.med-check-med').first().textContent(),/검증약 A/);
 const pdf=await popup.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});
 assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,expected.length);
 assert.deepEqual(errors,[]);
});
for(const width of [390,1200])test('28 days and two BID medications fit one readable A4 page '+width,async t=>{const {p,errors}=await sheet(t,[med(),med({name:'검증약 B'})],width);assert.equal(await p.locator('#printTest .pdf-page').count(),1);assert.equal(await p.locator('#printTest .med-check-week').count(),4);assert.equal(await p.locator('#printTest .med-check-box').count(),112);assert.equal(await p.evaluate(()=>medicationCheckMeta().pageCount),1);await checkFits(p);assert.deepEqual(errors,[]);if(width===1200){mkdirSync(resolve(root,'../medcheck-review'),{recursive:true});await p.locator('#printTest .pdf-page').screenshot({path:resolve(root,'../medcheck-review/28-days-two-medicines.png')});}});
test('90 days retain every dose and match page-count labels',async t=>{const {p}=await sheet(t,[med({duration:'90'})]);const pages=await p.locator('#printTest .pdf-page').count();assert.ok(pages<13);assert.equal(await p.locator('#printTest .med-check-box').count(),180);assert.equal(await p.evaluate(()=>medicationCheckMeta().pageCount),pages);assert.match(await p.evaluate(()=>medicationCheckFileLabel()),new RegExp('_'+pages+'P$'));assert.match(await p.locator('#printTest').innerText(),/90일차/);await checkFits(p);});
test('eight QID medications keep all times and split before footer',async t=>{const {p}=await sheet(t,Array.from({length:8},(_,i)=>med({name:'검증약 '+i,frequency:'하루 4회',times:'06:00, 12:00, 18:00, 23:00'})));assert.equal(await p.locator('#printTest .med-check-box').count(),8*28*4);await checkFits(p);});
test('different durations and EOD retain end days and rest days',async t=>{const {p}=await sheet(t,[med({duration:'3'}),med({name:'검증약 B',duration:'5'}),med({name:'검증약 C',duration:'28',frequency:'EOD · 2일에 1회',times:'08:00'})]);assert.equal(await p.locator('#printTest tr[data-med-index="0"] .med-check-box').count(),6);assert.equal(await p.locator('#printTest tr[data-med-index="1"] .med-check-box').count(),10);assert.equal(await p.locator('#printTest tr[data-med-index="2"] .med-check-box').count(),14);assert.equal(await p.locator('#printTest .med-check-eod-rest').count(),14);assert.equal(await p.locator('#printTest tr[data-med-index="0"]').count(),1);await checkFits(p);});
test('split week titles are numbered per week and unsplit titles stay concise',async t=>{
 const dose='용량은 처방 라벨에서 확인합니다. '.repeat(7);
 const meds=Array.from({length:8},(_,i)=>med({
  name:'검증용 긴 이름을 가진 약품 '+i,dose,
  duration:i===0?'21':'14',times:'06:00, 12:00, 18:00, 23:00',frequency:'하루 4회'
 }));
 const {p}=await sheet(t,meds);
 assert.equal(await p.locator('#printTest .med-check-box').count(),(8*14+7)*4);
 for(const [start,end] of [[1,7],[8,14]]){
  const titles=await p.locator('#printTest .med-check-week[data-start-day="'+start+'"] h2').allTextContents();
  assert.ok(titles.length>1);
  assert.deepEqual(titles,titles.map((_,i)=>start+'-'+end+'일차 · 표 '+(i+1)+'/'+titles.length));
 }
 assert.deepEqual(await p.locator('#printTest .med-check-week[data-start-day="15"] h2').allTextContents(),['15-21일차']);
 await checkFits(p);
});
test('no time uses one daily checkbox and invalid durations stay blocked',async t=>{const {p}=await sheet(t,[med({duration:'5',times:''})]);assert.equal(await p.locator('#printTest .med-check-box').count(),5);assert.match(await p.locator('#printTest').innerText(),/시간 미설정/);await p.evaluate(()=>{medications[0].duration='';renderMedicationCheckSheet();});assert.equal(await p.evaluate(()=>medicationCheckMeta().valid),false);assert.equal(await p.locator('#pdfDocument .med-check-box').count(),0);});
test('layout cache refreshes after doses, times and dates change and leaves inputs intact',async t=>{const ms=[med(),med({name:'검증약 B'})];const {p}=await sheet(t,ms);assert.equal(await p.evaluate(()=>JSON.stringify(medications)),JSON.stringify(ms));const result=await p.evaluate(()=>{const a=medicationCheckMeta();medications[0].duration='90';medications[0].times='08:17';const b=medicationCheckMeta();return {first:a.maxDays,next:b.maxDays,count:b.pageCount,key:medicationCheckLayoutCache.key};});assert.equal(result.first,28);assert.equal(result.next,90);assert.match(result.key,/08:17/);assert.equal(await p.locator('.med-check-probe').count(),0);});

for(const width of [390,1200])test('afternoon BID prescription starts at 20:00 and retains 14 doses '+width,async t=>{
 const {p,errors}=await sheet(t,[med({duration:'7'})],width,{date:'2026-11-07'});
 assert.equal(await p.locator('#printTest .med-check-box').count(),14);
 assert.equal(await p.locator('#printTest td[data-day="1"] .med-check-time-label').innerText(),'20:00');
 assert.equal(await p.locator('#printTest td[data-day="8"] .med-check-time-label').innerText(),'08:00');
 assert.match(await p.locator('#printTest').innerText(),/7일 처방/);
 assert.match(await p.locator('#printTest').innerText(),/2026-11-07 16:00/);
 assert.match(await p.locator('#printTest .med-check-med').first().textContent(),/총 14회/);
 await checkFits(p);assert.deepEqual(errors,[]);
 if(width===1200)await p.locator('#printTest .pdf-page').screenshot({path:resolve(root,'../medcheck-review/afternoon-14-doses.png')});
});
test('start stays fixed after the clock advances and a saved draft is restored',async t=>{
 const {p}=await sheet(t,[med({duration:'7'})],1200,{date:'2026-11-07'});
 const saved=await p.evaluate(()=>JSON.stringify(caseInfo));
 await p.clock.setSystemTime(new Date('2026-11-08T14:00:00Z'));
 const result=await p.evaluate(saved=>{caseInfo=JSON.parse(saved);renderMedicationCheckSheet();return medicationCheckMeta();},saved);
 assert.equal(result.start.time,'16:00');assert.equal(result.maxDays,8);assert.deepEqual(result.meds[0].daySlots['1'],['20:00']);
 assert.equal(await p.locator('#pdfDocument .med-check-box').count(),14);
});
test('manual start change updates both checklist and cache without changing prescribed dose',async t=>{
 const {p}=await sheet(t,[med({duration:'7'})],1200,{date:'2026-11-07'});
 const before=await p.evaluate(()=>JSON.stringify(medications));
 await p.evaluate(()=>{const input=document.getElementById('medicationCheckStartTime');input.value='21:00';input.dispatchEvent(new Event('change',{bubbles:true}));renderMedicationCheckSheet();});
 assert.equal(await p.locator('#pdfDocument .med-check-box').count(),14);
 assert.match(await p.locator('#pdfDocument td[data-day="1"]').innerText(),/시작 전/);
 assert.equal(await p.locator('#pdfDocument td[data-day="8"] .med-check-box').count(),2);
 assert.equal(await p.evaluate(()=>caseInfo.medicationCheckStart.time),'21:00');
 assert.equal(await p.evaluate(()=>JSON.stringify(medications)),before);
});
test('exact dose time is included and a time before all doses keeps the original end day',async t=>{
 const {p}=await sheet(t,[med({duration:'7'})],1200,{date:'2026-11-07',now:'2026-11-06T23:00:00Z'});
 assert.equal(await p.locator('#printTest td[data-day="1"] .med-check-box').count(),2);
 assert.equal(await p.evaluate(()=>medicationCheckMeta().maxDays),7);
});
test('mixed periods, missing times and EOD retain each prescribed count after late start',async t=>{
 const {p}=await sheet(t,[med({duration:'3'}),med({name:'B',duration:'5',times:'08:00',frequency:'하루 1회'}),med({name:'C',duration:'7',times:'08:00',frequency:'EOD · 2일에 1회'}),med({name:'D',duration:'2',times:''})],1200,{date:'2026-11-07'});
 for(const [i,n]of [6,5,4,2].entries())assert.equal(await p.locator('#printTest tr[data-med-index="'+i+'"] .med-check-box').count(),n);
 const m=await p.evaluate(()=>medicationCheckMeta().meds[2]);assert.deepEqual(Object.keys(m.daySlots),['2','4','6','8']);
 await checkFits(p);
});
test('different start dates reset the automatic cutoff and invalid manual times do not erase it',async t=>{
 const {p}=await sheet(t,[med({duration:'7'})],1200,{date:'2026-11-07'});
 await p.evaluate(()=>{const el=document.getElementById('medicationCheckStartTime');el.value='';el.dispatchEvent(new Event('change',{bubbles:true}));});
 assert.equal(await p.evaluate(()=>caseInfo.medicationCheckStart.time),'16:00');
 for(const date of ['2026-11-08','2026-11-06']){
  const m=await p.evaluate(date=>{document.getElementById('dischargeDate').value=date;renderMedicationCheckSheet();return medicationCheckMeta();},date);
  assert.equal(m.start.time,'00:00');assert.equal(m.maxDays,7);
 }
});
