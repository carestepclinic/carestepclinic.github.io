/* One navigation tree over the existing views. Routes contain no clinical data. */
(function(g){
 'use strict';
 const practice={visitdraft:['진료 기록','진료노트','CARESTEP NOTE'],personnel:['병원 운영','직원 인사 관리'],attendance:['병원 운영','직원 근태 관리'],ledger:['진료 지원','수술대장'],consents:['진료 지원','진료 동의서'],bookings:['진료 지원','수술·검사 일정'],healthcheck:['진료 기록','건강검진 기록'],purchases:['병원 운영','물품 관리'],ops:['병원 운영','업무 체크리스트'],intake:['환자 관리','사전문진'],calc:['진료 지원','처방 계산'],ward:['진료 지원','입원 보드'],surgery:['진료 지원','마취 기록'],dental:['진료 기록','치과 기록'],neuro:['진료 기록','신경검사 기록'],chronic:['진료 기록','만성질환 기록'],ophthalmic:['진료 기록','안과 기록'],protocols:['진료 지원','진료 프로토콜']};
 const proWorkflowDescriptions={
  visitdraft:'진료 메모를 차트 초안과 보호자 안내 초안으로 정리합니다.',
  personnel:'직원별 인사카드, 계약 이력과 월별 급여를 관리합니다.',
  attendance:'직원 출퇴근을 기록하고 근무표, 휴가와 연차를 관리합니다.'
 };
 const aiMenus={
  visitdraft:{keys:['clinical.ai']},
  healthcheck:{keys:['clinical.ai','clinical.healthcheck.edit'],feature:'clinicalHealthcheck'},
  chronic:{keys:['clinical.ai','clinical.chronic.edit'],feature:'clinicalLabImport'},
  calc:{keys:['clinical.calculate'],feature:'clinicalCalculator'}
 };
 const views={dashboard:['','오늘 진료'],patients:['환자 관리','환자 목록'],library:['보호자 관리','보호자 안내자료'],builder:['보호자 관리','안내자료 작성'],followup:['보호자 관리','상담·후속관리'],training:['병원 운영','직원 교육'],pilot:['병원 운영','운영 통계'],settings:['설정·계정','병원 설정'],onboarding:['도움말·문의','처음 사용 설정'],voice:['도움말·문의','문의·요청']};
 const account={my:'내 계정',team:'직원·권한',billing:'요금제·구독',security:'보안·데이터',legal:'이용약관·개인정보'};
 const dailyShortcuts=[
  ['[data-tab="bookings"]','일정'],
  ['[data-view="followup"]','후속관리'],
  ['[data-tab="attendance"]','근태']
 ];
 const nav=document.querySelector('.clinic-navigation');let signature='';
 const availableNavItem=b=>!!b&&!b.hidden&&!b.classList.contains('saas-hidden')&&!b.classList.contains('role-ui-hidden');
 function accountAllowed(tab){if(!account[tab])return false;const manager=saasMode!=='auth'||['owner','admin'].includes(saasMe?.role);return tab==='team'?saasPermission('team.manage',manager):tab==='billing'?saasPermission('billing.manage',manager):true;}
 function practiceAllowed(tab){if(tab==='visitdraft')return (g.ClinicProAccess||g.ClinicProWorkflows)?.available(tab)===true;if(tab==='attendance'||tab==='personnel')return saasMode==='auth'&&!!saasMe&&(g.saasProWorkflow?.(tab==='personnel'?'staffPersonnel':'staffAttendance')??true);const can=k=>saasPermission(k,true),id=({surgery:'anesthesia',ward:'ward',protocols:'protocols',dental:'dental',neuro:'neuro',ophthalmic:'ophthalmic',chronic:'chronic',healthcheck:'healthcheck'})[tab];if(id)return can('clinical.'+id+'.read');if(tab==='ledger'||tab==='consents')return can('records.read');if(tab==='bookings')return can('operations.read');return tab==='purchases'?saasMode==='auth'&&!!saasMe&&can('purchases.read'):tab==='ops'?can('operations.read'):tab==='intake'?can('records.read'):tab==='calc'?can('clinical.calculate'):tab==='dental'?(can('records.read')&&can('patients.read')):['ward','surgery','protocols','neuro','ophthalmic','chronic','healthcheck'].includes(tab)&&can('materials.read')&&can('records.read')&&can('patients.read');}
 function lockedWorkflow(tab){
  const key=tab==='paycompare'?'personnel':tab;
  if(!Object.hasOwn(proWorkflowDescriptions,key)||saasMode!=='auth'||!saasMe||!saasCanView('practice'))return null;
  const ent=saasEntitlements(),plan=ent?.plan?.planCode||saasMe.clinic?.plan;
  if(ent?.accessBlocked||!['BASIC','PILOT'].includes(plan))return null;
  if(key==='visitdraft'&&!(g.ClinicProAccess||g.ClinicProWorkflows)?.allowed(key,{authenticated:true,plan:'PRO',can:permission=>clinicPermissionKeys(saasMe.permissions,saasMe.role).includes(permission)}))return null;
  return {key,plan};
 }
 function showPlanNotice(tab){
  const workflow=lockedWorkflow(tab);
  if(!workflow)return false;
  const {key,plan}=workflow,canCompare=accountAllowed('billing');
  const message=canCompare?'이 기능을 이용하려면 병원 요금제를 PRO 또는 ENTERPRISE로 변경해 주세요.':'이 기능은 PRO 또는 ENTERPRISE에서 제공됩니다. 이용을 원하시면 병원 관리자에게 문의해 주세요.';
  if(g.ClinicDialog?.notice){
   void g.ClinicDialog.notice({
    title:practice[key][1],context:'현재 요금제 · '+plan+'\n'+proWorkflowDescriptions[key],message,
    link:canCompare?{label:'요금제 비교',href:'https://carestep.kr/#pricing'}:null,
    valid:()=>lockedWorkflow(key)?.plan===plan&&accountAllowed('billing')===canCompare
   });
  }else g.toast?.(message);
  return true;
 }
 function planBadge(button,tab,locked){
  if(!Object.hasOwn(proWorkflowDescriptions,tab))return;
  button.toggleAttribute('data-nav-plan-lock',locked);
  let badge=button.querySelector('.cs-nav-plan');
  if(locked){
   button.setAttribute('aria-haspopup','dialog');
   if(!badge){
    badge=document.createElement('span');badge.className='cs-nav-plan';badge.textContent='PRO 이상';
    (button.querySelector('.nav-copy')||button).append(badge);
   }
  }else{
   button.removeAttribute('aria-haspopup');
   badge?.remove();
  }
 }
 function route(view){if(view==='training')return {trainingSection:g.CarestepTraining?.section?.()||'education'};if(view==='practice')return {practiceTab:g.CarestepPractice?.route()||'ops'};if(view==='account')return {accountTab:document.querySelector('[data-account-tab].active')?.dataset.accountTab||'my'};return {};}
 function safeRoute(view,r={},allowPlanNotice=false){r=r&&typeof r==='object'?r:{};if(view==='training'&&['education','sop'].includes(r.trainingSection))return {trainingSection:r.trainingSection};if(view==='practice'){const practiceTab=r.practiceTab==='paycompare'?'personnel':r.practiceTab;if(Object.hasOwn(practice,practiceTab)&&(practiceAllowed(practiceTab)||allowPlanNotice&&lockedWorkflow(practiceTab)))return {practiceTab};}if(view==='account'&&Object.hasOwn(account,r.accountTab)&&accountAllowed(r.accountTab))return {accountTab:r.accountTab};return {};}
 function remember(view){if(saasMode!=='auth'||!saasMe?.clinic?.id||!saasMe?.user?.id)return;try{sessionStorage.setItem(clinicSavedNavigationKey(saasMe),JSON.stringify({view,route:safeRoute(view,route(view))}));}catch{}}
 function resume(view){const stored=clinicSavedNavigation(saasMe);if(stored?.view===view)return safeRoute(view,stored.route,true);const state=history.state;return state?.carestepView===view?safeRoute(view,state.carestepRoute,true):{};}
 function permissions(){if(!nav)return;for(const b of nav.closest('.sidebar').querySelectorAll('.nav-item')){const locked=!!lockedWorkflow(b.dataset.tab);const allowed=b.hasAttribute('data-nav-guide')||(b.dataset.view==='settings'&&g.ClinicSettings?.canEnter?g.ClinicSettings.canEnter():saasCanView(b.dataset.view))&&(!b.dataset.tab||practiceAllowed(b.dataset.tab)||locked)&&(!b.dataset.navAccount||accountAllowed(b.dataset.navAccount));b.hidden=!allowed;planBadge(b,b.dataset.tab,allowed&&locked);if(b.dataset.view==='settings'&&g.ClinicSettings?.canEnter){b.classList.toggle('saas-hidden',!allowed);b.classList.toggle('role-ui-hidden',!allowed);}}let previousClinicalGroup='';for(const b of nav.querySelectorAll('[data-clinical-group]')){const visible=!b.hidden&&!b.classList.contains('saas-hidden')&&!b.classList.contains('role-ui-hidden');b.classList.toggle('nav-section-start',visible&&!!previousClinicalGroup&&previousClinicalGroup!==b.dataset.clinicalGroup);if(visible)previousClinicalGroup=b.dataset.clinicalGroup;}for(const heading of nav.querySelectorAll('[data-clinical-heading]'))heading.hidden=![...nav.querySelectorAll('[data-clinical-group="'+heading.dataset.clinicalHeading+'"]')].some(b=>!b.hidden&&!b.classList.contains('saas-hidden')&&!b.classList.contains('role-ui-hidden'));for(const d of nav.querySelectorAll('[data-nav-group],[data-nav-subgroup]'))d.hidden=![...d.querySelectorAll('.nav-item')].some(availableNavItem);
  const sidebar=nav.closest('.sidebar');
  const sources=new Map([...sidebar.querySelectorAll('.nav-item[data-view]')].map(b=>[favoriteId(b),b]));
  for(const button of sidebar.querySelectorAll('[data-nav-source],[data-quick-favorite],[data-rail-favorite],[data-favorite-route]')){
   const source=button.dataset.navSource?nav.querySelector(button.dataset.navSource):sources.get(button.dataset.quickFavorite||button.dataset.railFavorite||button.dataset.favoriteRoute);
   syncShortcut(button,source);
  }
  const quick=sidebar.querySelector('.cs-mobile-shortcuts');
  if(quick)quick.hidden=![...quick.querySelectorAll('button')].some(b=>!b.hidden);document.querySelector('[data-nav-create-material]')?.toggleAttribute('hidden',!saasCanView('builder'));
  for(const b of nav.closest('.sidebar').querySelectorAll('[data-ai-menu]'))syncAiBadge(b,b.querySelector('.cs-nav-ai'));
 }
 function collapseMobile(){const s=document.querySelector('.sidebar');s?.classList.remove('pt-menu-expanded');s?.querySelector('[data-practice-menu]')?.setAttribute('aria-expanded','false');}
 function sync(view){if(!nav||!view)return;permissions();const r=route(view);const accountSummary=document.querySelector('.cs-account-details>summary');if(accountSummary){const role={owner:'원장',admin:'관리자',vet:'수의사',staff:'직원'}[saasMe?.role]||'';const label=[saasMe?.user?.display_name||saasMe?.user?.name||'내 계정',role].filter(Boolean).join(' · ');if(accountSummary.textContent!==label)accountSummary.textContent=label;}document.body.classList.toggle('clinic-clinical-view',view==='practice'&&['calc','ward','surgery','protocols','dental','neuro','ophthalmic','chronic','healthcheck'].includes(r.practiceTab));const pair=view==='training'&&r.trainingSection==='sop'?['병원 운영','업무지침(SOP)']:view==='practice'?practice[r.practiceTab]:view==='account'?['설정·계정',['team','billing','security'].includes(r.accountTab)?'병원 설정':account[r.accountTab]]:views[view];let selected=null;for(const b of nav.closest('.sidebar').querySelectorAll('.nav-item')){const hospital=view==='account'&&['team','billing','security'].includes(r.accountTab);const on=b.dataset.view===(hospital?'settings':view==='builder'?'library':view)&&(!b.dataset.tab||b.dataset.tab===r.practiceTab)&&(!b.dataset.navAccount||b.dataset.navAccount===r.accountTab)&&(!b.dataset.trainingSection||b.dataset.trainingSection===r.trainingSection);b.classList.toggle('active',on);if(b.dataset.tab)b.setAttribute('aria-pressed',String(on));if(on){b.setAttribute('aria-current','page');selected=b;}else b.removeAttribute('aria-current');}
  syncRail();syncFavorites();const next=view+JSON.stringify(r);if(next!==signature){const group=selected?.closest('[data-nav-group]');for(const d of nav.querySelectorAll('[data-nav-group]'))d.open=d===group;if(selected?.closest('.cs-record-menu'))selected.closest('.cs-record-menu').open=true;signature=next;}
  if(pair){const [section,menuName,screenTitle=menuName]=pair;const title=document.getElementById('viewTitle');if(title)title.textContent=screenTitle;document.getElementById('clinicNavigationPath')?.remove();const live=document.getElementById('clinicViewAnnouncement');if(live)live.textContent=(section?section+' · ':'')+screenTitle+' 화면입니다.';}
 }
 function changed(){const view=document.querySelector('.view.active-view')?.id;if(view==='practice'||view==='training'){sync(view);carestepRecordHistory(view);}}
 function syncAiBadge(button,badge){
  const {keys,feature}=aiMenus[button.dataset.aiMenu];
  const allowed=saasMode==='auth'&&!!saasMe&&!button.hasAttribute('data-nav-plan-lock')&&!saasEntitlements()?.accessBlocked&&(!feature||saasHasFeature(feature))&&
   keys.every(key=>clinicPermissionKeys(saasMe.permissions,saasMe.role).includes(key));
  badge.hidden=!allowed;
  if(allowed)button.setAttribute('aria-description','AI 기능 포함');
  else button.removeAttribute('aria-description');
 }
 function addAiBadge(button,tab,label=button){
  if(!Object.hasOwn(aiMenus,tab))return;
  const badge=document.createElement('span');
  badge.className='cs-nav-ai';badge.textContent='AI';
  badge.setAttribute('aria-hidden','true');label.append(badge);
  button.dataset.aiMenu=tab;syncAiBadge(button,badge);
 }
 function railLabel(button,tab,label){
  const text=document.createElement('span');text.textContent=label;
  addAiBadge(button,tab,text);button.append(text);
 }
 function favoriteId(b){
  return b.dataset.tab||'view:'+b.dataset.view+(b.dataset.trainingSection?':'+b.dataset.trainingSection:b.dataset.navAccount?':'+b.dataset.navAccount:'');
 }
 function shortcutLabel(source){
  return source.dataset.tab?practice[source.dataset.tab][1]:
   source.dataset.trainingSection==='sop'?'업무지침(SOP)':source.dataset.navAccount?account[source.dataset.navAccount]:
   views[source.dataset.view]?.[1]||source.querySelector('.nav-copy')?.textContent.trim()||source.textContent.trim();
 }
 function makeShortcut(source,label,activate){
  const button=document.createElement('button');
  button.type='button';
  railLabel(button,source.dataset.tab,label);
  button.title=shortcutLabel(source);
  button.setAttribute('aria-label',button.title);
  button.onclick=()=>{
   permissions();
   if(availableNavItem(source))activate();
  };
  syncShortcut(button,source);
  return button;
 }
 function syncShortcut(button,source){
  button.hidden=!availableNavItem(source);
  button.setAttribute('aria-current',source?.classList.contains('active')?'page':'false');
  if(!source)return;
  planBadge(button,source.dataset.tab,source.hasAttribute('data-nav-plan-lock'));
  if(button.dataset.aiMenu)syncAiBadge(button,button.querySelector('.cs-nav-ai'));
 }
 function syncRail(){
  let rail=nav.closest('.sidebar').querySelector('.cs-nav-rail');
  if(!rail){
   rail=document.createElement('nav');
   rail.className='cs-nav-rail';
   rail.setAttribute('aria-label','전체 화면 빠른 이동');
   nav.after(rail);
   const entries=[['.nav-home','오늘'],['[data-view="patients"]','환자'],...dailyShortcuts,['[data-tab="calc"]','계산'],['[data-tab="ward"]','입원'],['[data-tab="surgery"]','마취'],['[data-tab="dental"]','치과'],['[data-tab="neuro"]','신경'],['[data-tab="ophthalmic"]','안과'],['[data-tab="chronic"]','만성'],['[data-tab="healthcheck"]','검진'],['[data-view="settings"]','설정']];
   for(const [selector,label] of entries){
    const source=nav.querySelector(selector);
    if(!source)continue;
    const button=makeShortcut(source,label,()=>source.click());
    button.dataset.navSource=selector;
    const icon=source.querySelector('svg')||source.closest('[data-nav-group]')?.querySelector(':scope>summary>svg');
    if(icon)button.prepend(icon.cloneNode(true));
    rail.append(button);
   }
  }
  for(const button of rail.querySelectorAll('[data-nav-source]'))syncShortcut(button,nav.querySelector(button.dataset.navSource));
 }
 function renderMobileShortcuts(favorites){
  let quick=nav.closest('.sidebar').querySelector('.cs-mobile-shortcuts');
  if(!quick){
   quick=document.createElement('nav');
   quick.className='cs-mobile-shortcuts';
   quick.setAttribute('aria-label','빠른 이동');
   nav.before(quick);
  }
  const focused=document.activeElement;
  const focusKey=quick.contains(focused)?focused.dataset.quickFavorite||focused.dataset.navSource:null;
  const buttons=[],added=new Set();
  for(const [selector,label] of dailyShortcuts){
   const source=nav.querySelector(selector);
   if(!source)continue;
   const button=makeShortcut(source,label,()=>source.click());
   button.dataset.navSource=selector;
   buttons.push(button);
   added.add(favoriteId(source));
  }
  for(const [source,original] of favorites){
   const id=favoriteId(source);
   if(added.has(id))continue;
   const button=makeShortcut(source,shortcutLabel(source),()=>original.click());
   button.dataset.quickFavorite=id;
   buttons.push(button);
  }
  quick.replaceChildren(...buttons);
  quick.hidden=!buttons.some(button=>!button.hidden);
  if(focusKey){
   const next=buttons.find(b=>(b.dataset.quickFavorite||b.dataset.navSource)===focusKey);
   next?.focus({preventScroll:true});
  }
 }
 function syncFavorites(){
  if(!nav)return;let host=nav.querySelector('.cs-nav-favorites');
  if(!host){host=document.createElement('section');host.className='cs-nav-favorites';host.innerHTML='<div class="cs-favorite-links" aria-label="자주 쓰는 메뉴"></div><details><summary>자주 쓰는 메뉴 설정</summary><div class="cs-favorite-options"></div></details>';nav.querySelector('.nav-home')?.after(host);}
  const key='carestep.navigation.favorites:'+JSON.stringify([saasMe?.clinic?.id||'',saasMe?.user?.id||'']);let ids=[];try{ids=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(ids))ids=[];}catch{}
  const sources=[...nav.closest('.sidebar').querySelectorAll('.nav-item[data-view]')].filter(b=>b.dataset.tab?Object.hasOwn(practice,b.dataset.tab):Object.hasOwn(views,b.dataset.view)||b.dataset.view==='account').filter(availableNavItem);
  const favorites=[];
  const sig=JSON.stringify([key,ids,sources.map(b=>[favoriteId(b),b.classList.contains('active'),b.hasAttribute('data-nav-plan-lock')])]);if(host.dataset.signature===sig)return;host.dataset.signature=sig;
  const links=host.querySelector('.cs-favorite-links'),options=host.querySelector('.cs-favorite-options');const focused=document.activeElement;
  const focusPin=options.contains(focused)?focused.dataset.pinRoute:null;
  const focusLink=links.contains(focused)?focused.dataset.favoriteRoute:null;
  links.replaceChildren();options.replaceChildren();
  for(const source of sources){const id=favoriteId(source),label=shortcutLabel(source);const row=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=ids.includes(id);check.dataset.pinRoute=id;row.append(check,document.createTextNode(label));options.append(row);
   check.onchange=()=>{if(key!=='carestep.navigation.favorites:'+JSON.stringify([saasMe?.clinic?.id||'',saasMe?.user?.id||''])){host.dataset.signature='';syncFavorites();return;}permissions();if(source.hidden||source.classList.contains('saas-hidden')||source.classList.contains('role-ui-hidden')){syncFavorites();return;}ids=check.checked?[...new Set([...ids,id])]:ids.filter(x=>x!==id);try{localStorage.setItem(key,JSON.stringify(ids));}catch{}host.dataset.signature='';syncFavorites();};
   if(ids.includes(id)){const b=document.createElement('button');b.type='button';b.dataset.favoriteRoute=id;b.textContent=label;b.title=label;planBadge(b,source.dataset.tab,source.hasAttribute('data-nav-plan-lock'));addAiBadge(b,source.dataset.tab);b.setAttribute('aria-current',source.classList.contains('active')?'page':'false');b.onclick=()=>{if(key!=='carestep.navigation.favorites:'+JSON.stringify([saasMe?.clinic?.id||'',saasMe?.user?.id||''])){host.dataset.signature='';syncFavorites();return;}permissions();if(!source.hidden&&!source.classList.contains('saas-hidden')&&!source.classList.contains('role-ui-hidden'))source.click();};links.append(b);favorites.push([source,b]);}
  }host.hidden=!sources.length;links.hidden=!links.childElementCount;
  if(focusPin)[...options.querySelectorAll('[data-pin-route]')].find(b=>b.dataset.pinRoute===focusPin)?.focus({preventScroll:true});
  if(focusLink)[...links.children].find(b=>b.dataset.favoriteRoute===focusLink)?.focus({preventScroll:true});
  renderMobileShortcuts(favorites);
  const rail=nav.closest('.sidebar').querySelector('.cs-nav-rail');
  if(rail){let pins=rail.querySelector('.cs-rail-favorites');if(!pins){pins=document.createElement('div');pins.className='cs-rail-favorites';pins.setAttribute('role','group');pins.setAttribute('aria-label','자주 쓰는 메뉴');rail.querySelector('button')?.after(pins);}
   const focusRailPin=pins.contains(focused)?focused.dataset.railFavorite:null;
   pins.replaceChildren();pins.hidden=!links.childElementCount;
   if(links.childElementCount){
    const title=document.createElement('small');title.textContent='즐겨찾기';pins.append(title);
    for(const [source,original] of favorites){
     const pin=makeShortcut(source,original.title,()=>original.click());
     pin.dataset.railFavorite=original.dataset.favoriteRoute;
     pins.append(pin);
    }
    if(focusRailPin)[...pins.querySelectorAll('button')].find(b=>b.dataset.railFavorite===focusRailPin)?.focus({preventScroll:true});
   }
  }
 }
 function decorateNavigation(){
  for(const b of nav.querySelectorAll('[data-clinical-group]')){
   const tab=b.dataset.tab;if(!practice[tab])continue;
   const label=b.querySelector('.nav-copy b')||b;
   label.textContent=practice[tab][1];addAiBadge(b,tab,label);
  }
  const paths={dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',patients:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M17 11h6',records:'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5',clinical:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',guardians:'M21 11a8 8 0 0 1-8 8H6l-4 3 1-6a8 8 0 1 1 18-5 M7 9h10 M7 13h6',operations:'M4 21V5h16v16 M9 5V2h6v3 M8 9h1 M15 9h1 M8 13h1 M15 13h1 M10 21v-4h4v4',settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6',help:'M9 9a3 3 0 1 1 5 2c-2 1-2 1-2 3 M12 17h.01 M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20'};
  for(const [key,path] of Object.entries(paths)){const target=key==='dashboard'?nav.querySelector('.nav-home'):nav.querySelector('[data-nav-group="'+key+'"]>summary')||(key==='settings'?nav.querySelector('[data-view="settings"]'):null);if(!target||target.querySelector('.cs-nav-icon'))continue;const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('class','cs-nav-icon');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');const line=document.createElementNS('http://www.w3.org/2000/svg','path');line.setAttribute('d',path);icon.append(line);target.prepend(icon);}
 }
 function sidebarAccount(){return nav.closest('.sidebar').querySelector('[data-nav-account="my"]');}
 function init(){if(!nav)return;decorateNavigation();const desktop=document.createElement('button');desktop.type='button';desktop.className='cs-desktop-menu';desktop.setAttribute('aria-controls','clinicMainNavigation');const compact=()=>{const folded=document.body.classList.contains('cs-menu-collapsed');desktop.innerHTML='<span aria-hidden="true">'+(folded?'›':'‹')+'</span>';desktop.setAttribute('aria-label',folded?'메뉴 열기':'메뉴 접기');desktop.title=folded?'메뉴 열기':'메뉴 접기';desktop.setAttribute('aria-expanded',String(!folded));};desktop.onclick=()=>{document.body.classList.toggle('cs-menu-collapsed');compact();};nav.closest('.sidebar').querySelector('.sidebar-brand').append(desktop);compact();const pill=document.getElementById('saasPlanPill');if(pill&&!pill.closest('.cs-account-details')){const account=document.createElement('details');account.className='cs-account-details';account.innerHTML='<summary>내 계정</summary>';pill.before(account);account.append(pill);const link=sidebarAccount();if(link){link.addEventListener('click',()=>account.open=false);account.append(link);}}nav.querySelector('[data-nav-guide]')?.addEventListener('click',()=>document.getElementById('openScreenGuide')?.click());document.body.classList.add('clinic-navigation-ready');const sidebar=nav.closest('.sidebar');let toggle=sidebar.querySelector('[data-practice-menu]');if(!toggle){toggle=document.createElement('button');toggle.type='button';toggle.dataset.practiceMenu='';toggle.className='pt-mobile-global-menu';toggle.textContent='전체 메뉴';sidebar.querySelector('.sidebar-brand').append(toggle);}nav.id='clinicMainNavigation';toggle.setAttribute('aria-controls',nav.id);toggle.setAttribute('aria-expanded','false');toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(sidebar.classList.toggle('pt-menu-expanded')));toggle.onkeydown=e=>{if(e.key==='Escape')collapseMobile();};nav.addEventListener('keydown',e=>{if(e.key==='Escape'){collapseMobile();toggle.focus();}});sync(document.querySelector('.view.active-view')?.id||'dashboard');}
 // Public UI check only. Never reload a clinical form or copy patient data into a new tab.
 const uiBuild='20261227-work-menu';
 let checkedUI='',checkingUI=false,updateDismissed=false;
 function showUpdate(){
  if(updateDismissed||document.getElementById('clinicUIUpdate'))return;
  const host=document.getElementById('appView');if(!host)return;
  const notice=document.createElement('aside');notice.id='clinicUIUpdate';notice.className='cs-update-notice';notice.setAttribute('role','status');
  notice.innerHTML='<span>새 화면이 준비됐습니다. 작성 중인 내용은 현재 탭에 유지됩니다.</span><a href="./index.html" target="_blank" rel="noopener">새 탭에서 열기</a><button type="button" aria-label="업데이트 안내 닫기">나중에</button>';
  notice.querySelector('button').onclick=()=>{updateDismissed=true;notice.remove();};host.prepend(notice);
 }
 async function checkUI(){
  if(g.ClinicUpdateNotice){await g.ClinicUpdateNotice.check();return;}
  if(checkingUI||document.hidden||!navigator.onLine||updateDismissed)return;checkingUI=true;
  try{const r=await fetch(new URL('clinic-navigation.js',location.href),{cache:'no-store',credentials:'omit'});if(!r.ok)return;const text=await r.text(),build=text.match(/const uiBuild='([^']+)'/);if(!build)return;if(build[1]!==uiBuild||(checkedUI&&checkedUI!==text))showUpdate();checkedUI=text;}catch{}finally{checkingUI=false;}
 }
 g.ClinicNavigation={sync,changed,route,remember,resume,permissions,collapseMobile,accountAllowed,practiceAllowed,showPlanNotice};init();
 setTimeout(checkUI,30000);setInterval(checkUI,300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkUI();});
})(window);
