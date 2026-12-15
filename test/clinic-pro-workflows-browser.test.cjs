
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const {parseTable,compare}=require('../clinic-pro-payroll.js');
const root=path.resolve(__dirname,'..');
let browser,server,base;
test.before(async()=>{
 browser=await chromium.launch({headless:true,args:['--no-proxy-server'],executablePath:process.env.HQ_TEST_BROWSER});
 server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://local'),resource=url.pathname;
  if(resource==='/'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   res.end('<!DOCTYPE html><html lang="ko"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/clinic-pro-workflows.css"><script src="/clinic-pro-payroll.js"></script><script src="/clinic-pro-workflows.js"></script><main id="work"></main></html>');return;
  }
  if(resource.startsWith('/clinic-pro-')||resource.startsWith('/vendor/pdfjs-5.6.205/')){
   const file=path.resolve(root,'.'+resource);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
   if(resource.endsWith('.mjs')||resource.endsWith('.js'))res.setHeader('Content-Type','application/javascript');
   if(resource.endsWith('.css'))res.setHeader('Content-Type','text/css');
   fs.createReadStream(file).pipe(res);return;
  }
  res.writeHead(404).end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 base='http://127.0.0.1:'+server.address().port;
});
test.after(async()=>{await browser?.close();await new Promise(resolve=>server?.close(resolve));});
async function screen(t,tab,width){
 const page=await browser.newPage({viewport:{width,height:900}});
 const errors=[],outside=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin===base)return route.continue();outside.push(route.request().url());return route.abort();});
 await page.goto(base);page.setDefaultTimeout(8000);
 await page.evaluate(tab=>{
  window.quoteStore=null;window.failNext=false;window.calls=[];
  const patient={id:'synthetic-case',name:'가상 환자'};
  const request=async(path,opts={})=>{
   calls.push([path,opts.method||'GET']);
   if(path==='/clinic-pro/access')return {available:true,estimates:true,editEstimates:true,manageRates:true,notes:true,payroll:true};
   if(path==='/clinic-pro/rates')return {revision:1,lines:[{name:'가상 처치',unitPrice:45000}]};
   if(path.startsWith('/clinic-pro/estimates/cases?'))return {items:[{id:'demo-admission',label:'입원 · 가상 인계'}]};
   if(path.startsWith('/clinic-pro/estimates?patientId'))return {items:quoteStore?[{id:quoteStore.id,title:quoteStore.versions.at(-1).title,version:quoteStore.versions.length,total:quoteStore.versions.at(-1).total,confirmed:quoteStore.confirmations.length>0}]:[],after:null};
   if(path.startsWith('/clinic-pro/estimates?id'))return quoteStore;
   if(path==='/clinic-pro/estimates'){
    const d=JSON.parse(opts.body);
    if(quoteStore?.lastKey===d.requestKey)return quoteStore;
    const stored=quoteStore||{id:d.id,revision:0,versions:[],confirmations:[],reconciliations:[],patientId:patient.id,patientName:patient.name};
    if(d.action==='confirm'){
     stored.confirmations.push({version:d.version,checkedOn:d.checkedOn,method:d.method,evidence:d.evidence});
    }else{
     const lines=d.lines.map(l=>({...l,amount:l.quantity*l.unitPrice}));
     stored.versions.push({version:stored.versions.length+1,title:d.title,note:d.note,reason:d.reason,lines,
      total:lines.reduce((sum,line)=>sum+line.amount,0),createdAt:'2026-12-15T00:00:00Z'});
    }
    stored.revision++;if(d.caseId)stored.linkedCase={id:d.caseId,label:'입원 · 가상 인계'};stored.lastKey=d.requestKey;window.quoteStore=stored;
    if(window.failNext){window.failNext=false;throw Error('연결이 끊겼습니다.');}
    return stored;
   }
   if(path.startsWith('/clinic-pro/notes/sources'))return {items:[{id:'e1',label:'안과 기록',date:'2026-12-14',state:'기록 완료',notes:{assessment:'가상 원본 소견',plan:'가상 원본 계획'}}]};
   if(path==='/clinic-pro/notes/preview')return {source:JSON.parse(opts.body).notes,canGenerate:false,publicationDigest:'mock',payloadDigest:'mock'};
   if(path.startsWith('/clinic-pro/payroll?'))return {month:new URL('http://localhost'+path).searchParams.get('month'),items:[
    {id:'one',name:'가상 직원',stage:'초안',earnings:[{name:'기본급',amount:2000000}],deductions:[{name:'건강보험',amount:50000}]}]};
   throw Error('예상 밖 요청 '+path);
  };
  window.proView=ClinicProWorkflows.mount(document.getElementById('work'),{request,identity:()=>1,ready:()=>true,patient:()=>patient,clinicName:()=> '가상 병원'},tab);
  return window.proView.open();
 },tab);
 t.after(async()=>{assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);await page.close();});
 return page;
}
test('CSV and TSV compare values and require manual identity for duplicate names',()=>{
 const input=parseTable('성명,기본급,건강보험료,공제합계\n가상 직원,"2,040,000","50,000","50,000"');
 const local=[{id:'first',name:'가상 직원',stage:'확정',earnings:[{name:'기본급',amount:2000000}],deductions:[{name:'건강보험',amount:50000}]}];
 const [row]=compare(input,local);
 assert.equal(row.mismatch.find(x=>x.label==='기본급').accountant,2040000);
 assert.equal(row.mismatch.some(x=>x.label==='건강보험'),false);
 assert.equal(compare(input,[...local,{...local[0],id:'same'}])[0].selected,null);
 assert.equal(compare(input,local,{0:null})[0].selected,null);
 assert.equal(parseTable('성명\t기본급\t공제합계\n가상 직원\t2000000\t0')[0].needsReview,false);
});
for(const width of [390,1280])test('estimate preserves originals and resumes an ambiguous save '+width,async t=>{
 const p=await screen(t,'estimate',width);
 await p.getByRole('button',{name:'최초 견적 작성'}).click();
 await p.getByLabel('견적 이름').fill('가상 첫 견적');
 await p.getByRole('button',{name:'마취·입원 기록 불러오기'}).click();
 await p.getByLabel('연결할 기존 기록').selectOption('demo-admission');
 await p.getByLabel('병원 단가표').selectOption('0');
 assert.equal(await p.getByLabel('항목',{exact:true}).inputValue(),'가상 처치');
 await p.evaluate(()=>window.failNext=true);
 await p.getByRole('button',{name:'최초 견적 저장'}).click();
 await p.getByText('연결이 끊겼습니다.').waitFor();
 assert.equal(await p.getByLabel('견적 이름').inputValue(),'가상 첫 견적');
 await p.getByRole('button',{name:'최초 견적 저장'}).click();
 await p.getByText('보호자 확인 전',{exact:false}).waitFor();
 await p.getByText('연결한 기록 입원 · 가상 인계').waitFor();
 await p.getByRole('button',{name:'보호자 확인 기록'}).click();
 await p.getByLabel('확인한 경위 또는 서면 확인 자료').fill('가상 대면 확인');
 await p.getByLabel(/보호자가 위 견적을 확인/).check();
 await p.getByRole('button',{name:'확인 이력 저장'}).click();
 await p.getByText('보호자 확인 기록 있음',{exact:false}).waitFor();
 await p.getByRole('button',{name:'변경 견적 작성'}).click();
 await p.getByLabel('단가 (원)').fill('62000');
 await p.getByLabel('변경 사유').fill('가상 변경 근거');
 await p.getByRole('button',{name:'변경 견적 추가'}).click();
 await p.getByText(/최초 45,000원 · 현재 62,000원/).waitFor();
 const original=p.locator('summary').filter({hasText:'최초 견적'});
 await original.click();
 assert.equal(await p.getByText(/가상 대면 확인/).isVisible(),true);
 assert.equal(await p.evaluate(()=>quoteStore.versions.length),2);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});
test('visit notes reuse source only on selection and require review before copying',async t=>{
 const p=await screen(t,'visitdraft',1280);
 await p.getByLabel('수의사 평가',{exact:true}).fill('현재 작성 중인 내용');
 await p.getByRole('button',{name:'치과·안과·퇴원 기록 불러오기'}).click();
 await p.getByText(/2026-12-14 · 안과 기록/).click();
 assert.equal(await p.getByLabel('수의사 평가',{exact:true}).inputValue(),'현재 작성 중인 내용');
 await p.getByRole('button',{name:'이 기록의 문장 추가'}).click();
 assert.match(await p.getByLabel('수의사 평가',{exact:true}).inputValue(),/현재 작성 중인 내용[\s\S]*가상 원본 소견/);
 await p.getByRole('button',{name:'입력 내용으로 초안 만들기'}).click();
 const copy=p.getByRole('button',{name:'기존 차트용 복사'});
 assert.equal(await copy.isDisabled(),true);
 await p.getByLabel(/수의사가 진료 기록/).check();
 assert.equal(await copy.isEnabled(),true);
 await p.getByLabel('보호자 설명서',{exact:true}).fill('직접 고친 안내');
 assert.equal(await copy.isDisabled(),true);
 await p.getByRole('button',{name:'AI 전송 내용 미리보기'}).click();
 await p.getByText(/병원의 AI 전송 조건/).waitFor();
 assert.equal(await p.getByRole('button',{name:'AI 초안 만들기'}).count(),0);
});
test('payroll compares a locally loaded CSV against only the selected month',async t=>{
 const p=await screen(t,'paycompare',390);
 await p.getByLabel('급여 대상 월').fill('2026-11');
 await p.getByRole('button',{name:'CLINIC 급여 조회'}).click();
 await p.getByText('2026-11 CLINIC 급여 1명 조회 완료').waitFor();
 await p.getByLabel('세무사 급여대장 PDF·CSV').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',
  buffer:Buffer.from('성명,기본급,건강보험료\n가상 직원,2010000,50000')});
 await p.getByRole('table').waitFor();
 assert.match(await p.getByRole('table').innerText(),/기본급[\s\S]*2,010,000원[\s\S]*2,000,000원/);
 assert.doesNotMatch(await p.getByRole('table').innerText(),/건강보험/);
 await p.getByLabel('급여 대상 월').fill('2026-12');
 assert.equal(await p.getByRole('table').count(),0);
 assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method!=='GET').length),0);
 const rights=await p.evaluate(()=>['BASIC','PILOT','PRO','ENTERPRISE'].map(plan=>ClinicProWorkflows.allowed('paycompare',{authenticated:true,plan,can:()=>true})));
 assert.deepEqual(rights,[false,false,true,true]);
});

test('supported PDF is parsed locally with no payroll-file network upload',async t=>{
 const p=await screen(t,'paycompare',1280),render=await browser.newPage();
 try{
  await render.setContent('<style>body{font-family:"Malgun Gothic",sans-serif}.grid{display:grid;grid-template-columns:70px 80px 110px 110px 110px 110px 110px 110px;width:830px;font-size:12px}span{padding:2px}</style>'+
   '<div class="grid"><span>사원번호</span><span>성명</span><span>기본급</span><span>식대</span><span>국민연금</span><span>건강보험</span><span>고용보험</span><span>소득세</span>'+
   '<span>입사일</span><span>직급</span><span></span><span></span><span></span><span></span><span></span><span>공제합계</span>'+
   '<span>퇴사일</span><span>부서</span><span></span><span>지급합계</span><span></span><span></span><span></span><span>차인지급액</span>'+
   '<span>1</span><span>가상 직원</span><span>2,000,000</span><span>150,000</span><span>2,000</span><span>1,000</span><span>3,000</span><span>4,000</span>'+
   '<span>2025-01-01</span><span></span><span></span><span></span><span></span><span></span><span></span><span>10,000</span>'+
   '<span></span><span></span><span></span><span>2,150,000</span><span></span><span></span><span></span><span>2,140,000</span></div>');
  const pdf=await render.pdf({landscape:true,format:'A4'});
  await p.getByLabel('세무사 급여대장 PDF·CSV').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:pdf});
  await p.getByText(/synthetic\.pdf · 1명/).waitFor();
  assert.equal(await p.evaluate(()=>calls.filter(([,method])=>method!=='GET').length),0);
 }finally{await render.close();}
});
