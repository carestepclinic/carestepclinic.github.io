const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8'),tick=()=>new Promise(r=>setImmediate(r));
function fixture(){const d=new JSDOM('<button id="prior">작업</button><main></main>',{url:'https://clinic.test',runScripts:'outside-only'}),w=d.window;w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.saasMode='auth';w.saasMe={clinic:{id:'a'},user:{id:'u'},role:'owner'};w.eval(read('clinic-dialog.js'));w.document.querySelector('button').focus();return {w,doc:w.document,end:()=>w.close()};}
test('shared confirmation handles cancel, Escape, double clicks and restores focus',async()=>{for(const action of ['cancel','escape','accept']){const f=fixture(),p=f.w.ClinicDialog.confirm({message:'삭제 확인'});assert.equal(await f.w.ClinicDialog.confirm({message:'중복'}),false);assert.equal(f.doc.querySelectorAll('dialog').length,1);if(action==='escape')f.doc.querySelector('dialog').dispatchEvent(new f.w.Event('cancel',{cancelable:true}));else f.doc.querySelector(action==='cancel'?'[data-dialog-cancel]':'[data-dialog-confirm]').click();assert.equal(await p,action==='accept');assert.equal(f.doc.activeElement.id,'prior');assert.equal(f.doc.querySelector('dialog'),null);f.end()}});
test('confirmation expires when clinic, user, permissions, record version or dialog changes',async()=>{for(const change of ['clinic','user','permissions','version','remove']){const f=fixture();let version=1;const p=f.w.ClinicDialog.confirm({message:'확인',valid:()=>version===1});if(change==='version')version++;else if(change==='remove')f.doc.querySelector('dialog').remove();else if(change==='permissions')f.w.saasMe.permissions=['read'];else f.w.saasMe[change].id='other';if(change!=='remove')f.doc.querySelector('[data-dialog-confirm]').click();assert.equal(await p,false);f.end()}});
test('prompt treats names as text and preserves cancellation; valid failures fail closed',async()=>{const f=fixture();const p=f.w.ClinicDialog.prompt({message:'<img onerror=x>',value:'기존 문구'});assert.equal(f.doc.querySelector('img'),null);f.doc.querySelector('input').value='  공통 문구  ';f.doc.querySelector('[data-dialog-confirm]').click();assert.equal(await p,'공통 문구');const cancel=f.w.ClinicDialog.prompt({});f.doc.querySelector('[data-dialog-cancel]').click();assert.equal(await cancel,null);assert.equal(await f.w.ClinicDialog.confirm({valid:()=>{throw Error('disposed')}}),false);f.end()});
test('navigation gate grants one synchronous retry only and preserves draft on cancellation',async()=>{const f=fixture(),owner=f.doc.querySelector('main');let moved=0;const go=()=>{if(f.w.ClinicDialog.gate(owner,'미저장 입력',go,{stamp:'record1'}))moved++};go();f.doc.querySelector('[data-dialog-cancel]').click();await tick();assert.equal(moved,0);go();f.doc.querySelector('[data-dialog-confirm]').click();await tick();assert.equal(moved,1);assert.equal(f.w.ClinicDialog.gate(owner,'미저장 입력',()=>{}, {stamp:'record1'}),false);f.doc.querySelector('[data-dialog-cancel]').click();await tick();f.end()});
function navFixture(){
 const html=read('index.html'),start=html.indexOf('<aside class="sidebar'),end=html.indexOf('</aside>',start);
 assert.ok(start>=0&&end>start);
 const d=new JSDOM(html.slice(start,end+8),{url:'https://clinic.test',runScripts:'outside-only'}),w=d.window;
 w.saasMode='auth';
 w.saasMe={clinic:{id:'a',plan:'PRO'},user:{id:'u'},role:'owner'};
 w.saasEntitlements=()=>w.saasMe.entitlements||null;
 w.saasCanView=()=>true;
 w.saasHasFeature=()=>true;
 w.clinicPermissionKeys=()=>[];
 const denied=new Set();
 w.saasPermission=key=>!denied.has(key);
 w.CarestepPractice={route:()=> 'ward'};
 w.eval(read('clinic-navigation.js'));
 return {w,doc:w.document,deny:key=>denied.add(key),end:()=>w.close()};
}
test('favorites keep legacy clinical IDs and support operations, patient and education routes per user',t=>{
 const f=navFixture();t.after(f.end);
 const key='carestep.navigation.favorites:'+JSON.stringify(['a','u']);
 f.w.localStorage.setItem(key,JSON.stringify(['ward']));
 f.w.ClinicNavigation.sync('practice');
 for(const id of ['purchases','ops','intake','view:training:education','view:training:sop','view:patients']){
  const control=f.doc.querySelector('[data-pin-route="'+id+'"]');
  assert.ok(control,id);
  control.click();
 }
 assert.ok(f.doc.querySelector('[data-favorite-route=ward]'));
 let routed=0;
 f.doc.querySelector('[data-tab=purchases]').onclick=()=>routed++;
 const purchaseFavorite=()=>f.doc.querySelector('[data-favorite-route=purchases]');
 purchaseFavorite().click();
 assert.equal(routed,1);
 const stale=purchaseFavorite();
 f.w.saasMe.user.id='other';
 stale.click();
 assert.equal(routed,1);
 assert.equal(f.doc.querySelectorAll('[data-favorite-route]').length,0);
 f.w.saasMe.user.id='u';
 f.deny('operations.read');
 f.w.ClinicNavigation.sync('practice');
 assert.equal(f.doc.querySelector('[data-favorite-route=ops]'),null);
 purchaseFavorite().click();
 assert.equal(routed,2);
 f.deny('purchases.read');
 purchaseFavorite().click();
 assert.equal(routed,2);
 f.w.ClinicNavigation.sync('practice');
 assert.equal(purchaseFavorite(),null);
});
test('record search reset is hidden with no filters and active when query, status or detail applies',()=>{
 for(const values of [{},{q:'검토'},{status:'complete'},{from:'2026-11-06'}]){
  const d=new JSDOM('<main><form><label><input name=q></label><label><select name=status><option value="">전체</option><option value=complete>완료</option></select></label><label><input name=from type=date></label><button type=submit>검색</button></form></main>',{runScripts:'outside-only'});
  try{
   const w=d.window,form=w.document.querySelector('form');
   for(const [key,value] of Object.entries(values))form.elements[key].value=value;
   w.eval(read('clinical-workspace.js'));
   w.RecordListLayout.mount(form);
   const reset=w.document.querySelector('.record-list-reset');
   assert.equal(reset.hidden,!Object.keys(values).length);
   assert.equal(form.querySelector('.record-list-details').open,!!values.from);
   let submissions=0;
   form.addEventListener('submit',event=>{event.preventDefault();submissions++;});
   if(!reset.hidden){
    reset.click();
    assert.equal(submissions,1);
    assert.deepEqual(['q','status','from'].map(key=>form.elements[key].value),['','','']);
   }
  }finally{d.window.close();}
 }
});
test('new UI build offers a separate tab and preserves entered values without forcing reload',async t=>{
 const current=read('index.html');
 const d=new JSDOM(current,{url:'https://clinic.test/index.html',runScripts:'outside-only',pretendToBeVisual:true});
 const w=d.window;
 t.after(()=>w.close());
 w.document.body.insertAdjacentHTML('beforeend','<input id="update-test-draft" value="작성 중인 입력">');
 const draft=w.document.getElementById('update-test-draft');
 draft.focus();
 draft.setSelectionRange(3,5);
 let served=current;
 const requests=[];
 w.fetch=async(url,options)=>{
  requests.push({path:new URL(url).pathname,method:options.method||'GET',credentials:options.credentials});
  return {ok:true,status:200,headers:new w.Headers(),text:async()=>served};
 };
 w.eval(read('clinic-update-notice.js'));
 if(w.document.readyState==='loading')await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
 const notice=()=>w.document.querySelector('.cs-update-notice');
 await w.ClinicUpdateNotice.check();
 assert.equal(notice(),null);
 const next=current.replace(/(clinic-navigation\.css\?v=)[^"]+/,(_,asset)=>asset+'test-update');
 assert.notEqual(next,current);
 served=next;
 await w.ClinicUpdateNotice.check();
 const link=notice().querySelector('a');
 assert.equal(link.target,'_blank');
 assert.equal(link.rel,'noopener');
 assert.equal(new URL(link.href).pathname,'/index.html');
 assert.equal(w.location.href,'https://clinic.test/index.html');
 assert.equal(w.document.activeElement,draft);
 assert.equal(draft.value,'작성 중인 입력');
 assert.deepEqual([draft.selectionStart,draft.selectionEnd],[3,5]);
 notice().querySelector('button').click();
 await w.ClinicUpdateNotice.check();
 assert.equal(notice(),null);
 assert.equal(draft.value,'작성 중인 입력');
 assert.deepEqual(requests,Array.from({length:3},()=>({path:'/index.html',method:'GET',credentials:'omit'})));
});
