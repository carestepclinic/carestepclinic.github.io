/* Guardian material composer: UI organization only; saving and delivery stay explicit. */
(function(global){
'use strict';
const $=id=>document.getElementById(id);
const homeTypes=new Set(['pdf','summary','medcheck']);
let root,search,manual,delivery='home',previewPage=0,queued=false;
let previewTimer=0,previewPending=false,previewKey='',previewEnlarged=false,stepBefore=0;
let previewFitPosition=null;
let dateAlignmentTimer=0,dateScrollLeft=0,touchStartLeft=null,touchedWeek=null;
const panelPositions={};let writeFocus=null;
function previewVisible(){return root?.classList.contains('active-view')&&!(matchMedia('(max-width:1050px)').matches&&root.dataset.panel==='write');}
function queuePreview(){
 previewPending=true;clearTimeout(previewTimer);previewTimer=0;
 if(previewVisible())previewTimer=setTimeout(()=>{previewTimer=0;if(previewVisible())flushPreview();},180);
}
function flushPreview(){if(!previewPending)return;clearTimeout(previewTimer);previewPending=false;renderCurrentOutput();}
function previewIdentity(){return JSON.stringify([typeof currentTemplateId==='undefined'?'':currentTemplateId,currentOutput,typeof caseInfo==='object'?caseInfo.patientName:'',global.crmMaterialContext?.()?.patientId||'']);}
function el(tag,text,cls){const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
function button(text,fn,cls='btn btn-secondary'){const n=el('button',text,cls);n.type='button';n.addEventListener('click',fn);return n;}
function details(label,cls){const d=el('details',null,cls);d.append(el('summary',label));return d;}
function text(id,value){const n=$(id);if(n&&n.textContent!==value)n.textContent=value;}
function requestSync(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;sync();});}
function confirmTemplateChange(){
 if(typeof global.confirmClinicTemplateChange==='function')return global.confirmClinicTemplateChange();
 const fields=['caseProcedure','caseMedication','caseFeeding','caseActivity','caseProtection','caseExtra','recheckNote'];
 const changed=fields.some(id=>$(id)?.value?.trim())||typeof validMedications==='function'&&validMedications().length>0||$('recheckManual')?.value||!!$('recheckMode')?.value;
 const following=typeof activePatientJourney!=='undefined'&&!!activePatientJourney;
 if(!changed&&!following)return true;
 return global.confirm('안내자료를 변경하면 현재 입력한 진단·개별 안내·복약·재진·후속관리 계획이 초기화됩니다. 환자명·보호자명·관리 시작일은 유지됩니다. 변경할까요?');
}
function hook(name,after){const old=global[name];if(typeof old!=='function')return;global[name]=function(...args){const result=old.apply(this,args);after(...args);return result;};}
function showSearch(){search.open=true;setWizardStep(1);$('templateSearch')?.focus({preventScroll:true});search.scrollIntoView({block:'nearest'});}
function panelMode(mode){
 const before=root.dataset.panel||'write',mobile=matchMedia('(max-width:1050px)').matches;
 if(before!==mode&&mobile){panelPositions[before]=scrollY;if(before==='write'&&root.querySelector('.builder-controls').contains(document.activeElement)&&document.activeElement.matches('input,select,textarea'))writeFocus=document.activeElement;}
 root.dataset.panel=mode;root.querySelectorAll('[data-builder-panel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.builderPanel===mode)));
 if(mode==='preview')flushPreview();fitPreview();
 if(before!==mode&&mobile)requestAnimationFrame(()=>{const target=mode==='preview'?root.querySelector('.preview-wrap'):root.querySelector('.wizard-steps');scrollTo({top:panelPositions[mode]??(target.getBoundingClientRect().top+scrollY-12),behavior:'instant'});if(mode==='write'&&writeFocus?.isConnected)writeFocus.focus({preventScroll:true});});
}
function refreshMedications(){
 const rows=[...$('medicationRows').querySelectorAll('.med-row')];
 rows.forEach((row,i)=>{
  if(!row.querySelector('[data-med-toggle]')){
   const toggle=button('입력 접기',()=>{const expanded=row.dataset.expanded==='true';rows.forEach(n=>{n.dataset.expanded='false';});row.dataset.expanded=String(!expanded);syncMedicationCards();},'btn btn-ghost');toggle.dataset.medToggle='';
   row.querySelector('.med-card-actions').prepend(toggle);const summary=el('p',null,'builder-med-summary');row.querySelector('.med-card-head').after(summary);row.dataset.expanded=String(i===rows.length-1);
  }
 });
 syncMedicationCards();requestSync();
}
function syncMedicationCards(){
 for(const row of $('medicationRows').querySelectorAll('.med-row')){
  const grid=row.querySelector('.med-card-grid'),open=row.dataset.expanded==='true',toggle=row.querySelector('[data-med-toggle]');
  if(!toggle)continue;grid.hidden=!open;toggle.textContent=open?'입력 접기':'수정';toggle.setAttribute('aria-expanded',String(open));
  const get=k=>row.querySelector('[data-med-field="'+k+'"]')?.value?.trim();
  row.querySelector('.builder-med-summary').textContent=[get('dose')||'용량 미입력',get('frequency')||'횟수 미입력',get('times')||'시간 미입력',get('duration')?get('duration')+'일':'기간 미입력'].join(' · ');
 }
}
function selectDelivery(mode){delivery=mode;root.dataset.delivery=mode;root.querySelectorAll('[data-builder-delivery]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.builderDelivery===mode)));syncOutputs();}
function syncOutputs(){
 if(!root)return;
 const home=delivery==='home',selected=typeof selectedOutputTypes==='function'?selectedOutputTypes():[];
 const chosen=home?selected.filter(k=>homeTypes.has(k)):selected;
 root.querySelectorAll('.output-option').forEach(n=>{
  n.hidden=home&&!homeTypes.has(n.dataset.output);
  const viewing=n.dataset.output===currentOutput;
  n.classList.toggle('builder-viewing',viewing);
  const badge=n.querySelector('.builder-viewing-label');if(badge)badge.hidden=!viewing;
  const preview=n.querySelector('[data-preview-output]');if(preview)preview.setAttribute('aria-pressed',String(viewing));
 });
 $('builderExtraOutputs').hidden=home;
 const extraCount=[...$('builderExtraOutputs').querySelectorAll('.output-select:checked')].length;
 $('builderExtraOutputs').firstElementChild.textContent='추가 자료'+(extraCount?' · '+extraCount+'종 선택':'');
 text('selectedOutputSummary',(home?'HOME 게시':'파일·복사')+' 대상 '+chosen.length+'종 · '+(chosen.map(outputLabel).join(' · ')||'자료를 선택하세요'));
 const excluded=selected.filter(k=>!homeTypes.has(k));
 text('builderDeliveryNote',home?'HOME 게시와 복약 일정 등록은 별도입니다.'+(excluded.length?' 파일 전용 '+excluded.length+'종은 파일 저장에서 이용하세요.':''):'');
 $('builderDeliveryNote').hidden=!home;
 root.querySelector('.builder-home-send').hidden=!home;
 root.querySelector('.builder-save-options').hidden=home;
 for(const id of ['builderFileOptions','outputFormatMode','batchDownloadMode','individualDownloadPanel'])$(id)?.classList.toggle('builder-file-only-hidden',home);
 const format=selectedOutputFileFormat();
 text('builderFileOptionsLabel','저장 옵션 · '+(format==='pdf'?'PDF':'이미지')+(batchModeNeeded(selected)?' · '+(selectedBatchDownloadMode()==='zip'?'ZIP 묶음':'개별 파일'):''));
 const viewingLabel=currentOutput==='mobile4'?'휴대폰용 안내 카드 · D+1':currentOutput==='mobile'?'휴대폰용 안내 카드 · D+'+($('mobileDaySelect')?.value||1):outputLabel(currentOutput);
 text('previewTargetSummary',viewingLabel+(selected.includes(currentOutput)?'':' · 전달 대상에 포함되지 않음'));
 text('secondaryOutputBtn',viewingLabel+(['sms','kakao'].includes(currentOutput)?' · TXT 저장':' · 인쇄'));
 const final=typeof currentWizardStep==='number'&&currentWizardStep===5;
 $('builderFinalActions').hidden=!final;$('selectedOutputSummary').hidden=!final;
 $('builderSendNow').hidden=!home;$('generateOutputBtn').hidden=home;
 $('builderSendNow').disabled=!chosen.length;
 text('builderSendNow','선택 '+chosen.length+'종 HOME 게시');
 if(typeof builderOutputBusy!=='undefined'&&builderOutputBusy){$('generateOutputBtn').disabled=true;text('generateOutputBtn','파일 준비 중…');}
 $('builderExportError').hidden=home||$('builderExportError').textContent==='';
}
function previewPages(){return [...$('pdfDocument').children].filter(n=>n.matches('.page,.pdf-page,.med-page'));}
function medicationPreviewActive(){
 const doc=$('pdfDocument');
 return currentOutput==='medcheck'&&!doc.classList.contains('hidden')&&!!doc.firstElementChild?.querySelector('.med-check-week');
}
function fitPreview(){
 if(!root||!root.classList.contains('active-view'))return;
 const wrap=root.querySelector('.preview-wrap'),doc=$('pdfDocument'),phone=$('phonePreview');
 const width=Math.max(0,wrap.clientWidth-24);
 const enlarged=previewEnlarged&&medicationPreviewActive()&&matchMedia('(max-width:1050px)').matches;
 const viewport=$('builderPreviewViewport');
 const zoomChanged=viewport.classList.contains('builder-preview-enlarged')!==enlarged;
 viewport.classList.toggle('builder-preview-enlarged',enlarged);
 viewport.tabIndex=enlarged?0:-1;
 $('builderPreviewFit').setAttribute('aria-pressed',String(!enlarged));
 $('builderPreviewEnlarge').setAttribute('aria-pressed',String(enlarged));
 $('builderPreviewPanHint').hidden=!enlarged;
 for(const n of [doc,phone]){
  n.style.zoom='';
  const natural=n.scrollWidth;
  if(!(n===doc&&enlarged)&&width>0&&natural>width)n.style.zoom=String(Math.min(1,width/natural));
 }
 if(zoomChanged)syncDateAlignment(viewport);
}
function medicationWeeks(page){return [...(page?.querySelectorAll('.med-check-week')||[])];}
function currentMedicationWeek(viewport,page){
 const top=viewport.getBoundingClientRect().top,weeks=medicationWeeks(page);
 return weeks.find(section=>section.getBoundingClientRect().bottom>top)||weeks.at(-1);
}
function syncDateAlignment(viewport){
 clearTimeout(dateAlignmentTimer);dateAlignmentTimer=0;
 dateScrollLeft=viewport.scrollLeft;touchStartLeft=null;touchedWeek=null;
}
function dateAlignmentEnabled(viewport){
 return previewVisible()&&viewport.classList.contains('builder-preview-enlarged')&&matchMedia('(max-width:380px)').matches;
}
function queueDateAlignment(viewport){
 clearTimeout(dateAlignmentTimer);dateAlignmentTimer=0;
 if(touchStartLeft!==null||!dateAlignmentEnabled(viewport))return;
 dateAlignmentTimer=setTimeout(()=>{
  dateAlignmentTimer=0;
  if(!dateAlignmentEnabled(viewport)){touchedWeek=null;return;}
  const page=previewPages()[previewPage],frame=viewport.getBoundingClientRect();
  const touchBounds=touchedWeek?.getBoundingClientRect();
  const week=touchBounds&&page?.contains(touchedWeek)&&touchBounds.bottom>frame.top&&touchBounds.top<frame.bottom
   ?touchedWeek:currentMedicationWeek(viewport,page);
  touchedWeek=null;
  const columns=week?.querySelectorAll('thead th');
  if(!columns||columns.length<2)return;
  const nameWidth=columns[0].getBoundingClientRect().width;
  const dateStart=frame.left+viewport.clientLeft+nameWidth;
  const dateWidth=viewport.clientWidth-nameWidth;
  const limit=viewport.scrollWidth-viewport.clientWidth,left=viewport.scrollLeft;
  let nearest=left,distance=Infinity;
  for(const column of [...columns].slice(1)){
   const bounds=column.getBoundingClientRect();
   // Wider columns in a short week need their dates and checkboxes centered in view.
   const offset=left+bounds.left-dateStart+Math.max(0,(bounds.width-dateWidth)/2);
   const target=Math.round(Math.max(0,Math.min(limit,offset)));
   if(Math.abs(target-left)<distance){nearest=target;distance=Math.abs(target-left);}
  }
  viewport.scrollTo({left:nearest,behavior:'instant'});
  dateScrollLeft=viewport.scrollLeft;
 },160);
}
function readPreviewPosition(viewport,page){
 const week=currentMedicationWeek(viewport,page);
 if(!week)return null;
 return {page:previewPage,startDay:week.dataset.startDay,endDay:week.dataset.endDay,left:viewport.scrollLeft,top:viewport.scrollTop};
}
function findPreviewWeek(weeks,position){
 return position&&weeks.find(week=>week.dataset.startDay===position.startDay&&week.dataset.endDay===position.endDay);
}
function restorePreviewPosition(viewport,page,position){
 const weeks=medicationWeeks(page),week=findPreviewWeek(weeks,position);
 let top=0;
 if(week){
  if(position.page===previewPage)top=position.top;
  else if(week!==weeks[0])top=viewport.scrollTop+week.getBoundingClientRect().top-viewport.getBoundingClientRect().top;
 }
 viewport.scrollTo({left:week?position.left:0,top,behavior:'instant'});
 syncDateAlignment(viewport);
}
function changePreviewPage(index){
 const viewport=$('builderPreviewViewport'),pages=previewPages(),previous=previewPage;
 const enlarged=viewport.classList.contains('builder-preview-enlarged');
 const position=enlarged?readPreviewPosition(viewport,pages[previous]):previewFitPosition;
 previewPage=index;paintPreview();
 if(previewPage===previous)return;
 const destination=pages[previewPage];
 if(enlarged)restorePreviewPosition(viewport,destination,position);
 else{
  viewport.scrollTop=0;
  if(previewFitPosition&&!findPreviewWeek(medicationWeeks(destination),previewFitPosition))previewFitPosition=null;
 }
}
function fillPreviewPageChoices(pages){
 const list=$('builderPreviewPageChoices'),picker=$('builderPreviewPagePicker');
 const focused=document.activeElement?.dataset.previewPage;
 list.replaceChildren(...pages.map((page,index)=>{
  const option=button('',()=>{picker.close();changePreviewPage(index);},'btn btn-secondary builder-preview-page-option');
  option.dataset.previewPage=String(index);
  if(index===previewPage)option.setAttribute('aria-current','page');
  const dateRange=page.querySelector('.med-check-heading>span').textContent.split(' · ')[0];
  const tables=[...page.querySelectorAll('.med-check-week h2')].map(title=>title.textContent).join(' / ');
  option.append(el('strong',(index+1)+'쪽'),el('span',dateRange),el('small',tables));
  return option;
 }));
 if(picker.open&&focused!==undefined)(list.children[Number(focused)]||list.children[previewPage])?.focus();
}
function openPreviewPagePicker(){
 flushPreview();
 const pages=previewPages();
 if(pages.length<2||!medicationPreviewActive())return;
 fillPreviewPageChoices(pages);
 $('builderPreviewPagePicker').showModal();
 $('builderPreviewPageChoices').children[previewPage].focus();
}
function paintPreview(){
 const pages=previewPages();previewPage=Math.max(0,Math.min(previewPage,pages.length-1));
 pages.forEach((p,i)=>p.classList.toggle('builder-page-hidden',i!==previewPage));
 const medication=medicationPreviewActive(),count=(previewPage+1)+' / '+pages.length+'쪽';
 const documentHidden=$('pdfDocument').classList.contains('hidden');
 $('builderPreviewViewport').hidden=documentHidden;
 const showPager=pages.length>1&&!documentHidden;
 $('builderPreviewPages').hidden=!showPager;
 $('builderPreviewPagesBottom').hidden=!showPager||!medication;
 $('builderPreviewPage').hidden=medication;
 $('builderPreviewPageJump').hidden=!medication;
 $('builderPreviewZoom').hidden=!medication;
 text('builderPreviewPage',count);
 for(const suffix of ['','Bottom']){
  const jump='builderPreviewPageJump'+suffix;
  text(jump,count);
  $(jump).setAttribute('aria-label','쪽 이동 · '+count);
  $('builderPreviewPrev'+suffix).disabled=previewPage<=0;
  $('builderPreviewNext'+suffix).disabled=previewPage>=pages.length-1;
 }
 if($('builderPreviewPagePicker').open){
  if(medication&&pages.length>1)fillPreviewPageChoices(pages);
  else $('builderPreviewPagePicker').close();
 }
 requestAnimationFrame(fitPreview);
}
function makePreviewPager(suffix=''){
 const bar=el('div',null,'builder-preview-pages');
 bar.id='builderPreviewPages'+suffix;
 bar.setAttribute('role','group');
 bar.setAttribute('aria-label',suffix?'표 하단 쪽 이동':'표 상단 쪽 이동');
 const prev=button('이전 쪽',()=>changePreviewPage(previewPage-1));
 const next=button('다음 쪽',()=>changePreviewPage(previewPage+1));
 const jump=button('',openPreviewPagePicker);
 prev.id='builderPreviewPrev'+suffix;next.id='builderPreviewNext'+suffix;jump.id='builderPreviewPageJump'+suffix;
 jump.setAttribute('aria-haspopup','dialog');jump.setAttribute('aria-controls','builderPreviewPagePicker');
 bar.append(prev);
 if(!suffix){const count=el('span');count.id='builderPreviewPage';bar.append(count);}
 bar.append(jump,next);
 return bar;
}
function stepPreview(){
 if(!root)return;
 const step=typeof currentWizardStep==='number'?currentWizardStep:1;
 $('wizardNext').hidden=step===5;
 const type=({1:'pdf',2:'summary',3:'meds',4:'summary'})[step];
 panelMode('write');
 if(type&&currentOutput!==type){currentOutput=type;queuePreview();}
 paintPreview();requestSync();
 if(stepBefore&&stepBefore!==step)requestAnimationFrame(()=>{
  const target=root.querySelector('.wizard-steps');
  const y=target.getBoundingClientRect().top;
  if(y<0||y>innerHeight/2)target.scrollIntoView({block:'start',behavior:'instant'});
 });
 stepBefore=step;
}
function paintStepStatus(){
 const info=typeof caseInfo==='object'?caseInfo:{};
 const warnings=medicationInputWarnings();
 const labels={1:clinicEducationReady()&&info.dischargeDate?'선택됨':'선택 필요',2:['procedure','medication','feeding','activity','protection','extra'].some(k=>info[k])?'입력됨':'선택 입력',3:warnings.length?'확인 필요':validMedications().length?'입력됨':'없음',4:recheckIsoDate()?'날짜 지정':'미정',5:'전달 방법'};
 root.querySelectorAll('[data-wizard-step]').forEach(n=>{const step=Number(n.dataset.wizardStep);n.classList.remove('done');const badge=n.querySelector('.builder-step-state');if(badge)badge.textContent=labels[step];n.setAttribute('aria-label',step+'단계 · '+wizardStepName(step)+' · '+labels[step]);});
}
function sync(){
 if(!root)return;
 document.body.classList.toggle('builder-guide-active',root.classList.contains('active-view'));
 const ready=typeof clinicEducationReady==='function'&&clinicEducationReady();
 if(!ready)search.open=true;
 const patient=typeof caseInfo==='object'?caseInfo:{};
 const context=global.crmMaterialContext?.();
 text('builderPatientSummary',patient.patientName?(patient.patientName+(patient.guardianName?' · 보호자 '+patient.guardianName:'')):'환자를 검색하거나 새 환자를 등록하세요');
 text('builderPatientChoose',context?.patientId?'환자 변경':'환자 선택');
 $('builderRegisterPatient').hidden=!!context?.patientId||!global.crmCanRegisterPatient?.();
 text('builderDraftSummary',$('clinicDraftTools')?.querySelector('input')?.checked?'초안 임시보관 · 켜짐':'초안 임시보관 · 꺼짐');
 const cloud=$('clinicSyncStatus');if(cloud)cloud.setAttribute('aria-label','병원 설정 동기화 상태 · 작성 초안 저장과 별개');
 text('builderMaterialChoice',ready?($('builderContextEducation')?.textContent||'선택한 자료'):'안내자료 검색·선택');
 syncOutputs();paintStepStatus();syncMedicationCards();
 const returning=typeof builderEditReturnKey!=='undefined'&&!!builderEditReturnKey&&currentWizardStep!==5;
 $('builderQuickReturn').hidden=!returning;
 if(previewPending&&previewVisible()&&!previewTimer)queuePreview();
}
function mount(){
 root=$('builder');if(!root||$('builderFlowBar'))return;
 root.classList.add('builder-flow');root.dataset.panel='write';
 const controls=root.querySelector('.builder-controls'),context=root.querySelector('.builder-case-context'),pane=root.querySelector('[data-wizard-pane="1"]');
 const nav=root.querySelector('.wizard-nav'),actions=el('div',null,'builder-final-actions');actions.id='builderFinalActions';actions.hidden=true;
 const sendNow=button('HOME 게시',()=>$('sendBuilderMaterialsBtn').click(),'btn btn-primary');sendNow.id='builderSendNow';
 nav.prepend($('selectedOutputSummary'));actions.append($('generateOutputBtn'),sendNow);nav.append(actions);
 const error=el('p',null,'builder-export-error');error.id='builderExportError';error.hidden=true;error.setAttribute('role','alert');nav.prepend(error);
 $('downloadTargetSummary').hidden=true;
 const previewActions=el('div',null,'builder-preview-actions');previewActions.append($('previewTargetSummary'),$('secondaryOutputBtn'));root.querySelector('.preview-toolbar').after(previewActions);
 const previewToggle=button('미리보기',()=>panelMode('preview'));previewToggle.id='builderMobilePreview';nav.append(previewToggle);
 const back=button('작성으로 돌아가기',()=>panelMode('write'),'btn btn-primary builder-mobile-return');back.id='builderMobileReturn';root.append(back);
 controls.addEventListener('focusin',e=>{if(e.target.matches('input,select,textarea'))writeFocus=e.target;});
 refreshMedications();
 const originalRender=global.renderCurrentOutput;
 global.renderCurrentOutput=function(...args){clearTimeout(previewTimer);previewTimer=0;previewPending=false;return originalRender.apply(this,args);};
 root.querySelectorAll('[data-wizard-step]').forEach(n=>{const state=el('small',null,'builder-step-state');n.append(state);});
 const quickReturn=button('확인·전달로 돌아가기',()=>{panelMode('write');returnToBuilderOutput();});quickReturn.id='builderQuickReturn';quickReturn.hidden=true;root.querySelector('.wizard-nav').insertBefore(quickReturn,$('wizardNext'));
 const settings=details('서식·설정 관리','builder-manage-options');settings.id='builderManageOptions';
 const toolbar=root.querySelector('.preset-toolbar'),settingButton=root.querySelector('[data-wizard-pane="5"]>[data-go="settings"]');
 settings.append(...[$('saveClinicPreset'),$('deleteClinicPreset'),settingButton].filter(Boolean));toolbar.after(settings);
 const files=details('','builder-file-options');files.id='builderFileOptions';files.firstElementChild.id='builderFileOptionsLabel';$('outputFormatMode').before(files);files.append($('outputFormatMode'),$('batchDownloadMode'));
 root.querySelectorAll('.output-option').forEach(n=>{const badge=el('span','현재 보는 자료','builder-viewing-label');n.querySelector('.output-copy').append(badge);});
 const patientBox=el('div',null,'builder-patient-summary');patientBox.append(el('strong','',''));patientBox.firstElementChild.id='builderPatientSummary';
 const choose=button('환자 선택',()=>$('openPatientCrmPicker').click());choose.id='builderPatientChoose';patientBox.append(choose);context.before(patientBox);
 const registerStatus=el('small');registerStatus.setAttribute('role','status');
 const register=button('새 환자 등록',async()=>{
  if(!global.crmCanRegisterPatient?.()||global.crmMaterialContext?.()?.patientId)return;
  const draft=caseInfo;
  register.disabled=true;registerStatus.textContent='';
  try{
   const result=await global.crmRegisterPatientFromEntry(draft,{name:$('patientName').value,guardianName:$('guardianName').value});
   if(caseInfo!==draft||!root.classList.contains('active-view')||!global.crmCanRegisterPatient?.())return;
   if(result?.resumeGuardian){registerStatus.textContent='보호자를 저장했습니다. 환자 등록을 이어서 마칠 수 있습니다.';return;}
   if(!result?.id)return;
   global.crmUsePatient(result,{id:result.guardianId,name:result.guardianName,phone:result.guardianPhone},{stay:true});
   registerStatus.textContent='환자를 연결했습니다. 안내자료를 이어서 작성하세요.';
  }catch(e){if(caseInfo===draft)registerStatus.textContent=e.message||'환자 등록을 완료하지 못했습니다.';}
  finally{register.disabled=false;sync();if(root.classList.contains('active-view'))(register.hidden?choose:register).focus();}
 },'btn btn-primary');
 register.id='builderRegisterPatient';register.hidden=true;patientBox.append(register,registerStatus);
 const source=details('', 'builder-material-choice');source.id='builderMaterialSearch';const title=el('span');title.id='builderMaterialChoice';source.firstElementChild.append(title);search=source;
 const searchLabel=pane.querySelector('[for="templateSearch"]'),searchBox=pane.querySelector('.template-search-wrap');source.append(searchLabel,searchBox);context.after(source);
 $('templateSearch').placeholder='질환명·증상 검색';
 const change=$('builderChangeEducation');change.textContent='자료 변경';change.addEventListener('click',showSearch);source.firstElementChild.setAttribute('aria-label','안내자료 검색 또는 변경');
 const casePanel=pane.querySelector('.case-panel');manual=details('표시 이름 직접 입력·수정','builder-name-editor');manual.id='builderManualNames';
 const grid=casePanel.querySelector('.case-grid'),names=[...grid.children].slice(0,2);const nameGrid=el('div',null,'case-grid');nameGrid.append(...names);manual.append(nameGrid,el('p','이름 수정은 이번 자료에만 반영됩니다. 환자 기본정보는 환자 관리에서 변경하세요.','builder-help'));grid.before(manual);
 const nameToggle=$('includePatientNames').closest('.span-2');const more=details('표시·날짜 설정','builder-options');more.append(nameToggle,$('caseDatePreview'));grid.after(more);
 casePanel.querySelector('label[for="dischargeDate"]').textContent='관리 시작일 · 퇴원 안내는 퇴원일';
 $('caseDatePreview').setAttribute('aria-label','관리 시작일 기준 안내 날짜');
 const bar=el('div',null,'builder-flow-bar');bar.id='builderFlowBar';root.prepend(bar);
 const tabs=el('div',null,'builder-panel-tabs');tabs.setAttribute('aria-label','작성과 미리보기');for(const [mode,label] of [['write','작성'],['preview','미리보기']]){const b=button(label,()=>panelMode(mode));b.dataset.builderPanel=mode;tabs.append(b);}bar.append(tabs);
 const draft=$('clinicDraftTools');if(draft){const d=details('','builder-draft-settings');d.firstElementChild.id='builderDraftSummary';const list=draft.querySelector('button');if(list)bar.append(list);d.append(draft,el('p','이 브라우저 탭에서 2시간 보관합니다. HOME 게시 상태와는 별개입니다.','builder-help'));bar.append(d);}
 const info=details('보관·게시 안내','builder-storage-help');info.append(el('p','작성 중 초안은 임시보관 설정을 따릅니다. 파일 다운로드는 PC에 저장하며 HOME에 공개하지 않습니다. HOME 게시 시 자료와 PDF가 서버에 저장되고, 복약 일정은 별도로 등록합니다.','builder-help'));bar.append(info);
 const output=root.querySelector('[data-wizard-pane="5"]'),deliveryTabs=el('div',null,'builder-delivery-tabs');deliveryTabs.setAttribute('aria-label','전달 방법');for(const [mode,label] of [['home','HOME 게시'],['file','파일 저장·인쇄']]){const b=button(label,()=>selectDelivery(mode));b.dataset.builderDelivery=mode;deliveryTabs.append(b);}output.querySelector('.wizard-pane-title').after(deliveryTabs);
 const extras=details('추가 자료','builder-extra-outputs');extras.id='builderExtraOutputs';const extraGrid=el('div',null,'builder-extra-grid');extras.append(extraGrid);const chooser=$('outputChooser');for(const n of [...chooser.children])if(!['pdf','summary','meds','medcheck'].includes(n.dataset.output))extraGrid.append(n);chooser.append(extras);
 const note=el('p',null,'builder-help');note.id='builderDeliveryNote';$('selectedOutputSummary').after(note);
 const previewBar=makePreviewPager();
 const previewBarBottom=makePreviewPager('Bottom');
 const zoomBar=el('div',null,'builder-preview-zoom');zoomBar.id='builderPreviewZoom';
 zoomBar.setAttribute('role','group');zoomBar.setAttribute('aria-label','미리보기 크기');
 const fit=button('페이지 맞춤',()=>{
  const viewport=$('builderPreviewViewport');
  if(viewport.classList.contains('builder-preview-enlarged'))previewFitPosition=readPreviewPosition(viewport,previewPages()[previewPage]);
  previewEnlarged=false;fitPreview();
 });
 const enlarge=button('확대',()=>{
  const restore=!previewEnlarged;
  previewEnlarged=true;fitPreview();
  if(restore){
   restorePreviewPosition($('builderPreviewViewport'),previewPages()[previewPage],previewFitPosition);
   previewFitPosition=null;
  }
  zoomBar.scrollIntoView({block:'start',behavior:'instant'});
 });
 const panHint=el('small','표를 상하좌우로 움직여 확인할 수 있습니다.');
 fit.id='builderPreviewFit';enlarge.id='builderPreviewEnlarge';panHint.id='builderPreviewPanHint';panHint.hidden=true;
 zoomBar.append(fit,enlarge,panHint);
 root.querySelector('.preview-toolbar').after(previewBar,zoomBar);

 const viewport=el('div',null,'builder-preview-viewport');viewport.id='builderPreviewViewport';
 viewport.setAttribute('role','region');viewport.setAttribute('aria-label','문서 미리보기');
 $('pdfDocument').before(viewport);viewport.append($('pdfDocument'));
 viewport.after(previewBarBottom);
 viewport.addEventListener('scroll',()=>{
  if(viewport.scrollLeft===dateScrollLeft&&!dateAlignmentTimer)return;
  dateScrollLeft=viewport.scrollLeft;
  queueDateAlignment(viewport);
 },{passive:true});
 viewport.addEventListener('touchstart',event=>{
  if(!dateAlignmentEnabled(viewport))return;
  clearTimeout(dateAlignmentTimer);dateAlignmentTimer=0;
  touchStartLeft=viewport.scrollLeft;
  touchedWeek=event.target.closest?.('.med-check-week')||null;
 },{passive:true});
 const releasePreviewTouch=event=>{
  if(event.touches.length)return;
  const moved=touchStartLeft!==null&&viewport.scrollLeft!==touchStartLeft;
  touchStartLeft=null;
  if(moved)queueDateAlignment(viewport);
  else touchedWeek=null;
 };
 viewport.addEventListener('touchend',releasePreviewTouch,{passive:true});
 viewport.addEventListener('touchcancel',releasePreviewTouch,{passive:true});

 const picker=el('dialog',null,'builder-preview-picker');picker.id='builderPreviewPagePicker';
 picker.setAttribute('aria-labelledby','builderPreviewPickerTitle');
 const pickerHeader=el('header',null,'builder-preview-picker-header'),pickerTitle=el('h2','쪽 이동');
 pickerTitle.id='builderPreviewPickerTitle';
 pickerHeader.append(pickerTitle,button('닫기',()=>picker.close()));
 const choices=el('div',null,'builder-preview-picker-choices');choices.id='builderPreviewPageChoices';
 picker.append(pickerHeader,choices);root.append(picker);
 root.addEventListener('input',requestSync);root.addEventListener('change',requestSync);
 global.addEventListener('r61-auth-ready',requestSync);
 root.addEventListener('click',event=>{
  const fix=event.target.closest('[data-builder-fix]');if(!fix)return;
  if(fix.dataset.builderFix==='settings'){go('settings');return;}
  beginBuilderEdit(({1:'patient',3:'medication'})[fix.dataset.builderFix]||'instructions');
  const field=$(fix.dataset.builderField);
  if(fix.dataset.builderField==='templateSearch')search.open=true;
  if(field){field.scrollIntoView({block:'center'});(field.matches('input,select,textarea')?field:field.querySelector('input'))?.focus({preventScroll:true});}
 });
 // Publication/printing always sees the current input, even before a queued preview.
 root.addEventListener('click',event=>{if(event.target.closest('#generateOutputBtn,#secondaryOutputBtn,#sendBuilderMaterialsBtn,[data-preview-output]'))flushPreview();},true);
 hook('renderBuilderContext',requestSync);hook('renderTemplateSearch',requestSync);hook('updateSelectedOutputUi',requestSync);hook('setWizardStep',stepPreview);
 const previousSwitch=global.switchCaseTemplate;global.switchCaseTemplate=function(...args){const changed=previousSwitch.apply(this,args);if(changed&&clinicEducationReady())search.open=false;requestSync();return changed;};
 hook('clinicConfirmEducation',()=>{search.open=false;requestSync();});
 hook('beginBuilderEdit',target=>{if(target==='education')showSearch();if(target==='patient'){manual.open=true;$('patientName').focus({preventScroll:true});}});
 global.addEventListener('carestep:output-rendered',()=>{
  const key=previewIdentity();
  if(key!==previewKey){previewPage=0;previewEnlarged=false;previewFitPosition=null;if(picker.open)picker.close();}
  previewKey=key;paintPreview();syncDateAlignment(viewport);requestSync();
 });
 new MutationObserver(requestSync).observe(root,{attributes:true,attributeFilter:['class']});
 if(global.ResizeObserver)new ResizeObserver(()=>{fitPreview();if(previewVisible()&&previewPending)queuePreview();}).observe(root.querySelector('.preview-wrap'));
 selectDelivery('home');panelMode('write');sync();paintPreview();
}
global.CarestepBuilderFlow={confirmTemplateChange,mount,selectDelivery,panelMode,queuePreview,flushPreview,refreshMedications};
if(!document.currentScript?.dataset.clinicLazy){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();}
})(window);
