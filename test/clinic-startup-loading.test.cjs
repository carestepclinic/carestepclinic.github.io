const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const source=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){const calls=[],errors=[],gates={},c=vm.createContext({Promise,setTimeout,saasMode:'auth',identity:'clinic-a/user-a',view:'practice',clinicReadScope:()=>c.identity,carestepActiveView:()=>c.view,carestepSafeCall:(name,fn)=>{try{fn()}catch(e){errors.push(name)}}});
 const names=['saasCheckCloud','hydrateAuthenticatedClinicLocalState','renderAll','applySaasPermissions','voiceHydrateForm','saasRefreshAccount','handleBillingRedirect','loadOnboardingStatus','saasLoadCentralContent','loadCategoryOverrides','loadCalendarIntegrationConfig','loadMessagingSettings','handleSolapiOauthReturn','loadCareDeploymentStatus'];
 for(const name of names)c[name]=async(...args)=>{calls.push({name,args});return gates[name]?.promise;};
 vm.runInContext(source('async function saasStartSessionServices(','async function saasFinishAuth('),c);return {c,calls,errors,gates};}
test('account delay never gates cloud hydration and login completion',async()=>{const f=fixture();f.gates.saasRefreshAccount=deferred();const started=f.c.saasStartSessionServices('test',true);await started;assert.ok(f.calls.some(x=>x.name==='renderAll'));assert.ok(!f.calls.some(x=>x.name==='loadOnboardingStatus'));assert.deepEqual(JSON.parse(JSON.stringify(f.calls.find(x=>x.name==='saasRefreshAccount').args)),[false,{skipSession:true,skipCloud:true}]);f.gates.saasRefreshAccount.resolve();await tick();assert.ok(f.calls.some(x=>x.name==='loadOnboardingStatus'));assert.ok(!f.calls.some(x=>x.name==='loadCareDeploymentStatus'));});
test('cloud settings precede hydration; content and category dependencies retain their order',async()=>{const f=fixture();f.gates.saasCheckCloud=deferred();f.gates.saasLoadCentralContent=deferred();const p=f.c.saasStartSessionServices('test');await tick();assert.ok(!f.calls.some(x=>x.name==='hydrateAuthenticatedClinicLocalState'));f.gates.saasCheckCloud.resolve();await p;await tick();assert.ok(f.calls.some(x=>x.name==='saasLoadCentralContent'));assert.ok(!f.calls.some(x=>x.name==='loadCategoryOverrides'));f.gates.saasLoadCentralContent.resolve();await tick();assert.ok(f.calls.some(x=>x.name==='loadCategoryOverrides'));});
test('logout or identity change discards queued initializers',async()=>{for(const logout of [false,true]){const f=fixture();f.gates.saasCheckCloud=deferred();f.gates.saasRefreshAccount=deferred();const p=f.c.saasStartSessionServices('test',true);await tick();if(logout)f.c.saasMode='demo';else f.c.identity='clinic-b/user-b';f.gates.saasCheckCloud.resolve();f.gates.saasRefreshAccount.resolve();await p;await tick();assert.deepEqual(f.calls.map(x=>x.name).sort(),['applySaasPermissions','saasCheckCloud','saasRefreshAccount'].sort());}});
test('failed optional service cannot block critical view and late onboarding cannot replace navigation',async()=>{const f=fixture();f.gates.saasRefreshAccount=deferred();await f.c.saasStartSessionServices('test');f.c.view='patients';f.gates.saasRefreshAccount.reject(Error('Synthetic unavailable'));await tick();assert.ok(f.errors.includes('test_account_refresh'));assert.equal(f.calls.find(x=>x.name==='loadOnboardingStatus').args[1],false);assert.ok(f.calls.some(x=>x.name==='renderAll'));});
test('startup reuses authenticated session; explicit account refresh still revalidates it',async()=>{const calls=[],c=vm.createContext({Promise,saasMode:'auth',saasMe:{},saasSessionMeta:null,identity:'a',carestepActiveView:()=> 'practice',clinicReadScope:()=>c.identity,saasRequest:async p=>{calls.push(p);return {me:{name:'verified'}}},renderSaasAccount:()=>{},applySaasPermissions:()=>{},toast:()=>{}});for(const name of ['saasCheckCloud','saasLoadMembers','saasLoadUsage','saasLoadSessions','saasLoadDiagnostics','loadBillingOverview','loadProductionGovernance'])c[name]=async()=>calls.push(name);vm.runInContext(source('async function saasRefreshAccount(','function saasRecordUsageEvent('),c);await c.saasRefreshAccount(false,{skipSession:true,skipCloud:true});assert.ok(!calls.includes('/saas/me'));assert.ok(!calls.includes('saasCheckCloud'));calls.length=0;await c.saasRefreshAccount(false);assert.ok(calls.includes('/saas/me'));assert.ok(calls.includes('saasCheckCloud'));});
function restoreFixture(){
 const calls=[],clock={now:0},c=vm.createContext({Promise,setTimeout,performance:{now:()=>clock.now},CARESTEP_DEFAULT_WORKER_URL:'synthetic',
  localStorage:{setItem(){}},$:()=>null,saasToken:'token',showSessionRestore:(...args)=>calls.push(['restore',...args]),
  saasBootstrapMeOnce:async timeout=>{calls.push(['session',timeout]);return {me:{},session:{}};},
  saasStoredLastView:()=> 'practice',window:{ClinicNavigation:{resume:()=>({practiceTab:'surgery'})}},
  persistSaasSessionToken:token=>calls.push(['token',token]),showApp:()=>calls.push(['app']),
  markClinicSessionVerified:()=>{},saasCanView:()=>true,carestepSafeCall:(label,fn)=>fn(),
  go:(...args)=>calls.push(['go',...args]),saasStartSessionServices:async()=>{}});
 vm.runInContext(source('function clinicSavedNavigationKey(' ,'function saasCancelRestoreAndLogin('),c);
 return {c,calls,clock};
}
test('bootstrap waits for screen modules and restores the permitted last route once',async()=>{
 const {c,calls}=restoreFixture(),ready=deferred();
 c.document={readyState:'loading',addEventListener:(name,listener)=>{assert.equal(name,'DOMContentLoaded');ready.promise.then(listener);}};
 const opening=c.saasBootstrap();
 await tick();assert.ok(!calls.some(([name])=>name==='app'));
 ready.resolve();await opening;
 const routes=calls.filter(([name])=>name==='go');
 assert.equal(routes.length,1);assert.equal(routes[0][2].practiceTab,'surgery');
});
test('a stalled session opens manual retry within one attempt and retains the saved login',async()=>{
 const {c,calls,clock}=restoreFixture();
 c.saasBootstrapMeOnce=async timeout=>{calls.push(['session',timeout]);clock.now+=timeout;throw Object.assign(Error('slow'),{transient:true});};
 await c.saasBootstrap();
 assert.deepEqual(calls.filter(([name])=>name==='session'),[['session',6000]]);
 assert.equal(calls.at(-1)[2],true);assert.ok(!calls.some(([name])=>name==='app'||name==='token'));
 assert.equal(c.saasToken,'token');
});
test('a fast transient response is retried once and does not expose the application before verification',async()=>{
 const {c,calls}=restoreFixture();
 c.setTimeout=callback=>queueMicrotask(callback);
 c.saasBootstrapMeOnce=async timeout=>{
  calls.push(['session',timeout]);
  if(timeout===6000)throw Object.assign(Error('temporary'),{status:503});
  return {me:{},session:{}};
 };
 await c.saasBootstrap();
 assert.deepEqual(calls.filter(([name])=>name==='session'||name==='app'),[['session',6000],['session',4500],['app']]);
});

test('ward restore preparation requires the verified user and clinic, view, and permission',()=>{
 const {c,calls}=restoreFixture(),storage=new Map(),me={role:'staff',clinic:{id:'hospital'},user:{id:'staff'}};
 c.SAAS_LAST_VIEW_SESSION_KEY='view';
 c.sessionStorage={getItem:key=>storage.get(key)};
 c.clinicPermissionKeys=config=>config?.keys||[];
 c.saasMode='auth';c.saasMe=null;c.clinicPermissionRequirements=()=>['clinical.calculate'];
 c.window.ClinicLazyModules={prepare:group=>calls.push(group)};
 Object.assign(c,{AbortController,clearTimeout,clinicalLoadRevision:0,saasRequest:async()=>({})});
 storage.set('view','practice');
 const key=c.clinicSavedNavigationKey(me);
 storage.set(key,JSON.stringify({view:'practice',route:{practiceTab:'ward'}}));
 c.prepareWardRestore(me);
 me.permissions={keys:['clinical.ward.read','clinical.calculate']};
 c.prepareWardRestore({...me,clinic:{id:'other'}});
 c.prepareWardRestore({...me,user:{id:'other'}});
 storage.set('view','dashboard');
 c.prepareWardRestore(me);
 storage.set('view','practice');
 storage.set(key,'invalid');
 c.prepareWardRestore(me);
 assert.deepEqual(calls,[]);
 storage.set(key,JSON.stringify({view:'practice',route:{practiceTab:'ward'}}));
 const prepared=c.prepareWardRestore(me,{id:'verified-session'});
 assert.deepEqual(calls,['clinical']);
 assert.ok(prepared);prepared.cancel();
});

test('verified ward reads are one use, stop on identity or writes, and retain endpoint permissions',async()=>{
 const {c,calls}=restoreFixture(),storage=new Map();
 const me={role:'staff',clinic:{id:'hospital'},user:{id:'staff'},permissions:{keys:['clinical.ward.read']}};
 const session={id:'session'},signals=[];
 Object.assign(c,{AbortController,clearTimeout,saasMode:'auth',saasMe:null,saasSessionMeta:session,clinicalLoadRevision:0,SAAS_LAST_VIEW_SESSION_KEY:'view',
  sessionStorage:{getItem:key=>storage.get(key)},clinicPermissionKeys:config=>config.keys,
  clinicPermissionRequirements:()=>['clinical.calculate'],saasPermission:()=>true,
  saasRequest:async (path,{signal})=>{signals.push(signal);calls.push(path);return {path};}});
 storage.set('view','practice');
 storage.set(c.clinicSavedNavigationKey(me),JSON.stringify({view:'practice',route:{practiceTab:'ward'}}));
 assert.equal(c.prepareWardRestore(me,session),undefined);
 assert.deepEqual(calls,[]);
 me.permissions.keys.push('clinical.calculate');
 const changed=c.prepareWardRestore(me,session);
 c.saasMe={...me,user:{id:'different'}};
 assert.equal(changed.take(),null);
 assert.ok(signals[0].aborted);
 c.saasMe=null;
 const stale=c.prepareWardRestore(me,session);
 c.saasMe=me;c.clinicalLoadRevision++;
 assert.equal(stale.take(),null);
 assert.ok(signals[2].aborted);
 c.saasMe=null;
 const ready=c.prepareWardRestore(me,session);
 c.saasMe=me;
 const reads=ready.take();
 assert.equal(ready.take(),null);
 assert.equal((await reads.cases).path,'/saas/practice/clinical/cases');
 assert.equal((await reads.rooms).path,'/saas/practice/clinical/rooms');
 assert.equal(signals[4].aborted,false);
});
