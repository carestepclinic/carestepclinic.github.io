/* CARESTEP HOME clinic QR and patient family access */
(()=>{'use strict';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let revision=0,busy=false,displayScope='',clinicWideAccess=false;
 const scope=()=>typeof saasToken!=='undefined'&&typeof saasMe!=='undefined'?JSON.stringify([saasToken,saasMe?.clinic?.id,saasMe?.user?.id]):'';
 const selection=()=>window.crmCurrentPatient?.()||window.crmWorkspaceSelection?.()||null;
 const api=(path,opt={})=>window.crmApiRequest(path,opt);
 const status=(message,error=false)=>{const el=$('clinicHomeAccessStatus');el.textContent=message;el.className=error?'home-access-clinic-error':'home-access-clinic-status';};
 function ensure(){if($('clinicHomeAccessDialog'))return;const d=document.createElement('dialog');d.id='clinicHomeAccessDialog';d.className='home-access-clinic-dialog';d.innerHTML='<header><div><p class="eyebrow">CARESTEP HOME</p><h3>QR 가입 · 가족 연결</h3><p>공용 QR을 안내하고, 처음 연결하는 보호자만 확인하세요.</p></div><button id="clinicHomeAccessClose" class="btn btn-secondary" type="button">닫기</button></header><div id="clinicHomeAccessBody"></div><div id="clinicHomeAccessStatus" role="status" aria-live="polite"></div>';document.body.append(d);const close=()=>{if(busy)return;revision++;d.close();$('clinicHomeAccessBody').replaceChildren();};$('clinicHomeAccessClose').onclick=close;d.addEventListener('cancel',e=>{e.preventDefault();close();});}
 async function action(button,fn,refresh=true){if(busy)return;if(scope()!==displayScope){status('로그인 정보가 변경되었습니다. 화면을 다시 열어주세요.',true);return;}const owner=displayScope;busy=true;button.disabled=true;status('처리 중입니다…');try{await fn();if(scope()!==owner)return;status('처리했습니다.');if(refresh)await open({clinicWide:clinicWideAccess});if(directoryVisible()){void loadDirectory(directoryPage);void refreshDirectoryPending();}else void refreshSummary();}catch(e){if(scope()===owner)status(e.message||'처리 결과를 확인하지 못했습니다. 새로고침 후 확인해주세요.',true);}finally{busy=false;button.disabled=false;}}
 async function open({clinicWide=false}={}){clinicWideAccess=clinicWide;ensure();const d=$('clinicHomeAccessDialog');if(!d.open)d.showModal();const rev=++revision,auth=scope(),chosen=clinicWide?null:selection(),pid=chosen?.patientId||chosen?.patient?.id||'';const valid=()=>revision===rev&&scope()===auth&&d.open;displayScope=auth;status('연결 요청을 확인하고 있습니다.');
  try{const data=await api('/saas/home-access'+(pid?'?patientId='+encodeURIComponent(pid):''));if(!valid())return;const url=data.qr?new URL('home.html',location.href):null;if(url){url.search='';url.hash='';url.searchParams.set('clinic',data.qr.publicCode);}const rows=data.requests||[];
   $('clinicHomeAccessBody').innerHTML=`<section class="home-access-clinic-section"><div class="home-access-clinic-heading"><div><h4>병원 공용 QR</h4><p>같은 QR을 접수대와 안내문에 계속 사용할 수 있습니다.</p></div><span class="home-access-clinic-pill">${data.qr?.enabled?'가입 접수 중':'가입 접수 꺼짐'}</span></div>${data.qr?.enabled?'<div class="home-access-clinic-qr"><div id="clinicHomeQrImage"></div><div><b>CARESTEP HOME 가입</b><p>QR 스캔 → 휴대전화 확인 → 병원 연결 승인</p><label>가입 주소<input class="input" id="clinicHomeQrUrl" readonly></label><div class="home-access-clinic-actions"><button id="clinicHomeQrCopy" class="btn btn-secondary" type="button">주소 복사</button><button id="clinicHomeQrDownload" class="btn btn-secondary" type="button">QR 이미지 저장</button><button id="clinicHomeQrStop" class="btn btn-ghost" type="button">가입 접수 끄기</button></div></div></div>':'<p>보호자가 요청한 인증문자는 병원에 연결된 SOLAPI 계정에서 발송되며 문자 비용이 발생합니다.</p><label class="home-access-clinic-consent"><input id="clinicHomeSmsConfirm" type="checkbox"> 인증문자 발송 및 비용을 확인했습니다.</label><button id="clinicHomeQrEnable" class="btn btn-primary" type="button">공용 QR 가입 켜기</button>'}</section><section class="home-access-clinic-section"><div class="home-access-clinic-heading"><div><h4>연결 요청 <span>${rows.length}건</span></h4><p>연락처 일치 후보를 보여드립니다. 신청자와 환자를 확인한 뒤 승인해주세요.</p></div><button id="clinicHomeAccessRefresh" class="btn btn-secondary" type="button">새로고침</button></div><div id="clinicHomeRequestList">${rows.length?rows.map((r,i)=>`<article class="home-access-clinic-request"><div><b>${esc(r.name)} · ${esc(r.patientName)}</b><p>${esc(r.phone)} · ${esc(new Date(r.createdAt).toLocaleString('ko-KR'))}</p></div><label>연결할 환자<select class="input" data-request-patient="${i}"><option value="">환자를 확인하고 선택하세요</option>${r.candidates.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} · 보호자 ${esc(p.guardianName)}</option>`).join('')}${pid&&!r.candidates.some(p=>p.id===pid)?`<option value="${esc(pid)}">현재 선택 환자: ${esc(chosen.patient?.name||'선택한 환자')} (연락처 별도 확인)</option>`:''}</select></label>${!r.candidates.length?'<p class="home-access-clinic-note">연락처가 일치하는 환자가 없습니다. 환자 상세에서 해당 환자를 선택한 뒤 이 화면을 다시 열어주세요.</p>':''}<div class="home-access-clinic-actions"><button class="btn btn-primary" data-request-approve="${i}">확인하고 연결 승인</button><button class="btn btn-secondary" data-request-reject="${i}">연결 요청 반려</button></div></article>`).join(''):'<p class="home-access-clinic-empty">확인할 연결 요청이 없습니다.</p>'}</div></section><section class="home-access-clinic-section"><h4>${pid?esc(chosen.patient?.name||'선택 환자')+' · 연결된 보호자':'환자별 가족 연결'}</h4>${pid?(data.members||[]).map(m=>`<div class="home-access-clinic-member"><div><b>${esc(m.name)}</b><p>${m.role==='primary'?'대표 보호자':'가족 보호자'} · ${esc(m.phoneHint)}</p></div>${m.legacy?'<span class="home-access-clinic-pill">기존 병원 초대</span>':`<button class="btn btn-secondary" data-member-revoke="${esc(m.id)}">연결 해제</button>`}</div>`).join('')||'<p>연결된 보호자가 없습니다.</p>':'<p>환자를 선택한 뒤 이 화면을 열면 대표 보호자와 가족 연결을 확인할 수 있습니다.</p>'}<p class="home-access-clinic-note">대표 보호자는 HOME에서 가족을 초대할 수 있습니다. 대표 연결을 해제하면 해당 대표가 초대한 가족의 접근도 차단됩니다.</p></section>`;
   status('');$('clinicHomeAccessRefresh').onclick=()=>open({clinicWide});
   $('clinicHomeQrEnable')?.addEventListener('click',e=>action(e.currentTarget,async()=>{if(!$('clinicHomeSmsConfirm').checked)throw Error('인증문자 비용 안내를 확인해주세요.');await api('/saas/home-access/qr',{method:'POST',body:JSON.stringify({enabled:true,confirmSmsCost:true})});}));
   $('clinicHomeQrStop')?.addEventListener('click',e=>{if(confirm('공용 QR을 통한 신규 가입 접수를 끌까요? 기존 연결은 유지됩니다.'))action(e.currentTarget,()=>api('/saas/home-access/qr',{method:'POST',body:JSON.stringify({enabled:false})}));});
   if(data.qr?.enabled){$('clinicHomeQrUrl').value=url.href;{const target=$('clinicHomeQrImage'),owner=scope(),version=revision;target.textContent='QR 준비 중…';const draw=async()=>{try{await window.CarestepOutputLibraries?.ensure('qr');if(!target.isConnected||owner!==scope()||version!==revision)return;target.replaceChildren();new QRCode(target,{text:url.href,width:180,height:180,correctLevel:QRCode.CorrectLevel.M});}catch{if(!target.isConnected||owner!==scope()||version!==revision)return;target.textContent='QR 불러오기 실패 · 주소 복사는 가능합니다. ';const retry=document.createElement('button');retry.type='button';retry.textContent='다시 시도';retry.onclick=draw;target.append(retry);}};void draw();}$('clinicHomeQrCopy').onclick=async()=>{try{await navigator.clipboard.writeText(url.href);status('가입 주소를 복사했습니다.');}catch{$('clinicHomeQrUrl').select();status('선택된 주소를 복사해주세요.');}};$('clinicHomeQrDownload').onclick=()=>{const canvas=$('clinicHomeQrImage').querySelector('canvas');if(!canvas){status('QR 이미지를 준비하지 못했습니다. 새로고침 후 확인해주세요.',true);return;}const out=document.createElement('canvas');out.width=out.height=260;const ctx=out.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,260,260);ctx.imageSmoothingEnabled=false;ctx.drawImage(canvas,40,40,180,180);const a=document.createElement('a');a.href=out.toDataURL('image/png');a.download='CARESTEP-HOME-병원공용QR.png';a.click();};}
   for(const b of $('clinicHomeAccessBody').querySelectorAll('[data-request-approve],[data-request-reject]'))b.onclick=()=>{const approve=b.dataset.requestApprove!==undefined,i=Number(b.dataset.requestApprove??b.dataset.requestReject),r=rows[i],select=$('clinicHomeRequestList').querySelector(`[data-request-patient="${i}"]`),patientId=select.value;if(approve&&!patientId){status('연결할 환자를 먼저 선택해주세요.',true);select.focus();return;}if(!confirm(approve?`${r.name} 보호자를 “${select.selectedOptions[0].textContent}”에 연결할까요? 신청자와 환자를 확인해주세요.`:`${r.name} 보호자의 요청을 반려할까요?`))return;action(b,()=>api('/saas/home-access/requests/'+encodeURIComponent(r.id),{method:'POST',body:JSON.stringify({action:approve?'approve':'reject',patientId,confirmed:approve})}));};
   for(const b of $('clinicHomeAccessBody').querySelectorAll('[data-member-revoke]'))b.onclick=()=>{if(confirm('이 환자의 HOME 연결을 해제할까요? 기존 자료와 작성 기록은 보존됩니다.'))action(b,()=>api('/saas/home-access/members/'+encodeURIComponent(b.dataset.memberRevoke),{method:'DELETE'}));};
  }catch(e){if(valid()){status(e.message||'연결 정보를 불러오지 못했습니다.',true);$('clinicHomeAccessBody').replaceChildren();}}
 }
 async function refreshSummary(){const auth=scope(),b=$('clinicHomeAccessDashboard');if(!b)return;b.textContent='HOME 가입 · 가족 연결 관리';if(!auth||typeof saasToken==='undefined'||!saasToken)return;b.textContent+=' · 승인 상태 확인 중';try{const r=await api('/saas/home-access/summary');if(scope()!==auth)return;b.textContent='HOME 가입 · 가족 연결 관리'+(r.pending?' · 연결 승인 대기 '+r.pending+'건':' · 승인 대기 없음');return r;}catch{if(scope()===auth)b.textContent='HOME 가입 · 가족 연결 관리 · 상태 조회 필요';return null;}}
 function mount(){const actions=document.querySelector('.patient-crm-actions');if(actions&&!$('clinicHomeAccessOpen')){const b=document.createElement('button');b.id='clinicHomeAccessOpen';b.type='button';b.className='btn btn-secondary';b.textContent='HOME QR · 연결 승인';b.onclick=open;actions.prepend(b);}const target=document.querySelector('#dashboard');if(target&&!$('clinicHomeAccessDashboard')){const b=document.createElement('button');b.id='clinicHomeAccessDashboard';b.className='btn btn-secondary';b.type='button';b.textContent='HOME 가입 · 가족 연결 관리';b.onclick=open;target.append(b);}void refreshSummary();}
 window.addEventListener('r61-auth-ready',()=>{void refreshSummary();if($('clinicHomeAccessDialog')?.open&&displayScope!==scope()){revision++;$('clinicHomeAccessDialog').close();$('clinicHomeAccessBody').replaceChildren();}});


 // Directory filters are retained in memory within the same clinic and login.
 let directoryOwner='',directoryRead=null,directoryPage=1,directoryKey='',directoryFailedPage=null;
 let directoryView='guardian',directoryAppliedQuery='',directoryPending=0,directoryDenied=false,directoryReturn=null;

 function directoryScope(){
  if(typeof saasMode==='undefined'||saasMode!=='auth'||!saasToken||!saasMe?.clinic?.id||!saasMe?.user?.id)return '';
  return saasPermission('patients.read',true)&&saasHasFeature('carestepHome')?scope():'';
 }
 function directoryPart(selector){return $('clinicHomeDirectoryPanel').querySelector(selector);}
 function directorySearchText(form){return form.querySelector('[name=q]').value.trim().replace(/\s+/g,' ');}
 function directoryQuery(form,page=1,q=directoryAppliedQuery,view=directoryView){
  const role=form.querySelector('[name=role]').value;
  if(q.length>80)throw Error('검색어는 80자 이내로 입력해주세요.');
  if(!['all','primary','family'].includes(role)||!['patient-grouped','guardian'].includes(view))throw Error('목록 조건을 확인해주세요.');
  return {q,role,view,page,pageSize:20};
 }
 function directoryRows(data,view){
  const pg=data?.pagination,stats=data?.summary,byPatient=view==='patient-grouped';
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  if(data?.ok!==true||!Array.isArray(data.members)||!pg||!stats||
     ![pg.page,pg.totalPages,pg.total,stats.guardians,stats.patients,stats.connections].every(count)||
     pg.page<1||pg.page>pg.totalPages||byPatient&&(!count(pg.connections)||pg.connections<pg.total))throw Error('HOME 연결 목록 응답을 확인하지 못했습니다.');
  for(const group of data.members){
   const rows=byPatient?group?.guardians:group?.patients;
   if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r?.patientId||!r.guardianId||!['primary','family'].includes(r.role)))throw Error('환자 연결 정보를 확인하지 못했습니다.');
   if(byPatient&&(!group.id||rows.some(r=>r.patientId!==group.id||r.guardianId!==rows[0].guardianId)))throw Error('환자 연결 정보를 확인하지 못했습니다.');
  }
  return data.members;
 }
 function directoryVisible(){
  return !$('clinicHomeDirectoryPanel').hidden&&$('patients').classList.contains('active-view')&&!!directoryOwner&&directoryOwner===directoryScope();
 }
 function directoryStatus(message,error=false){
  const status=directoryPart('[data-directory-status]');
  status.textContent=message;
  status.classList.toggle('home-access-clinic-error',error);
 }
 function directoryCounts(values={}){
  for(const [key,value] of Object.entries(values)){
   const unit=({guardians:'명',patients:'마리',pending:'건'})[key];
   directoryPart('[data-home-count='+key+']').textContent=Number.isSafeInteger(value)&&value>=0?value.toLocaleString('ko-KR')+unit:'—';
  }
 }
 function directoryRenderFilters(){
  const form=directoryPart('form'),inputText=directorySearchText(form);
  directoryPart('[data-directory-draft]').hidden=inputText===directoryAppliedQuery;
  directoryPart('[data-directory-reset]').disabled=!inputText&&!directoryAppliedQuery&&form.querySelector('[name=role]').value==='all';
  for(const button of $('clinicHomeDirectoryPanel').querySelectorAll('[data-directory-view]'))
   button.setAttribute('aria-pressed',String(button.dataset.directoryView===directoryView));
 }
 function cancelDirectoryRead(){
  directoryRead?.abort();
  directoryRead=null;
  directoryPart('[data-directory-results]').removeAttribute('aria-busy');
  directoryPart('[data-directory-refresh]').disabled=false;
 }
 function clearDirectoryResults(){
  directoryKey='';
  directoryPart('[data-directory-result-count]').textContent='';
  for(const selector of ['[data-directory-results]','[data-directory-pages]']){
   const node=directoryPart(selector);
   node.replaceChildren();
  }
 }
 function clearDirectoryPending(){
  directoryPending++;
  const retry=directoryPart('[data-directory-pending-retry]');
  retry.hidden=true;retry.removeAttribute('aria-disabled');
  directoryPart('[data-home-count=pending]').classList.remove('clinic-home-unavailable');
  directoryCounts({pending:null});
 }
 function resetDirectory(){
  cancelDirectoryRead();
  clearDirectoryResults();
  clearDirectoryPending();
  directoryDenied=false;directoryPage=1;directoryReturn=null;directoryFailedPage=null;
  directoryView='guardian';directoryAppliedQuery='';
  directoryPart('form').reset();
  directoryRenderFilters();
  directoryPart('[data-directory-retry]').hidden=true;
  directoryCounts({guardians:null,patients:null});
  directoryStatus('');
 }
 function syncDirectoryScope(){
  const owner=directoryScope();
  if(directoryOwner!==owner){directoryOwner=owner;resetDirectory();}
  $('clinicPatientViews').hidden=!owner;
  directoryPart('[data-directory-approval]').hidden=!owner||!saasPermission('patients.edit',true);
  const shortcut=$('clinicHomeDirectoryOpen1');
  if(shortcut)shortcut.hidden=!owner;
  if(!owner){$('clinicHomeDirectoryPanel').hidden=true;$('patientCrmPanel').hidden=false;}
  return !!owner;
 }
 function leaveDirectory(){
  cancelDirectoryRead();clearDirectoryResults();clearDirectoryPending();
  directoryFailedPage=null;
  directoryPart('[data-directory-retry]').hidden=true;
  directoryCounts({guardians:null,patients:null});
  $('clinicHomeDirectoryPanel').hidden=true;
  $('patientCrmPanel').hidden=false;
  $('clinicPatientListView').setAttribute('aria-pressed','true');
  $('clinicHomeDirectoryOpen0').setAttribute('aria-pressed','false');
 }
 async function refreshDirectoryPending(){
  if(!directoryVisible()||directoryDenied)return;
  const result=directoryPart('[data-home-count=pending]'),retry=directoryPart('[data-directory-pending-retry]');
  if(retry.getAttribute('aria-disabled')==='true')return;
  const ticket=++directoryPending;
  retry.setAttribute('aria-disabled','true');
  const data=await refreshSummary();
  if(ticket!==directoryPending||!directoryVisible()||directoryDenied)return;
  const success=data?.ok===true&&Number.isSafeInteger(data.pending)&&data.pending>=0;
  retry.removeAttribute('aria-disabled');
  if(success&&document.activeElement===retry)result.focus({preventScroll:true});
  retry.hidden=success;
  result.classList.toggle('clinic-home-unavailable',!success);
  if(success)directoryCounts({pending:data.pending});else result.textContent='조회 실패';
 }
 function showDirectory(section){
  const available=syncDirectoryScope();
  if(section!=='home'||!available){leaveDirectory();return false;}
  if(directoryVisible())return true;
  $('patientCrmPanel').hidden=true;
  $('clinicHomeDirectoryPanel').hidden=false;
  $('clinicPatientListView').setAttribute('aria-pressed','false');
  $('clinicHomeDirectoryOpen0').setAttribute('aria-pressed','true');
  void loadDirectory(directoryPage,{restore:directoryReturn});
  void refreshDirectoryPending();
  return true;
 }
 function directoryPhone(value){return /^\*{3}\d{4}$/.test(value||'')?value:'번호 미등록';}
 const directoryDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
 function directoryPatientButton(row,targets){
  const index=targets.push(row)-1;
  return '<button class="btn btn-secondary" type="button" aria-label="'+esc(row.patientName||'환자')+' 기록 열기" data-directory-patient="'+index+'">환자 기록 열기</button>';
 }
 function directoryConnection(row,title,detail,button=''){
  const at=Date.parse(row.linkedAt),role=row.role==='primary'?'대표 보호자':'가족 보호자';
  return '<li><div class="clinic-home-patient-info"><strong>'+esc(title)+'</strong><span class="home-access-clinic-pill">'+role+'</span>'+
   '<small>'+esc(detail)+(Number.isFinite(at)?' · 연결일 '+esc(directoryDate.format(at)):'')+'</small></div>'+button+'</li>';
 }
 function directoryCards(rows,filters,targets){
  if(filters.view==='patient-grouped')return rows.map(({patientName,guardians})=>{
   const recordedGuardian='병원 등록 보호자 '+(guardians[0].guardianName||'이름 미등록');
   const count=filters.q||filters.role!=='all'?'조건에 맞는 보호자 '+guardians.length+'명':'보호자 연결 '+guardians.length+'건';
   const links=guardians.map(row=>directoryConnection(row,row.name||'이름 미등록',directoryPhone(row.phoneHint))).join('');
   return '<article class="home-directory-card"><div><div class="clinic-home-card-head"><div><h4>'+esc(patientName||'환자명 미등록')+
    '</h4><p>'+esc(recordedGuardian)+' · '+count+'</p></div>'+directoryPatientButton(guardians[0],targets)+
    '</div><ul class="home-directory-patients">'+links+'</ul></div></article>';
  }).join('');
  return rows.map(({name,phoneHint,patients})=>{
   const label=filters.q||filters.role!=='all'?'검색에 포함된 환자 ':'연결 환자 ';
   const links=patients.map(row=>directoryConnection(row,row.patientName||'환자명 미등록',
    '병원 등록 보호자 '+(row.guardianName||'이름 미등록'),directoryPatientButton(row,targets))).join('');
   return '<article class="home-directory-card"><div><h4>'+esc(name||'이름 미등록')+'</h4><p>'+esc(directoryPhone(phoneHint))+' · '+label+patients.length+
    '마리</p><ul class="home-directory-patients">'+links+'</ul></div></article>';
  }).join('');
 }
 function directoryRetryPage(page){
  directoryFailedPage=page;
  const button=directoryPart('[data-directory-retry]');
  button.hidden=page===null;
  if(page!==null)button.textContent=page+'쪽 다시 불러오기';
 }
 async function loadDirectory(page=1,{restore=null,trigger=null}={}){
  if(!directoryVisible())return;
  let filters;
  try{filters=directoryQuery(directoryPart('form'),page);}catch(error){directoryStatus(error.message,true);return;}
  cancelDirectoryRead();
  directoryDenied=false;
  const owner=directoryOwner,controller=new AbortController();
  directoryRead=controller;
  const current=()=>directoryRead===controller&&directoryVisible()&&directoryOwner===owner;
  const out=directoryPart('[data-directory-results]'),pages=directoryPart('[data-directory-pages]');
  const refresh=directoryPart('[data-directory-refresh]'),retry=directoryPart('[data-directory-retry]');
  const refreshing=trigger===refresh;
  let focusMoved=false,returnToRefresh=false;
  const noteFocusMove=event=>{
   if(event.type==='blur'||(event.target!==refresh&&event.target!==document.body))focusMoved=true;
  };
  const keepFocus=()=>trigger&&!focusMoved&&(document.activeElement===trigger||document.activeElement===document.body);
  if(refreshing){
   document.addEventListener('focusin',noteFocusMove,{signal:controller.signal});
   window.addEventListener('blur',noteFocusMove,{signal:controller.signal});
  }
  const key=JSON.stringify([filters.q,filters.role,filters.view]),retain=directoryKey===key&&out.childElementCount>0;
  const failedPageToKeep=refreshing&&retain&&directoryFailedPage!==page?directoryFailedPage:null;
  if(!retain)clearDirectoryResults();
  if(trigger!==retry&&failedPageToKeep===null)retry.hidden=true;
  for(const button of out.querySelectorAll('[data-directory-patient]'))button.disabled=true;
  for(const button of pages.querySelectorAll('button'))button.disabled=true;
  refresh.disabled=true;retry.disabled=true;out.setAttribute('aria-busy','true');
  directoryStatus(retain?'이전 목록을 표시하며 최신 연결을 확인하고 있습니다.':'HOME 연결 목록을 불러오는 중입니다.');
  try{
   const data=await api('/saas/home-access/directory?'+new URLSearchParams(filters),{signal:controller.signal});
   if(!current())return;
   const rows=directoryRows(data,filters.view),pg=data.pagination,targets=[];
   const moveFocus=keepFocus();
   const failedPageGone=failedPageToKeep!==null&&(pg.total===0||failedPageToKeep>pg.totalPages);
   directoryPage=pg.page;directoryKey=key;
   directoryRetryPage(failedPageGone?null:failedPageToKeep);
   directoryCounts({guardians:data.summary.guardians,patients:data.summary.patients});
   const result=directoryPart('[data-directory-result-count]');
   const total=pg.total.toLocaleString('ko-KR');
   result.textContent='검색 결과 '+(filters.view==='guardian'?total+'명':total+'마리 · 연결 '+pg.connections.toLocaleString('ko-KR')+'건')+(filters.q?' · “'+filters.q+'”':'');
   const pageMoved=pg.page<page;
   let pageNotice='';
   if(pg.total>0){
    if(failedPageGone)pageNotice=failedPageToKeep+'쪽에 표시할 항목이 없어 현재 '+pg.page+'쪽을 표시합니다.';
    else if(pageMoved)pageNotice=page+'쪽에 표시할 항목이 없어 '+pg.page+'쪽을 열었습니다.';
   }
   directoryStatus(pageNotice);
   out.innerHTML=rows.length?directoryCards(rows,filters,targets):
    '<p class="home-access-clinic-empty" data-directory-empty tabindex="-1">'+(filters.q||filters.role!=='all'?'검색 조건에 맞는 연결이 없습니다.':'현재 HOME에 연결된 보호자와 환자가 없습니다.')+'</p>';
   pages.replaceChildren();
   if(pg.totalPages>1){
    pages.innerHTML='<button class="btn btn-secondary" type="button" data-directory-prev>이전</button>'+
     '<span>'+pg.page+' / '+pg.totalPages+'쪽</span><button class="btn btn-secondary" type="button" data-directory-next>다음</button>';
    const prev=pages.querySelector('[data-directory-prev]'),next=pages.querySelector('[data-directory-next]');
    prev.disabled=pg.page<=1;next.disabled=pg.page>=pg.totalPages;
    prev.onclick=()=>loadDirectory(pg.page-1,{trigger:prev});next.onclick=()=>loadDirectory(pg.page+1,{trigger:next});
   }
   const buttons=[...out.querySelectorAll('[data-directory-patient]')];
   const focusButton=restore&&buttons.find(b=>{
    const row=targets[Number(b.dataset.directoryPatient)];
    return row.patientId===restore.patientId&&(filters.view==='patient-grouped'||row.id===restore.id);
   });
   for(const button of buttons)button.onclick=async()=>{
    if(!current()||buttons.some(b=>b.disabled))return;
    const row=targets[Number(button.dataset.directoryPatient)];
    buttons.forEach(b=>b.disabled=true);
    directoryStatus('환자 연결을 확인하고 있습니다.');
    try{
     const opened=await window.crmOpenPatientRecord(row.guardianId,row.patientId,{fromDirectory:current});
     if(opened&&directoryOwner===owner&&directoryScope()===owner){
      directoryReturn={id:row.id,patientId:row.patientId};
      const detail=$('patientCrmDetail');
      detail.scrollIntoView({block:'nearest'});
      detail.focus({preventScroll:true});
     }else if(current())directoryStatus('환자 기록을 열지 못했습니다. 연결 목록을 새로고침해 주세요.',true);
    }catch{if(current())directoryStatus('환자 기록을 열지 못했습니다. 다시 시도해 주세요.',true);}
    finally{if(current())buttons.forEach(b=>b.disabled=false);}
   };
   if(focusButton){
    focusButton.scrollIntoView({block:'nearest'});
    focusButton.focus({preventScroll:true});
   }else if(moveFocus){
    const empty=out.querySelector('[data-directory-empty]');
    if(empty)empty.focus();
    else if(refreshing)returnToRefresh=true;
    else (pageMoved?directoryPart('[data-directory-status]'):result).focus();
   }
   directoryReturn=null;
  }catch(error){
   if(!current())return;
   if([401,403].includes(Number(error.status||error.statusCode))){
    directoryDenied=true;directoryFailedPage=null;
    clearDirectoryPending();clearDirectoryResults();directoryCounts({guardians:null,patients:null});
    const moveToStatus=keepFocus();
    retry.hidden=true;
    directoryStatus('HOME 연결 목록을 조회할 수 없습니다. 로그인 상태와 조회 권한을 확인해 주세요.',true);
    if(moveToStatus){
     if(refreshing)returnToRefresh=true;
     else directoryPart('[data-directory-status]').focus();
    }
   }else{
    directoryRetryPage(failedPageToKeep??page);
    directoryStatus(page+'쪽을 불러오지 못했습니다.'+(retain?' '+directoryPage+'쪽의 이전 목록을 표시합니다.':''),true);
    retry.disabled=false;
    if(keepFocus()){
     if(refreshing)returnToRefresh=true;
     else retry.focus();
    }
   }
  }finally{
   if(refreshing){
    document.removeEventListener('focusin',noteFocusMove);
    window.removeEventListener('blur',noteFocusMove);
   }
   if(current()){
    out.removeAttribute('aria-busy');refresh.disabled=false;retry.disabled=false;
    if(returnToRefresh&&keepFocus())refresh.focus({preventScroll:true});
   }
  }
 }
 function mountDirectory(){
  $('clinicPatientListView').onclick=()=>{showDirectory('patients');window.crmOpen?.();window.ClinicNavigation?.sync('patients');carestepRecordHistory('patients');};
  $('clinicHomeDirectoryOpen0').onclick=()=>{if(showDirectory('home')){window.ClinicNavigation?.sync('patients');carestepRecordHistory('patients');}};
  const form=directoryPart('form');
  const applyFilters=()=>{
   directoryPage=1;directoryReturn=null;directoryFailedPage=null;
   directoryRenderFilters();
   void loadDirectory(1);
  };
  form.onsubmit=e=>{
   e.preventDefault();
   directoryAppliedQuery=directorySearchText(form);
   applyFilters();
  };
  form.querySelector('[name=role]').onchange=applyFilters;
  form.querySelector('[name=q]').oninput=directoryRenderFilters;
  for(const button of $('clinicHomeDirectoryPanel').querySelectorAll('[data-directory-view]'))button.onclick=()=>{
   if(directoryView===button.dataset.directoryView)return;
   directoryView=button.dataset.directoryView;
   applyFilters();
  };
  directoryPart('[data-directory-reset]').onclick=()=>{
   form.reset();directoryAppliedQuery='';
   applyFilters();form.querySelector('[name=q]').focus();
  };
  directoryPart('[data-directory-refresh]').onclick=e=>{
   const page=directoryKey?directoryPage:(directoryFailedPage??directoryPage);
   void loadDirectory(page,{trigger:e.currentTarget});
   void refreshDirectoryPending();
  };
  directoryPart('[data-directory-retry]').onclick=e=>{if(directoryFailedPage!==null)void loadDirectory(directoryFailedPage,{trigger:e.currentTarget});};
  directoryPart('[data-directory-pending-retry]').onclick=()=>void refreshDirectoryPending();
  directoryPart('[data-directory-approval]').onclick=()=>open({clinicWide:true});
  const dashboard=document.querySelector('#dashboard');
  if(dashboard&&!$('clinicHomeDirectoryOpen1')){
   const button=document.createElement('button');
   button.id='clinicHomeDirectoryOpen1';button.type='button';
   button.className='btn btn-secondary';button.textContent='HOME 가입 현황';
   button.onclick=()=>go('patients',{patientSection:'home'});
   dashboard.append(button);
  }
  syncDirectoryScope();
 }
 function clearHomeDirectory(){
  syncDirectoryScope();leaveDirectory();
  if(displayScope!==scope()){
   revision++;displayScope='';
   if($('clinicHomeAccessDialog')?.open)$('clinicHomeAccessDialog').close();
   $('clinicHomeAccessBody')?.replaceChildren();
  }
 }
 window.ClinicHomeDirectory={show:showDirectory,leave:leaveDirectory,clear:clearHomeDirectory,canRead:()=>!!directoryScope()};
 window.addEventListener('r61-auth-ready',()=>{
  const previous=directoryOwner;
  const available=syncDirectoryScope();
  if(previous!==directoryOwner&&available&&directoryVisible()){
   void loadDirectory(1);
   void refreshDirectoryPending();
  }
 });
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountDirectory);else mountDirectory();
 window.carestepOpenHomeAccess=open;if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
