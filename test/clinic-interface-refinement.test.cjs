const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const W=require('../clinic-record-workspace.js');
const settings=fs.readFileSync('clinic-settings.js','utf8'),html=fs.readFileSync('index.html','utf8'),crm=fs.readFileSync('patient-crm.js','utf8');
function resetFixture(){const d=new JSDOM('<button id="prior">병원정보 초기화</button>',{runScripts:'outside-only'}),w=d.window;w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.ClinicSettings={};w.saasMode='auth';w.saasMe={clinic:{id:'a'},user:{id:'u'}};w.eval(settings.slice(settings.indexOf('/* Confirm the scope')));w.document.getElementById('prior').focus();return {w,end:()=>w.close()};}
test('profile reset requires explicit confirmation; cancel, Escape and double clicks never authorize it',async()=>{for(const action of ['cancel','escape','close']){const f=resetFixture(),pending=f.w.ClinicSettings.confirmHospitalReset();assert.equal(f.w.document.querySelectorAll('dialog').length,1);assert.equal(await f.w.ClinicSettings.confirmHospitalReset(),false);const d=f.w.document.querySelector('dialog');if(action==='cancel')d.querySelector('[data-reset-cancel]').click();else d.dispatchEvent(new f.w.Event(action==='escape'?'cancel':'close',{cancelable:true}));assert.equal(await pending,false);assert.equal(f.w.document.activeElement.id,'prior');assert.equal(f.w.document.querySelector('dialog'),null);f.end();}});
test('profile reset confirms only for the same clinic and user',async()=>{for(const changed of [false,true]){const f=resetFixture(),p=f.w.ClinicSettings.confirmHospitalReset();if(changed)f.w.saasMe.clinic.id='other';f.w.document.querySelector('[data-reset-confirm]').click();assert.equal(await p,!changed);f.end();}});
test('reset event preserves values on cancellation and invokes the existing reset once after confirmation',async()=>{const start=html.indexOf("$('clearHospital').addEventListener"),end=html.indexOf('async function exportPdfElement',start),code=html.slice(start,end);for(const confirmed of [false,true]){let handler,saves=0;const original={name:'기존 병원',phone:'031',logo:'existing'},c={hospital:original,defaultHospital:{name:'',phone:'',logo:''},window:{ClinicSettings:{confirmHospitalReset:async()=>confirmed}},$:()=>({addEventListener:(k,fn)=>handler=fn}),saveHospitalData:()=>saves++,hydrateSettings(){},renderHospitalMeta(){},renderBuilder(){},toast(){}};vm.runInNewContext(code,c);await handler();assert.equal(saves,confirmed?1:0);if(!confirmed)assert.equal(c.hospital,original);else assert.deepEqual(JSON.parse(JSON.stringify(c.hospital)),c.defaultHospital);}});
test('record identity groups missing optional fields without dropping supplied identifiers or escaping',()=>{const p={name:'동명이름',guardianName:'<img onerror=x>',chartNumber:'00123'},before=JSON.stringify(p),out=W.listIdentity(p,'');assert.match(out,/차트 00123/);assert.match(out,/&lt;img/);assert.doesNotMatch(out,/<img/);assert.match(out,/미입력: 담당 수의사/);assert.match(out,/담당 수의사 미입력/);assert.equal(JSON.stringify(p),before);assert.doesNotMatch(W.listIdentity(p,'수의사'),/미입력/);assert.match(W.listIdentity({}),/미입력: 보호자 · 차트번호 · 담당 수의사/);});
test('save wording preserves partial prescription saves and never calls a server read a save',()=>{assert.equal(W.savedText('자동 저장됨 · 10:00'),'저장 완료 · 10:00');assert.equal(W.savedText('검사 저장됨 · 작성 중 처방 1건'),'검사 저장 완료 · 작성 중 처방 1건');assert.equal(W.savedText('저장 실패 · 입력 유지'),'저장 실패 · 입력 유지');assert.equal(W.status({state:'record'},'서버 연결됨 · 목록 확인 10:00')[1],'기록 조회');assert.equal(W.status({state:'editing'},'저장됨')[1],'작성 중');});
function crmFixture(){const d=new JSDOM('<div class="clinic-patient-columns"></div><div id="patientCrmList"></div><div id="patientCrmResultMeta"></div><div id="patientCrmPagination"></div><div id="patientCrmDetail"></div><button id="patientCrmSearchClear"></button>');const state={patients:[],pagination:{total:0,page:1,totalPages:1},metrics:{patients:0},active:'active',query:'',loaded:true,loading:false,error:'',pageSize:30};const c={document:d.window.document,crmState:state,$crm:id=>d.window.document.getElementById(id),crmScopeKey:()=> 'a',crmLoadingRows:()=>'<p>조회 중</p>',crmEscape:x=>String(x),crmLoad(){}};vm.createContext(c);vm.runInContext(crm.slice(crm.indexOf('  function crmRenderList('),crm.indexOf('  async function crmSelectGuardian(')),c);return {d,c,state};}
test('empty directory distinguishes first registration from no matching search and removes empty pagination',()=>{const f=crmFixture();f.c.crmRenderList();assert.match(f.d.window.document.getElementById('patientCrmList').textContent,/등록된 환자가 없습니다/);assert.equal(f.d.window.document.getElementById('patientCrmPagination').hidden,true);assert.equal(f.d.window.document.getElementById('patientCrmDetail').hidden,true);assert.equal(f.d.window.document.getElementById('patientCrmSearchClear').hidden,true);assert.doesNotMatch(f.d.window.document.getElementById('patientCrmResultMeta').textContent,/1\/1/);f.state.query='없는 환자';f.c.crmRenderList();assert.match(f.d.window.document.getElementById('patientCrmList').textContent,/조건에 맞는/);assert.equal(f.d.window.document.getElementById('patientCrmSearchClear').hidden,false);f.d.window.close();});
test('directory pagination remains available for more results and hides during failures',()=>{const f=crmFixture();Object.assign(f.state.pagination,{total:45,totalPages:2,hasNext:true});f.c.crmRenderPagination();assert.equal(f.d.window.document.getElementById('patientCrmPagination').hidden,false);assert.equal(f.d.window.document.querySelector('[data-crm-page=next]').disabled,false);f.state.error='접속 오류';f.c.crmRenderPagination();assert.equal(f.d.window.document.getElementById('patientCrmPagination').hidden,true);f.d.window.close();});

test('retired estimate is excluded from Clinic menus and saved routes',()=>{
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://clinic.example.test'});
 const w=dom.window;
 try{
  const requests=[];
  w.saasMode='auth';
  w.saasMe={role:'owner',clinic:{id:'fixture-clinic',plan:'PRO'},user:{id:'fixture-owner'}};
  w.saasEntitlements=()=>({});
  w.saasHasFeature=()=>true;
  w.saasCanView=()=>true;
  w.saasPermission=()=>true;
  w.clinicPermissionKeys=()=>['patients.read','records.read','records.edit','clinical.approve','personnel.manage'];
  for(const file of ['clinic-pro-workflows.js','practice-tools.js','clinic-navigation.js'])w.eval(fs.readFileSync(file,'utf8'));
  const nav=w.ClinicNavigation;
  w.CarestepPractice=w.PracticeTools.mount(w.document.querySelector('#practiceRoot'),{
   ready:()=>true,identity:()=> 'fixture-scope',can:()=>true,request:(route)=>requests.push(route)
  });
  const storageKey=JSON.stringify([w.saasMe.clinic.id,w.saasMe.user.id]);
  w.localStorage.setItem('carestep.navigation.favorites:'+storageKey,JSON.stringify(['estimate','healthcheck']));
  w.sessionStorage.setItem('carestep.navigation.route:'+storageKey,JSON.stringify({view:'practice',route:{practiceTab:'estimate'}}));
  nav.sync('practice');
  assert.equal(nav.resume('practice').practiceTab,undefined);
  assert.equal(w.CarestepPractice.prepareTab('estimate'),false);
  assert.equal(w.CarestepPractice.route(),'ops');
  assert.equal(w.document.querySelector('[data-tab="estimate"],[data-favorite-route="estimate"],[data-rail-favorite="estimate"]'),null);
  assert.ok(w.document.querySelector('[data-favorite-route="healthcheck"]'));
  assert.equal(w.CarestepPractice.prepareTab('visitdraft'),true);
  assert.equal(w.CarestepPractice.route(),'visitdraft');
  assert.equal(w.CarestepPractice.prepareTab('estimate'),false);
  assert.equal(w.CarestepPractice.route(),'visitdraft');
  assert.equal(w.CarestepPractice.prepareTab('bookings'),true);
  assert.deepEqual(requests,[]);
 }finally{w.close();}
});
