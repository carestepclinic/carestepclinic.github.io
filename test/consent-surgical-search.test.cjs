const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const vm=require('node:vm');

const window={};
const read=name=>readFileSync(resolve(__dirname,'..',name),'utf8');
for(const name of ['consent-source-search.js','clinic-support.js'])vm.runInNewContext(read(name),{window});
const {matches}=window.CarestepConsentSearch;
const {rankConsentSources,consentExactProcedure}=window.ClinicSupport;
const procedures=[
 ['both','교상·열상','상처 세척·변연절제 및 봉합','물림 상처'],
 ['cat','교상 농양','농양 절개·배농','I&D'],
 ['cat','치아흡수병변','치아흡수병변 발치','FORL','TR'],
 ['cat','사지 골절','사지 골절 정복·고정','ORIF'],
 ['both','안검내반','안검내반 교정','entropion'],
 ['dog','제3안검샘 탈출','제3안검샘 복원술','cherry eye','순막샘 탈출'],
 ['cat','유선종양','유선 절제술','mastectomy'],
 ['cat','거대결장','결장 아전절제술','megacolon','subtotal colectomy']
];
const items=procedures.map(([species,disease,procedure],id)=>({id,species,disease,procedure,title:procedure,kind:'surgery',status:'published',sourceKind:'prepared'}));
const queries=(query,animal)=>Array.from(rankConsentSources(items,query,animal,'surgery'),x=>x.item.id);
for(const [id,[animal,disease,procedure,...aliases]] of procedures.entries()){
 test(procedure+' by disease, procedure and aliases',()=>{
  const item=items[id];
  for(const query of [disease,procedure,...aliases])assert(queries(query,animal).includes(id),query);
  for(const query of aliases){
   assert(matches(item,query),'HQ search: '+query);
   assert.equal(consentExactProcedure(item,query),false,'alias requires explicit source selection');
  }
  assert(consentExactProcedure(item,procedure));
 });
}
test('abbreviations do not match substrings or incompatible species',()=>{
 const unrelated={...items[2],title:'치주질환 · dental treatment',disease:'치주질환',procedure:'발치'};
 assert.equal(rankConsentSources([unrelated],'TR','cat').length,0);
 assert.deepEqual(queries('FORL','dog'),[]);
 assert.deepEqual(queries('cherry eye','cat'),[]);
 assert.deepEqual(queries('feline I & D','cat'),[1]);
});
test('procedure aliases do not cross into different procedures or cancer indications',()=>{
 assert.equal(matches({...items[7],title:'고양이 거대결장 관리',procedure:'내과 치료'},'subtotal colectomy'),false);
 assert.equal(matches({...items[6],species:'dog'},'mastectomy'),false);
 assert.deepEqual(queries('순막샘 탈출','dog'),[5]);
});
test('CLINIC and HQ load search for consent screens without loading it for bookings alone',()=>{
 const manifest=JSON.parse(read('index.html').match(/<script id="clinic-module-manifest"[^>]*>([^<]+)<\/script>/)[1]);
 const filenames=scripts=>scripts.map(src=>src.split('?')[0]);
 const search='consent-source-search.js';
 const support='clinic-support.js';
 const consentScripts=filenames(manifest.consents);
 const bookingScripts=filenames(manifest.bookings);
 const hqScripts=filenames(Array.from(read('hq.html').matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g),match=>match[1]));
 const assertLoadsBefore=(scripts,consumer,screen)=>{
  const searchIndex=scripts.indexOf(search);
  assert(searchIndex>=0&&scripts.indexOf(consumer)>searchIndex,screen+': search must load before '+consumer);
 };
 assertLoadsBefore(consentScripts,support,'CLINIC consents');
 assert(bookingScripts.includes(support),'bookings needs the shared support script');
 assert(!bookingScripts.includes(search),'bookings alone does not need consent search');
 assertLoadsBefore(hqScripts,'consent-library.js','HQ consent library');
});
