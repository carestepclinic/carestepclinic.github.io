const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('../surgery-ledger.js');
const ledger=fs.readFileSync(require.resolve('../surgery-ledger.js'),'utf8'),support=fs.readFileSync(require.resolve('../clinic-support.js'),'utf8');
const extract=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
test('ledger progress uses server scan counts, stops between batches and retains resume cursor',async()=>{let calls=0,stop=false;const updates=[];const r=await SurgeryLedger.filteredPage(async()=>{calls++;return {items:[],next:'2020-01-01|b',scannedCount:1000,filtersApplied:true}},'',{procedure:'없는 수술'},{stopped:()=>stop,progress:n=>{updates.push(n);stop=true}});assert.equal(calls,1);assert.deepEqual(updates,[1000]);assert.equal(r.stopped,true);assert.equal(r.next,'2020-01-01|b');});
test('ledger continues free-text searches over empty pages too',async()=>{let calls=0;const r=await SurgeryLedger.filteredPage(async c=>{calls++;return c?{items:[{id:'match',body:{record:{}}}],next:''}:{items:[],next:'next'}},'',{q:'찾기'});assert.equal(calls,2);assert.equal(r.items[0].id,'match');});
test('ledger preferences share reads but management refresh supersedes old responses',async()=>{
 let reads=0,release;const c=vm.createContext({preferences:null,prefsPending:null,prefsAt:0,prefsEpoch:0,Date,base:'/ledger',alive:()=>true,request:()=>{reads++;return reads===1?new Promise(r=>release=r):Promise.resolve({revision:2})}});
 vm.runInContext(extract(ledger,'async function prefs(',' function read()'),c);const a=c.prefs({force:false}),b=c.prefs({force:false});assert.equal(reads,1);await c.prefs();release({revision:1});await Promise.all([a,b]);assert.equal(c.preferences.revision,2);await c.prefs({force:false});assert.equal(reads,2);
});
test('new ledger opens before optional preferences finish',async()=>{let opened=0,background=0;const c=vm.createContext({today:()=>'',doc:null,dirty:true,edit:()=>opened++,loadRecordPreferences:()=>{background++;return new Promise(()=>{})},root:{querySelector:()=>null}});vm.runInContext(extract(ledger,'async function newRecord(',' async function save('),c);await c.newRecord('2020-01-01');assert.equal(opened,1);assert.equal(background,1);assert.equal(c.doc.body.record.date,'2020-01-01');});
test('a complete reservation refresh collects facilities and schedule without waiting for staff',async()=>{
 let staff=0;
 const published=[];
 const c=vm.createContext({
  loadBookingMembers:()=>{staff++;return new Promise(()=>{});},
  readBookingCatalog:async()=>({items:[{id:'room'}]}),
  readBookingPage:async()=>({items:[{id:'booking'}]})
 });
 vm.runInContext(extract(support,'function readBookingBoard(',' function checkedBookingOccupancy'),c);
 const [facilities,schedule]=await c.readBookingBoard('2020-01-01',undefined,{onCatalog:page=>published.push(page)});
 assert.equal(staff,1);
 assert.equal(published[0],facilities);
 assert.equal(facilities.items[0].id,'room');
 assert.equal(schedule.items[0].id,'booking');
});
test('delayed staff completion is ignored after hospital view is disposed',async()=>{
 let release,alive=true,sync=0;const c=vm.createContext({bookingMembersPending:null,bookingMembersAt:0,bookingMembersError:'',members:[],Date,a:{request:()=>new Promise(r=>release=r)},alive:()=>alive,bookingMemberStatus:()=>{},syncBookingMembers:()=>{if(alive)sync++}});vm.runInContext(extract(support,'async function loadBookingMembers(',' async function load(append='),c);const p=c.loadBookingMembers();await Promise.resolve();alive=false;release({members:[{status:'active',userId:'old'}]});await p;assert.equal(c.members.length,0);assert.equal(sync,0);
});
test('clinical overview, treatment and anesthesia assets load in their own groups',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),manifest=JSON.parse(html.match(/<script id="clinic-module-manifest"[^>]*>([^<]+)<\/script>/)[1]);
 const expected={clinical:'clinical-workspace.js','ward-treatment':'clinical-efficiency.js','ward-fluids':'ward-fluid-care.js','anesthesia-editor':'anesthesia-record.js',calc:'practice-prescription-safety.js'};
 for(const [group,file] of Object.entries(expected)){
  assert.ok(manifest[group].some(x=>x.startsWith(file+'?')));
  assert.equal(manifest.clinical.some(x=>x.startsWith(file+'?')),group==='clinical');
  assert.ok(!html.includes('<script src="'+file));
 }
 assert.equal(manifest.clinical[0],manifest['anesthesia-editor'][0]);
 assert.match(html,/<script src="record-list-layout.js/);
});

test('an opened clinic can use current clinical files with its previous compact controls',()=>{
 const context=vm.createContext({ClinicalCompact:{}});
 for(const file of ['anesthesia-record.js','clinical-workspace.js'])vm.runInContext(fs.readFileSync(require.resolve('../'+file),'utf8'),context);
 const patient={patient:{birthDate:'2020-01-01',sex:'male',neutered:'yes'},body:{}};
 assert.equal(context.AnesthesiaRecord.ageAt('2020-01-01','2026-01-02'),'6세');
 assert.equal(context.ClinicalWorkspace.wardPatientSummary(patient,Date.parse('2026-01-02T00:00:00Z')),'6세 · 중성화 수컷');
});
