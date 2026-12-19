const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const practiceSource=fs.readFileSync(require.resolve('../practice-clinic.js'),'utf8');
function runtime(overrides={}){
 let adapter;
 const practiceRoot={};
 const inactiveView={classList:{contains:()=>false}};
 const document={
  getElementById(id){
   if(id==='practiceRoot')return practiceRoot;
   if(id==='practice'||id==='dashboard')return inactiveView;
   return null;
  },
  addEventListener(){}
 };
 // The dashboard is inactive in this fixture. Mount the real practice adapter without starting timers.
 const window={structuredClone,ClinicTodayDocuments:{mount:()=>({})},addEventListener(){},setInterval(){}};
 const context={
  window,document,structuredClone,
  PracticeTools:{mount(root,options){assert.equal(root,practiceRoot);adapter=options;return {};}},
  saasMode:'auth',
  saasMe:{clinic:{id:'a'},user:{id:'u'}},
  saasSessionMeta:{id:'session'},
  saasPermission:()=>true,
  saasHasFeature:()=>true,
  saasProWorkflow:()=>false,
  templates:[
   {id:'base',status:'live',title:'기본'},
   {id:'old',status:'live',_studio:true,_studioCentral:true,title:'이전 공개본'},
   {id:'local',status:'live',_studio:true,title:'로컬 공개본'},
   {id:'draft',status:'draft',title:'초안'}
  ],
  templateSpeciesLabel:t=>t.species||'대상 확인',
  saasRequest:async()=>({documents:[
   {workflowStatus:'published',vetReviewed:true,template:{id:'new',title:'새 공개본'},meta:{species:'고양이'}},
   {workflowStatus:'draft',vetReviewed:true,template:{id:'private',title:'미공개'}}
  ]}),
  ...overrides
 };
 vm.runInNewContext(practiceSource,context);
 assert.ok(adapter);
 return {adapter,context};
}
test('uses fresh published education, excludes withdrawn cached central and unpublished docs',async()=>{const {adapter}=runtime();const r=await adapter.consentEducation();assert.deepEqual(Array.from(r.items,x=>x.id),['base','local','new']);assert.equal(r.items[2].species,'고양이');});
test('education read permission and changed session reject source reuse',async()=>{const no=runtime({saasPermission:()=>false});await assert.rejects(no.adapter.consentEducation(),/권한/);const r=runtime();r.context.saasRequest=async()=>{r.context.saasSessionMeta.id='changed';return {documents:[]};};await assert.rejects(r.adapter.consentEducation(),/계정/);});
test('legacy accounts use the same materials-read fallback as the library',async()=>{const r=runtime({saasPermission:(_key,legacy)=>legacy});assert.ok((await r.adapter.consentEducation()).items.length);});
test('source failure stays an error and feature-free accounts retain available builtins',async()=>{const r=runtime({saasRequest:async()=>{throw Error('offline')}});await assert.rejects(r.adapter.consentEducation(),/offline/);const limited=runtime({saasHasFeature:()=>false,saasRequest:()=>{throw Error('unexpected')}});assert.deepEqual(Array.from((await limited.adapter.consentEducation()).items,x=>x.id),['base','local']);});
const window={};vm.runInNewContext(fs.readFileSync(require.resolve('../clinic-support.js'),'utf8'),{window});const map=window.ClinicSupport.educationSections;
test('source content is preserved, general description never becomes a patient diagnosis',()=>{const t={description:'일반 질환 안내',sections:[['수술 방법',['원문 A','원문 B']],['퇴원 후 관리',['원문 C']]],redFlags:['연락 증상']},before=JSON.stringify(t);for(const kind of ['surgery','transfusion','admission','discharge','euthanasia','other']){const b=map(t,kind);assert.equal(b[0].target,'');assert.ok(b.every(x=>!['diagnosis','cost'].includes(x.target)));assert.equal(b[1].text,'원문 A\n원문 B');if(kind==='euthanasia')assert.ok(b.every(x=>!x.target));else assert.equal(b[3].target,kind==='discharge'?'risks':'precautions');}assert.equal(JSON.stringify(t),before);});
const {rankConsentSources:rank,consentSourceFields:fields,relatedConsentSources:related}=window.ClinicSupport;
const protocol={id:'p',sourceKind:'common',title:'슬개골 탈구 진료 프로토콜',species:'dog',status:'published',revision:3,sourceContentId:'patella',body:{title:'슬개골 탈구 진료 프로토콜',disease:'슬개골 탈구',species:'dog',summary:'합성 적용 조건과 제외 조건',steps:[{title:'치료 목적',stage:'assessment',detail:'합성 필요성'},{title:'수술 방법',stage:'treatment',detail:'합성 방법'},{title:'합병증·부작용',stage:'monitoring',detail:'합성 위험'},{title:'재검',stage:'recheck',detail:'합성 재검'}]}};
test('topic matching excludes generic names, different diseases and incompatible species',()=>{assert.equal(rank([protocol],'수술 동의서','개').length,0);assert.equal(rank([protocol],'십자인대 파열','개').length,0);assert.equal(rank([protocol],'슬개골 탈구','고양이').length,0);assert.equal(rank([protocol],'슬개골탈구 수술','개').length,1);assert.equal(rank([protocol],'슬개골 탈구 수술','dog')[0].item.id,'p');});
test('protocol maps explicit fields with provenance, diagnosis remains a marked draft',()=>{const f=fields(protocol,'surgery');assert.match(f.diagnosis,/\[환자별 진단 확인 필요\] 슬개골 탈구/);assert.match(f.necessity,/합성 필요성/);assert.match(f.method,/합성 방법/);assert.match(f.risks,/합성 위험/);assert.match(f.precautions,/합성 재검/);assert.ok(Object.values(f).every(v=>v.includes('참고 자료:')&&v.includes('v3')));assert.ok(!('cost'in f));});
test('monitoring alone is not a complication and absent source text stays empty',()=>{const f=fields({...protocol,body:{steps:[{title:'관찰',stage:'monitoring',detail:'관찰 원문'}]}},'surgery');assert.ok(!f.risks&&!f.diagnosis&&!f.method&&!f.necessity);assert.match(f.precautions,/관찰 원문/);});
test('only linked education or identical explicit disease can supplement the primary source',()=>{assert.equal(related(protocol,{id:'patella',sourceKind:'education'}),true);assert.equal(related(protocol,{id:'other',disease:'슬개골 골절'}),false);assert.equal(related(protocol,{id:'hospital',disease:'슬개골탈구'}),true);});
const prepared={id:'prepared',variantId:'1',sourceKind:'prepared',title:'합성 질환 검사 설명',procedure:'합성 검사',disease:'합성 질환',species:'both',kind:'other',status:'published',sourceCurrent:true,revision:2,reviewedBy:'합성 검토자',fields:Object.fromEntries(['diagnosis','necessity','method','risks','precautions'].map(k=>[k,{text:'재구성한 합성 설명 '+k}]))};
test('the catalog lists only current approved explanations without reading raw source paragraphs',async()=>{
 const calls=[];
 const {adapter}=runtime({saasRequest:async path=>{
  calls.push(path);
  return {items:[
   prepared,
   {...prepared,id:'draft',status:'draft'},
   {...prepared,id:'stale',sourceCurrent:false},
   {...prepared,id:'excluded',exclusion:{active:true}}
  ]};
 }});
 const result=await adapter.consentSources();
 assert.deepEqual(Array.from(result.items,x=>x.id),['prepared']);
 assert.equal(result.items[0].sourceKind,'prepared');
 assert.deepEqual(calls,['/saas/practice/consent-explanations?view=catalog']);
});
test('fresh detail resolves the selected procedure and blocks withdrawal or changed session',async()=>{const r=runtime({saasRequest:async()=>({document:{...prepared,variants:[{...prepared,id:'1'}]}})});assert.equal((await r.adapter.consentSourceDocument(prepared)).variantId,'1');r.context.saasRequest=async()=>({document:{...prepared,status:'draft',variants:[{...prepared,id:'1'}]}});await assert.rejects(r.adapter.consentSourceDocument(prepared),/공개/);r.context.saasRequest=async()=>{r.context.saasSessionMeta.id='changed';return {};};await assert.rejects(r.adapter.consentSourceDocument(prepared),/계정/);});
test('approved surgery and general explanations keep the same prose without mixing unrelated types, variants or costs',()=>{
 const other=fields(prepared,'other');
 assert.equal(other.diagnosis,'[환자별 진단 확인 필요] '+prepared.fields.diagnosis.text);
 assert.equal(other.method,prepared.fields.method.text);
 assert.deepEqual(fields(prepared,'surgery'),other);
 assert.deepEqual(fields({...prepared,kind:'surgery'},'other'),other);
 for(const kind of ['admission','discharge','transfusion','euthanasia']){
  assert.deepEqual(Object.keys(fields(prepared,kind)),[],kind);
  assert.deepEqual(Object.keys(fields({...prepared,kind:'surgery'},kind)),[],kind);
 }
 assert.equal('cost' in fields({...prepared,fields:{...prepared.fields,cost:{text:'합성 비용'}}},'other'),false);
 assert.equal(related(prepared,{...prepared,variantId:'2'}),false);
});
test('missing permission and failed list cannot trigger a raw-protocol fallback',async()=>{let calls=0;const denied=runtime({saasPermission:()=>false,saasRequest:async()=>{calls++;return {};}});await assert.rejects(denied.adapter.consentSources(),/권한/);assert.equal(calls,0);const failed=runtime({saasRequest:async()=>{throw Error('offline')}});await assert.rejects(failed.adapter.consentSources(),/offline/);});

test('print title uses patient, procedure and Korean signed date with filesystem-safe text',()=>{const title=window.ClinicSupport.consentPrintTitle;assert.equal(title({signedAt:'2026-11-18T16:00:00Z',updatedAt:'2026-11-17T00:00:00Z',body:{patientName:' 모찌/콩\\별? ',title:'수술: 검사*<설명>"'}}),'모찌 콩 별_수술 검사 설명_2026-11-19');assert.equal(title({updatedAt:'2026-11-18T00:00:00Z',body:{}}),'환자 미입력_동의서_2026-11-18');});

test('catalog shares reads, expires after five minutes and refreshes on demand',async()=>{
 let now=1000,calls=0;
 const {adapter,context}=runtime({Date:{now:()=>now},saasRequest:async()=>{
  calls++;
  return {items:[prepared]};
 }});
 const [one,two]=await Promise.all([adapter.consentSources(),adapter.consentSources()]);
 assert.equal(calls,1);
 one.items[0].title='caller edit';
 assert.equal(two.items[0].title,prepared.title);
 now+=5*60*1000-1;
 assert.equal((await adapter.consentSources()).items[0].title,prepared.title);
 assert.equal(calls,1);

 let finish;
 context.saasRequest=()=>{
  calls++;
  return new Promise(resolve=>{finish=resolve;});
 };
 now++;
 assert.equal((await adapter.consentSources()).items[0].id,'prepared');
 const pending=adapter.consentSources({force:true});
 assert.equal(calls,2);
 finish({items:[{...prepared,id:'refreshed'}]});
 assert.equal((await pending).items[0].id,'refreshed');

 const forced=adapter.consentSources({force:true});
 assert.equal(calls,3);
 finish({items:[{...prepared,id:'forced'}]});
 assert.equal((await forced).items[0].id,'forced');
});
test('catalog is isolated by hospital, user, role, permissions and session and denied access clears cache',async()=>{let calls=0;const r=runtime({saasRequest:async()=>{calls++;return {items:[prepared]};}});await r.adapter.consentSources();for(const change of [()=>r.context.saasMe.clinic.id='b',()=>r.context.saasMe.user.id='v',()=>r.context.saasMe.role='staff',()=>r.context.saasMe.permissions=['materials.read'],()=>r.context.saasSessionMeta.id='new']){change();await r.adapter.consentSources();}assert.equal(calls,6);r.context.saasPermission=()=>false;await assert.rejects(r.adapter.consentSources(),/권한/);r.context.saasPermission=()=>true;await r.adapter.consentSources();assert.equal(calls,7);});
test('forced refresh failure never falls back to stale cache, retry and detail withdrawal invalidate it',async()=>{let calls=0,fail=false;const r=runtime({saasRequest:async path=>{calls++;if(fail)throw Error('offline');if(path.endsWith('/prepared'))return {document:{...prepared,variants:[{...prepared,id:'1',exclusion:{active:true}}]}};return {items:[prepared]};}});await r.adapter.consentSources();fail=true;await assert.rejects(r.adapter.consentSources({force:true}),/offline/);fail=false;await r.adapter.consentSources();assert.equal(calls,3);await assert.rejects(r.adapter.consentSourceDocument(prepared),/공개/);await r.adapter.consentSources();assert.equal(calls,5);});
test('session change during pending catalog rejects old result',async()=>{let finish;const r=runtime({saasRequest:()=>new Promise(resolve=>finish=resolve)});const pending=r.adapter.consentSources();r.context.saasMe.clinic.id='changed';finish({items:[prepared]});await assert.rejects(pending,/계정/);});
