import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import vm from 'node:vm';

const source=readFileSync(new URL('../home-access-clinic.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(source.slice(source.indexOf(' function directorySearchText('),source.indexOf(' function directoryVisible(')),context);
const form=(q,role='all')=>({querySelector:s=>({value:s==='[name=q]'?q:role})});
const response={ok:true,pagination:{page:1,total:1,totalPages:1,connections:1},summary:{guardians:1,patients:1,connections:1}};
const row={patientId:'p',guardianId:'g',role:'primary'};

test('directory search normalizes input and carries only applied text into listing requests',()=>{
 const fields=form('  따미   가족  ','family');
 assert.equal(context.directorySearchText(fields),'따미 가족');
 assert.deepEqual(JSON.parse(JSON.stringify(context.directoryQuery(fields,2,'이전 검색','guardian'))),{q:'이전 검색',role:'family',view:'guardian',page:2,pageSize:20});
 assert.throws(()=>context.directoryQuery(fields,1,'x'.repeat(81),'guardian'));
 assert.throws(()=>context.directoryQuery(form('','wrong'),1,'','guardian'));
});
test('directory rejects malformed counts, pagination and connections before enabling patient navigation',()=>{
 const members=[{id:'p',patientName:'환자',guardians:[row]}];
 assert.throws(()=>context.directoryRows({},'patient-grouped'));
 assert.throws(()=>context.directoryRows({...response,summary:{},members},'patient-grouped'));
 assert.throws(()=>context.directoryRows({...response,pagination:{...response.pagination,page:0},members},'patient-grouped'));
 assert.throws(()=>context.directoryRows({...response,pagination:{...response.pagination,connections:0},members},'patient-grouped'));
 assert.equal(context.directoryRows({...response,members},'patient-grouped').length,1);
});
test('grouped directory validates every connection and keeps each patient with its registered guardian',()=>{
 assert.equal(context.directoryRows({...response,members:[{name:'same',patients:[row,{patientId:'q',guardianId:'g',role:'family'}]}]},'guardian').length,1);
 assert.throws(()=>context.directoryRows({...response,members:[{patients:[]}]},'guardian'));
 assert.throws(()=>context.directoryRows({...response,members:[{patients:[{patientId:'p',role:'family'}]}]},'guardian'));
 for(const invalid of [{...row,patientId:'q'},{...row,guardianId:'other'}]){
  assert.throws(()=>context.directoryRows({...response,members:[{id:'p',guardians:[row,invalid]}]},'patient-grouped'));
 }
});
