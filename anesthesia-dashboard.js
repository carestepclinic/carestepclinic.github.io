(function(g){
 'use strict';
 const closedControls=new WeakMap(),listControls=new WeakMap();
 const series={heartRate:{label:'심박수',unit:'회/분',color:'#b42318',dash:''},respiratoryRate:{label:'호흡수',unit:'회/분',color:'#0369a1',dash:'7 3'},meanPressure:{label:'MAP',unit:'mmHg',color:'#7c3aed',dash:'3 3'},spo2:{label:'SpO₂',unit:'%',color:'#087f72',dash:''},etco2:{label:'EtCO₂',unit:'mmHg',color:'#a65a00',dash:'9 3 2 3'}};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const local=t=>new Date(new Date(t).getTime()+32400000).toISOString().slice(0,16).replace('T',' '),clock=t=>local(t).slice(11);
 function overviewGraph(rows,start,minutes,keys=Object.keys(series),compact=false){
  keys=keys.filter(k=>series[k]);const end=start+minutes*60000,observations=rows.filter(r=>!r.voided&&r.type==='measurement'&&Date.parse(r.observedAt)>=start&&Date.parse(r.observedAt)<=end);
  const width=compact?600:930,right=width-26,plotWidth=right-54;const high=Math.max(200,Math.ceil(Math.max(0,...observations.flatMap(r=>keys.map(k=>r.values?.[k]??0)))/50)*50),x=t=>54+(Date.parse(t)-start)/(minutes*60000)*plotWidth,y=v=>260-v/high*240;
  let svg='';for(let i=0;i<=5;i++){const v=high*i/5,yy=y(v);svg+='<line x1="54" x2="'+right+'" y1="'+yy+'" y2="'+yy+'"/><text x="46" y="'+(yy+5)+'" text-anchor="end">'+Number(v.toFixed(1))+'</text>';}
  const step=Math.max(5,Math.ceil(minutes/(compact?4:12)/5)*5);for(let m=0;m<=minutes;m+=step){const xx=54+m/minutes*plotWidth;svg+='<line x1="'+xx+'" x2="'+xx+'" y1="20" y2="260"/><text x="'+xx+'" y="287" text-anchor="'+(m===0?'start':m===minutes?'end':'middle')+'">'+clock(start+m*60000)+'</text>';}
  const eventMarkup=g.AnesthesiaRecord?.graphEventMarkup||(typeof module==='object'?require('./anesthesia-record.js').graphEventMarkup:null);if(eventMarkup)svg+=eventMarkup(rows,start,minutes,54,right,20,260);
  for(const k of keys){const s=series[k],points=observations.filter(r=>r.values?.[k]!=null);svg+='<g data-series="'+k+'" style="--series-color:'+s.color+'">';
   for(let i=1;i<points.length;i++)if(Date.parse(points[i].observedAt)-Date.parse(points[i-1].observedAt)<=600000)svg+='<path class="ad-line" stroke-dasharray="'+s.dash+'" d="M'+x(points[i-1].observedAt)+' '+y(points[i-1].values[k])+' L'+x(points[i].observedAt)+' '+y(points[i].values[k])+'"/>';
   for(const r of points)svg+='<circle tabindex="0" role="button" data-ar-point="'+esc(r.recordId)+'" cx="'+x(r.observedAt)+'" cy="'+y(r.values[k])+'" r="4.5" aria-label="'+s.label+' '+r.values[k]+' '+s.unit+' · '+local(r.observedAt)+'"><title>'+s.label+' '+r.values[k]+' '+s.unit+' · '+local(r.observedAt)+'</title></circle>';
   svg+='</g>';
  }
  return '<svg viewBox="0 0 '+width+' 310" role="img" data-ar-overview aria-label="마취 모니터링 통합 추이 · 항목별 단위는 범례에 표시">'+svg+'</svg>'+(keys.length?'':'<p class="ad-empty">표시할 항목을 선택하세요.</p>')+(!observations.length?'<p class="ad-empty">아직 측정 기록이 없습니다.</p>':'');
 }
 function trendPanels(rows,start,minutes,keys=[...Object.keys(series),'temperature']){
  const metrics=(g.AnesthesiaRecord||(typeof module==='object'?require('./anesthesia-record.js'):{})).metrics,end=start+minutes*60000;
  return '<div class="ad-trend-panels" aria-label="같은 시간 범위 · 항목별 단위와 축">'+keys.filter(k=>series[k]||k==='temperature').map(k=>{
   const [label,unit,min,max]=metrics[k],points=rows.filter(r=>!r.voided&&r.type==='measurement'&&r.values?.[k]!=null&&Date.parse(r.observedAt)>=start&&Date.parse(r.observedAt)<=end),lo=Math.min(min,...points.map(r=>r.values[k])),hi=Math.max(max,...points.map(r=>r.values[k])),x=t=>44+(Date.parse(t)-start)/(minutes*60000)*298,y=v=>124-(v-lo)/(hi-lo)*108;
   let marks='';for(let i=0;i<=2;i++){const v=lo+(hi-lo)*i/2,yy=y(v);marks+='<line x1="44" x2="342" y1="'+yy+'" y2="'+yy+'"/><text x="38" y="'+(yy+5)+'" text-anchor="end">'+Number(v.toFixed(k==='temperature'?1:0))+'</text>';const xx=44+i*149;marks+='<text x="'+xx+'" y="148" text-anchor="'+(i===0?'start':i===2?'end':'middle')+'">'+clock(start+minutes*60000*i/2)+'</text>';}
   for(let i=1;i<points.length;i++)if(Date.parse(points[i].observedAt)-Date.parse(points[i-1].observedAt)<=600000)marks+='<path class="ar-trace" d="M'+x(points[i-1].observedAt)+' '+y(points[i-1].values[k])+' L'+x(points[i].observedAt)+' '+y(points[i].values[k])+'"/>';
   for(const r of points)marks+='<circle tabindex="0" role="button" data-ar-point="'+esc(r.recordId)+'" aria-label="'+esc(label+' '+r.values[k]+' '+unit+' · '+local(r.observedAt))+'" cx="'+x(r.observedAt)+'" cy="'+y(r.values[k])+'" r="4"><title>'+esc(local(r.observedAt)+' · '+r.values[k]+' '+unit)+'</title></circle>';
   return '<section class="ar-chart"><h4>'+label+' <small>'+unit+'</small></h4><svg viewBox="0 0 360 160" data-ar-chart="'+k+'" data-start="'+start+'" data-minutes="'+minutes+'" data-lo="'+lo+'" data-hi="'+hi+'" role="img" aria-label="'+label+' 시간별 기록">'+marks+'</svg></section>';
  }).join('')+'</div>';
 }
 // Presentation only: existing timestamps/phase determine emphasis, never create clinical events.
 function recordPhase(item,rows){
  if(item.status==='closed')return 'closed';
  const recorded=rows.filter(r=>!r.voided);
  if(item.body?.phase==='recovery'||recorded.some(r=>['anesthesiaEnd','extubation'].includes(r.marker)))return 'recovery';
  if(recorded.some(r=>r.type==='measurement'||['anesthesiaStart','intubation','surgeryStart','surgeryEnd'].includes(r.marker)))return 'live';
  return 'prep';
 }
 function arrange(root,a){
  const sheet=root.querySelector('.ar-sheet'),timing=root.querySelector('.ar-timing');if(!sheet||!timing)return;
  const rows=a.rows,view=a.view,tab=view.entryTab||'measurement',keys=view.overviewKeys||Object.keys(series),query=s=>root.querySelector(s);
  sheet.classList.add('ar-dashboard-sheet','ar-simple');sheet.classList.toggle('cs-anesthesia-closed',a.item.status==='closed');
  const header=query('.ar-record-bar'),actions=query('.ar-quick-actions');actions?.replaceChildren();
  const print=query('.ar-print-menu');if(print)actions?.append(print);query('.ar-secondary')?.remove();
  const setup=query('.ar-summary');if(setup){setup.querySelector('summary').textContent='환자·수술 기본정보 및 설정';sheet.append(setup);}
  const dashboard=document.createElement('div');dashboard.className='ar-dashboard';dashboard.dataset.readonly=String(!a.writable);dashboard.innerHTML='<div class="ad-values" aria-label="최근 측정값"></div><details class="ad-monitor" aria-label="모니터링" '+((view.chartExpanded??true)?'open':'')+'><summary>모니터링</summary><div class="ad-monitor-body"></div></details><aside class="ad-entry" aria-label="기록 입력"><nav class="ad-entry-tabs" aria-label="기록 종류">'+[['measurement','측정'],['medication','투약'],['procedure','처치·설정']].map(([k,l])=>a.btn('entry-tab',l,'data-key="'+k+'" aria-pressed="'+(tab===k)+'"')).join('')+'</nav><div class="ad-quick"></div><section data-ad-panel="measurement"></section><section data-ad-panel="medication"></section><section data-ad-panel="procedure"></section></aside>';
  if(a.onePage&&a.writable&&innerWidth<=1100)dashboard.insertBefore(dashboard.querySelector('.ad-entry'),dashboard.querySelector('.ad-monitor'));
  timing.after(dashboard);const pending=query('.ar-pending-medications');if(pending)timing.after(pending);const times=timing.querySelector(':scope>div');if(times){times.classList.add('ad-time-line');const more=document.createElement('details');more.className='ad-time-edit';more.innerHTML='<summary>시각 추가</summary>';for(const cell of times.children){const b=cell.querySelector('[data-ar=add-time]');if(b){b.textContent='시각 입력';cell.classList.add('ad-time-pending');cell.title='시각 미기록';}}const next=timing.querySelector('.ar-stage-action [data-key]')?.dataset.key;for(const cell of times.children){if(cell.dataset.timing===next){cell.classList.add('ad-time-current');cell.setAttribute('aria-current','step');}const marker=cell.dataset.timing,recorded=rows.some(r=>!r.voided&&r.type==='marker'&&r.marker===marker);cell.classList.toggle('cs-time-recorded',recorded);cell.classList.toggle('cs-time-aux',marker==='extubation');if(recorded){const icon=document.createElement('span');icon.className='cs-time-check';icon.textContent='✓';icon.setAttribute('aria-label','기록됨');cell.prepend(icon);}const index=[...times.children].indexOf(cell);if(cell.classList.contains('ad-time-pending')&&[...times.children].slice(index+1).some(el=>el.querySelector('[data-ar=edit-time],time'))){cell.classList.add('ad-time-missing');cell.title='후속 시각 기록 있음 · 누락 시각 확인';}}if(more.children.length>1)timing.append(more);}const chart=dashboard.querySelector('.ad-monitor');chart.addEventListener('toggle',()=>{if(chart.isConnected)view.chartExpanded=chart.open;});const panel=k=>dashboard.querySelector('[data-ad-panel="'+k+'"]'),monitor=dashboard.querySelector('.ad-monitor-body');
  const valueKeys=[...Object.keys(series),'temperature'];if(!a.writable)dashboard.querySelector('.ad-values').innerHTML=valueKeys.map(k=>{const d=k==='temperature'?{label:'체온',unit:'°C',color:'#334155'}:series[k],record=rows.filter(r=>r.type==='measurement'&&r.values?.[k]!=null).at(-1),review=Number(a.item.body.anesthesiaSheet?.reviewMinutes||view.reviewMinutes),stale=a.item.status!=='closed'&&record&&review>0&&(Date.now()-Date.parse(record.observedAt))/60000>=review;return '<div class="'+(stale?'ad-stale':'')+'"><span style="color:'+d.color+'">'+d.label+'</span><strong>'+(record?record.values[k]:'—')+' <small>'+d.unit+'</small></strong><small>'+(record?clock(record.observedAt)+(stale?' · 재확인':''):'미측정')+'</small></div>';}).join('');
  if(a.writable)dashboard.querySelector('.ad-values').remove();
  const viewSettings=document.createElement('details');viewSettings.className='ad-view-settings';viewSettings.innerHTML='<summary>보기 설정</summary>';viewSettings.open=!!view.chartSettingsOpen;viewSettings.addEventListener('toggle',()=>{if(viewSettings.isConnected)view.chartSettingsOpen=viewSettings.open;});monitor.append(viewSettings);const nav=query('.ar-display');if(nav){nav.querySelector('[data-key=summary]').textContent='통합 그래프';nav.querySelector('[data-key=graphs]').textContent='항목별 그래프';monitor.prepend(nav);}
  const overview=document.createElement('section');overview.className='ad-overview';overview.hidden=a.display!=='summary';overview.innerHTML='<div class="ad-legend">'+Object.entries(series).map(([k,d])=>'<label style="--series-color:'+d.color+'"><input type="checkbox" data-ad-series="'+k+'" '+(keys.includes(k)?'checked':'')+'><span>'+d.label+' <small>'+d.unit+'</small></span></label>').join('')+'</div><p class="ad-period">'+local(a.start)+' ~ '+(local(a.start).slice(0,10)===local(a.start+a.minutes*60000).slice(0,10)?clock(a.start+a.minutes*60000):local(a.start+a.minutes*60000))+'</p>';
  monitor.append(overview);
  let overviewArea,temperature;
  if(a.display==='summary'){
   overview.insertAdjacentHTML('beforeend','<p class="ad-axis-note">공통 숫자축 · 단위는 범례 참조</p><div data-ad-overview-area></div>');
   overviewArea=overview.querySelector('[data-ad-overview-area]');
   temperature=document.createElement('section');temperature.className='ad-temperature-trend';monitor.append(temperature);
   if(a.deferGraphs){overviewArea.setAttribute('aria-busy','true');overviewArea.innerHTML='<p class="ad-empty" role="status">그래프 준비 중…</p>';}
  }
  const range=query('.ar-range');if(range){range.open=true;viewSettings.append(range);}
  const graphs=query('.ar-detail-graphs');if(graphs)monitor.append(graphs);
  const table=query('[data-ar-lazy=table]')?.closest('details');if(table){table.hidden=a.display!=='table';monitor.append(table);}
  const recent=rows.filter(r=>r.type==='measurement').slice(-3).reverse();
  if(recent.length){const section=document.createElement('section');section.className='ad-recent-measurements';section.innerHTML='<h4>최근 측정 3회</h4>'+recent.map(r=>'<div><time>'+local(r.observedAt)+'</time><p>'+Object.entries(r.values||{}).map(([k,v])=>{const m=g.AnesthesiaRecord.metrics[k];return m?'<span>'+esc(m[0])+' <b>'+esc(v)+'</b> '+esc(m[1])+'</span>':'';}).join('')+'</p><small>'+esc(r.recorder?.name||'기록자 미지정')+'</small>'+(a.medical&&!r.legacy&&!r.pendingSync?a.btn('edit','수정','data-id="'+esc(r.recordId)+'" aria-label="'+local(r.observedAt)+' 측정 수정"'):'')+'</div>').join('');monitor.append(section);}
  const last=query('.ar-last-values');if(last)last.remove();
  const settings=query('.ar-sheet>.ar-settings-summary');if(settings){settings.classList.add('ad-settings');settings.setAttribute('aria-label','마지막으로 기록한 마취·수액 설정');timing.before(settings);settings.querySelector(':scope>b').textContent='현재 설정';if(!a.writable)settings.querySelector(':scope>b').textContent='마지막 설정';for(const p of settings.querySelectorAll('p')){const b=p.querySelector('button');if(b){b.replaceChildren(...[...p.childNodes].filter(n=>n!==b),...b.childNodes);p.replaceChildren(b);}for(const time of p.querySelectorAll('small')){time.title=time.textContent;time.textContent=time.textContent.trim().slice(5);}}}
  const inline=query('.ae-inline');if(inline){panel('measurement').append(inline);panel('measurement').dataset.csSectionTitle='측정 입력';}else panel('measurement').innerHTML='<p class="ad-readonly">'+(a.item.status==='closed'?(a.medical?'종료된 기록입니다. 그래프의 측정점을 눌러 기존 기록을 수정할 수 있습니다.':'종료된 기록을 조회하고 있습니다.'):'측정 입력 권한이 없습니다.')+'</p>';
  query('.ar-live-workspace')?.remove();const meds=query('.ar-medication');if(meds){panel('medication').append(meds);const plan=meds.querySelector('details');if(plan){plan.open=view.planExpanded??false;plan.addEventListener('toggle',()=>{if(plan.isConnected)view.planExpanded=plan.open;});}}
  const prepared=query('.ae-prepared');if(prepared){prepared.querySelector('h4').textContent='준비 약물·누적 투여량';panel('medication').prepend(prepared);}
  const procedure=panel('procedure');procedure.innerHTML='<h4>처치·특이사항</h4>'+(a.writable?'<div class="ad-procedure-actions">'+a.btn('procedure','처치·특이사항 기록')+a.btn('airway','삽관 기록')+'</div>':'')+'<div class="ad-procedure-list">'+rows.filter(r=>r.type==='marker'&&['other','intubation','extubation','infusion','settings'].includes(r.marker)).slice(-6).reverse().map(r=>'<p><time>'+clock(r.observedAt)+'</time><b>'+esc(a.markers[r.marker])+'</b><span>'+esc(a.administration(r)||r.note)+'</span>'+(a.medical?a.btn('edit','수정','data-id="'+esc(r.recordId)+'"'):'')+'</p>').join('')+'</div>';
  const quick=query('.ae-quick-entry');if(quick){if(view.quickEntry?.kind==='drug'){const prepared=panel('medication').querySelector('.ae-prepared');prepared?prepared.after(quick):panel('medication').prepend(quick);}else if(view.quickEntry?.kind==='setting'||view.quickEntry?.kind==='infusion'){settings?.after(quick);}else dashboard.querySelector('.ad-quick').append(quick);}
  dashboard.querySelectorAll('[data-ad-panel]').forEach(el=>el.hidden=el.dataset.adPanel!==tab);
  dashboard.querySelectorAll('[data-ar=entry-tab]').forEach(b=>b.addEventListener('click',e=>{e.stopImmediatePropagation();view.entryTab=b.dataset.key;dashboard.querySelectorAll('[data-ad-panel]').forEach(el=>el.hidden=el.dataset.adPanel!==view.entryTab);dashboard.querySelectorAll('[data-ar=entry-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));}));
  const updateSeries=()=>{const visible=view.overviewKeys||keys;overview.querySelectorAll('[data-series]').forEach(el=>{el.style.display=visible.includes(el.dataset.series)?'':'none';});};
  overview.querySelectorAll('[data-ad-series]').forEach(el=>el.onchange=()=>{view.overviewKeys=[...overview.querySelectorAll('[data-ad-series]:checked')].map(e=>e.dataset.adSeries);updateSeries();});
  function paintOverview(){
   if(!overviewArea)return;
   overviewArea.innerHTML=overviewGraph(rows,a.start,a.minutes,Object.keys(series),innerWidth<=820||root.clientWidth<=820);
   overviewArea.removeAttribute('aria-busy');
   temperature.innerHTML=trendPanels(rows,a.start,a.minutes,['temperature']);
   updateSeries();
  }
  if(!a.deferGraphs)paintOverview();
  // Point editing and keyboard handling are attached by AnesthesiaRecord to each graph.
  // Configuration and history follow the working area; input widgets are never duplicated.
  if(setup)sheet.append(setup);
  if(a.onePage){
   sheet.classList.add('ar-single-page');dashboard.querySelector('.ad-entry-tabs')?.remove();
   const phase=recordPhase(a.item,rows);sheet.dataset.recordPhase=phase;
   const phaseBadge=document.createElement('span');phaseBadge.className='ad-phase-badge';phaseBadge.textContent={prep:'마취 준비',live:'마취·수술 기록 중',recovery:'회복 기록',closed:'기록 종료'}[phase];header.firstElementChild?.append(phaseBadge);
   const basic=document.createElement('details');basic.className='ad-patient-setup';basic.innerHTML='<summary>수술·담당자 정보</summary><div class="ad-basic-actions"></div>';basic.open=view.patientDetailsOpen??false;basic.querySelector('summary').addEventListener('click',()=>{view.patientDetailsOpen=!basic.open;});
   if(setup){for(const cell of setup.querySelectorAll('dl>div'))if(['미입력','미확인','미지정'].includes(cell.querySelector('dd')?.textContent))cell.remove();const meta=setup.querySelector('dl');if(meta?.children.length)basic.append(meta);for(const action of setup.querySelectorAll('[data-ar=sheet],[data-ar=team]'))basic.querySelector('.ad-basic-actions').append(action);setup.querySelector('summary').textContent='장비·약물 준비 설정';setup.dataset.arArchive='';}
   const editInfo=basic.querySelector('[data-ar=sheet]');if(editInfo){editInfo.textContent='정보 수정';header.querySelector('.ar-quick-actions')?.prepend(editInfo);}basic.classList.add('ad-inline-details');
   header.after(basic);
   if(phase==='recovery'&&a.writable&&a.medical&&a.phaseAction){const recovery=document.createElement('section');recovery.className='ad-recovery-actions';recovery.innerHTML='<b>회복·인계</b><button type="button" data-ad-recovery="recovery">회복 상태 기록</button><button type="button" data-ad-recovery="close">기록 종료</button>';timing.after(recovery);recovery.querySelectorAll('[data-ad-recovery]').forEach(b=>b.onclick=()=>a.phaseAction(b.dataset.adRecovery));}
   const medication=panel('medication');medication.hidden=false;medication.classList.add('ad-medications');basic.after(medication);
   const drugActions=medication.querySelector('.ar-drug-actions');if(drugActions){const buttons=document.createElement('div');buttons.className='ad-drug-actions';buttons.append(...drugActions.querySelectorAll('button'));medication.prepend(buttons);drugActions.remove();}
   for(const d of medication.querySelectorAll('.ar-medication>details:not(.ar-medication-history)'))d.dataset.arArchive='';

   // Pending plans remain beside the timing controls; reusable settings never become administration records.
   const done=medication.querySelector('.ar-medication-history');
   if(done){done.classList.add('ad-medication-history');done.open=!!view.medicationDetailsOpen;done.querySelector('summary').addEventListener('click',()=>{view.medicationDetailsOpen=!done.open;});dashboard.after(done);}
   if(prepared){
    const totals=prepared.querySelector('details'),picks=prepared.querySelector('.ae-drug-picks'),add=prepared.querySelector('[data-ar=medication]');
    if(add){add.textContent='투약 직접 기록';(medication.querySelector('.ad-drug-actions')||medication).append(add);}
    if(totals){if(done){totals.classList.add('ad-dose-totals');done.append(totals);}else totals.remove();}
    const heading=prepared.querySelector('h4');heading?.remove();
    if(picks?.children.length){const saved=document.createElement('details');saved.className='ad-prepared-settings';saved.innerHTML='<summary>저장한 약물로 추가 투약</summary>';picks.before(saved);saved.append(picks);saved.open=true;}
    else picks?.remove();
    if(!prepared.querySelector('button,p'))prepared.remove();
   }
   // The same completed records are shown once, with correction controls and cumulative amounts.
   medication.setAttribute('aria-label','약물 준비');
   panel('measurement').hidden=false;
   const extra=document.createElement('details');extra.className='ad-extra-procedure';extra.innerHTML='<summary>추가 처치·설정 기록</summary>';procedure.hidden=false;extra.append(procedure);dashboard.after(extra);
  }
  // Reuse each live widget once. Only visual order changes; save/event handlers remain attached.
  if(a.onePage){
   sheet.classList.add('cs-anesthesia-workspace');
   const basic=sheet.querySelector('.ad-patient-setup'),medication=sheet.querySelector('.ad-medications');
   if(basic)sheet.append(basic);
   if(settings){dashboard.before(settings);if(quick&&(view.quickEntry?.kind==='setting'||view.quickEntry?.kind==='infusion'))settings.after(quick);}
   const controls=document.createElement('div');controls.className='cs-anesthesia-commandbar';sheet.prepend(controls);if(header)controls.append(header);const workspace=root.closest('.cl-anesthesia-page'),toolbar=workspace?.querySelector(':scope>.cl-toolbar');if(toolbar){const actions=toolbar.lastElementChild;actions.classList.add('cs-anesthesia-record-actions');const create=actions.querySelector('[data-cl-action=new]'),manage=actions.querySelector('.cl-work-more>div');if(create&&manage)manage.append(create);controls.append(actions);toolbar.remove();}if(medication){medication.classList.add('cs-drug-preparation');
    if(recordPhase(a.item,rows)==='prep')controls.append(medication);
    else {const more=document.createElement('details');more.className='cs-drug-tools';more.innerHTML='<summary>약물 추가·준비</summary>';more.open=!!view.drugToolsOpen||view.quickEntry?.kind==='drug';more.addEventListener('toggle',()=>{if(more.isConnected)view.drugToolsOpen=more.open;});controls.append(more);more.append(medication);}
   }
   if(a.writable&&prepared?.querySelector('.ae-drug-picks button')){
    const direct=document.createElement('section');direct.className='ad-repeat-drugs';direct.setAttribute('aria-label','추가 투약');const saved=prepared.querySelector('.ad-prepared-settings'),picks=prepared.querySelector('.ae-drug-picks');
    direct.innerHTML='<h4>추가 투약</h4>';direct.append(picks);saved?.remove();dashboard.querySelector('.ad-entry').prepend(direct);if(quick&&view.quickEntry?.kind==='drug')direct.append(quick);
   }
   const stale=[...sheet.querySelectorAll('.ae-metric-stale')];if(stale.length){const note=document.createElement('p');note.className='ae-recheck-summary';note.textContent='재확인 주기 경과 · '+stale.length+'개 항목';sheet.querySelector('.ae-measure-heading')?.after(note);}
   for(const note of sheet.querySelectorAll('.ae-metric>small'))if(note.textContent.trim()==='미측정')note.classList.add('cs-unmeasured-note');
  }
  // Pending medication is an immediate action; preparation is never administration.
  if(pending&&a.onePage){
   const phase=recordPhase(a.item,rows),count=pending.querySelectorAll('[data-ar=plan-give]').length;
   const fold=document.createElement('details');fold.className='cs-pending-disclosure';
   fold.innerHTML='<summary>투약 대기 <b>'+count+'개</b><span>실제 투여 시 기록</span></summary>';
   fold.open=view.pendingPhase===phase&&typeof view.pendingOpen==='boolean'?view.pendingOpen:phase==='prep';
   view.pendingPhase=phase;view.pendingOpen=fold.open;
   fold.addEventListener('toggle',()=>{if(fold.isConnected)view.pendingOpen=fold.open;});
   dashboard.before(fold);fold.append(pending);fold.dataset.csSectionTitle='투약 대기';
    pending.querySelector(':scope>header>h4')?.remove();
    for(const row of pending.querySelectorAll('.cs-pending-row')){const detail=row.querySelector('details'),cancel=row.querySelector('[data-ar=plan-cancel]');if(detail&&cancel){detail.querySelector('summary').textContent='상세';detail.append(cancel);}}

  }
  if(a.onePage){sheet.classList.add('cs-anesthesia-focused');const basic=sheet.querySelector('.ad-patient-setup'),controls=sheet.querySelector('.cs-anesthesia-commandbar');if(controls){const management=controls.querySelector('.cl-work-more>div'),quick=controls.querySelector('.ar-quick-actions');if(management){if(basic)management.prepend(basic);if(quick)management.append(quick);}}}
  if(a.item.status==='closed'){
   const entry=dashboard.querySelector('.ad-entry'),monitor=dashboard.querySelector('.ad-monitor');
   if(entry&&monitor){
    const review=document.createElement('details');review.className='cs-closed-review';review.innerHTML='<summary>기록 수정</summary>';review.open=!!view.closedReviewOpen;entry.before(review);review.append(entry);
    review.addEventListener('toggle',()=>{if(review.isConnected)view.closedReviewOpen=review.open;});
    for(const el of [...sheet.querySelectorAll('.cs-drug-tools,.ad-extra-procedure,.ar-summary,.ar-history-archive'),...sheet.querySelectorAll('.cs-anesthesia-record-actions>.cc-performer,.cs-anesthesia-record-actions>.cl-work-more')])if(!review.contains(el))review.append(el);
    const management=root.closest('.cl-anesthesia-page')?.querySelector('.cl-surgery-management');if(management)review.append(management);
    const note=sheet.querySelector('.ar-direct-status');if(note)note.hidden=true;
   }
   const print=sheet.querySelector('.ar-print-menu'),controls=sheet.querySelector('.cs-anesthesia-commandbar');if(print&&controls)controls.append(print);const workspace=root.closest('.cl-anesthesia-page'),previous=closedControls.get(root),kept=previous?.id===a.item.id?previous:{id:a.item.id};for(const [key,action] of [['list','anesthesia-list'],['team','care-team']]){const button=workspace?.querySelector('[data-cl-action='+action+']')||kept[key];if(button&&controls&&(key!=='team'||a.medical)){controls.append(button);kept[key]=button;}}closedControls.set(root,kept);
  }
  const reminder=query('[data-ar-reminder]');if(reminder)timing.after(reminder);
  if(a.onePage&&reminder){const fold=sheet.querySelector('.cs-pending-disclosure'),alerts=document.createElement('div');alerts.className='cs-anesthesia-alerts';reminder.before(alerts);alerts.append(reminder);if(fold)alerts.append(fold);}
  // Reuse the original controls in one working row; no save or event handler is replaced.
  if(a.onePage){const controls=sheet.querySelector('.cs-anesthesia-commandbar'),row=controls?.querySelector('.cs-anesthesia-record-actions');if(row){row.classList.add('cs-record-toolbar');if(header)row.prepend(header);const print=sheet.querySelector('.ar-print-menu');if(print)row.append(print);const more=row.querySelector('.cl-work-more>summary');if(more)more.textContent='기록 관리';}}
  // Keep the original guarded list action across record-only re-renders.
  if(a.onePage){
   const controls=sheet.querySelector('.cs-anesthesia-commandbar'),workspace=root.closest('.cl-anesthesia-page'),previous=listControls.get(root);
   const list=workspace?.querySelector('[data-cl-action=anesthesia-list]')||(previous?.id===a.item.id?previous.button:null);
   if(list&&controls){list.textContent='기록 목록으로';controls.prepend(list);listControls.set(root,{id:a.item.id,button:list});}
  }
  const status=sheet.querySelector(':scope>p[role=status]');if(status){if(/^기록 \d+건$/.test(status.textContent.trim()))status.remove();else header?.firstElementChild?.append(status);}header?.setAttribute('aria-label','현재 마취 환자');
  if(a.deferGraphs)return paintOverview;
 }
 const api={series,overviewGraph,trendPanels,recordPhase,arrange};if(typeof module==='object'&&module.exports)module.exports=api;else g.AnesthesiaDashboard=api;
})(typeof window==='undefined'?globalThis:window);
