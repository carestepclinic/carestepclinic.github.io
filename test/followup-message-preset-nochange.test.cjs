const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const source=html.slice(html.indexOf('function saveFollowupMessagePreset()'),html.indexOf('function applyFollowupMessagePreset()'));
function run(entries,{accept=true,sensitive=false,scope='journey:test',name='시험 서식'}={}){
 const row={id:'synthetic',name:'시험 서식',scopeKey:'journey:test',entries:{'1:sms':'안내 문구\n다음 줄','3:kakao':'확인 안내'},createdAt:'before',updatedAt:'before',extra:'preserve'};
 const list=[row],before=JSON.stringify(list),calls={confirm:0,save:0,render:0,toast:[]};
 const elements={followupMessagePresetName:{value:name,focus(){}},followupMessagePresetSelect:{value:'existing-selection'}};
 const c={readCaseInfoFromForm(){},currentFollowupMessagePresetEntries:()=>entries,followupMessagePresetSensitiveHit:()=>sensitive,$:id=>elements[id],followupMessagePresetScopeKey:()=>scope,followupMessagePresetScopeLabel:()=>'시험 계획',workflowSettings:{followupMessagePresets:list},confirm(){calls.confirm++;return accept},saveWorkflowSettings(){calls.save++},renderFollowupMessagePresetPanel(){calls.render++},toast(x){calls.toast.push(x)}};
 vm.createContext(c);vm.runInContext(source+';saveFollowupMessagePreset()',c);
 return {row,before,calls,elements,c,entries};
}
test('identical text with reordered keys preserves presets, timestamps, selection and draft without confirmation or write',()=>{
 const entries={'3:kakao':'확인 안내','1:sms':'안내 문구\n다음 줄'},original=JSON.stringify(entries),r=run(entries);
 assert.equal(JSON.stringify(r.c.workflowSettings.followupMessagePresets),r.before);
 assert.equal(JSON.stringify(entries),original);assert.equal(r.calls.confirm,0);assert.equal(r.calls.save,0);assert.equal(r.calls.render,0);
 assert.equal(r.elements.followupMessagePresetSelect.value,'existing-selection');assert.match(r.calls.toast[0],/변경 없음/);
});
test('changed text still asks and cancellation preserves stored and current text',()=>{
 const entries={'1:sms':'수정 문구','3:kakao':'확인 안내'},r=run(entries,{accept:false});
 assert.equal(r.calls.confirm,1);assert.equal(r.calls.save,0);assert.equal(JSON.stringify(r.c.workflowSettings.followupMessagePresets),r.before);assert.equal(entries['1:sms'],'수정 문구');
});
test('confirmed change updates the same preset without losing identity or unrelated metadata',()=>{
 const r=run({'1:sms':'수정 문구','3:kakao':'확인 안내'});
 assert.equal(r.calls.confirm,1);assert.equal(r.calls.save,1);assert.equal(r.c.workflowSettings.followupMessagePresets.length,1);assert.equal(r.row.id,'synthetic');assert.equal(r.row.extra,'preserve');assert.equal(r.row.createdAt,'before');assert.equal(r.row.entries['1:sms'],'수정 문구');
});
for(const [label,entries] of [
 ['removed day',{'1:sms':'안내 문구\n다음 줄'}],
 ['added day',{'1:sms':'안내 문구\n다음 줄','3:kakao':'확인 안내','7:sms':'추가 안내'}],
 ['changed channel',{'1:sms':'안내 문구\n다음 줄','3:sms':'확인 안내'}],
 ['changed whitespace',{'1:sms':'안내 문구 다음 줄','3:kakao':'확인 안내'}]
])test(label+' remains a real change requiring overwrite confirmation',()=>{const r=run(entries,{accept:false});assert.equal(r.calls.confirm,1);assert.equal(r.calls.save,0);assert.equal(JSON.stringify(r.c.workflowSettings.followupMessagePresets),r.before);});
test('same text in another plan creates a separate preset and preserves the old one',()=>{
 const r=run({'1:sms':'안내 문구\n다음 줄','3:kakao':'확인 안내'},{scope:'journey:other'});
 assert.equal(r.calls.confirm,0);assert.equal(r.calls.save,1);assert.equal(r.c.workflowSettings.followupMessagePresets.length,2);assert.equal(r.row.updatedAt,'before');
});
test('sensitive information validation still runs before the identical-content shortcut',()=>{
 const r=run({'1:sms':'안내 문구\n다음 줄','3:kakao':'확인 안내'},{sensitive:true});assert.equal(r.calls.save,0);assert.match(r.calls.toast[0],/저장할 수 없습니다/);assert.doesNotMatch(r.calls.toast[0],/변경 없음/);
});
