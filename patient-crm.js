/* CARESTEP Clinic v10.7-A · Data Integrity Workspace */
(() => {
  'use strict';
  if(!window.CarestepStabilization?.asset('crm','bundle-r19')){const notice=document.createElement('div');notice.setAttribute('role','alert');notice.textContent='화면과 프로그램 버전이 다릅니다. 새로고침 후 다시 확인해주세요.';(document.body||document.documentElement).prepend(notice);return;}
  const $crm=id=>document.getElementById(id);
  const crmState={rows:[],patients:[],selectedGuardian:null,selectedPatientId:'',query:'',active:'active',sort:'recent',page:1,pageSize:30,pagination:{page:1,total:0,totalPages:1},loading:false,error:'',loaded:false,listLoadedAt:'',hint:'',workspace:null,workspaceLoading:false,workspaceFromHome:false,dialogScrollY:0,listReturn:null,lastWorkedId:'',dirty:false,metrics:{guardians:0,patients:0,activePatients:0,inactivePatients:0,homeLinked:0},demoGuardians:[]};
  let crmLoadRevision=0,crmPending=null,crmGuardianRevision=0,crmGuardianPending=null,crmGuardianAbort=null,crmWorkspaceRevision=0,crmScope=crmScopeKey(),crmRegistration=null;
  const crmEntryContinuations=new WeakMap();
  function crmScopeKey(){if(typeof saasMode!=='undefined'&&saasMode==='demo')return 'demo';if(typeof saasMode==='undefined'||saasMode!=='auth'||typeof saasMe==='undefined')return '';const clinic=crmCanonicalId(saasMe?.clinic?.id),user=crmCanonicalId(saasMe?.user?.id);return clinic&&user?JSON.stringify([clinic,user]):'';}
  function crmSyncScope(){
    const scope=crmScopeKey();
    if(scope!==crmScope){
      if(crmRegistration){
        const dialog=crmRegistration.dialog;crmFinishRegistration();crmState.dirty=false;crmDialog(dialog,false,true);
      }
      crmScope=scope;$crm('crmSavedRefreshNotice')?.remove();if(scope)setTimeout(()=>window.dispatchEvent(new Event('r61-auth-ready')),0);activeCrmPatient=null;crmLoadRevision++;crmGuardianRevision++;crmWorkspaceRevision++;
      crmSearchAbort?.abort();crmGuardianAbort?.abort();crmSearchAbort=null;crmGuardianAbort=null;
      crmPending=null;crmGuardianPending=null;crmSearchCache.clear();crmState.listReturn=null;crmState.lastWorkedId='';
      Object.assign(crmState,{rows:[],patients:[],selectedGuardian:null,selectedPatientId:'',workspace:null,workspaceLoading:false,workspaceFromHome:false,loading:false,loaded:false,listLoadedAt:'',error:'',hint:'',page:1,pagination:{page:1,total:0,totalPages:1}});
    }
    return scope;
  }
  function crmScopeCurrent(scope){
    if(scope&&scope===crmScopeKey())return true;
    crmSyncScope();crmRenderMetrics();crmRenderList();crmRenderDetail();if(!crmScope)crmRenderSignedOut();return false;
  }
  let crmSaving=false;
  let activeCrmPatient=null,crmSearchTimer=null,crmSearchAbort=null,crmBreedItems=[],crmBreedActive=-1;
  const crmSearchCache=new Map(),CRM_SEARCH_CACHE_MS=30000;
  const CRM_RECENT_BREEDS_KEY='carestep_crm_recent_breeds_v1';
  const CRM_RECENT_PATIENTS_KEY='carestep_crm_recent_patients_v2';

  function crmEscape(v=''){return String(v).replace(/[&<>'"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[m]));}
  function crmDateLabel(v=''){if(!v)return '미입력';const raw=String(v),day=new Date(Date.now()+32400000).toISOString().slice(0,10),d=new Date(raw.length===10?raw+'T00:00:00+09:00':raw);if(!Number.isFinite(d.getTime()))return raw;const key=new Date(d.getTime()+32400000).toISOString().slice(0,10);return key===day?'오늘':(key.slice(0,4)===day.slice(0,4)?'':Number(key.slice(0,4))+'년 ')+Number(key.slice(5,7))+'월 '+Number(key.slice(8,10))+'일';}
  function crmPhone(v=''){const n=String(v).replace(/\D/g,'');return n.length===11?n.replace(/(\d{3})(\d{4})(\d{4})/,'$1-$2-$3'):n.length===10?n.replace(/(\d{3})(\d{3})(\d{4})/,'$1-$2-$3'):v;}
  function crmSpeciesLabel(v){return ({dog:'강아지',cat:'고양이',other:'기타'})[v]||'기타';}
  function crmSexLabel(v){return ({male:'수컷',female:'암컷',unknown:'미확인'})[v]||'미확인';}
  function crmNeuterLabel(v){return ({yes:'중성화',no:'미중성화',unknown:'미확인'})[v]||'미확인';}

  function crmCanonicalId(v){return typeof v==='string'&&v.trim()?v.trim():typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?String(v):'';}
  function crmRecentKey(){const scope=crmScopeKey();return scope?'carestep_crm_recent_patients_v3:'+scope:'';}
  function crmRemoveRecent(patientId){crmSaveRecentPatients(crmRecentPatients().filter(x=>x.patientId!==crmCanonicalId(patientId)));crmRenderRecent();}
  function crmClearPatientSelection(){
    window.invalidatePatientOutputs?.();
    crmWorkspaceRevision++;crmGuardianRevision++;crmGuardianAbort?.abort();crmGuardianAbort=null;crmGuardianPending=null;activeCrmPatient=null;
    Object.assign(crmState,{selectedGuardian:null,selectedPatientId:'',workspace:null,workspaceLoading:false,workspaceFromHome:false,workspaceError:false,dirty:false});
    crmRenderList();crmRenderDetail();crmPaintBuilderSelection();
  }

  function crmRecentPatients(){const key=crmRecentKey();if(!key)return [];try{const d=JSON.parse(localStorage.getItem(key)||'null');if(!d||d.version!==3||d.scope!==crmScopeKey()||!Array.isArray(d.items))return [];return d.items.filter(x=>x&&crmCanonicalId(x.patientId)&&crmCanonicalId(x.guardianId)).slice(0,12).map(x=>({...x,patientId:crmCanonicalId(x.patientId),guardianId:crmCanonicalId(x.guardianId)}));}catch{return [];}}
  function crmSaveRecentPatients(items){const key=crmRecentKey();if(!key)return;try{localStorage.setItem(key,JSON.stringify({version:3,scope:crmScopeKey(),items:items.slice(0,12)}));}catch{}}
  function crmRememberPatient(p,g,pinned=false){const patientId=crmCanonicalId(p?.id),guardianId=crmCanonicalId(g?.id);if(!patientId||!guardianId)return;const old=crmRecentPatients(),before=old.find(x=>x.patientId===patientId),item={patientId,guardianId,name:p.name||'환자',guardianName:g.name||'',breed:p.breed||crmSpeciesLabel(p.species),birthDate:p.birthDate||'',externalPatientId:p.externalPatientId||'',pinned:pinned||!!before?.pinned,touchedAt:new Date().toISOString()};crmSaveRecentPatients([item,...old.filter(x=>x.patientId!==patientId)].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||String(b.touchedAt).localeCompare(String(a.touchedAt))));crmRenderRecent();}
  function crmTogglePatientPin(patientId){patientId=crmCanonicalId(patientId);const items=crmRecentPatients(),x=items.find(r=>r.patientId===patientId);if(!x)return;x.pinned=!x.pinned;crmSaveRecentPatients(items.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||String(b.touchedAt).localeCompare(String(a.touchedAt))));crmRenderRecent();}
  function crmBreedNormalize(v=''){return String(v).toLocaleLowerCase('ko-KR').normalize('NFKC').replace(/[\s._'’\-\/()]+/g,'');}
  function crmBreedInitials(v=''){const first=0xAC00,last=0xD7A3,initials='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';return [...String(v)].map(ch=>{const code=ch.charCodeAt(0);return code>=first&&code<=last?initials[Math.floor((code-first)/588)]:ch;}).join('');}
  function crmBreedDictionary(species=$crm('crmPatientSpecies')?.value||'dog'){return Array.isArray(window.CARESTEP_BREEDS?.[species])?window.CARESTEP_BREEDS[species]:[];}
  function crmBreedRecentMap(){try{const v=JSON.parse(localStorage.getItem(CRM_RECENT_BREEDS_KEY)||'{}');return v&&typeof v==='object'?v:{};}catch{return {};}}
  function crmBreedRemember(species,name){if(!name||!['dog','cat'].includes(species))return;const map=crmBreedRecentMap(),items=Array.isArray(map[species])?map[species]:[];map[species]=[name,...items.filter(x=>x!==name)].slice(0,8);try{localStorage.setItem(CRM_RECENT_BREEDS_KEY,JSON.stringify(map));}catch{}}
  function crmBreedEntryText(item){return [item.name,item.en,...(item.aliases||[])].filter(Boolean);}
  function crmBreedScore(item,query){const q=crmBreedNormalize(query),iq=crmBreedNormalize(crmBreedInitials(query));if(!q)return 99;let score=50;for(const [i,text] of crmBreedEntryText(item).entries()){const n=crmBreedNormalize(text),initial=crmBreedNormalize(crmBreedInitials(text));if(n===q)score=Math.min(score,i?1:0);else if(n.startsWith(q))score=Math.min(score,i?4:2);else if(n.includes(q))score=Math.min(score,i?8:6);if(iq&&initial.startsWith(iq))score=Math.min(score,i?7:5);}return score;}
  function crmBreedMatches(query,species){return crmBreedDictionary(species).map((item,index)=>({item,index,score:crmBreedScore(item,query)})).filter(x=>x.score<50).sort((a,b)=>a.score-b.score||a.index-b.index).slice(0,14).map(x=>x.item);}
  function crmBreedExact(value,species){const q=crmBreedNormalize(value);return crmBreedDictionary(species).find(item=>crmBreedEntryText(item).some(x=>crmBreedNormalize(x)===q));}
  function crmBreedRecentEntries(species){const names=crmBreedRecentMap()[species]||[],dict=crmBreedDictionary(species);return names.map(name=>dict.find(x=>x.name===name)).filter(Boolean);}
  function crmBreedOpen(open=true){const combo=$crm('crmBreedCombobox'),input=$crm('crmPatientBreed'),drop=$crm('crmBreedDropdown');if(!combo||!input||!drop)return;combo.classList.toggle('open',open);drop.hidden=!open;input.setAttribute('aria-expanded',String(open));if(!open)crmBreedActive=-1;}
  function crmBreedSelect(item){const input=$crm('crmPatientBreed');if(!input)return;input.value=item.name;crmBreedRemember($crm('crmPatientSpecies')?.value||'dog',item.name);crmBreedOpen(false);crmBreedPaintHint(item);crmRefreshDraft();input.focus();}
  function crmBreedPaintHint(item=null){const hint=$crm('crmBreedHint'),species=$crm('crmPatientSpecies')?.value||'dog',value=$crm('crmPatientBreed')?.value.trim()||'';if(!hint)return;const match=item||crmBreedExact(value,species);hint.classList.toggle('selected',!!match);hint.textContent=match?`${match.name}${match.en?' · '+match.en:''}`:species==='dog'?'강아지 품종을 검색하거나 직접 입력할 수 있습니다.':species==='cat'?'고양이 품종을 검색하거나 직접 입력할 수 있습니다.':'목록 없이 품종·동물종을 직접 입력할 수 있습니다.';}
  function crmBreedOptionHtml(item){return `<button class="patient-breed-option" type="button" data-crm-breed-name="${crmEscape(item.name)}" role="option"><b>${crmEscape(item.name)}</b><span>${crmEscape(item.en||(item.aliases||[]).slice(0,2).join(' · '))}</span></button>`;}
  function crmBreedRender(){const input=$crm('crmPatientBreed'),drop=$crm('crmBreedDropdown'),species=$crm('crmPatientSpecies')?.value||'dog';if(!input||!drop)return;const query=input.value.trim();if(species==='other'){drop.innerHTML='<div class="patient-breed-empty">기타 동물은 품종을 직접 입력해주세요.</div>';crmBreedItems=[];crmBreedActive=-1;crmBreedOpen(true);crmBreedPaintHint();return;}const recent=query?[]:crmBreedRecentEntries(species),matches=query?crmBreedMatches(query,species):crmBreedDictionary(species).slice(0,14),seen=new Set(),rows=[];if(recent.length){rows.push('<div class="patient-breed-group-label">최근 선택</div>');for(const item of recent){seen.add(item.name);rows.push(crmBreedOptionHtml(item));}}if(matches.length){rows.push(`<div class="patient-breed-group-label">${query?'검색 결과':'자주 쓰는 품종'}</div>`);for(const item of matches){if(!seen.has(item.name)){seen.add(item.name);rows.push(crmBreedOptionHtml(item));}}}crmBreedItems=[...recent,...matches.filter(x=>!recent.some(r=>r.name===x.name))];if(query&&!crmBreedExact(query,species)){rows.push(`<button class="patient-breed-option direct" type="button" data-crm-breed-direct="1" role="option"><b>“${crmEscape(query)}” 직접 입력</b><span>목록에 없는 품종</span></button>`);crmBreedItems.push({name:query,en:'',aliases:[],direct:true});}if(!rows.length)rows.push('<div class="patient-breed-empty">검색 결과가 없습니다. 입력한 품종명을 그대로 저장할 수 있습니다.</div>');drop.innerHTML=rows.join('');crmBreedActive=-1;crmBreedOpen(true);drop.querySelectorAll('[data-crm-breed-name]').forEach(b=>b.addEventListener('click',()=>{const item=crmBreedDictionary(species).find(x=>x.name===b.dataset.crmBreedName);if(item)crmBreedSelect(item);}));drop.querySelector('[data-crm-breed-direct]')?.addEventListener('click',()=>{crmBreedOpen(false);crmBreedPaintHint();input.focus();});}
  function crmBreedMove(step){const drop=$crm('crmBreedDropdown'),buttons=[...(drop?.querySelectorAll('.patient-breed-option')||[])];if(!buttons.length)return;crmBreedActive=crmBreedActive<0?(step>0?0:buttons.length-1):(crmBreedActive+step+buttons.length)%buttons.length;buttons.forEach((b,i)=>b.classList.toggle('active',i===crmBreedActive));buttons[crmBreedActive].scrollIntoView({block:'nearest'});}
  function crmBreedOnKeydown(e){const drop=$crm('crmBreedDropdown');if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(drop?.hidden)crmBreedRender();crmBreedMove(e.key==='ArrowDown'?1:-1);}else if(e.key==='Enter'&&drop&&!drop.hidden){const buttons=[...drop.querySelectorAll('.patient-breed-option')];if(buttons.length){e.preventDefault();buttons[crmBreedActive>=0?crmBreedActive:0].click();}}else if(e.key==='Escape'){crmBreedOpen(false);}}
  function crmBreedSpeciesChanged(){const species=$crm('crmPatientSpecies')?.value||'dog',input=$crm('crmPatientBreed');if(!input)return;if(input.value&&!crmBreedExact(input.value,species))input.value='';crmBreedPaintHint();if(document.activeElement===input)crmBreedRender();}
  function crmDraftValue(dialog){const form=dialog?.querySelector('form');if(!form)return null;return JSON.stringify([...form.querySelectorAll('input,select,textarea')].filter(el=>!['button','submit','reset'].includes(el.type)).map(el=>[el.id||el.name,el.type==='checkbox'||el.type==='radio'?el.checked:el.id==='crmGuardianPhone'?crmFormatPhone(el.value):el.value]));}
  function crmRefreshDraft(){const saved=crmState.dialogBaseline,dialog=saved&&$crm(saved.id);if(dialog?.open)crmState.dirty=crmDraftValue(dialog)!==saved.value;return crmState.dirty;}
  function crmDialog(id,open=true,force=false){if(!open&&crmSaving&&!force){toast('저장 결과 확인 중입니다. 잠시 기다려주세요.');return;}const el=$crm(id);if(!el)return;if(open){crmState.dialogScrollY=window.scrollY;crmState.dialogBaseline={id,value:crmDraftValue(el)};crmState.dirty=false;if(typeof el.showModal==='function')el.showModal();else el.setAttribute('open','');}else{if(!force)crmRefreshDraft();if(crmState.dirty&&!confirm('저장하지 않은 내용이 있습니다. 변경사항을 버리고 닫을까요?'))return;crmState.dirty=false;crmState.dialogBaseline=null;if(typeof el.close==='function')el.close();else el.removeAttribute('open');requestAnimationFrame(()=>window.scrollTo({top:crmState.dialogScrollY,behavior:'auto'}));}}
  function crmStatus(id,text='',kind=''){const el=$crm(id);if(!el)return;el.textContent=text;el.className='patient-crm-status '+kind;}
  function crmAuthReady(show=true){if(typeof saasMode!=='undefined'&&saasMode==='auth'&&typeof saasMe!=='undefined'&&saasMe)return true;if(typeof saasMode!=='undefined'&&saasMode==='demo')return true;if(show&&typeof toast==='function')toast('보호자·환자 CRM은 병원 계정 로그인 후 사용할 수 있습니다.');return false;}
  function crmDemoId(prefix){return `${prefix}_${crypto.randomUUID()}`;}
  function crmDemoLoad(){const all=crmState.demoGuardians.flatMap(g=>(g.patients||[]).map(p=>({...p,guardianName:g.name,guardianPhone:g.phone,guardianPhoneLast4:String(g.phone||'').replace(/\D/g,'').slice(-4),active:p.active!==false}))),q=crmState.query.toLocaleLowerCase('ko-KR'),filtered=all.filter(p=>(crmState.active==='all'||(crmState.active==='active')===p.active)&&(!q||`${p.name} ${p.guardianName} ${p.guardianPhoneLast4} ${p.breed||''} ${p.birthDate||''}`.toLocaleLowerCase('ko-KR').includes(q))),patients=filtered.slice((crmState.page-1)*crmState.pageSize,crmState.page*crmState.pageSize);return {ok:true,metrics:{guardians:crmState.demoGuardians.length,patients:all.length,activePatients:all.filter(x=>x.active).length,inactivePatients:all.filter(x=>!x.active).length,homeLinked:0},guardians:crmState.demoGuardians,patients,pagination:{page:crmState.page,pageSize:crmState.pageSize,total:filtered.length,totalPages:Math.max(1,Math.ceil(filtered.length/crmState.pageSize))}};}
  async function crmApi(path,opt={}){
    if(typeof saasMode!=='undefined'&&saasMode==='demo')return crmDemoApi(path,opt);
    return saasRequest(path,opt);
  }
  async function crmDemoApi(path,opt={}){
    const method=opt.method||'GET';let body={};try{body=JSON.parse(opt.body||'{}');}catch{}
    if(path.startsWith('/saas/patient-directory')&&method==='GET')return crmDemoLoad();
    const wm=path.match(/^\/saas\/patients\/([^/]+)\/workspace$/);if(wm&&method==='GET'){let patient=null,guardian=null;for(const g of crmState.demoGuardians){const p=(g.patients||[]).find(x=>x.id===decodeURIComponent(wm[1]));if(p){patient=p;guardian=g;break;}}if(!patient)throw new Error('환자를 찾지 못했습니다.');return {ok:true,patient,guardian,today:{date:window.ClinicReliability.today(),visits:[]},recentWeight:patient.latestWeightKg?{value:patient.latestWeightKg,date:''}:null,preventive:[],journeys:[],home:{status:guardian.homeStatus||'not_linked',scheduled:0,attention:0},followups:[],consultations:[]};}
    if(path==='/saas/guardians'&&method==='POST'){
      const row={id:crmDemoId('gdn'),name:body.name,phone:crmPhone(body.phone),memo:body.memo||'',homeStatus:body.homeStatus||'not_invited',consentAt:new Date().toISOString(),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),patients:[]};crmState.demoGuardians.unshift(row);return {ok:true,guardian:row};
    }
    const gm=path.match(/^\/saas\/guardians\/([^/]+)$/),pm=path.match(/^\/saas\/patients\/([^/]+)$/);
    if(gm){const g=crmState.demoGuardians.find(x=>x.id===decodeURIComponent(gm[1]));if(!g)throw new Error('보호자를 찾지 못했습니다.');if(method==='GET')return {ok:true,guardian:g,patients:g.patients||[]};if(method==='PUT'){Object.assign(g,body,{updatedAt:new Date().toISOString()});return {ok:true,guardian:g};}if(method==='DELETE'){crmState.demoGuardians=crmState.demoGuardians.filter(x=>x!==g);return {ok:true};}}
    if(path==='/saas/patients'&&method==='POST'){const g=crmState.demoGuardians.find(x=>x.id===body.guardianId);if(!g)throw new Error('보호자를 선택해주세요.');const p={id:crmDemoId('pet'),guardianId:g.id,...body,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};g.patients.unshift(p);return {ok:true,patient:p};}
    if(pm){let found=null,g=null;for(const row of crmState.demoGuardians){const p=(row.patients||[]).find(x=>x.id===decodeURIComponent(pm[1]));if(p){found=p;g=row;break;}}if(!found)throw new Error('환자를 찾지 못했습니다.');if(method==='PUT'){Object.assign(found,body,{updatedAt:new Date().toISOString()});return {ok:true,patient:found};}if(method==='DELETE'){g.patients=g.patients.filter(x=>x!==found);return {ok:true};}}
    throw new Error('체험 화면에서 지원하지 않는 요청입니다.');
  }

  function crmLoad(showToast=false){
    const scope=crmSyncScope();
    if(!scope||!crmAuthReady(false)){crmRenderMetrics();crmRenderSignedOut();return Promise.resolve();}
    const params=new URLSearchParams({q:crmState.query,page:String(crmState.page),pageSize:String(crmState.pageSize),active:crmState.active,sort:crmState.sort});
    const requestKey=scope+':'+params.toString();
    if(!showToast&&crmPending?.key===requestKey)return crmPending.promise;
    const revision=++crmLoadRevision;
    crmSearchAbort?.abort();crmPending=null;
    crmGuardianRevision++;crmGuardianAbort?.abort();crmGuardianPending=null;
    const normalized=String(crmState.query||'').normalize('NFKC').replace(/[^0-9a-zA-Z가-힣]/g,'');
    if(normalized&&normalized.length<2){crmState.loading=false;crmState.error='';crmState.hint='검색어를 두 글자 이상 입력해주세요.';crmState.rows=[];crmState.patients=[];crmState.loaded=false;crmRenderMetrics();crmRenderList();return Promise.resolve();}
    const controller=new AbortController();crmSearchAbort=controller;
    crmState.loading=true;crmState.error='';crmState.hint='';crmRenderMetrics();crmRenderList();
    const pending={key:requestKey,promise:null};crmPending=pending;
    const slowTimer=globalThis.setTimeout?.(()=>{if(revision===crmLoadRevision&&crmScopeCurrent(scope)&&crmState.loading){const meta=$crm('patientCrmResultMeta');if(meta)meta.textContent='환자 목록 응답을 기다리고 있습니다 · 다른 메뉴를 이용할 수 있습니다.';}},6000);
    pending.promise=Promise.resolve().then(async()=>{
      try{
        if(revision!==crmLoadRevision||!crmScopeCurrent(scope))return;
        const cached=crmSearchCache.get(requestKey);
        const d=!showToast&&cached&&Date.now()-cached.at<CRM_SEARCH_CACHE_MS?cached.data:await crmApi('/saas/patient-directory?'+params.toString(),{method:'GET',signal:controller.signal});
        if(revision!==crmLoadRevision||!crmScopeCurrent(scope))return;
        if(!d||d.ok!==true||!Array.isArray(d.patients)||!Array.isArray(d.guardians)||!d.pagination||!d.metrics)throw new Error('DIRECTORY_RESPONSE_INVALID');
        crmSearchCache.set(requestKey,{at:Date.now(),data:d});
        crmState.rows=d.guardians;crmState.patients=d.patients;crmState.pagination=d.pagination;crmState.page=d.pagination.page||1;crmState.metrics=d.metrics;
        crmState.loaded=true;crmState.listLoadedAt=new Date().toISOString();crmState.loading=false;crmRenderMetrics();crmRenderRecent();crmRenderList();
        if(crmState.selectedGuardian&&!crmState.workspaceFromHome){const still=crmState.rows.find(x=>x.id===crmState.selectedGuardian.id);if(still)void crmSelectGuardian(still.id,false);else{crmState.selectedGuardian=null;crmState.selectedPatientId='';crmState.workspace=null;crmState.workspaceLoading=false;crmWorkspaceRevision++;crmRenderDetail();}}
        if(showToast&&typeof toast==='function')toast('보호자·환자 목록을 새로 불러왔습니다.');
      }catch(e){
        if(revision!==crmLoadRevision||!crmScopeCurrent(scope)||e?.name==='AbortError')return;
        crmState.error='목록을 불러오지 못했습니다. 연결 상태를 확인한 뒤 새로고침해주세요.';crmState.rows=[];crmState.patients=[];crmState.loaded=false;
        if(showToast&&typeof toast==='function')toast(crmState.error);
      }finally{
        if(revision===crmLoadRevision&&crmScopeCurrent(scope)){crmState.loading=false;crmRenderMetrics();crmRenderList();}
        globalThis.clearTimeout?.(slowTimer);if(crmPending===pending)crmPending=null;if(crmSearchAbort===controller)crmSearchAbort=null;
      }
    });
    return pending.promise;
  }
  function crmRenderSignedOut(){const list=$crm('patientCrmList'),detail=$crm('patientCrmDetail');if(list)list.innerHTML='<div class="patient-crm-empty"><div><b>병원 계정 로그인이 필요합니다</b><span>병원별로 분리된 보호자·환자 정보를 안전하게 관리하려면 로그인해주세요.</span></div></div>';if(detail)detail.innerHTML='<div class="patient-crm-empty"><div><b>환자 CRM</b><span>로그인 후 보호자와 환자를 등록하고 기존 자료 작성에 연결할 수 있습니다.</span></div></div>';}
  function crmRenderMetrics(){if($crm('crmGuardianCount'))$crm('crmGuardianCount').textContent=crmState.loading||!crmState.loaded||crmState.error?'—':crmState.metrics.guardians||0;if($crm('crmPatientCount'))$crm('crmPatientCount').textContent=crmState.loading||!crmState.loaded||crmState.error?'—':crmState.metrics.patients||0;if($crm('crmHomeCount'))$crm('crmHomeCount').textContent=crmState.loading||!crmState.loaded||crmState.error?'—':crmState.metrics.homeLinked||0;}
  function crmRenderRecent(){const el=$crm('patientCrmRecent');if(!el)return;const scope=crmScopeKey(),items=crmRecentPatients();let legacy=false;try{legacy=!!localStorage.getItem(CRM_RECENT_PATIENTS_KEY);}catch{}el.hidden=!items.length&&!legacy;if(el.hidden){el.replaceChildren();return;}el.innerHTML='<div class="patient-search-recent-head"><b>최근 검색·고정 환자</b></div>'+(legacy?'<p role="status">이전 공용 기록은 병원을 확인할 수 없습니다. 현재 병원에서 다시 검색해 선택해주세요.</p>':'')+'<div class="patient-search-recent-list">'+items.map(x=>'<span class="patient-search-recent-item"><button type="button" data-recent-open="'+crmEscape(x.patientId)+'"><b>'+crmEscape(x.name||'환자')+'</b><span>'+crmEscape(x.guardianName||'보호자 미입력')+'</span></button><button type="button" data-recent-pin="'+crmEscape(x.patientId)+'" aria-label="고정 변경">'+(x.pinned?'고정됨':'고정')+'</button><button type="button" data-recent-remove="'+crmEscape(x.patientId)+'" aria-label="최근 기록 삭제">삭제</button></span>').join('')+(items.length?'':'<span>선택한 환자가 여기에 표시됩니다.</span>')+'</div>';el.querySelectorAll('[data-recent-open]').forEach(b=>b.addEventListener('click',()=>{if(scope!==crmScopeKey()){crmRenderRecent();return;}const x=items.find(x=>x.patientId===b.dataset.recentOpen);if(x)void crmOpenPatientRecord(x.guardianId,x.patientId);}));el.querySelectorAll('[data-recent-pin]').forEach(b=>b.addEventListener('click',()=>{if(scope===crmScopeKey())crmTogglePatientPin(b.dataset.recentPin);}));el.querySelectorAll('[data-recent-remove]').forEach(b=>b.addEventListener('click',()=>{if(scope===crmScopeKey())crmRemoveRecent(b.dataset.recentRemove);}));}
  function crmLoadingRows(label,count=3){return `<div class="clinic-loading-list" role="status"><b>${crmEscape(label)}</b><p>조회 중입니다. 다른 메뉴를 이용할 수 있습니다.</p><div aria-hidden="true">${Array.from({length:count},()=>'<div class="clinic-loading-row"><span class="care-skeleton"></span><span class="care-skeleton"></span></div>').join('')}</div></div>`;}
  function crmHomeVisibilityHtml(data){const active=data.patient?.active!==false,m=data.home?.memberSummary,r=data.home?.publicationSummary,connected=m?Number(m.primary)+Number(m.family):null;
    return `<section class="clinic-home-visibility" aria-label="환자 HOME 공개 상태"><div><span>환자 상태</span><b>${active?'관리 대상 · HOME 표시 허용':'관리 제외 · HOME에서 숨김'}</b></div><div><span>연결 보호자</span><b>${connected===null?'확인 필요':connected+'명'}</b></div><div><span>병원 기록 공개 설정</span><b>${r?Number(r.published)+'건':'확인 필요'}</b><small>${r?'비공개 '+Number(r.private)+'건':''}</small></div><p>${!active?'관리 제외 환자는 공개 설정된 기록도 보호자 HOME에 표시되지 않습니다.':connected===0?'연결된 보호자가 없습니다. HOME 연결 후 공개 설정된 기록만 표시됩니다.':'관리 대상 여부와 기록 공개 설정은 별개입니다. 연결 보호자에게 공개 설정된 기록만 표시됩니다.'}</p></section>`;
  }
  function crmRenderList(error=crmState.error){
    const list=$crm('patientCrmList'),meta=$crm('patientCrmResultMeta');if(!list)return;crmRenderPagination();list.setAttribute('aria-busy',String(crmState.loading));
    const pg=crmState.pagination||{};const columns=list.previousElementSibling;if(columns?.classList.contains('clinic-patient-columns'))columns.hidden=!crmState.patients.length;const detail=$crm('patientCrmDetail');if(detail&&!crmState.selectedGuardian)detail.hidden=true;const clear=$crm('patientCrmSearchClear');if(clear)clear.hidden=!crmState.query;if(meta)meta.textContent=crmState.error?'':crmState.hint?'검색어 확인':crmState.loading?'불러오는 중…':!crmState.loaded?'목록 조회 준비 중':`검색 결과 ${pg.total||0}마리${pg.totalPages>1?` · ${pg.page||1}/${pg.totalPages}페이지`:""}`;
    if(crmState.loading&&list.dataset.renderScope===crmScopeKey()&&list.querySelector('[data-crm-patient]')){list.classList.add('patient-list-updating');for(const b of list.querySelectorAll('button'))b.disabled=true;if(meta)meta.textContent='새 검색 결과 확인 중 · 이전 목록은 선택할 수 없습니다.';return;}list.classList.remove('patient-list-updating');
    if(crmState.loading){list.innerHTML=crmLoadingRows('환자 목록을 불러오는 중입니다',4);return;}
    if(crmState.hint){list.innerHTML='<div class="patient-crm-empty"><div><b>'+crmEscape(crmState.hint)+'</b></div></div>';return;}
    if(error){list.innerHTML='<div class="patient-crm-empty patient-crm-error" role="status"><div><b>환자 목록을 불러오지 못했습니다</b><span>연결 상태를 확인한 뒤 다시 시도해주세요.</span></div></div>';const box=list.firstElementChild,content=box.firstElementChild;const retry=document.createElement('button');retry.type='button';retry.className='btn btn-secondary';retry.textContent='다시 불러오기';retry.onclick=()=>crmLoad(true);if(crmState.listLoadedAt){const checked=document.createElement('small');checked.className='patient-read-recovery';checked.textContent='마지막 확인 '+new Date(crmState.listLoadedAt).toLocaleString('ko-KR');content.append(checked);}content.append(retry);return;}
    if(!crmState.loaded){list.innerHTML='<div class="patient-crm-empty"><div><b>목록 조회를 준비하고 있습니다</b></div></div>';return;}
    if(!crmState.patients.length){const first=!crmState.query&&crmState.active==='active'&&Number(crmState.metrics.patients)===0;list.innerHTML='<div class="patient-crm-empty"><div><b>'+(first?'등록된 환자가 없습니다':'조건에 맞는 환자가 없습니다')+'</b><span>'+(first?'위의 환자 등록으로 시작하세요.':'검색어 또는 환자 상태를 변경해보세요.')+'</span></div></div>';crmRenderPagination();return;}
    list.dataset.renderScope=crmScopeKey();list.innerHTML=crmState.patients.map(p=>'<button class="patient-search-result clinic-patient-row '+(p.active===false?'inactive ':'')+(crmState.selectedPatientId===p.id?'active ':'')+(crmState.lastWorkedId===p.id?'last-worked':'')+'" type="button" data-crm-patient="'+crmEscape(p.id)+'" data-crm-guardian="'+crmEscape(p.guardianId)+'"><span class="clinic-patient-cell clinic-patient-name"><b>'+crmEscape(p.name||'이름 미입력')+'</b><small>'+(p.active===false?'관리 제외':crmState.lastWorkedId===p.id?'최근 작업':'관리 대상')+'</small></span><span class="clinic-patient-cell"><b>'+crmEscape(p.breed||crmSpeciesLabel(p.species))+'</b><small>'+crmEscape(window.ClinicOrganization?.ageLabel(p.birthDate)||'나이 미입력')+'</small></span><span class="clinic-patient-cell"><b>'+crmEscape(p.guardianName||'보호자 미입력')+'</b><small>'+crmEscape(p.guardianPhoneLast4?'전화 끝 '+p.guardianPhoneLast4:'전화번호 미입력')+'</small></span><span class="clinic-patient-cell clinic-patient-visit"><small class="clinic-mobile-cell-label">최근 진료</small><b>'+(p.lastVisitAt?crmEscape(crmDateLabel(p.lastVisitAt)):'진료일 없음')+'</b></span><span class="clinic-patient-cell clinic-patient-home"><b class="clinic-home-status '+(p.guardianHomeStatus==='linked'?'linked':'')+'">'+(p.guardianHomeStatus==='linked'?'연결 완료':p.guardianHomeStatus==='invited'?'초대됨·가입 대기':'미연결')+'</b></span></button>').join('');
    list.querySelectorAll('[data-crm-patient]').forEach(b=>b.addEventListener('click',async()=>{if(crmState.loading)return;crmRememberListPosition();crmState.lastWorkedId=b.dataset.crmPatient;crmState.selectedPatientId=b.dataset.crmPatient;const p=crmState.patients.find(x=>x.id===b.dataset.crmPatient),g={id:b.dataset.crmGuardian,name:p?.guardianName||'',phone:p?.guardianPhone||''};if(p)crmRememberPatient(p,g);await crmSelectGuardian(b.dataset.crmGuardian);}));crmRenderPagination();
  }
  function crmRenderPagination(){const el=$crm('patientCrmPagination');if(!el)return;const p=crmState.pagination||{};el.hidden=crmState.loading||!!crmState.error||!crmState.loaded||!(p.hasPrevious||p.hasNext);if(el.hidden){el.replaceChildren();return;}el.innerHTML=`<span>${p.total||0}마리 중 ${p.total?((p.page-1)*crmState.pageSize+1):0}–${Math.min((p.page||1)*crmState.pageSize,p.total||0)}</span><div><button class="btn btn-ghost" type="button" data-crm-page="prev" ${p.hasPrevious?'':'disabled'}>이전</button><button class="btn btn-secondary" type="button" data-crm-page="next" ${p.hasNext?'':'disabled'}>다음</button></div>`;el.querySelector('[data-crm-page="prev"]')?.addEventListener('click',()=>{if(p.hasPrevious){crmState.page--;crmLoad(false)}});el.querySelector('[data-crm-page="next"]')?.addEventListener('click',()=>{if(p.hasNext){crmState.page++;crmLoad(false)}});}
  async function crmSelectGuardian(id,paint=true){
    if(crmRefreshDraft()&&!confirm('저장하지 않은 내용이 있습니다. 변경사항을 버리고 다른 보호자로 이동할까요?'))return;
    const scope=crmSyncScope();if(!scope||!crmAuthReady(false))return;
    crmState.workspaceFromHome=false;
    const key=scope+':'+id;
    if(crmGuardianPending?.key===key){crmGuardianPending.paint=crmGuardianPending.paint||paint;return crmGuardianPending.promise;}
    const revision=++crmGuardianRevision;crmGuardianAbort?.abort();
    const controller=new AbortController();crmGuardianAbort=controller;crmWorkspaceRevision++;crmState.workspaceLoading=false;
    const pending={key,paint,promise:null};crmGuardianPending=pending;
    pending.promise=(async()=>{
      try{
        const d=await crmApi('/saas/guardians/'+encodeURIComponent(id),{method:'GET',signal:controller.signal});
        if(revision!==crmGuardianRevision||!crmScopeCurrent(scope))return;
        if(!d||d.ok!==true||crmCanonicalId(d.guardian?.id)!==crmCanonicalId(id)||!Array.isArray(d.patients))throw new Error('GUARDIAN_RESPONSE_INVALID');
        crmState.selectedGuardian={...d.guardian,patients:d.patients};const selected=d.patients.find(x=>crmCanonicalId(x.id)===crmCanonicalId(crmState.selectedPatientId));
        if(!selected){crmState.selectedPatientId='';crmState.workspace=null;crmState.workspaceLoading=false;}
        if(pending.paint)crmRenderList();crmRenderDetail();if(selected&&crmState.workspace?.patient?.id!==selected.id&&!crmState.workspaceLoading)void crmLoadWorkspace(selected,crmState.selectedGuardian);return true;
      }catch(e){if(revision===crmGuardianRevision&&crmScopeCurrent(scope)&&e?.name!=='AbortError'&&typeof toast==='function')toast('보호자 정보를 불러오지 못했습니다. 다시 선택해주세요.');return false;}
      finally{if(crmGuardianPending===pending)crmGuardianPending=null;if(crmGuardianAbort===controller)crmGuardianAbort=null;}
    })();
    return pending.promise;
  }
  function crmWorkspaceStatus(v){v=String(v||'').toLowerCase();if(['completed','resolved','sent','delivered','synced','seen','closed','canceled','cancelled','replaced'].includes(v))return '완료';if(['attention','failed','error','reconnect','expired','overdue','needs_action'].includes(v))return '확인 필요';if(['active','in_progress','sending','processing','awaiting_client','partial','provider_pending','checking','retrying'].includes(v))return '진행 중';return '예정';}
  function crmWorkspaceDate(v){return v?crmDateLabel(v):'일정 없음';}
  function crmWorkspaceFollowupGroups(journeys=[],followups=[]){
    const groups=journeys.map(plan=>({plan,tasks:[]})),other=[];
    for(const task of followups){const matches=task.caseKey?groups.filter(g=>g.plan.caseKey===task.caseKey):[];if(matches.length===1)matches[0].tasks.push(task);else other.push(task);}
    const sort=rows=>rows.sort((a,b)=>String(a.dueDate||'9999').localeCompare(String(b.dueDate||'9999'))||(Number(a.stageDay)||0)-(Number(b.stageDay)||0));
    groups.forEach(g=>sort(g.tasks));return {groups,other:sort(other)};
  }
  function crmWorkspaceFollowupHtml(journeys=[],followups=[]){
    const {groups,other}=crmWorkspaceFollowupGroups(journeys,followups);
    const name=value=>String(value||'').replace(/\s+Journey\s*$/i,'').trim();
    const taskHtml=(task,plan)=>{const day='D+'+(Number(task.stageDay)||0),title=name(task.title),planName=name(plan?.journeyName||task.journeyName),duplicate=!title||!!plan&&(title===planName||title===day+' · '+planName);return `<li class="clinic-followup-task"><div><b>${crmEscape(day)}${duplicate?'':' · '+crmEscape(title)}</b><span>${crmEscape(crmWorkspaceDate(task.dueDate))}</span></div><em>${crmEscape(task.status==='held'?'보류':crmWorkspaceStatus(task.status))}</em>${task.sourceType==='internal'?(window.ClinicFollowupTasks?.buttons(task)||''):''}</li>`;};
    return `<article class="clinic-followup-plans"><div class="patient-workspace-section-head"><b>후속관리 계획·업무</b><span>계획 ${groups.length}건 · 업무 ${followups.length}건</span></div>${groups.map(({plan,tasks})=>`<section class="clinic-followup-plan"><div class="patient-workspace-row"><div><b>${crmEscape(name(plan.journeyName)||'기본 후속관리')}</b><span>${crmEscape(crmWorkspaceDate(plan.startDate))} 시작${plan.internal?' · 병원 업무':''}</span></div><em>${crmEscape(crmWorkspaceStatus(plan.status))}</em></div>${tasks.length?`<ul class="clinic-followup-tasks">${tasks.map(task=>taskHtml(task,plan)).join('')}</ul>`:'<p class="clinic-followup-empty">표시할 예정 업무가 없습니다.</p>'}</section>`).join('')}${other.length?`<section class="clinic-followup-plan"><b>기타 후속관리 업무</b><ul class="clinic-followup-tasks">${other.map(task=>taskHtml(task,null)).join('')}</ul></section>`:''}${!groups.length&&!other.length?'<div class="patient-workspace-empty">진행 중인 후속관리 계획이나 예정 업무가 없습니다.</div>':''}</article>`;
  }
  function crmWorkspaceList(items,empty,mapper){return items?.length?items.map(mapper).join(''):`<div class="patient-workspace-empty">${crmEscape(empty)}</div>`;}
  function crmRememberListPosition(){crmState.listReturn={scope:crmScopeKey(),query:crmState.query,active:crmState.active,sort:crmState.sort,page:crmState.page,y:window.scrollY||0,listY:$crm('patientCrmList')?.scrollTop||0};}
  function crmRestoreListPosition(){const r=crmState.listReturn;if(!r||r.scope!==crmScopeKey()||r.query!==crmState.query||r.active!==crmState.active||r.sort!==crmState.sort||r.page!==crmState.page)return;crmRenderList();requestAnimationFrame(()=>{if(r.scope!==crmScopeKey()||r.query!==crmState.query||r.active!==crmState.active||r.sort!==crmState.sort||r.page!==crmState.page)return;const list=$crm('patientCrmList');if(list)list.scrollTop=r.listY;window.scrollTo({top:r.y,behavior:'auto'});const row=[...(list?.querySelectorAll('[data-crm-patient]')||[])].find(n=>n.dataset.crmPatient===crmState.lastWorkedId);row?.focus({preventScroll:true});});}
  function crmRenderWorkspace(){
    const mount=$crm('crmPatientWorkspace'),d=crmState.workspace;if(!mount)return;if(crmState.workspaceLoading){mount.innerHTML=crmLoadingRows('환자 상세을 불러오는 중입니다',3);return;}if(!d){if(crmState.workspaceError===crmState.selectedPatientId){mount.innerHTML='<div class="patient-workspace-empty" role="status"><b>환자 상세를 불러오지 못했습니다</b><p>환자 목록은 계속 이용할 수 있습니다.</p><button type="button" class="btn btn-secondary" data-workspace-retry>이 환자 다시 조회</button></div>';mount.querySelector('[data-workspace-retry]')?.addEventListener('click',()=>{const g=crmState.selectedGuardian,p=g?.patients?.find(x=>x.id===crmState.selectedPatientId);if(p)void crmLoadWorkspace(p,g);});}else mount.innerHTML='<div class="patient-workspace-empty">환자 카드에서 ‘환자 상세’을 선택하세요.</div>';return;}
    const p=d.patient||{},g=d.guardian||{},next=(d.preventive||[]).find(x=>{const due=CarestepStabilization.dateKey(x.nextDueDate);return due&&due>=CarestepStabilization.today();}),consultCount=d.consultations?.length||0,ef=d.efriends||{},efLabel=ef.connected?(ef.label||'연동 정상'):'미연동',efTime=ef.lastSyncedAt?crmDateLabel(ef.lastSyncedAt):'';
    mount.innerHTML=`<section class="patient-workspace"><div class="patient-workspace-mobile-context"><b>${crmEscape(p.name||'환자')}</b><span>오늘 ${d.today?.visits?.length||0}건 · 상담 ${consultCount}건</span></div><div class="patient-workspace-head"><div><p class="eyebrow">환자 상세</p><h4>${crmEscape(p.name||'환자')}</h4>${p.active===false?'<p class="patient-home-state-badge">관리 제외 · 보호자 HOME 비공개 · 알림 제외</p>':''}<span class="care-home-badge">HOME ${(d.home?.memberSummary?(d.home.memberSummary.primary+d.home.memberSummary.family)>0:d.home?.status==='linked')?'연결 완료':d.home?.status==='invited'?'초대됨·가입 대기':'미연결'}</span><p>${crmEscape(g.name||'보호자')} · ${crmEscape(g.phone||'전화번호 미입력')} · ${crmEscape(crmSpeciesLabel(p.species))}${p.breed?` · ${crmEscape(p.breed)}`:''} · eFriends ${crmEscape(efLabel)}${efTime?` · ${crmEscape(efTime)}`:''}</p></div><div class="patient-workspace-head-actions"><button class="btn btn-secondary" type="button" data-workspace-refresh>새로고침</button><button class="btn btn-ghost" type="button" data-workspace-close>닫기</button></div></div>${crmHomeVisibilityHtml(d)}<p class="care-workspace-guide">자료 작성·HOME 공개·복약 일정을 이 환자 기준으로 진행합니다.</p><div class="patient-workspace-alert ${consultCount?'show':''}">${consultCount?`보호자 상담 요청 ${consultCount}건이 처리 대기 중입니다.`:'현재 처리 대기 중인 보호자 상담이 없습니다.'}</div><div class="patient-workspace-kpis"><div><span>오늘 진료</span><b>${d.today?.visits?.length||0}건</b><small>${d.today?.visits?.[0]?.title?crmEscape(d.today.visits[0].title):'오늘 기록 없음'}</small></div><div><span>최근 체중</span><b>${d.recentWeight?`${crmEscape(d.recentWeight.value)}kg`:'미입력'}</b><small>${d.recentWeight?.date?crmWorkspaceDate(d.recentWeight.date):'측정일 없음'}</small></div><div><span>다음 예방 일정</span><b>${next?crmWorkspaceDate(next.nextDueDate):'없음'}</b><small>${next?crmEscape(next.title):'예정된 접종·사상충 없음'}</small></div><div><span>CARESTEP HOME</span><b>${(d.home?.memberSummary?(d.home.memberSummary.primary+d.home.memberSummary.family)>0:d.home?.status==='linked')?'연결 완료':d.home?.status==='invited'?'초대됨·가입 대기':'미연결'}</b><small>예정 ${d.home?.scheduled||0}건 · 상담 ${d.home?.attention||0}건</small></div></div><section class="patient-workspace-fast-record"><div><b>빠른 기록</b><span>기록 종류를 선택하면 필요한 항목만 바로 열립니다.</span></div><div class="patient-workspace-fast-buttons"><button type="button" data-workspace-quick="vaccination"><b>접종</b><small>백신·차수·체중·예정일</small></button><button type="button" data-workspace-quick="heartworm"><b>사상충</b><small>체중·28일 예정</small></button><button type="button" data-workspace-quick="visit"><b>병원 진료</b><small>진료·체중·다음 일정</small></button><button type="button" data-workspace-quick="weight"><b>체중</b><small>측정값 바로 기록</small></button><button type="button" data-workspace-quick="note"><b>메모</b><small>간단한 임상 메모</small></button></div></section><div class="patient-workspace-quick r61-workflow-steps" aria-label="환자 자료 업무 순서"><button class="btn btn-primary" type="button" data-workspace-material>자료 작성</button><button class="btn btn-secondary" type="button" data-workspace-medication>복약 등록 상태 확인</button><button class="btn btn-secondary" type="button" data-workspace-intake>사전문진</button><button class="btn btn-secondary" type="button" data-workspace-records>관련 기록</button><button class="btn btn-secondary" type="button" data-workspace-family>HOME 연결</button><details class="patient-workspace-more"><summary>미리보기·공개·이력</summary><div><button class="btn btn-secondary" type="button" data-workspace-preview>미리보기</button><button class="btn btn-secondary" type="button" data-workspace-publish>HOME에 공개</button><button class="btn btn-secondary" type="button" data-workspace-history>자료 전달 이력</button><button class="btn btn-secondary" type="button" data-workspace-followup>후속관리</button></div></details><span class="r61-family-count">${d.home?.memberSummary?`대표 보호자 ${d.home.memberSummary.primary}명 · 가족 ${d.home.memberSummary.family}명`:"가족 연결 확인 가능"}</span></div><div class="patient-workspace-grid">${crmWorkspaceFollowupHtml(d.journeys,d.followups)}${[['vaccination','접종'],['heartworm','사상충']].map(([type,label])=>{const rows=CarestepStabilization.preventive(d.preventive,p.id,type);return `<article data-preventive-type="${type}"><div class="patient-workspace-section-head"><b>${label} 예정일</b><span>${rows.length}건</span></div>${crmWorkspaceList(rows,'기록된 예정일이 없습니다.',x=>`<div class="patient-workspace-row"><div><b>${crmEscape(x.title)}</b><span>${crmWorkspaceDate(CarestepStabilization.dateKey(x.nextDueDate)||x.nextDueDate)}${x.nextDueCalculated?' · 병원 기준 계산':''}</span>${x.detail?`<small>${crmEscape(x.detail)}</small>`:''}</div><em>${label}</em></div>`)}</article>`;}).join('')}<article class="${consultCount?'patient-workspace-consult':''}"><div class="patient-workspace-section-head"><b>보호자 상담 요청</b><span>${consultCount}건</span></div>${crmWorkspaceList(d.consultations,'처리할 상담 요청이 없습니다.',x=>`<button class="patient-workspace-row consult" type="button" data-workspace-consult="${crmEscape(x.id)}"><div><b>${crmEscape(x.title||'병원 상담 필요')}</b><span>${crmEscape(x.note||'보호자가 상담을 요청했습니다.')}${x.assignee?` · 담당 ${crmEscape(x.assignee)}`:''}</span></div><em>답변하기</em></button>`)}</article></div></section>`;
    mount.querySelector('[data-workspace-medication]')?.addEventListener('click',()=>window.carestepOpenMedicationPlans?.());mount.querySelector('[data-workspace-preview]')?.addEventListener('click',()=>window.r61OpenPatientPreview?.());mount.querySelector('[data-workspace-publish]')?.addEventListener('click',async()=>{if(window.crmPrepareMaterialPatient&&!await window.crmPrepareMaterialPatient())return;window.r61SendBuilderMaterials?.();});mount.querySelector('[data-workspace-history]')?.addEventListener('click',()=>window.r61OpenMaterialHistory?.());mount.querySelector('[data-workspace-family]')?.addEventListener('click',()=>window.carestepOpenHomeAccess?.());mount.querySelector('[data-workspace-intake]')?.addEventListener('click',()=>window.CarestepPractice?.intakeFor({id:p.id,name:p.name,guardianName:g.name}));
    window.ClinicFollowupTasks?.bind(mount,d.followups||[]);
    mount.querySelector('[data-workspace-records]')?.addEventListener('click',()=>window.ClinicConnections?.open({kind:'patient',id:p.id,patientId:p.id}));mount.querySelector('[data-workspace-refresh]')?.addEventListener('click',()=>crmLoadWorkspace(p,g,true));mount.querySelector('[data-workspace-close]')?.addEventListener('click',()=>{crmState.selectedPatientId='';crmState.workspace=null;crmRenderDetail();crmRestoreListPosition();});mount.querySelector('[data-workspace-material]')?.addEventListener('click',()=>window.r61OpenMaterials?window.r61OpenMaterials():crmUsePatient(p,g));mount.querySelectorAll('[data-workspace-quick]').forEach(b=>b.addEventListener('click',()=>window.crmTimelineQuick?.(p,g,b.dataset.workspaceQuick)));mount.querySelector('[data-workspace-followup]')?.addEventListener('click',()=>{crmUsePatient(p,g);setTimeout(()=>{go('followup');window.crmSyncFollowupPhone?.({force:true});},30);});mount.querySelectorAll('[data-workspace-consult]').forEach(b=>b.addEventListener('click',()=>window.openCareConsultReply?window.openCareConsultReply(b.dataset.workspaceConsult):typeof openCareConsultReply==='function'&&openCareConsultReply(b.dataset.workspaceConsult)));
  }
  async function crmLoadWorkspace(p,g,showToast=false){
    if(!p||!g)return;const scope=crmSyncScope();if(!scope)return;const revision=++crmWorkspaceRevision;
    if(!crmState.workspace)crmRememberListPosition();crmState.lastWorkedId=p.id;crmState.selectedPatientId=p.id;crmState.workspaceLoading=true;crmState.workspaceError=false;crmState.workspace=null;crmRenderDetail();
    const slowTimer=globalThis.setTimeout?.(()=>{if(revision===crmWorkspaceRevision&&crmScopeCurrent(scope)&&crmState.workspaceLoading){const note=$crm('crmPatientWorkspace')?.querySelector('.clinic-loading-list>p');if(note)note.textContent='환자 상세 조회이 늦어지고 있습니다. 다른 메뉴를 이용할 수 있습니다.';}},6000);
    try{const d=await crmApi(`/saas/patients/${encodeURIComponent(p.id)}/workspace`,{method:'GET'});
      if(revision!==crmWorkspaceRevision||!crmScopeCurrent(scope)||crmState.selectedPatientId!==p.id)return;
      if(!d||d.ok!==true||d.patient?.id!==p.id)throw new Error('WORKSPACE_RESPONSE_INVALID');
      crmState.workspace=d;if(showToast&&typeof toast==='function')toast(`${p.name} 환자 상세을 새로고침했습니다.`);
    }catch(e){if(revision===crmWorkspaceRevision&&crmScopeCurrent(scope)){crmState.workspaceError=p.id;if(typeof toast==='function')toast('환자 상세 조회에 실패했습니다. 다시 조회할 수 있습니다.');}}
    finally{globalThis.clearTimeout?.(slowTimer);if(revision===crmWorkspaceRevision&&crmScopeCurrent(scope)){crmState.workspaceLoading=false;crmRenderDetail();}}
  }
  function crmRenderDetail(){
    const box=$crm('patientCrmDetail'),g=crmState.selectedGuardian;if(!box)return;box.hidden=!g;
    if(!g){box.innerHTML='<div class="patient-crm-empty"><div><b>환자를 선택하세요</b><span>위 목록에서 환자를 선택하면 환자 상세가 열립니다.</span></div></div>';return;}
    const patients=g.patients||[];
    box.innerHTML=`<div class="patient-detail-head"><div><p class="eyebrow">GUARDIAN · DATA QUALITY</p><h4>${crmEscape(g.name)}</h4><p>최근 수정 ${crmDateLabel(g.updatedAt)}</p></div><div class="patient-detail-actions"><button class="btn btn-secondary" type="button" data-crm-quality-merge>중복 후보 확인</button><button class="btn btn-secondary" type="button" data-crm-edit-guardian>보호자 수정</button><button class="btn btn-primary" type="button" data-crm-add-patient>+ 환자 등록</button></div></div><div class="guardian-summary"><div><span>휴대전화</span><b>${crmEscape(g.phone||'미입력')}</b></div><div><span>CARESTEP HOME</span><b>${crmEscape(g.homeStatus==='linked'?'연결 완료':g.homeStatus==='invited'?'초대됨·가입 대기':'미연결')}</b></div><div><span>메모</span><b>${crmEscape(g.memo||'없음')}</b></div></div><div class="patient-detail-section"><div class="patient-detail-section-head"><h5>연결된 환자</h5><span class="patient-count-pill">${patients.length}마리</span></div>${patients.length?`<div class="guardian-patient-grid">${patients.map(p=>crmPatientCard(p,g)).join('')}</div>`:'<div class="patient-crm-empty"><div><b>연결된 환자가 없습니다</b><span>환자 등록을 눌러 이 보호자에게 반려동물을 연결하세요.</span></div></div>'}</div><div id="crmPatientWorkspace" class="patient-detail-section"></div><div id="crmPatientTimelineMount" class="patient-detail-section"></div><div class="patient-detail-section"><button class="btn btn-ghost" type="button" data-crm-delete-guardian>보호자 정보 삭제</button></div>`;
    const actionRow=box.querySelector('.patient-detail-actions');if(actionRow)actionRow.insertAdjacentHTML('afterbegin',`<button class="btn ${g.homeStatus==='linked'?'btn-secondary':'btn-primary'}" type="button" data-crm-home-invite>${g.homeStatus==='linked'?'HOME 연결 완료':g.homeStatus==='invited'?'초대 링크 다시 만들기':'CARESTEP HOME 연결'}</button>`);
    box.querySelector('[data-crm-home-invite]')?.addEventListener('click',()=>crmOpenHomeInvite(g));box.querySelector('[data-crm-quality-merge]')?.addEventListener('click',crmFindAndMergeDuplicate);box.querySelector('[data-crm-edit-guardian]')?.addEventListener('click',()=>crmOpenGuardian(g));box.querySelector('[data-crm-add-patient]')?.addEventListener('click',()=>crmOpenPatient(null,g.id));box.querySelector('[data-crm-delete-guardian]')?.addEventListener('click',()=>crmDeleteGuardian(g));
    box.querySelectorAll('[data-crm-use-patient]').forEach(b=>b.addEventListener('click',()=>crmUsePatient(patients.find(p=>p.id===b.dataset.crmUsePatient),g)));
    box.querySelectorAll('[data-crm-workspace-patient]').forEach(b=>b.addEventListener('click',()=>crmLoadWorkspace(patients.find(p=>p.id===b.dataset.crmWorkspacePatient),g)));
    box.querySelectorAll('[data-crm-timeline-patient]').forEach(b=>b.addEventListener('click',()=>window.crmTimelineOpen?.(patients.find(p=>p.id===b.dataset.crmTimelinePatient),g)));
    box.querySelectorAll('[data-crm-edit-patient]').forEach(b=>b.addEventListener('click',()=>crmOpenPatient(patients.find(p=>p.id===b.dataset.crmEditPatient),g.id)));
    box.querySelectorAll('[data-crm-delete-patient]').forEach(b=>b.addEventListener('click',()=>crmDeletePatient(patients.find(p=>p.id===b.dataset.crmDeletePatient))));
    window.crmTimelineMount?.(g,patients);
    crmRenderWorkspace();
    if(crmState.workspace?.patient)window.ClinicOrganization?.organizeWorkspace($crm('crmPatientWorkspace'),{patientId:crmState.workspace.patient.id,guardianId:g.id,scope:crmScopeKey(),patient:crmState.workspace.patient,guardian:g});
  }
  function crmPatientCard(p,g){const tags=[crmSpeciesLabel(p.species),p.breed,crmSexLabel(p.sex),crmNeuterLabel(p.neutered),p.latestWeightKg?`${p.latestWeightKg}kg`:null].filter(Boolean);return `<article class="guardian-patient-card ${crmState.selectedPatientId===p.id?'selected':''}"><div class="guardian-patient-top"><div><h6>${crmEscape(p.name)}</h6><span class="patient-home-state-badge">${p.active===false?'관리 제외 · HOME 비공개':'관리 대상'}</span><p>${crmEscape(p.mainConditions||'주요 질환 미입력')}</p></div><span class="patient-crm-avatar ${p.species==='cat'?'cat':''}">${p.species==='cat'?'CAT':'PET'}</span></div><div class="guardian-patient-meta">${tags.map(x=>`<span class="patient-tag">${crmEscape(x)}</span>`).join('')}</div><div class="guardian-patient-actions"><button class="btn btn-primary" type="button" data-crm-workspace-patient="${crmEscape(p.id)}">환자 상세</button><button class="btn btn-secondary" type="button" data-crm-timeline-patient="${crmEscape(p.id)}">건강 타임라인</button><button class="btn btn-secondary" type="button" data-crm-edit-patient="${crmEscape(p.id)}">수정</button><button class="btn btn-ghost" type="button" data-crm-delete-patient="${crmEscape(p.id)}">삭제</button></div></article>`;}

  function crmEnsureHomeDialog(){
    if($crm('crmHomeInviteDialog'))return;
    document.body.insertAdjacentHTML('beforeend',`<dialog id="crmHomeInviteDialog" class="patient-crm-dialog"><div class="patient-crm-dialog-card home-invite-card"><div class="patient-crm-dialog-head"><div><p class="eyebrow">CARESTEP HOME · v10.0-D</p><h4 id="crmHomeInviteTitle">보호자 앱 연결</h4><p id="crmHomeInviteLead">1회용 초대 링크로 보호자 계정과 환자를 연결합니다.</p></div><button class="patient-crm-close" type="button" data-crm-dialog-close="crmHomeInviteDialog" aria-label="닫기">×</button></div><div id="crmHomeInviteBody" class="home-invite-body"></div><div id="crmHomeInviteStatus" class="patient-crm-status"></div><div class="patient-crm-dialog-actions"><button id="crmHomeInviteRevoke" class="btn btn-ghost hidden" type="button">현재 초대 취소</button><button class="btn btn-secondary" type="button" data-crm-dialog-close="crmHomeInviteDialog">닫기</button><button id="crmHomeInviteCopy" class="btn btn-primary hidden" type="button">초대 링크 복사</button></div></div></dialog>`);
    document.querySelectorAll('#crmHomeInviteDialog [data-crm-dialog-close]').forEach(b=>b.addEventListener('click',()=>crmDialog('crmHomeInviteDialog',false)));
  }
  function crmHomeInviteUrl(token){const url=new URL('home.html',window.location.href);url.search='';url.hash='';url.searchParams.set('invite',token);return url.href;}
  async function crmCopyText(text){try{await navigator.clipboard.writeText(text);return true;}catch{const input=$crm('crmHomeInviteLink');if(!input)return false;input.focus();input.select();try{return document.execCommand('copy');}catch{return false;}}}
  async function crmOpenHomeInvite(g){
    crmEnsureHomeDialog();const body=$crm('crmHomeInviteBody'),copy=$crm('crmHomeInviteCopy'),revoke=$crm('crmHomeInviteRevoke');crmStatus('crmHomeInviteStatus');copy.classList.add('hidden');revoke.classList.add('hidden');copy.onclick=null;revoke.onclick=null;
    if(g.homeStatus==='linked'){body.innerHTML=`<div class="home-invite-connected"><span aria-hidden="true">✓</span><div><b>CARESTEP HOME 연결 완료</b><p>${crmEscape(g.name)} 보호자의 계정에 환자 ${(g.patients||[]).length}마리가 연결되어 있습니다.</p></div></div>`;crmDialog('crmHomeInviteDialog');return;}
    body.innerHTML=`<div class="home-invite-loading"><span></span><b>안전한 초대 링크를 만들고 있습니다</b></div>`;crmDialog('crmHomeInviteDialog');
    try{
      let d;if(typeof saasMode!=='undefined'&&saasMode==='demo')d={inviteToken:'demo_'+crypto.randomUUID(),expiresAt:new Date(Date.now()+72*60*60*1000).toISOString(),phoneLast4:String(g.phone||'').replace(/\D/g,'').slice(-4)};else d=await crmApi('/saas/guardians/'+encodeURIComponent(g.id)+'/home-invite',{method:'POST'});
      const link=crmHomeInviteUrl(d.inviteToken),expires=crmDateLabel(d.expiresAt);body.innerHTML=`<div class="home-invite-summary"><div><span>연결 보호자</span><b>${crmEscape(g.name)}</b></div><div><span>연결 환자</span><b>${(g.patients||[]).length}마리</b></div><div><span>확인 번호</span><b>휴대전화 끝 ${crmEscape(d.phoneLast4||'----')}자리</b></div><div><span>유효기간</span><b>${crmEscape(expires)}까지</b></div></div><label class="field-label" for="crmHomeInviteLink">보호자에게 전달할 초대 링크</label><div class="home-invite-link-row"><input id="crmHomeInviteLink" class="input" readonly value="${crmEscape(link)}"><button class="btn btn-secondary" type="button" id="crmHomeInviteOpen">미리보기</button></div><p class="home-invite-notice">이 링크는 72시간 동안 한 번만 사용할 수 있습니다. 반드시 해당 보호자에게만 전달하세요.</p>`;
      $crm('crmHomeInviteOpen')?.addEventListener('click',()=>window.open(link,'_blank','noopener'));copy.classList.remove('hidden');revoke.classList.remove('hidden');copy.onclick=async()=>{const ok=await crmCopyText(link);crmStatus('crmHomeInviteStatus',ok?'초대 링크를 복사했습니다. 보호자에게 전달해주세요.':'링크를 복사하지 못했습니다. 입력칸을 길게 눌러 복사해주세요.',ok?'ok':'error');};revoke.onclick=async()=>{if(!confirm('현재 초대 링크를 취소할까요? 취소하면 보호자가 더 이상 사용할 수 없습니다.'))return;try{if(!(typeof saasMode!=='undefined'&&saasMode==='demo'))await crmApi('/saas/guardians/'+encodeURIComponent(g.id)+'/home-invite',{method:'DELETE'});crmDialog('crmHomeInviteDialog',false);await crmLoad();await crmSelectGuardian(g.id);toast('CARESTEP HOME 초대를 취소했습니다.');}catch(e){crmStatus('crmHomeInviteStatus',e.message||'초대를 취소하지 못했습니다.','error');}};
      g.homeStatus='invited';crmState.selectedGuardian.homeStatus='invited';crmRenderList();
    }catch(e){body.innerHTML=`<div class="home-invite-error"><b>초대 링크를 만들 수 없습니다</b><p>${crmEscape(e.message||'잠시 후 다시 시도해주세요.')}</p></div>`;crmStatus('crmHomeInviteStatus',e.message||'초대 링크를 만들지 못했습니다.','error');}
  }

  function crmOpenGuardian(g=null){if(!crmAuthReady())return;$crm('crmGuardianForm').reset();$crm('crmGuardianId').value=g?.id||'';$crm('crmGuardianName').value=g?.name||'';$crm('crmGuardianPhone').value=g?.phone||'';$crm('crmGuardianMemo').value=g?.memo||'';$crm('crmGuardianHomeStatus').value=g?.homeStatus||'not_invited';$crm('crmGuardianConsent').checked=!!g;$crm('crmGuardianDialogTitle').textContent=g?'보호자 정보 수정':'새 보호자 등록';crmStatus('crmGuardianStatus');crmDialog('crmGuardianDialog');}
  function crmFormatPhone(v=''){const n=String(v||'').replace(/\D/g,'').slice(0,11);if(n.length<=3)return n;if(n.length<=7)return `${n.slice(0,3)}-${n.slice(3)}`;return `${n.slice(0,3)}-${n.slice(3,n.length===10?6:7)}-${n.slice(n.length===10?6:7)}`;}
  async function crmQualityCheck(kind,id,body){if(typeof saasMode!=='undefined'&&saasMode==='demo')return {warnings:[],candidates:[],normalized:{phone:crmFormatPhone(body.phone||'')}};return crmApi('/saas/data-quality/check',{method:'POST',body:JSON.stringify({kind,id,...body})});}
  function crmQualityMessage(d){const rows=[];(d.warnings||[]).forEach(x=>rows.push(`• ${x}`));(d.candidates||[]).forEach(x=>rows.push(`• 중복 후보: ${x.name}${x.guardianName?` / 보호자 ${x.guardianName}`:''}${x.phone?` / ${x.phone}`:''} (${x.reason})`));return rows.join('\n');}
  async function crmRefreshAfterSaved(guardianId,patientId,scope){
    await crmLoad(true);if(!crmScopeCurrent(scope))return false;
    if(crmState.error||!crmState.loaded)throw Error('목록 조회 실패');
    crmState.selectedPatientId=patientId||'';
    if(!await crmSelectGuardian(guardianId))throw Error('보호자 상세 조회 실패');
    if(!crmScopeCurrent(scope))return false;$crm('crmSavedRefreshNotice')?.remove();return true;
  }
  function crmRegistrationAllowed(){
    return typeof saasMode!=='undefined'&&saasMode==='auth'&&crmAuthReady(false)&&typeof saasPermission==='function'&&
      saasPermission('patients.edit',true)&&saasPermission('patients.read',true);
  }
  function crmRegistrationCurrent(flow){
    return !!flow&&crmRegistration===flow&&crmScopeCurrent(flow.scope)&&crmRegistrationAllowed();
  }
  async function crmRegisterPatient(guardian=null,{resume=false,entry=null}={}){
    if(!crmRegistrationAllowed())throw Object.assign(Error('환자 등록 권한을 확인해주세요.'),{status:403});
    const scope=crmSyncScope();
    if(guardian&&!crmCanonicalId(guardian.id))throw Error('연결할 보호자를 다시 선택해주세요.');
    if(resume&&guardian){
      const detail=await crmApi('/saas/guardians/'+encodeURIComponent(guardian.id),{method:'GET'});
      if(!crmScopeCurrent(scope)||!crmRegistrationAllowed())throw Object.assign(Error('환자 등록 권한을 다시 확인해주세요.'),{status:403});
      if(detail.guardian?.id!==guardian.id)throw Error('저장한 보호자 정보를 다시 확인해주세요.');
      guardian=detail.guardian;
    }
    if(!scope||crmRegistration||crmSaving||['crmGuardianDialog','crmPatientDialog'].some(id=>$crm(id)?.open))
      throw Error('열려 있는 환자·보호자 등록을 먼저 마쳐주세요.');
    return new Promise(resolve=>{
      const dialog=guardian?'crmPatientDialog':entry?'crmEntryGuardianDialog':'crmGuardianDialog';
      const flow=crmRegistration={scope,guardian,resolve,rememberGuardian:resume,dialog,entry};
      if(guardian)crmOpenRegistrationPatient(flow);
      else if(entry)crmOpenEntryGuardian(flow);
      else crmOpenGuardian();
    });
  }
  async function crmRegisterPatientFromEntry(owner,draft={},options={}){
    const scope=crmScopeKey(),saved=crmEntryContinuations.get(owner);
    const entry={draft,clinicalSpecies:!!options.clinicalSpecies};
    let result;
    if(saved?.scope===scope){
      try{result=await crmRegisterPatient(saved.guardian,{resume:true,entry});}
      catch(error){
        const code=Number(error.status||error.statusCode||0);
        if(code!==404){
          if(code===401||code===403)throw error;
          throw Error('저장한 보호자를 불러오지 못했습니다. 같은 보호자로 다시 시도할 수 있습니다.');
        }
        crmEntryContinuations.delete(owner);
        result=await crmRegisterPatient(null,{entry:{...entry,notice:'저장한 보호자를 찾을 수 없습니다. 보호자를 다시 검색해주세요.'}});
      }
    }else result=await crmRegisterPatient(null,{entry});
    if(result?.resumeGuardian){
      crmEntryContinuations.set(owner,{scope,guardian:result.resumeGuardian});
      return result;
    }
    if(result?.id)crmEntryContinuations.delete(owner);
    return result;
  }
  function crmOpenEntryGuardian(flow){
    const dialog=document.createElement('dialog');
    dialog.id=flow.dialog;dialog.className='patient-crm-dialog cs-registration-dialog cs-registration-picker';
    dialog.setAttribute('aria-labelledby','crmEntryGuardianTitle');
    dialog.innerHTML=`
      <form class="patient-crm-dialog-card">
        <header class="patient-crm-dialog-head">
          <div><h2 id="crmEntryGuardianTitle">새 환자 등록 · 보호자 선택</h2><p>기존 보호자를 검색하거나 새 보호자를 등록하세요.</p></div>
          <button type="button" class="patient-crm-close" data-entry-cancel aria-label="닫기">×</button>
        </header>
        <div class="cs-registration-body">
          <div class="cs-registration-search">
            <div>
              <label class="field-label" for="crmEntryGuardianQuery">보호자명 또는 연락처</label>
              <input id="crmEntryGuardianQuery" class="input" type="search" maxlength="100" autocomplete="off" enterkeyhint="search">
            </div>
            <button type="submit" class="btn btn-primary">보호자 검색</button>
          </div>
          <p class="patient-crm-status" role="status" data-entry-guardian-status></p>
          <div class="cs-registration-results" data-entry-guardian-results></div>
        </div>
        <footer class="patient-crm-dialog-actions">
          <button type="button" class="btn btn-ghost" data-entry-cancel>작성으로 돌아가기</button>
          <button type="button" class="btn btn-secondary" data-entry-new-guardian>새 보호자 등록</button>
        </footer>
      </form>`;
    const form=dialog.querySelector('form'),input=dialog.querySelector('input'),status=dialog.querySelector('[data-entry-guardian-status]'),results=dialog.querySelector('[data-entry-guardian-results]');
    const draft=flow.entry.draft;
    input.value=draft.guardianPhone||draft.guardianName||'';
    function showStatus(message,error=false){
      status.textContent=message;status.classList.toggle('error',error);
    }
    showStatus(flow.entry.notice||'',!!flow.entry.notice);
    let request=0;
    const current=()=>dialog.open&&crmRegistrationCurrent(flow)&&flow.dialog===dialog.id;
    function close(){crmDialog(dialog.id,false,true);}
    dialog.addEventListener('close',()=>{if(crmRegistration?.dialog===dialog.id)crmFinishRegistration();dialog.remove();});
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    dialog.querySelectorAll('[data-entry-cancel]').forEach(button=>button.onclick=close);
    dialog.querySelector('[data-entry-new-guardian]').onclick=()=>{
      if(!current())return;
      flow.dialog='crmGuardianDialog';close();
      crmOpenGuardian();
      $crm('crmGuardianName').value=String(draft.guardianName||'').slice(0,60);
      $crm('crmGuardianPhone').value=crmFormatPhone(draft.guardianPhone);
      crmState.dialogBaseline.value=crmDraftValue($crm('crmGuardianDialog'));
    };
    input.oninput=()=>{request++;showStatus('');results.replaceChildren();};
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!current())return;
      const q=input.value.trim(),token=++request;
      results.replaceChildren();
      if(!q){showStatus('검색어를 입력해주세요.',true);return;}
      showStatus('보호자 검색 중…');
      try{
        const data=await crmApi('/saas/patient-directory?'+new URLSearchParams({q,active:'all',pageSize:'20',page:'1'}));
        if(!current()||token!==request)return;
        const guardians=(data.guardians||[]).filter(guardian=>crmCanonicalId(guardian?.id)&&guardian.name);
        showStatus(guardians.length?'환자와 연결할 보호자를 선택하세요.':'검색 결과가 없습니다. 다른 이름이나 연락처로 검색하거나 새 보호자를 등록하세요.');
        for(const guardian of guardians){
          const button=document.createElement('button');
          button.type='button';button.className='btn btn-secondary';
          const name=document.createElement('strong'),phone=document.createElement('span');
          name.textContent=guardian.name;phone.textContent=guardian.phone||'연락처 미입력';
          button.setAttribute('aria-label',name.textContent+' · '+phone.textContent);
          button.append(name,phone);
          button.onclick=()=>{if(!current()||token!==request)return;crmContinueRegistration(flow,guardian);};
          results.append(button);
        }
      }catch(error){if(current()&&token===request)showStatus(error.message||'보호자 검색에 실패했습니다. 다시 시도해주세요.',true);}
    };
    document.body.append(dialog);crmDialog(dialog.id);
    input.focus();
    if(input.value&&!flow.entry.notice)form.requestSubmit();
  }
  function crmFinishRegistration(patient=null,created=true){
    const flow=crmRegistration;
    crmRegistration=null;
    if(!flow)return;
    const guardian=flow.guardian;
    const resumeGuardian=!patient&&flow.rememberGuardian&&guardian?.id&&flow.scope===crmScopeKey()&&crmRegistrationAllowed()?
      {id:guardian.id,name:guardian.name}:null;
    flow.resolve(patient?{...patient,guardianName:guardian?.name||'',guardianPhone:guardian?.phone||'',created}:resumeGuardian?{resumeGuardian}:null);
  }
  function crmContinueRegistration(flow,guardian,rememberGuardian=false){
    if(!crmRegistrationCurrent(flow)||!guardian?.id)throw Error('보호자를 확인하지 못했습니다. 등록 권한과 보호자 정보를 확인해주세요.');
    const previous=flow.dialog;
    flow.guardian=guardian;flow.rememberGuardian=rememberGuardian;flow.dialog='crmPatientDialog';
    crmState.dirty=false;crmDialog(previous,false,true);
    crmOpenRegistrationPatient(flow);
  }
  function crmOpenRegistrationPatient(flow){
    const {guardian,entry}=flow;
    crmOpenPatient(null,guardian.id,guardian);
    if(!entry)return;
    const draft=entry.draft;
    const quickSex=String(draft.sex||'').split(':');
    $crm('crmPatientName').value=String(draft.name||'').slice(0,60);
    const species=$crm('crmPatientSpecies');
    if(entry.clinicalSpecies)species.querySelector('[value="other"]').disabled=true;
    if([...species.options].some(option=>option.value===draft.species&&!option.disabled))species.value=draft.species;
    else{
      const placeholder=new Option('동물종 선택','');
      species.prepend(placeholder);species.value='';species.required=true;
      const dialog=$crm('crmPatientDialog');
      dialog.addEventListener('close',()=>{placeholder.remove();species.required=false;},{once:true});
    }
    if(entry.clinicalSpecies)$crm('crmPatientDialog').addEventListener('close',()=>{species.querySelector('[value="other"]').disabled=false;},{once:true});
    $crm('crmPatientBreed').value=String(draft.breed||'').slice(0,80);
    $crm('crmPatientBirthDate').value=draft.birthDate||'';
    $crm('crmPatientSex').value=['male','female'].includes(quickSex[0])?quickSex[0]:'unknown';
    const neutered=String(draft.neutered||quickSex[1]||'');
    $crm('crmPatientNeutered').value=['yes','no'].includes(neutered)?neutered:'unknown';
    const weight=Number(draft.weight);
    if(weight>=0.01&&weight<=200)$crm('crmPatientWeight').value=weight;
    crmBreedPaintHint();
    crmState.dialogBaseline.value=crmDraftValue($crm('crmPatientDialog'));
  }
  async function crmUseRegisteredDuplicate(flow,candidate){
    const detail=await crmApi('/saas/guardians/'+encodeURIComponent(candidate.guardianId),{method:'GET'});
    if(!crmRegistrationCurrent(flow))return;
    const patient=detail.guardian?.id===flow.guardian?.id&&(detail.patients||[]).find(item=>item.id===candidate.patientId&&item.guardianId===flow.guardian.id);
    if(!patient||patient.active===false||patient.active===0)throw Error('관리 중인 기존 환자를 확인하지 못했습니다. 환자 목록에서 상태를 확인해주세요.');
    crmState.dirty=false;crmDialog('crmPatientDialog',false,true);
    crmFinishRegistration(patient,false);
  }
  function crmSavedRefreshNotice(guardianId,patientId,scope,name=''){
    if(!crmScopeCurrent(scope))return;$crm('crmSavedRefreshNotice')?.remove();
    const box=document.createElement('div');box.id='crmSavedRefreshNotice';box.className='clinic-sync-status';box.setAttribute('role','status');
    const message=document.createElement('span');message.textContent=(name?'“'+name+'”의 ':'')+'저장은 완료됐습니다. 후속 조회만 실패했습니다. 다시 등록하지 말고 조회를 다시 시도해주세요.';
    const retry=document.createElement('button');retry.type='button';retry.className='btn btn-secondary';retry.textContent='저장된 정보 다시 조회';retry.onclick=async()=>{if(!crmScopeCurrent(scope))return;retry.disabled=true;try{await crmRefreshAfterSaved(guardianId,patientId,scope);}catch{message.textContent='저장 완료 · 조회 재시도 실패. 입력 내용을 다시 저장하지 마세요.';}finally{retry.disabled=false;}};
    box.append(message,retry);$crm('patients')?.prepend(box);toast(message.textContent);
  }
  async function crmSaveGuardian(e){e.preventDefault();if(crmSaving)return;const scope=crmScopeKey(),flow=crmRegistration?.dialog==='crmGuardianDialog'?crmRegistration:null;if(flow&&!crmRegistrationCurrent(flow)){crmStatus('crmGuardianStatus','보호자 등록 권한을 확인해주세요.','error');return;}let saved=null;const id=$crm('crmGuardianId').value,body={name:$crm('crmGuardianName').value.trim(),phone:crmFormatPhone($crm('crmGuardianPhone').value),memo:$crm('crmGuardianMemo').value.trim(),homeStatus:$crm('crmGuardianHomeStatus').value,consentConfirmed:!!$crm('crmGuardianConsent').checked};if(!body.name){crmStatus('crmGuardianStatus','보호자명을 입력해주세요.','error');return;}if(!body.consentConfirmed){crmStatus('crmGuardianStatus','개인정보 저장 안내와 병원의 수집 근거 확인이 필요합니다.','error');return;}const btn=$crm('crmGuardianSave');btn.disabled=true;crmSaving=true;try{const quality=await crmQualityCheck('guardian',id,body);if(flow&&!crmRegistrationCurrent(flow))return;if(quality.normalized?.phone){body.phone=quality.normalized.phone;$crm('crmGuardianPhone').value=body.phone;}const exact=(quality.candidates||[]).find(x=>x.exactPhone);if(exact&&!id){if((flow?.entry||crmState.dirty)&&!confirm(flow?'같은 번호의 기존 보호자에게 환자를 등록할까요?':'현재 입력을 닫고 기존 보호자 정보를 열까요?'))return;if(flow){crmContinueRegistration(flow,{id:exact.guardianId,name:exact.name,phone:exact.phone});return;}crmState.dirty=false;crmStatus('crmGuardianStatus',`같은 번호의 보호자 “${exact.name}”가 있습니다. 기존 보호자를 열었습니다.`,'error');crmDialog('crmGuardianDialog',false,true);await crmLoad();await crmSelectGuardian(exact.guardianId);return;}const warning=crmQualityMessage(quality);if(warning&&!confirm(`정보 품질 확인\n\n${warning}\n\n그래도 저장할까요?`))return;if(!crmScopeCurrent(scope)||flow&&!crmRegistrationCurrent(flow))return;const d=await crmApi(id?'/saas/guardians/'+encodeURIComponent(id):'/saas/guardians',{method:id?'PUT':'POST',body:JSON.stringify(body)});if(!crmScopeCurrent(scope))return;if(!d?.guardian?.id)throw Error('저장 결과 확인 필요 · 목록을 조회해주세요.');saved=d.guardian;if(flow){crmSearchCache.clear();crmContinueRegistration(flow,saved,true);return;}crmState.dirty=false;crmDialog('crmGuardianDialog',false,true);crmState.selectedGuardian={...d.guardian,patients:crmState.selectedGuardian?.id===d.guardian.id?(crmState.selectedGuardian.patients||[]):[]};await crmRefreshAfterSaved(d.guardian.id,'',scope);if(typeof toast==='function')toast(id?'보호자 정보를 수정했습니다.':'보호자를 등록했습니다. 이어서 환자를 등록할 수 있습니다.');}catch(err){if(!crmScopeCurrent(scope))return;if(saved)crmSavedRefreshNotice(saved.id,'',scope,saved.name||body.name);else crmStatus('crmGuardianStatus',err.message||'저장 결과를 확인하지 못했습니다.','error');}finally{btn.disabled=false;crmSaving=false;}}
  function crmOpenPatient(p=null,guardianId='',registrationGuardian=null){if(!crmAuthReady())return;if(!crmState.rows.length&&!p&&!guardianId&&!crmState.selectedGuardian){if(typeof toast==='function')toast('보호자를 먼저 등록해주세요.');crmOpenGuardian();return;}$crm('crmPatientForm').reset();$crm('crmPatientId').value=p?.id||'';$crm('crmPatientHomeState').hidden=!p;$crm('crmPatientHomeState').dataset.expectedActive=String(p?.active!==false&&p?.active!==0);$crm('crmPatientForm').querySelector('[name=crmPatientActive][value='+((p?.active===false||p?.active===0)?'inactive':'active')+']').checked=true;const currentGuardianId=p?.guardianId||guardianId||crmState.selectedGuardian?.id||crmState.rows[0]?.id||'';const guardianOptions=registrationGuardian?[registrationGuardian]:[...crmState.rows];if(currentGuardianId&&!guardianOptions.some(g=>String(g.id)===String(currentGuardianId))){const existing=String(crmState.selectedGuardian?.id)===String(currentGuardianId)?crmState.selectedGuardian:String(activeCrmPatient?.guardianId)===String(currentGuardianId)?activeCrmPatient.guardian:{id:currentGuardianId,name:'현재 연결 보호자',phone:''};guardianOptions.unshift(existing);}$crm('crmPatientGuardian').innerHTML=guardianOptions.map(g=>`<option value="${crmEscape(g.id)}">${crmEscape(g.name)} · ${crmEscape(g.phone||'번호 없음')}</option>`).join('');$crm('crmPatientGuardian').value=currentGuardianId;$crm('crmPatientName').value=p?.name||'';$crm('crmPatientSpecies').value=p?.species||'dog';$crm('crmPatientBreed').value=p?.breed||'';$crm('crmPatientSex').value=p?.sex||'unknown';$crm('crmPatientBirthDate').value=p?.birthDate||'';$crm('crmPatientNeutered').value=p?.neutered||'unknown';$crm('crmPatientWeight').value=p?.latestWeightKg||'';$crm('crmPatientConditions').value=p?.mainConditions||'';$crm('crmPatientNotes').value=p?.notes||'';$crm('crmPatientDialogTitle').textContent=p?'환자 정보 수정':'새 환자 등록';crmStatus('crmPatientStatus');crmBreedOpen(false);crmBreedPaintHint();crmDialog('crmPatientDialog');}
  async function crmSavePatient(e){e.preventDefault();if(crmSaving)return;const scope=crmScopeKey(),flow=crmRegistration?.dialog==='crmPatientDialog'?crmRegistration:null;if(flow&&!crmRegistrationCurrent(flow)){crmStatus('crmPatientStatus','환자 등록 권한을 확인해주세요.','error');return;}let saved=null;const id=$crm('crmPatientId').value,species=$crm('crmPatientSpecies').value,breedRaw=$crm('crmPatientBreed').value.trim(),breedMatch=crmBreedExact(breedRaw,species),body={guardianId:$crm('crmPatientGuardian').value,name:$crm('crmPatientName').value.trim(),species,breed:breedMatch?.name||breedRaw,sex:$crm('crmPatientSex').value,birthDate:$crm('crmPatientBirthDate').value,neutered:$crm('crmPatientNeutered').value,latestWeightKg:$crm('crmPatientWeight').value,mainConditions:$crm('crmPatientConditions').value.trim(),notes:$crm('crmPatientNotes').value.trim()};if(id){body.active=$crm('crmPatientForm').querySelector('[name=crmPatientActive]:checked').value==='active';body.expectedActive=$crm('crmPatientHomeState').dataset.expectedActive==='true';if(body.active!==body.expectedActive&&!confirm(body.active?'다시 관리 대상으로 변경하면 연결 보호자에게 기존 공개 기록과 남은 일정이 표시됩니다. 관리 대상으로 변경할까요?':'이 환자를 모든 연결 보호자의 HOME에서 숨기고 새 알림 대상에서 제외할까요? 병원 기록과 연결은 보존됩니다.'))return;}if(!body.guardianId||!body.name){crmStatus('crmPatientStatus','보호자와 환자명을 입력해주세요.','error');return;}if(flow&&body.guardianId!==flow.guardian?.id){crmStatus('crmPatientStatus','선택한 보호자를 다시 확인해주세요.','error');return;}const btn=$crm('crmPatientSave'),saveLabel=btn.textContent;btn.disabled=true;btn.textContent='저장 중…';btn.setAttribute?.('aria-busy','true');crmSaving=true;try{const quality=await crmQualityCheck('patient',id,body),exact=(quality.candidates||[]).find(x=>x.exactPatient);if(flow&&!crmRegistrationCurrent(flow))return;if(exact&&!id){if((flow?.entry||crmState.dirty)&&!confirm(flow?'같은 보호자의 기존 환자를 선택할까요?':'현재 입력을 닫고 기존 환자 정보를 열까요?'))return;if(flow){await crmUseRegisteredDuplicate(flow,exact);return;}crmState.dirty=false;crmDialog('crmPatientDialog',false,true);await crmLoad();crmState.selectedPatientId=exact.patientId;await crmSelectGuardian(exact.guardianId);toast(`같은 보호자의 “${exact.name}” 환자를 열었습니다.`);return;}const warning=crmQualityMessage(quality);if(warning&&!confirm(`환자 정보 품질 확인\n\n${warning}\n\n그래도 저장할까요?`))return;if(!crmScopeCurrent(scope)||flow&&!crmRegistrationCurrent(flow))return;const d=await crmApi(id?'/saas/patients/'+encodeURIComponent(id):'/saas/patients',{method:id?'PUT':'POST',body:JSON.stringify(body)});if(!crmScopeCurrent(scope))return;if(!d?.patient?.id)throw Error('저장 결과 확인 필요 · 목록을 조회해주세요.');saved=d.patient;if(breedMatch)crmBreedRemember(species,breedMatch.name);crmState.dirty=false;crmDialog('crmPatientDialog',false,true);if(flow){crmSearchCache.clear();crmFinishRegistration(crmRegistrationCurrent(flow)&&saved.guardianId===flow.guardian?.id?saved:null);return;}crmState.selectedPatientId=d.patient.id;if(d.patient.active===false){crmState.active='all';if($crm('patientCrmActive'))$crm('patientCrmActive').value='all';}if(activeCrmPatient?.patientId===d.patient.id)activeCrmPatient={...activeCrmPatient,patient:d.patient};crmState.workspace=null;await crmRefreshAfterSaved(d.patient.guardianId,d.patient.id,scope);if(typeof toast==='function')toast(id?'환자 정보를 수정했습니다.':'환자를 등록했습니다.');}catch(err){if(!crmScopeCurrent(scope))return;if(saved)crmSavedRefreshNotice(saved.guardianId,saved.id,scope,saved.name||body.name);else crmStatus('crmPatientStatus',err.message||'저장 결과를 확인하지 못했습니다.','error');}finally{crmSaving=false;btn.disabled=false;btn.textContent=saveLabel;btn.removeAttribute?.('aria-busy');}}
  function crmImpactText(i={}){return `연결 환자 ${i.patients||0}마리 · HOME 연결 ${i.activeHomeLinks||0}건 · 예정 후속관리 ${i.scheduledFollowups||0}건 · 타임라인 ${i.timelineEvents||0}건`;}
  async function crmDeleteGuardian(g){try{const d=await crmApi('/saas/guardians/'+encodeURIComponent(g.id)+'/deletion-impact',{method:'GET'});if(!confirm(`“${g.name}” 보호자를 삭제할까요?\n\n영향 범위: ${crmImpactText(d.impact)}\n\nHome 연결과 관련 기록도 삭제되며 되돌릴 수 없습니다.`))return;await crmApi('/saas/guardians/'+encodeURIComponent(g.id)+'?confirmImpact=1',{method:'DELETE'});crmState.selectedGuardian=null;await crmLoad();crmRenderDetail();if(typeof toast==='function')toast('보호자와 연결 환자 정보를 삭제했습니다.');}catch(e){if(typeof toast==='function')toast(e.message||'삭제하지 못했습니다.');}}
  async function crmDeletePatient(p){if(!p)return;try{const d=await crmApi('/saas/patients/'+encodeURIComponent(p.id)+'/deletion-impact',{method:'GET'});if(!confirm(`“${p.name}” 환자를 삭제할까요?\n\n영향 범위: ${crmImpactText(d.impact)}\n\nHome 연결과 관련 기록도 삭제되며 되돌릴 수 없습니다.`))return;await crmApi('/saas/patients/'+encodeURIComponent(p.id)+'?confirmImpact=1',{method:'DELETE'});crmState.selectedPatientId='';await crmLoad();if(crmState.selectedGuardian)await crmSelectGuardian(crmState.selectedGuardian.id);if(typeof toast==='function')toast('환자 정보를 삭제했습니다.');}catch(e){if(typeof toast==='function')toast(e.message||'삭제하지 못했습니다.');}}
  async function crmFindAndMergeDuplicate(){
    const g=crmState.selectedGuardian,p=(g?.patients||[]).find(x=>x.id===crmState.selectedPatientId),kind=p?'patient':'guardian',item=p||g;
    if(!item)return;if(typeof saasMode!=='undefined'&&saasMode==='demo'){toast('중복 병합은 로그인 후 사용할 수 있습니다.');return;}
    const scope=crmScopeKey();try{
      const body=kind==='patient'?{guardianId:g.id,name:p.name,species:p.species,breed:p.breed,birthDate:p.birthDate,latestWeightKg:p.latestWeightKg}:{name:g.name,phone:g.phone};
      const d=await crmQualityCheck(kind,item.id,body);if(!crmScopeCurrent(scope))return;
      if(!d.candidates?.length){toast('병합할 중복 후보가 없습니다.');return;}
      const c=await window.ClinicReliability.chooseMerge({kind,item,candidates:d.candidates,guardian:g});
      if(!c||!crmScopeCurrent(scope))return;
      const targetId=kind==='patient'?c.patientId:c.guardianId;
      if(!confirm(`최종 확인: “${item.name}”을 “${c.name}”에 병합할까요? 이 작업은 되돌릴 수 없습니다.`))return;
      await crmApi(`/saas/${kind==='patient'?'patients':'guardians'}/${encodeURIComponent(item.id)}/merge`,{method:'POST',body:JSON.stringify({targetId})});
      if(!crmScopeCurrent(scope))return;crmState.selectedPatientId='';await crmLoad();await crmSelectGuardian(kind==='guardian'?targetId:c.guardianId);toast('병합 결과를 새로 조회했습니다.');
    }catch(e){toast(e.message||'병합 결과 확인 필요 · 재시도 전에 환자 기록을 새로 조회해주세요.');}
  }
  function crmSyncFollowupPhone(options={}){const input=$crm('messagingRecipientPhone'),phone=String(activeCrmPatient?.guardian?.phone||'').trim();if(!input||!phone)return false;if(options.force||!String(input.value||'').trim())input.value=phone;return true;}
  function crmUsePatient(p,g,options={}){if(!p||!g)return;if(activeCrmPatient?.patientId!==p.id||activeCrmPatient?.guardianId!==g.id)window.invalidatePatientOutputs?.();activeCrmPatient={patientId:p.id,guardianId:g.id,patient:p,guardian:g};crmState.selectedPatientId=p.id;if($crm('patientName'))$crm('patientName').value=p.name||'';if($crm('guardianName'))$crm('guardianName').value=g.name||'';crmSyncFollowupPhone({force:true});if($crm('caseProcedure')&&!$crm('caseProcedure').value&&p.mainConditions)$crm('caseProcedure').value=p.mainConditions;if($crm('dischargeDate')&&!$crm('dischargeDate').value)$crm('dischargeDate').value=window.ClinicReliability.today();try{readCaseInfoFromForm();caseInfo.patientId=p.id;caseInfo.guardianId=g.id;caseInfo.latestWeightKg=p.latestWeightKg||'';currentCasePhase='editing';renderGlobalCaseBadge();renderBuilder();updateReadiness();crmPaintBuilderSelection();if(!options.stay)go('builder');setWizardStep(1);toast(`${p.name} 환자 정보를 자료 작성에 불러왔습니다.`);}catch(e){console.error(e);}}
  function crmPaintBuilderSelection(){const el=$crm('crmBuilderSelection');if(!el)return;if(!activeCrmPatient){el.classList.add('hidden');el.innerHTML='';return;}const {patient,guardian}=activeCrmPatient;el.classList.remove('hidden');el.innerHTML=`<span><b>자료 작성 환자</b> · ${crmEscape(patient.name)} / 보호자 ${crmEscape(guardian.name)}${patient.latestWeightKg?` / ${crmEscape(patient.latestWeightKg)}kg`:''}</span><button type="button" id="crmBuilderUnlink">자료 작성 환자 선택 취소</button>`;$crm('crmBuilderUnlink')?.addEventListener('click',()=>{activeCrmPatient=null;if(caseInfo){delete caseInfo.patientId;delete caseInfo.guardianId;delete caseInfo.latestWeightKg;}crmPaintBuilderSelection();toast('자료 작성 환자 선택을 취소했습니다. 현재 입력값은 유지됩니다.');});}
  function crmOpenPicker(){go('patients');setTimeout(()=>{$crm('patientCrmSearch')?.focus();},50);}
  function crmOpen(){crmRenderMetrics();crmRenderRecent();crmRenderDetail();Promise.resolve(crmLoad(false)).then(crmRestoreListPosition); }
  function crmFindCurrentRecent(patientId,guardianId,scope){if(!crmScopeCurrent(scope))return null;const rows=Array.isArray(crmState.patients)?crmState.patients:[];const matches=rows.filter(x=>crmCanonicalId(x.id)===patientId&&crmCanonicalId(x.guardianId||x.guardian_id)===guardianId);return matches.length===1?matches[0]:null;}
  async function crmOpenPatientRecord(guardianId,patientId,{fromDirectory}={}){
    patientId=crmCanonicalId(patientId);guardianId=crmCanonicalId(guardianId);
    if(!patientId||!guardianId||fromDirectory&&!fromDirectory())return false;
    if(crmState.dirty&&!confirm('저장하지 않은 변경을 버리고 이동할까요?'))return false;
    const scope=crmSyncScope();
    if(!scope||!crmAuthReady(false))return false;
    const revision=fromDirectory?crmWorkspaceRevision:++crmWorkspaceRevision;
    const valid=()=>revision===crmWorkspaceRevision&&crmScopeCurrent(scope)&&(!fromDirectory||fromDirectory());
    if(!fromDirectory){
      crmGuardianRevision++;crmGuardianAbort?.abort();
      crmState.workspaceFromHome=false;
      go('patients');
      crmState.selectedPatientId=patientId;crmState.selectedGuardian=null;
      crmState.workspace=null;crmState.workspaceLoading=true;crmRenderDetail();
    }
    try{
      const d=await crmApi('/saas/patients/'+encodeURIComponent(patientId)+'/workspace',{method:'GET'});
      if(!valid())return false;
      if(!d||d.ok!==true||crmCanonicalId(d.patient?.id)!==patientId||crmCanonicalId(d.guardian?.id)!==guardianId)throw Error('PATIENT_RELATION_UNCONFIRMED');
      const p=d.patient,g=d.guardian;
      if((fromDirectory&&p.active===false)||p.isActive===false||p.isActive===0||p.status==='inactive'){
        if(!fromDirectory)toast('관리 제외 환자입니다. 현재 병원 검색에서 상태를 확인하거나 최근 기록을 삭제해주세요.');
        return false;
      }
      if(fromDirectory){
        crmWorkspaceRevision++;crmGuardianRevision++;crmGuardianAbort?.abort();
        crmState.workspaceFromHome=true;
        window.ClinicHomeDirectory.show('patients');
      }
      crmState.selectedPatientId=p.id;crmState.selectedGuardian={...g,patients:[p]};
      crmState.workspace=d;crmState.dirty=false;crmRememberPatient(p,g);crmRenderList();
      if(fromDirectory){crmState.workspaceLoading=false;crmRenderDetail();}
      return true;
    }catch{
      if(!fromDirectory&&valid()){
        const match=crmFindCurrentRecent(patientId,guardianId,scope);
        toast(match?'현재 목록에서 같은 환자를 찾았지만 상세 연결이 확인되지 않았습니다. 자동으로 다시 조회하지 않습니다.':'현재 병원 목록에서도 환자를 찾지 못했습니다. 최근 기록의 삭제 버튼으로 제거해주세요.');
      }
      return false;
    }finally{
      if(!fromDirectory&&valid()){crmState.workspaceLoading=false;crmRenderDetail();}
    }
  }
  async function crmQuickRecordFor(guardianId,patientId,type='weight'){
    if(!await crmOpenPatientRecord(guardianId,patientId))return false;
    return crmOpenConfirmedQuick(guardianId,patientId,type);
  }
  async function crmOpenConfirmedQuick(guardianId,patientId,type){
    if(!['weight','vaccination','heartworm','visit'].includes(type))return false;
    const w=crmState.workspace;
    if(!w||crmCanonicalId(w.patient?.id)!==crmCanonicalId(patientId)||crmCanonicalId(w.guardian?.id)!==crmCanonicalId(guardianId))return false;
    if(typeof window.crmTimelineQuick!=='function')return false;
    await window.crmTimelineQuick(w.patient,w.guardian,type);return true;
  }
  function crmBind(){for(const id of ['crmGuardianDialog','crmPatientDialog']){const dialog=$crm(id);dialog?.addEventListener('cancel',e=>{e.preventDefault();crmDialog(id,false);});dialog?.addEventListener('close',()=>{if(crmRegistration?.dialog===id&&!dialog.open)crmFinishRegistration();});}window.addEventListener('beforeunload',e=>{if(crmRefreshDraft()||crmSaving){e.preventDefault();e.returnValue='';}});
    $crm('patientCrmRefresh')?.addEventListener('click',()=>crmLoad(true));$crm('patientCrmNewGuardian')?.addEventListener('click',()=>crmOpenGuardian());$crm('patientCrmNewPatient')?.addEventListener('click',()=>crmOpenPatient(null,crmState.selectedGuardian?.id||''));
    $crm('patientCrmSearch')?.addEventListener('input',e=>{clearTimeout(crmSearchTimer);crmState.query=e.target.value.trim();crmState.page=1;crmState.loading=true;crmRenderList();crmSearchTimer=setTimeout(()=>crmLoad(false),350);});$crm('patientCrmSearchClear')?.addEventListener('click',()=>{crmState.query='';crmState.page=1;$crm('patientCrmSearch').value='';crmLoad(false);});$crm('patientCrmActive')?.addEventListener('change',e=>{crmState.active=e.target.value;crmState.page=1;crmLoad(false);});$crm('patientCrmSort')?.addEventListener('change',e=>{crmState.sort=e.target.value;crmState.page=1;crmLoad(false);});
    $crm('crmGuardianForm')?.addEventListener('submit',crmSaveGuardian);$crm('crmGuardianForm')?.addEventListener('input',crmRefreshDraft);$crm('crmGuardianPhone')?.addEventListener('input',e=>{const at=e.target.selectionStart;e.target.value=crmFormatPhone(e.target.value);try{e.target.setSelectionRange(at,at)}catch{}});$crm('crmPatientForm')?.addEventListener('submit',crmSavePatient);$crm('crmPatientForm')?.addEventListener('input',crmRefreshDraft);document.querySelectorAll('[data-crm-dialog-close]').forEach(b=>b.addEventListener('click',()=>crmDialog(b.dataset.crmDialogClose,false)));
    $crm('crmPatientBreed')?.addEventListener('focus',crmBreedRender);$crm('crmPatientBreed')?.addEventListener('input',()=>{crmBreedPaintHint();crmBreedRender();});$crm('crmPatientBreed')?.addEventListener('keydown',crmBreedOnKeydown);$crm('crmPatientSpecies')?.addEventListener('change',crmBreedSpeciesChanged);$crm('crmBreedClear')?.addEventListener('click',()=>{const input=$crm('crmPatientBreed');if(input){input.value='';crmRefreshDraft();input.focus();crmBreedPaintHint();crmBreedRender();}});document.addEventListener('click',e=>{if(!e.target.closest('#crmBreedCombobox'))crmBreedOpen(false);});
    $crm('openPatientCrmPicker')?.addEventListener('click',crmOpenPicker);
    // Navigation and patient loading are handled by go() for static and dynamic shortcuts.
    window.addEventListener('carestep:consultation-updated',()=>{const p=crmState.selectedGuardian?.patients?.find(x=>x.id===crmState.selectedPatientId);if(p)crmLoadWorkspace(p,crmState.selectedGuardian);});
    for(const id of ['crmGuardianForm','crmPatientForm'])$crm(id)?.addEventListener('change',crmRefreshDraft);
    crmPaintBuilderSelection();
  }
  function crmMaterialContext(){
    crmSyncScope();if(crmState.workspaceLoading)return null;
    if(['builder','followup'].includes(document.querySelector('.view.active-view')?.id)&&activeCrmPatient)return {...activeCrmPatient,homeStatus:activeCrmPatient.guardian?.homeStatus||''};
    const d=crmState.workspace;if(d?.patient&&d?.guardian)return {patientId:d.patient.id,guardianId:d.guardian.id,patient:d.patient,guardian:d.guardian,homeStatus:d.home?.status||d.guardian.homeStatus||''};
    if(crmState.selectedGuardian&&crmState.selectedGuardian.id!==activeCrmPatient?.guardianId)return null;
    return activeCrmPatient?{...activeCrmPatient,homeStatus:activeCrmPatient.guardian?.homeStatus||''}:null;
  }
  async function crmPrepareMaterialPatient(){
    const scope=crmSyncScope(),context=crmMaterialContext();if(!scope||!context){crmOpenPicker();return false;}
    if(activeCrmPatient?.patientId===context.patientId&&activeCrmPatient?.guardianId===context.guardianId)return true;
    const originalWorkspace=crmState.workspace;
    if(typeof showCaseResetGuard!=='function'||!await showCaseResetGuard())return false;
    const current=crmMaterialContext();if(!crmScopeCurrent(scope)||current?.patientId!==context.patientId||current?.guardianId!==context.guardianId)return false;
    if(typeof forceNewCaseReset!=='function'||!forceNewCaseReset('','patients'))return false;
    crmState.workspace=originalWorkspace;crmState.selectedGuardian={...context.guardian,patients:[context.patient]};crmState.selectedPatientId=context.patientId;
    crmUsePatient(context.patient,context.guardian,{stay:true});crmRenderDetail();return true;
  }
  window.crmClinicalMaterials=async(c,step=1)=>{const scope=crmSyncScope();if(!scope||!c.patient.id)return false;const d=await crmApi('/saas/patients/'+encodeURIComponent(c.patient.id)+'/workspace',{method:'GET'});if(!crmScopeCurrent(scope)||d.patient?.id!==c.patient.id||!d.guardian?.id)throw Error('환자·보호자 연결을 확인해주세요.');if(!await showCaseResetGuard())return false;if(!crmScopeCurrent(scope))return false;if(!forceNewCaseReset('','library'))return false;crmUsePatient(d.patient,d.guardian,{stay:true});const fields={dischargeDate:window.ClinicReliability.today(),caseProcedure:c.title||'',recheckMode:c.followupDate?'custom':'',recheckManual:c.followupDate||''};for(const [id,value] of Object.entries(fields)){const el=$crm(id);if(el)el.value=value;}readCaseInfoFromForm();caseInfo.procedure=c.title||'';if(c.followupDate)caseInfo.recheckManual=c.followupDate;go('builder');setWizardStep(step);if(c.selectedMedications?.length){medications=c.selectedMedications.map(x=>({...blankMedication(),...x}));renderMedicationRows();updateMedicationPreview();updateReadiness();}window.ClinicConnections?.showMaterialReference(c);toast('환자와 진료명을 연결했습니다. 안내자료·복약 내용을 확인해주세요.');return true;};
  window.crmMaterialContext=crmMaterialContext;window.crmPrepareMaterialPatient=crmPrepareMaterialPatient;
  window.crmRegisterPatientFromEntry=crmRegisterPatientFromEntry;
  window.crmCanRegisterPatient=crmRegistrationAllowed;
  window.crmWorkspaceSelection=()=>crmState.workspace?{patientId:crmState.workspace.patient.id,guardianId:crmState.workspace.guardian.id}:null;window.crmOpenConfirmedQuick=crmOpenConfirmedQuick;window.crmRegisterPatient=crmRegisterPatient;window.crmOpen=crmOpen;window.crmLoad=crmLoad;window.crmUsePatient=crmUsePatient;window.crmOpenPatientRecord=crmOpenPatientRecord;window.crmQuickRecordFor=crmQuickRecordFor;window.crmSyncFollowupPhone=crmSyncFollowupPhone;window.crmApiRequest=crmApi;window.crmCurrentPatient=()=>{crmSyncScope();return activeCrmPatient;};window.crmClearPatientSelection=crmClearPatientSelection;window.crmUnifiedSearchItems=()=>crmState.rows.flatMap(g=>(g.patients||[]).map(p=>({type:'patient',id:p.id,guardianId:g.id,title:p.name||'환자',meta:`보호자 ${g.name||''} · ${String(g.phone||'').replace(/\D/g,'').slice(-4)||'번호 없음'} · ${p.breed||crmSpeciesLabel(p.species)}`,search:`${p.name||''} ${g.name||''} ${String(g.phone||'').replace(/\D/g,'').slice(-4)} ${p.breed||''} ${p.mainConditions||''}`})));
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',crmBind);else crmBind();
})();
