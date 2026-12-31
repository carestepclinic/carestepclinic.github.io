/* Only synthetic documents; no production API calls. */
consentFixture();
const wait=ms=>new Promise(r=>setTimeout(r,ms)),q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
async function until(fn,ms=20000){const end=Date.now()+ms;while(Date.now()<end){if(fn())return;await wait(30);}throw Error('대기 시간 초과: '+fn);}
function ok(v,msg){if(!v)throw Error(msg);q('#results').textContent+='PASS '+msg+'\n';}
function click(s){const n=q(s);if(!n)throw Error('없는 요소 '+s);n.click();}
function warnsAboutSigningInputs(){return /입력한 서명은 다시 입력하고, 체크한 확인 항목은 다시 선택해야 합니다/.test(q('[data-ink-status]').textContent);}
function draw(type='pen',from=[.15,.45],to=[.35,.46]){const el=q('[data-ink-draw="0"]'),r=el.getBoundingClientRect();el.setPointerCapture=()=>{};for(const [name,p]of [['pointerdown',from],['pointermove',to],['pointerup',to]])el.dispatchEvent(new PointerEvent(name,{bubbles:true,pointerId:19,pointerType:type,button:0,clientX:r.left+p[0]*r.width,clientY:r.top+p[1]*r.height}));}
async function review(){await ConsentFixture.reset();ConsentFixture.docs[0].annotationVersion=1;click('[data-consent="draft"]');await until(()=>q('[data-consent-form]'));click('[data-act="confirm-clinical-review"]');await until(()=>q('[data-act="jump-sign"]'));ConsentFixture.docs[0].annotationVersion=1;/* fixture make on save includes capability below */}
async function open(){click('[data-act="annotate"]');await until(()=>q('[data-ink-draw]'),45000);}
q('#demo').onclick=async()=>{await review();await open();};
q('#run').onclick=async()=>{q('#results').textContent='';q('#status').textContent='실행 중';try{
 await review();const opening=open();
 click('[data-ink-tool="pen"]');
 ok(!q('[data-ink-draw]')&&q('[data-ink-tool="pen"]').getAttribute('aria-pressed')==='true','화면 준비 중 펜 선택');
 await opening;
 ok(q('.ci-editor').dataset.inkMode==='pen'&&q('[data-ink-status]').textContent.includes('필기할 수 있습니다'),'선택한 펜 도구로 준비 완료');
 ok(all('.ci-page').length>=2,'수술동의서 A4 표지·별첨 준비');const pages=all('.ci-page').length;
 ok(all('.ci-slot-doctor').length===1&&all('.ci-slot-guardian').length===1,'수의사·보호자 서명 위치 각 1개');
 draw('touch');ok(all('.ci-ink polyline').length===0&&q('[data-ink-touch-state]').textContent==='문서 이동','손가락 이동은 기본 필기를 생성하지 않음');
 click('[data-ink-touch]');draw('touch');
 ok(all('.ci-ink polyline').length===1&&q('[data-ink-touch-state]').textContent==='필기','손가락으로도 쓰기 선택과 필기');
 click('[data-ink-tool="move"]');draw('touch');
 ok(all('.ci-ink polyline').length===1&&q('[data-ink-touch]').disabled&&q('[data-ink-touch-state]').textContent==='문서 이동','이동 모드에서 손가락 필기 차단');
 click('[data-ink-tool="pen"]');
 ok(q('[data-ink-touch]').checked&&!q('[data-ink-touch]').disabled&&q('[data-ink-touch-state]').textContent==='필기','펜 모드 복귀 후 손가락 설정 유지');
 click('[data-ink-touch]');click('[data-ink-undo]');
 ok(q('[data-ink-save]').disabled,'처음과 같아지면 필기 저장 비활성화');
 draw();ok(all('.ci-ink polyline').length===1,'펜 필기');click('[data-ink-tool="highlight"]');draw('pen',[.15,.5],[.4,.5]);ok(all('.ci-ink polyline').length===2,'형광펜');click('[data-ink-undo]');ok(all('.ci-ink polyline').length===1,'실행 취소');click('[data-ink-redo]');ok(all('.ci-ink polyline').length===2,'다시 실행');
 ok(warnsAboutSigningInputs(),'필기가 바뀌면 저장 전에 서명과 확인 항목 재입력 안내');
 ConsentFixture.fail(true);click('[data-ink-save]');await until(()=>q('[data-ink-status]')?.dataset.csState==='error');ok(all('.ci-ink polyline').length===2,'저장 실패 후 필기 유지');ok(warnsAboutSigningInputs(),'저장 실패 후 재시도 전에도 서명과 확인 항목 재입력 안내 유지');ConsentFixture.fail(false);click('[data-ink-save]');await until(()=>!q('.ci-editor'));ok(ConsentFixture.docs[0].body.annotations.strokes.length===2,'본문 필기 저장');ok(all('.ci-saved-pages .ci-page').length===pages,'보관 페이지 수 유지');
 ok(q('#su-ink-save-status')?.textContent==='필기 저장 완료'&&document.activeElement===q('[data-act=jump-sign]'),'필기 저장 완료 안내와 서명란 버튼 초점');
 const initialDoc=structuredClone(ConsentFixture.docs[0]);let discardChecks=0;
 window.confirm=()=>{discardChecks++;return false;};
 click('[name=oralExplained]');await open();click('[data-ink-tool=erase]');
 draw('pen',[.7,.32],[.8,.33]);
 ok(q('[data-ink-undo]').disabled&&q('[data-ink-save]').disabled,'빈 곳을 지워도 실행 취소와 저장 비활성화');
 ok(!warnsAboutSigningInputs(),'실제 변경이 없으면 다시 입력 안내가 나오지 않음');
 draw('pen',[.08,.456],[.26,.456]);
 ok(all('.ci-editor .ci-ink polyline').length===1&&!q('[data-ink-save]').disabled,'빈 곳에서 시작한 지우개가 실제 획만 삭제');
 click('[data-ink-close]');ok(discardChecks===1&&!!q('.ci-editor'),'미저장 필기 변경을 닫을 때만 확인');
 click('[data-ink-undo]');ok(all('.ci-editor .ci-ink polyline').length===2&&q('[data-ink-save]').disabled,'저장된 필기로 되돌리면 저장 비활성화');
 ok(!warnsAboutSigningInputs(),'저장된 필기로 되돌리면 다시 입력 안내 해제');
 draw('pen',[.7,.32],[.8,.33]);ok(!q('[data-ink-redo]').disabled,'빈 곳을 지워도 다시 실행 선택 유지');
 click('[data-ink-redo]');ok(all('.ci-editor .ci-ink polyline').length===1&&!q('[data-ink-save]').disabled,'다시 실행하면 지운 획과 저장 상태 복원');
 click('[data-ink-undo]');click('[data-ink-close]');
 ok(discardChecks===1&&!q('.ci-editor')&&q('[name=oralExplained]').checked&&document.activeElement===q('[data-act=annotate]')&&JSON.stringify(ConsentFixture.docs[0])===JSON.stringify(initialDoc),'변경 없이 닫으면 확인·저장 없이 기존 기록과 서명 확인 유지');
 click('[name=oralExplained]');
 for(const [limit,strokes] of [
  ['600획',Array.from({length:600},()=>initialDoc.body.annotations.strokes[0])],
  ['16500점',Array.from({length:11},()=>({...initialDoc.body.annotations.strokes[0],points:Array.from({length:1500},()=>[.15,.45])}))],
 ]){
  const limited={...initialDoc,body:{...initialDoc.body,annotations:{...initialDoc.body.annotations,strokes}}};
  const editor=await ConsentInk.open({doc:limited,html:'',svg:()=>'',save:()=>{throw Error('시험 한도 기록은 저장하지 않습니다.');}});
  const count=()=>all('.ci-editor .ci-ink polyline,.ci-editor .ci-ink circle').length;
  click('[data-ink-tool=pen]');draw('pen',[.7,.32],[.8,.33]);ok(count()===strokes.length,limit+'에서 새 획 제한 유지');
  click('[data-ink-tool=erase]');draw();ok(count()===0&&!q('[data-ink-save]').disabled,limit+'에서도 지우기로 한도 해제');
  click('[data-ink-undo]');ok(count()===strokes.length&&q('[data-ink-save]').disabled,limit+'의 지우기 되돌리기와 저장 상태 복원');
  editor.close();
 }
 window.confirm=()=>false;click('[data-act=edit]');await wait(30);ok(!!q('.ci-saved-pages'),'본문 수정 취소 시 필기 유지');window.confirm=()=>true;click('[data-act=edit]');await until(()=>q('[data-consent-form]'));ok(!!q('[data-consent-form]')&&!!ConsentFixture.docs[0].body.annotations,'본문 수정은 초안 저장 전 원본 필기에 영향 없음');click('[data-act=back]');await until(()=>q('[data-choice=discard]'));click('[data-choice=discard]');await until(()=>q('[data-consent=draft]'));click('[data-consent=draft]');await until(()=>q('.ci-saved-pages'));
 await open();click('[data-ink-tool=pen]');draw('pen',[.2,.53],[.3,.54]);const posts=ConsentFixture.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/consents/draft')).length;ConsentFixture.loseNextResponse();click('[data-ink-save]');await until(()=>!q('.ci-editor'));ok(ConsentFixture.docs[0].body.annotations.strokes.length===3&&ConsentFixture.calls.filter(c=>c.method==='POST'&&c.path.endsWith('/consents/draft')).length===posts+1,'응답 유실 시 중복 저장 없이 재조회로 복구');
 ok(q('#su-ink-save-status')?.textContent==='필기 저장 완료'&&document.activeElement===q('[data-act=jump-sign]'),'응답 유실 복구 후 완료 안내와 서명란 버튼 초점');

 click('[data-act="print"]');await until(()=>q('[data-preview-print]')&&!q('[data-preview-print]').disabled);const print=q('.su-print-preview iframe').contentDocument;ok(print.querySelectorAll('.ci-page').length===pages&&print.querySelectorAll('.ci-ink polyline').length===3,'인쇄 원본의 페이지·필기 일치');click('[data-preview-close]');
 click('[data-act="back"]');await until(()=>q('[data-consent="draft"]'));click('[data-consent="draft"]');await until(()=>q('.ci-saved-pages'));ok(!q('[data-consent-form]'),'필기 초안 재열기는 검토 화면');
 for(const name of ['oralExplained','costExplained','ownerConsented'])click('[name="'+name+'"]');for(const canvas of all('[data-sign]')){const r=canvas.getBoundingClientRect();canvas.setPointerCapture=()=>{};for(const [name,x,y]of [['pointerdown',.1,.2],['pointermove',.5,.8],['pointermove',.9,.2],['pointerup',.9,.2]])canvas.dispatchEvent(new PointerEvent(name,{bubbles:true,pointerId:23,pointerType:'pen',button:0,clientX:r.left+x*r.width,clientY:r.top+y*r.height}));}click('[data-act="sign"]');await until(()=>ConsentFixture.docs[0].status==='signed');await wait(100);ok(!q('[data-act="annotate"]')&&all('.ci-slot svg').length===2,'최종 서명 배치·필기 잠금');click('[data-act="print"]');await until(()=>q('[data-preview-print]')&&!q('[data-preview-print]').disabled);ok(q('.su-print-preview iframe').contentDocument.querySelectorAll('.ci-slot svg').length===2,'인쇄본 수의사·보호자 서명');click('[data-preview-close]');
 click('[data-act="copy"]');await until(()=>q('[data-consent-form]'));click('[data-act="save-consent-draft"]');await until(()=>ConsentFixture.docs[0].id!=='draft');ok(!ConsentFixture.docs[0].body.annotations,'복사한 새 문서에는 이전 필기를 재사용하지 않음');
 for(const kind of ['transfusion','admission','discharge','euthanasia','other']){const doc={id:'synthetic',status:'draft',body:{...ConsentFixture.complete(),kind,title:'합성 '+kind}};const html=SurgeryConsentForm.documentHTML(doc,{screen:false,stamp:String,svg:()=>'',sources:'',legal:kind==='transfusion'||kind==='other'});const a=await ConsentInk.capture(doc,html,'합성 문서',q('#status'));ok(a.pages.length>0&&a.pages.flatMap(p=>p.slots).filter(s=>s.kind==='doctor'||s.kind==='guardian').length===2,kind+' 양식 캡처·서명 위치 ('+a.pages.length+'쪽, '+Math.round(JSON.stringify(a).length/1024)+' KB)');}
 const long={id:'long',status:'draft',body:{...ConsentFixture.complete(),method:('합성 문서의 긴 설명과 추가 확인 내용입니다. ').repeat(120),risks:('합성 위험 설명입니다. ').repeat(120),precautions:('합성 관리 설명입니다. ').repeat(120)}};const longHTML=SurgeryConsentForm.documentHTML(long,{screen:false,stamp:String,svg:()=>'',sources:'',legal:true});const longInk=await ConsentInk.capture(long,longHTML,'긴 합성 문서',q('#status'));ok(longInk.pages.length>=3,'긴 동의서 '+longInk.pages.length+'쪽 · '+Math.round(JSON.stringify(longInk).length/1024)+' KB · 용량 내 보관');
 q('#status').textContent='전체 PASS';
 }catch(e){q('#status').textContent='FAIL';q('#results').textContent+='FAIL '+e.stack;}};

q('#long').onclick=async()=>{try{ const long={id:'long',status:'draft',body:{...ConsentFixture.complete(),method:('합성 문서의 긴 설명과 추가 확인 내용입니다. ').repeat(120),risks:('합성 위험 설명입니다. ').repeat(120),precautions:('합성 관리 설명입니다. ').repeat(120)}};const longHTML=SurgeryConsentForm.documentHTML(long,{screen:false,stamp:String,svg:()=>'',sources:'',legal:true});const longInk=await ConsentInk.capture(long,longHTML,'긴 합성 문서',q('#status'));ok(longInk.pages.length>=3,'긴 동의서 '+longInk.pages.length+'쪽 · '+Math.round(JSON.stringify(longInk).length/1024)+' KB · 용량 내 보관');
q('#status').textContent='긴 문서 PASS';const saved={...long,body:{...long.body,annotations:longInk}};q('#fixture').innerHTML=ConsentInk.documentHTML(saved,{svg:()=>'',original:longHTML});}catch(e){q('#status').textContent=e.message;}};
