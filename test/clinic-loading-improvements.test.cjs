const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const read=f=>fs.readFileSync(require.resolve('../'+f),'utf8'),html=read('index.html');
const extract=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const gate=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const tick=()=>new Promise(r=>setImmediate(r));
function deadline(){const c=vm.createContext({AbortController,DOMException,setTimeout,clearTimeout});vm.runInContext(read('clinic-read-deadline.js'),c);return c.ClinicReadDeadline;}
test('stalled read reaches deadline even when the transport ignores abort',async()=>{let signal;await assert.rejects(deadline().run(s=>{signal=s;return new Promise(()=>{});},{timeoutMs:10}),e=>e.code==='READ_TIMEOUT');assert.equal(signal.aborted,true);});
test('caller cancellation and completed reads clear deadline without retries',async()=>{const a=new AbortController();let calls=0;const p=deadline().run(()=>{calls++;return new Promise(()=>{});},{signal:a.signal});await tick();a.abort();await assert.rejects(p,e=>e.name==='AbortError');assert.equal(calls,1);assert.equal(await deadline().run(async()=>42,{timeoutMs:10}),42);});
test('raw request bounds response body reads but never automatically times out or retries writes',async()=>{
 const requests=[],permissionChecks=[];
 let refreshed=0;
 const c=vm.createContext({
  AbortController,DOMException,setTimeout,clearTimeout,
  saasMode:'auth',saasToken:'synthetic',saasMe:{role:'staff',clinic:{id:'synthetic-clinic'},user:{id:'synthetic-user'}},
  saasCheckPermissionRequest(path){permissionChecks.push(path);},
  saasRefreshPermissions:async()=>{refreshed++;},
  saasEndpoint:()=> 'https://synthetic.invalid',
  fetch:async(url,{method,signal,headers})=>{
   requests.push({url,method,signal,authorization:headers.Authorization});
   if(url.endsWith('/denied'))return {ok:false,status:403,json:async()=>({ok:false,details:{code:'CLINIC_PERMISSION_DENIED'}})};
   if(method==='POST')return {ok:true,json:async()=>({ok:true})};
   return {ok:true,json:()=>new Promise(()=>{})};
  }
 });
 vm.runInContext(read('clinic-read-deadline.js'),c);
 vm.runInContext(extract('async function saasRawRequest(','let clinicReadCoordinator='),c);

 await assert.rejects(c.saasRawRequest('/list',{readTimeoutMs:10}),error=>error.code==='READ_TIMEOUT');
 assert.equal(requests.length,1);
 assert.equal(requests[0].signal.aborted,true);
 assert.equal((await c.saasRawRequest('/save',{method:'POST',readTimeoutMs:1})).ok,true);
 assert.equal(requests.length,2);
 assert.equal(requests[1].method,'POST');
 assert.equal(requests[1].signal,undefined);

 await assert.rejects(c.saasRawRequest('/denied'),error=>error.status===403&&error.details.code==='CLINIC_PERMISSION_DENIED');
 assert.equal(requests.length,3);
 assert.equal(refreshed,1);
 assert.deepEqual(permissionChecks,['/list','/save','/denied']);
 assert.ok(requests.every(request=>request.authorization==='Bearer synthetic'));
});
test('optional file timeout releases shared pending state and a new request can retry',async()=>{const dom=new JSDOM('<script id="clinic-module-manifest" type="application/json">{"consents":["consent.js"]}</script>',{runScripts:'outside-only'}),w=dom.window,timers=new Map();let id=0;w.setTimeout=fn=>{timers.set(++id,fn);return id;};w.clearTimeout=i=>timers.delete(i);w.eval(read('clinic-lazy-modules.js'));try{const p=w.ClinicLazyModules.ensure('consents'),second=w.ClinicLazyModules.ensure('consents');assert.equal(w.document.querySelectorAll('script[src]').length,1);for(const fn of [...timers.values()])fn();await assert.rejects(p,/시간이 초과/);await assert.rejects(second,/시간이 초과/);assert.equal(w.document.querySelectorAll('script[src],link[rel=preload]').length,0);const retry=w.ClinicLazyModules.ensure('consents');w.document.querySelector('script[src]').dispatchEvent(new w.Event('load'));await retry;assert.equal(w.ClinicLazyModules.needs('consents'),false);assert.equal(timers.size,0);}finally{w.close();}});
test('background content only refreshes visible catalogue and defers hidden lists without rehydrating drafts',()=>{const calls=[],c=vm.createContext({Set,view:'practice',carestepActiveView:()=>c.view});for(const name of ['renderQuick','renderLibrary','renderSelect','renderAdmin','renderStudio'])c[name]=()=>calls.push(name);vm.runInContext(extract('function refreshCentralContentViews(','async function saasLoadCentralContent('),c);c.refreshCentralContentViews(true);assert.deepEqual(calls,[]);c.view='library';c.refreshCentralContentViews();c.refreshCentralContentViews();assert.deepEqual(calls,['renderLibrary']);c.view='builder';c.refreshCentralContentViews();assert.deepEqual(calls,['renderLibrary','renderSelect']);});
test('late common content response after a hospital change cannot update content or repaint',async()=>{const pending=gate(),calls=[],c=vm.createContext({saasMode:'auth',saasToken:'synthetic',identity:'a',saasHasFeature:()=>true,clinicReadScope:()=>c.identity,saasRequest:()=>pending.promise,centralStudioItems:[],centralContentMeta:{},syncPublishedStudioItems:()=>calls.push('sync'),refreshCentralContentViews:()=>calls.push('view'),renderStudioCloudStatus:()=>calls.push('status')});vm.runInContext(extract('async function saasLoadCentralContent(','async function studioPushCentralDocs('),c);const p=c.saasLoadCentralContent(true);c.identity='b';pending.resolve({documents:[{workflowStatus:'published',vetReviewed:true}]});await p;assert.deepEqual(calls,[]);assert.equal(c.centralStudioItems.length,0);});
test('consent list starts immediately alongside settings and roster; slow auxiliary responses cannot hide list',async()=>{const dom=new JSDOM('<main></main>',{runScripts:'outside-only',url:'https://synthetic.invalid'}),w=dom.window,settings=gate(),roster=gate(),calls=[];w.eval(read('surgery-consent-form.js'));w.eval(read('clinic-support.js'));const root=w.document.querySelector('main'),view=w.ClinicSupport.mount(root,{identity:()=> 'a',ready:()=>true,can:()=>true,request:async p=>{calls.push(p);if(p.endsWith('/preferences'))return settings.promise;if(p==='/members')return roster.promise;return {items:[{id:'example',patientName:'합성 환자',title:'합성 동의서',status:'draft'}],next:''};}},'consents');try{const opened=view.open();await tick();assert.equal(calls.length,3);assert.ok(root.querySelector('[data-consent=example]'));settings.resolve({doctors:[],templates:[]});roster.resolve({members:[]});await opened;assert.equal(root.hasAttribute('aria-busy'),false);}finally{view.dispose();w.close();}});
test('surgery may use approved pre-procedure explanations without changing kind, while distinct purposes remain separated',()=>{const c={window:{}};vm.runInNewContext(read('clinic-support.js'),c);const a=c.window.ClinicSupport,source={kind:'other',sourceKind:'prepared',title:'스케일링 시술 전 설명',fields:{method:{text:'승인된 합성 시술 설명'}}},original=JSON.stringify(source);assert.equal(a.consentSourceCompatible(source,'surgery'),true);assert.equal(a.consentSourceFields(source,'surgery').method,'승인된 합성 시술 설명');for(const kind of ['discharge','admission','euthanasia','transfusion'])assert.equal(a.consentSourceCompatible({...source,kind},'surgery'),false);assert.equal(a.consentSourceCompatible({...source,sourceKind:'template'},'surgery'),false);assert.equal(JSON.stringify(source),original);});
