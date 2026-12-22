import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import vm from 'node:vm';

const source=readFileSync(new URL('../home-access-clinic.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(source.slice(source.indexOf(' function directoryQuery('),source.indexOf(' function directoryVisible(')),context);
const form=(q,role='all',view='guardian')=>({querySelector:s=>({value:s==='[name=q]'?q:s==='[name=view]'?view:role})});
const response={ok:true,pagination:{page:1,total:1,totalPages:1},summary:{guardians:1,patients:1,connections:1}};
const row={patientId:'p',guardianId:'g',role:'primary'};

test('directory search normalizes spaces and carries selected role and page',()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(context.directoryQuery(form('  따미   가족  ','family'),2))),{q:'따미 가족',role:'family',view:'guardian',page:2,pageSize:20});
 assert.throws(()=>context.directoryQuery(form('x'.repeat(81))));
 assert.throws(()=>context.directoryQuery(form('','wrong')));
});
test('directory rejects malformed counts, pagination and connections before enabling patient navigation',()=>{
 assert.throws(()=>context.directoryRows({}));
 assert.throws(()=>context.directoryRows({...response,summary:{},members:[row]}));
 assert.throws(()=>context.directoryRows({...response,pagination:{...response.pagination,page:0},members:[row]}));
 assert.throws(()=>context.directoryRows({...response,members:[{role:'family'}]}));
 assert.equal(context.directoryRows({...response,members:[row]}).length,1);
});
test('grouped directory validates each patient and rejects empty or unconfirmed groups',()=>{
 assert.equal(context.directoryRows({...response,members:[{name:'same',patients:[row,{patientId:'q',guardianId:'g',role:'family'}]}]}).length,1);
 assert.throws(()=>context.directoryRows({...response,members:[{patients:[]}]}));
 assert.throws(()=>context.directoryRows({...response,members:[{patients:[{patientId:'p',role:'family'}]}]}));
});
