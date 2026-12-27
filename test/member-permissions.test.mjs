import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const policy=source.slice(source.indexOf('/* CLINIC_PERMISSION_POLICY_START'),source.indexOf('/* CLINIC_PERMISSION_POLICY_END */')+34);
function fn(name){const start=source.search(new RegExp('^(?:async )?function '+name+'\\(','m')),rest=source.slice(start),end=/\n(?=(?:async )?function |let |const |\/\/)/.exec(rest);assert.ok(start>=0,name);return end?rest.slice(0,end.index):rest;}
function fixture(mode='custom',keys=[]){const c=vm.createContext({saasMode:'auth',saasMe:{role:'staff',permissions:{mode,keys},clinic:{id:'c'}},operatorUnlocked:false,Set,Map});vm.runInContext(policy,c);vm.runInContext(source.slice(source.indexOf('const CARESTEP_ROLE_UI='),source.indexOf('function roleUiRole()')),c);for(const n of ['saasCustomPermissions','saasPermission','saasCheckPermissionRequest','roleUiRole','roleUiProfile','roleUiCanView','settingsCanManage','saasCanView'])vm.runInContext(fn(n),c);c.saasHasFeature=()=>true;return c;}
test('custom read-only staff sees relevant views without builder, settings or statistics',()=>{const c=fixture('custom',['patients.read','materials.read']);assert.equal(c.saasCanView('patients'),true);assert.equal(c.saasCanView('library'),true);for(const view of ['builder','settings','pilot','contentStudio','admin'])assert.equal(c.saasCanView(view),false);});
test('all work permissions unlock staff navigation while subscription entitlements still apply',()=>{const c=fixture('all');for(const view of ['patients','library','builder','followup','settings','pilot'])assert.equal(c.saasCanView(view),true,view);c.saasHasFeature=()=>false;assert.equal(c.saasCanView('builder'),false);assert.equal(c.saasCanView('pilot'),false);assert.equal(c.saasCanView('admin'),false);});
test('default roles show menus from their actual permission preset',()=>{const c=fixture('default');assert.equal(c.saasCanView('patients'),true);assert.equal(c.saasCanView('settings'),false);c.saasMe.role='admin';assert.equal(c.saasCanView('settings'),true);assert.equal(c.saasCanView('patients'),true);assert.equal(c.saasCanView('builder'),false);});
test('client request guard rejects denied writes and unknown routes before fetch',()=>{const c=fixture('custom',['patients.read']);assert.doesNotThrow(()=>c.saasCheckPermissionRequest('/saas/patient-directory'));assert.throws(()=>c.saasCheckPermissionRequest('/saas/patients/p',{method:'PUT',body:'{}'}));assert.throws(()=>c.saasCheckPermissionRequest('/saas/unknown'));assert.doesNotThrow(()=>c.saasCheckPermissionRequest('/saas/login',{method:'POST',auth:false}));});
test('billing and message-only rights have a usable entry point',()=>{const c=fixture('custom',['billing.manage','messages.read']);assert.equal(c.saasCanView('account'),true);assert.equal(c.saasCanView('followup'),true);assert.equal(c.saasCanView('settings'),false);});
test('delegated navigation handles replaced shortcut children exactly once and ignores disabled buttons',()=>{
 const calls=[],listeners=[];const c=vm.createContext({document:{addEventListener:(type,fn)=>listeners.push(fn)},go:view=>calls.push(view)});
 const line=source.split('\n').find(x=>x.startsWith("document.addEventListener('click',event=>{const button=event.target?.closest?.('[data-go]')"));assert.ok(line);vm.runInContext(line,c);
 for(let render=0;render<3;render++)for(const view of ['patients','followup','pilot']){const button={dataset:{go:view},disabled:false};let prevented=false;listeners[0]({target:{closest:()=>button},get defaultPrevented(){return prevented;},preventDefault(){prevented=true;}});assert.equal(prevented,true);}
 assert.deepEqual(calls,['patients','followup','pilot','patients','followup','pilot','patients','followup','pilot']);listeners[0]({target:{closest:()=>({disabled:true})}});assert.equal(calls.length,9);
 assert.doesNotMatch(source,/querySelectorAll\('\[data-go\]'\)\.forEach\(b=>b.addEventListener/);
});
test('staff permission editor does not allow HTML injection and renders all/custom/default controls',()=>{const c=fixture();c.saasMe.role='owner';c.escapeHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');vm.runInContext(fn('permissionMemberEditor'),c);const html=c.permissionMemberEditor({role:'staff',permissions:{mode:'custom',keys:['patients.read']}},true);assert.match(html,/data-permission-mode/);assert.match(html,/value="default"/);assert.match(html,/value="all"/);assert.match(html,/value="custom" selected/);assert.equal((html.match(/data-permission-key=/g)||[]).length,vm.runInContext('CLINIC_PERMISSIONS.filter(x=>!CLINIC_PERMISSION_INTERNAL.includes(x[0])).length',c));assert.doesNotMatch(c.permissionMemberEditor({role:'owner'},true),/data-permission-mode/);});
test('client and Worker permission rules stay byte-identical after line ending normalization',{
 skip:!process.env.CARESTEP_WORKER_SOURCE&&'Set CARESTEP_WORKER_SOURCE to the current Worker source for permission parity.'
},()=>{
 const worker=readFileSync(process.env.CARESTEP_WORKER_SOURCE,'utf8');
 // Capability and subscription policies have a separate behavior check in clinic-settings.test.cjs.
 const sharedRules=text=>{
  const start=text.indexOf('/* CLINIC_CAPABILITY_CATALOG_END */');
  const end=text.indexOf('/* CLINIC_PERMISSION_POLICY_END */');
  assert.ok(start>=0&&end>start,'Shared permission rules must exist');
  return text.slice(start,end).replaceAll('\r\n','\n');
 };
 assert.equal(sharedRules(source),sharedRules(worker));
});
test('training-only access opens learning without any patient or material access',()=>{const c=fixture('custom',['training.read']);assert.equal(c.saasCanView('training'),true);assert.equal(c.saasCanView('patients'),false);assert.equal(c.saasCanView('library'),false);assert.doesNotThrow(()=>c.saasCheckPermissionRequest('/saas/training/'));});
test('training editors and reviewers need training read only',()=>{const c=fixture();assert.deepEqual(Array.from(c.clinicExpandPermissions(['training.review'])),['training.read','training.review']);assert.deepEqual(Array.from(c.clinicExpandPermissions(['training.edit'])),['training.read','training.edit']);});
test('업무 체크 권한은 환자 조회 권한과 독립, 문진은 기록 권한 필요',()=>{const c=fixture('custom',['operations.read']);assert.equal(c.saasCanView('practice'),true);assert.equal(c.saasCanView('patients'),false);assert.doesNotThrow(()=>c.saasCheckPermissionRequest('/saas/operations/'));assert.throws(()=>c.saasCheckPermissionRequest('/saas/intakes/'));const r=fixture('custom',['records.read','patients.read']);assert.doesNotThrow(()=>r.saasCheckPermissionRequest('/saas/intakes/'));assert.throws(()=>r.saasCheckPermissionRequest('/saas/intakes/invites',{method:'POST'}));});
