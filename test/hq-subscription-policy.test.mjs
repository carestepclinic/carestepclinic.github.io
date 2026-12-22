import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../hq.html',import.meta.url),'utf8');
const clinic=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const capabilities=readFileSync(new URL('../clinic-capabilities.js',import.meta.url),'utf8');
function between(a,b){return src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));}
test('all inline scripts compile',()=>{
 for(const match of src.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(match[1].trim())new vm.Script(match[1]);
});
test('integrated HQ uses its own endpoint and authentication, with working navigation',()=>{
 assert.match(src,/ENDPOINT_KEY='carestep_hq_endpoint_v20261020'/);
 assert.match(src,/X-CARESTEP-HQ-SESSION/);
 assert.doesNotMatch(src,/carestep_ai_endpoint_v62/);
 assert.match(src,/\$\('endpoint'\)\.value=localStorage\.getItem\(ENDPOINT_KEY\)\|\|'https:\/\/carestep-ai-api\.kk04sdw\.workers\.dev'/);
 assert.match(src,/<a\b[^>]*id="openPartnerManagement"[^>]*data-view="partners"[^>]*href="#partners"/);
 assert.match(src,/<a\b[^>]*id="billingOpenPartners"[^>]*href="#partners"/);
 assert.match(src,/<section\b[^>]*id="partners"[^>]*class="view"/);
 assert.match(clinic,/id="operatorHqBillingLink"[^>]+href="\.\/hq\.html#billing"/);
 assert.match(src,/id="returnToClinic"[^>]+href="\.\/"/);
});
function fixture(){
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',value:'',textContent:''});return nodes.get(id);};
 const requests=[],notices=[],ctx=vm.createContext({$:get,document:{querySelectorAll:()=>[]},esc:s=>String(s??''),fmt:n=>String(n||0),money:n=>Number(n||0).toLocaleString('ko-KR')+'원',date:x=>x,hqButtonTask:async(_b,_l,_s,fn)=>fn(),req:async(path,o)=>requests.push({path,body:JSON.parse(o.body)}),loadBilling:async()=>{},toast:x=>notices.push(x),plans:[{planCode:'BASIC',displayName:'BASIC',monthlyPriceKrw:79000,annualPriceKrw:790000,features:{carestepHome:true,homePush:true,homeConsultation:true},limits:{members:5,packagesMonthly:500,messageCreditKrw:0,aiMode:'limited',aiCasesMonthly:10,storageMode:'limited',storageGb:10,importsPerRecord:5,summariesPerRecord:3},isActive:true}]});
 vm.runInContext(capabilities,ctx);
 vm.runInContext(between('const featureNames=','function entitlementHtml(')+between('function planHint(','function renderSubscriptions('),ctx);
 return {ctx,get,requests,notices};
}
test('HQ plan card separates SOLAPI charges from subscription benefits and retains HOME features',()=>{
 const f=fixture();
 const [basic]=f.ctx.plans;
 f.ctx.plans.push({...basic,planCode:'PRO',displayName:'PRO'});
 f.ctx.renderPlans();const html=f.get('planGrid').innerHTML;
 assert.match(html,/월 요금 · 부가세 별도/);assert.match(html,/HOME 신규 자료 게시/);assert.match(html,/병원 SOLAPI 계정에서 별도 결제/);
 assert.doesNotMatch(html,/class="input credit"|월 문자 크레딧|문자 0원/);
 assert.doesNotMatch(f.ctx.planHint('PILOT'),/5,000|문자.*한도/);
 for(const key of ['carestepHome','homePush','homeConsultation']){
  assert.equal((html.match(new RegExp('data-feature="'+key+'" checked disabled','g'))||[]).length,2,key);
 }
 const basicCard=html.slice(html.indexOf('data-plan="BASIC"'),html.indexOf('data-plan="PRO"'));
 const proCard=html.slice(html.indexOf('data-plan="PRO"'));
 for(const key of ['clinicalVisitSummary','staffPersonnel','staffAttendance']){
  assert.match(basicCard,new RegExp('data-feature="'+key+'"\\s+disabled'));
  assert.match(proCard,new RegExp('data-feature="'+key+'" checked disabled'));
 }
 assert.doesNotMatch(html,/월 메시지.*무제한/);
});
test('HQ plan updates omit credit fields so the server preserves existing central account limits',async()=>{
 const f=fixture(),values={monthly:'-1',annual:'790000',founding:'59000',members:'5',packages:'500',ai:'10',storage:'10',imports:'5',summaries:'3'};
 const card={dataset:{plan:'BASIC'},querySelectorAll:()=>[],querySelector:s=>s==='.active-plan'?{checked:true}:s==='.quoteRequired'?null:s.endsWith('Unlimited')?{checked:false}:s.endsWith('Mode')?{value:'limited'}:s==='.save-plan'?{}:{value:values[s.slice(1)]}};
 await f.ctx.savePlan(card);assert.equal(f.requests.length,0);
 values.monthly='79000';await f.ctx.savePlan(card);assert.equal(f.requests.length,1);
 assert.deepEqual(f.requests[0].body.limits,{members:5,packagesMonthly:500,aiMode:'limited',aiCasesMonthly:10,storageMode:'limited',storageGb:10,importsPerRecord:5,summariesPerRecord:3});
});
test('HQ usage table uses money for credit plans and counts for legacy plans',()=>{
 const f=fixture();
 f.ctx.messagingRates={};f.ctx.messagingBilling={totals:{},rows:[{clinicId:'new',clinicName:'Synthetic',planCode:'BASIC',credit:{usedKrw:45,includedKrw:0,availableKrw:955,reservedKrw:0,extraBudgetKrw:1000,pending:0,overageGrossKrw:50}}]};
 vm.runInContext(between('function renderUsageBilling(','function renderMonthlyOperationsReportsHQ('),f.ctx);
 f.ctx.renderUsageBilling();const html=f.get('messagingBillingTable').innerHTML;
 assert.match(html,/확정 사용 45원/);assert.match(html,/추가 예산 1,000원/);assert.doesNotMatch(html,/∞/);
});
