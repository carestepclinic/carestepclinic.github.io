/* Patient-scoped handoffs. Drafts remain in memory; existing clinical APIs own persistence. */
(function(g){'use strict';
 const names={patient:'환자 정보',bookings:'수술검사일정',consents:'동의서',surgery:'마취기록',ledger:'수술대장',ward:'입원기록',healthcheck:'건강검진',chronic:'만성질환',dental:'치과',neuro:'신경검사',ophthalmic:'안과',intake:'사전문진'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const text=v=>String(v??'').trim(),today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
 const day=v=>/^\d{4}-\d{2}-\d{2}/.test(v||'')?String(v).slice(0,10):'';
 const species=v=>({Canine:'dog',canine:'dog',dog:'dog','개':'dog','강아지':'dog',Feline:'cat',feline:'cat',cat:'cat','고양이':'cat'})[v]||v||'';
 function sexCode(p={}){const s=text(p.sex),codes={IM:'IM',CM:'CM',IF:'IF',SF:'SF',MC:'CM',MN:'CM',FS:'SF','중성화 수컷':'CM','중성화 암컷':'SF','미중성화 수컷':'IM','미중성화 암컷':'IF'};if(codes[s])return codes[s];if(['male','female'].includes(s)&&['yes','no'].includes(p.neutered))return s==='male'?(p.neutered==='yes'?'CM':'IM'):(p.neutered==='yes'?'SF':'IF');return s;}
 function sexParts(p={}){const code=sexCode(p),value={IM:['male','no'],CM:['male','yes'],IF:['female','no'],SF:['female','yes']}[code];return value?{sex:value[0],neutered:value[1]}:{sex:['male','female'].includes(p.sex)?p.sex:'unknown',neutered:['yes','no'].includes(p.neutered)?p.neutered:'unknown'};}
 function breedEnglish(b,s){const key=text(b).toLowerCase();return (g.CARESTEP_BREEDS?.[species(s)]||[]).find(x=>[x.name,x.en,...(x.aliases||[])].some(v=>text(v).toLowerCase()===key))?.en||b||'';}
 function context(kind,item){
  const b=item.body||{},r=kind==='ledger'?b.record||{}:kind==='surgery'?b.anesthesiaSheet||{}:b[kind+'Chart']||b;
  const p={...b.quickPatient,...item.patient,...b.patientDemographics,...r.patient};
  const pid=kind==='ledger'?r.patientId:['consents','bookings'].includes(kind)?b.patientId:item.patient_id||p.id;
  const patient={...p,id:pid||'',name:r.patientName||b.patientName||p.name||'',chartNumber:r.chartNumber||b.chartNumber||p.chartNumber||p.externalPatientId||'',guardianName:r.guardianName||b.guardianName||p.guardianName||'',species:species(r.species||b.species||p.species),breed:r.breed||p.breed||'',sex:r.sex||p.sex||'',neutered:p.neutered||'unknown',birthDate:r.birthDate||p.birthDate||'',weight:r.weight??b.weight??p.latestWeightKg??null};
  const date=day(r.date||b.plannedAt||(item.startAt?new Date(Date.parse(item.startAt)+32400000).toISOString():item.created_at)||item.date)||today();
  return {kind,id:item.id,revision:item.revision,patient,date,plannedAt:b.plannedAt||(item.startAt?new Date(Date.parse(item.startAt)+32400000).toISOString().slice(0,16):''),title:r.procedure||r.operation||r.title||b.title||names[kind],diagnosis:r.diagnosis||'',followupDate:r.followupDate||day((r.followup||'').match(/\d{4}-\d{2}-\d{2}/)?.[0]),followup:r.followup||r.plan||'',record:structuredClone(r),status:item.status,staffIds:b.staffIds||[],source:item};
 }
 function ledgerDraft(c){const p=c.patient,r=c.record||{};return {date:c.date,patientId:p.id,patientName:p.name,chartNumber:p.chartNumber,species:({dog:'Canine',cat:'Feline'})[species(p.species)]||p.species,breed:breedEnglish(p.breed,p.species),sex:sexCode(p),age:r.age||'',weight:p.weight==null?'':String(p.weight),procedure:c.title||'',diagnosis:c.diagnosis||'',surgeon:r.surgeon||'',assistant1:r.assistant1||'',assistant2:r.assistant2||'',anesthetist:r.anesthetist||'',notes:'원본: '+names[c.kind]+' · '+c.date+' · '+c.id};}
 const taskKey=c=>'clinical-recheck:'+c.kind+':'+c.id+(c.kind==='bookings'?':'+c.date:'')+(c.issueId?':issue:'+c.issueId:'');
 function taskSource(key){const m=/^clinical-recheck:([a-z]+):([\w-]+)(?::(\d{4}-\d{2}-\d{2}))?(?::issue:([\w-]+))?$/.exec(key||'');return m&&names[m[1]]?{kind:m[1],id:m[2],...(m[3]?{date:m[3]}:{}),...(m[4]?{issueId:m[4]}:{})}:null;}
 function intakeNote(r){const b=r.body||{};return ['보호자 문진 · '+day(r.created_at)+' · 원본 '+r.id,b.purpose&&'방문 이유: '+b.purpose,b.symptoms&&'증상: '+b.symptoms,b.medications&&'복용 약: '+b.medications,b.allergies&&'이상반응: '+b.allergies,...Object.entries(b.answers||{}).filter(([,v])=>v).map(([k,v])=>k+': '+v)].filter(Boolean).join('\n').slice(0,2000);}
 let adapter=null,dialog=null,epoch=0;
 const config=a=>{adapter=a;};
 function close(){epoch++;dialog?.close();dialog?.remove();dialog=null;}
 function modal(title){close();const d=document.createElement('dialog');d.className='cs-connections';d.innerHTML='<header><h2>'+esc(title)+'</h2><button type="button" data-cx-close>닫기</button></header><div data-cx-body></div><p data-cx-message role="status"></p>';document.body.append(d);dialog=d;d.querySelector('[data-cx-close]').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.showModal();return d;}
 function session(d){const a=adapter,k=a.identity(),n=epoch;const valid=()=>dialog===d&&d.isConnected&&n===epoch&&a.ready()&&a.identity()===k;return {a,valid,async request(p,o){if(!valid())throw Error('화면 또는 병원이 변경되었습니다.');const r=await a.request(p,o);if(!valid())throw Error('화면 또는 병원이 변경되었습니다.');return r;}};}
 async function fresh(ref,request){
  if(ref.kind==='patient'){const r=await request('/patients/'+encodeURIComponent(ref.id)+'/workspace');if(r.patient?.id!==ref.id)throw Error('환자를 다시 선택해주세요.');return context('patient',{id:ref.id,patient_id:ref.id,patient:{...r.patient,guardianName:r.guardian?.name,guardianPhone:r.guardian?.phone,guardianAddress:r.guardian?.address},body:{}});}
  if(ref.kind==='intake')return context('intake',ref.source);
  if(ref.kind==='bookings'){const r=await request('/practice/support/bookings?day='+encodeURIComponent(ref.date));const item=r.items.find(x=>x.id===ref.id&&x.status!=='cancelled');if(!item)throw Error('예약이 변경되었습니다. 예약 화면을 새로고침해주세요.');const c=context('bookings',item);if(c.patient.id){const p=await request('/patients/'+encodeURIComponent(c.patient.id)+'/workspace');if(p.patient?.id!==c.patient.id)throw Error('예약 환자를 다시 확인해주세요.');c.patient={...p.patient,guardianName:p.guardian?.name||'',guardianPhone:p.guardian?.phone||'',guardianAddress:p.guardian?.address||'',chartNumber:p.patient.chartNumber||p.patient.externalPatientId||'',weight:p.recentWeight?.value??p.patient.latestWeightKg??null};}return c;}
  const support=['consents','ledger'].includes(ref.kind),r=await request(support?'/practice/support/'+ref.kind+'/'+encodeURIComponent(ref.id):'/practice/clinical/cases/'+encodeURIComponent(ref.id));const item=support?r.document:r.item;if(!item||item.deleted||item.body?.deleted||item.status==='deleted')throw Error('삭제된 원본입니다.');return context(ref.kind,item);
 }
 async function pages(request,path,accept,detail){let cursor='',out=[],seen=new Set();for(let i=0;i<100;i++){const r=await request(path+(path.includes('?')?'&':'?')+'before='+encodeURIComponent(cursor));const items=r.items||[];for(let j=0;j<items.length;j+=5){const batch=await Promise.all(items.slice(j,j+5).map(x=>detail?detail(x):x));for(const d of batch)if(d&&accept(d))out.push(d);}cursor=r.next||'';if(!cursor)return out;if(seen.has(cursor))throw Error('목록 조회가 반복되었습니다.');seen.add(cursor);}throw Error('조회 범위가 큽니다. 해당 목록에서 직접 확인해주세요.');}
 async function relatedPage(c,kind,request,cursor=''){
  const pid=c.patient.id;if(!pid)return {items:[],next:''};
  if(kind==='bookings'){const r=await request('/practice/support/bookings?day='+encodeURIComponent(c.date));if(r.truncated)throw Error('일정이 많습니다. 일정 탭에서 확인해주세요.');return {items:(r.items||[]).filter(x=>x.body?.patientId===pid&&x.status!=='cancelled').map(x=>context(kind,x)),next:''};}
  if(kind==='consents'){const r=await request('/practice/support/consents?'+new URLSearchParams({patientId:pid,before:cursor}));if(r.patientId!==pid)throw Error('환자별 동의서 조회를 확인해주세요.');return {items:(r.items||[]).filter(x=>x.patientId===pid&&!x.deleted).map(x=>({kind,id:x.id,revision:x.revision,date:day(x.date),plannedAt:x.plannedAt,title:x.title,status:x.status,patient:c.patient})),next:r.next||''};}
  if(kind==='ledger'){const r=await request('/practice/support/ledger?'+new URLSearchParams({status:'active',q:pid,before:cursor}));return {items:(r.items||[]).filter(x=>x.body?.record?.patientId===pid).map(x=>context(kind,x)),next:r.next||''};}
  const r=await request('/practice/clinical/patient-summary?'+new URLSearchParams({patientId:pid,...(cursor?{cursor}:{})}));if(r.patient?.id!==pid)throw Error('환자 연결을 확인해주세요.');return {items:(r.items||[]).filter(x=>!x.deleted&&!x.body?.deleted).map(x=>({kind:x.category==='admission'?'ward':x.category,id:x.id,date:day(x.date||x.created_at),title:x.title||x.diagnosis||names[x.category],patient:c.patient,status:x.summary?.clinicalStatus||x.clinicalStatus||x.status,episode:x.connectionEpisode,revisitTasks:x.revisitTasks||[]})),next:r.nextCursor||''};
 }
 async function related(c,kind,request){let cursor='',out=[],seen=new Set();for(let i=0;i<100;i++){const r=await relatedPage(c,kind,request,cursor);out.push(...r.items);cursor=r.next;if(!cursor)return out;if(seen.has(cursor))throw Error('기록 조회가 반복되었습니다.');seen.add(cursor);}throw Error('기록이 많습니다. 해당 목록에서 확인해주세요.');}
 function episodeRoot(rows,c){return rows.find(x=>x.episode?.members?.some(m=>m.kind===c.kind&&m.id===c.id))||rows.find(x=>x.kind===c.kind&&x.id===c.id);}
 function newEntry(c,target,rows=[]){
  const d=modal('새 '+names[target]+' · 진료일 선택'),s=session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');const root=episodeRoot(rows,c)||(['surgery','dental','healthcheck','chronic','neuro','ophthalmic','ward'].includes(c.kind)?c:null);
  body.innerHTML='<p><b>'+esc(c.patient.name)+'</b> · '+esc(c.patient.chartNumber||'차트번호 없음')+'</p><label>작성할 진료일<select data-new-date><option value="'+today()+'">오늘 새 진료 · '+today()+'</option>'+(c.date!==today()?'<option value="'+esc(c.date)+'">선택한 진료일에 기록 추가 · '+esc(c.date)+'</option>':'')+'</select></label>'+(root&&c.patient.id?'<label class="cx-check"><input type="checkbox" data-new-episode>저장 후 원본의 진료 묶음에 연결 · '+esc(root.episode?.title||root.title)+'</label>':'')+'<button data-new-begin>이 날짜로 기록 시작</button>';
  body.querySelector('[data-new-begin]').onclick=async e=>{const date=body.querySelector('[data-new-date]').value;if(rows.some(x=>x.kind===target&&x.date===date)&&!g.confirm('선택한 날짜의 기록이 있습니다. 별도 기록을 시작할까요?'))return;const next={...c,originDate:c.originDate||c.date,date,plannedAt:c.plannedAt&&day(c.plannedAt)===date?c.plannedAt:'',entryDate:date,linkRoot:body.querySelector('[data-new-episode]')?.checked?{kind:root.kind,id:root.id}:null,connectionIdentity:s.a.identity()};e.target.disabled=true;try{if(next.linkRoot){const clinical=await related(c,'clinical',s.request),owner=episodeRoot(clinical,c);if(owner)next.linkRoot={kind:owner.kind,id:owner.id};}if(await s.a.navigate(target,next)!==false)close();}catch(err){if(s.valid())out.textContent=err.message;}finally{if(s.valid())e.target.disabled=false;}};
 }
 const linkJobs=new Map();
 async function created(kind,id,pid,origin){
  if(origin?.revisitTask)return g.ClinicContinuity?.created(kind,id,pid,origin);
  if(!origin?.linkRoot||!id||!pid||!adapter?.ready()||origin.connectionIdentity!==adapter.identity())return;
  const jobKey=adapter.identity()+':'+kind+':'+id,job=linkJobs.get(jobKey)||{kind,id,pid,origin,identity:adapter.identity(),done:false};linkJobs.set(jobKey,job);if(job.done||job.busy)return;job.busy=true;
  try{const a=adapter,valid=()=>a===adapter&&a.ready()&&a.identity()===job.identity;if(!valid())return;const request=async(p,o)=>{if(!valid())throw Error('병원 연결이 변경되었습니다.');const r=await a.request(p,o);if(!valid())throw Error('병원 연결이 변경되었습니다.');return r;};const record=await fresh({kind,id,date:origin.date},request),root=await fresh(origin.linkRoot,request);if(record.patient.id!==pid||root.patient.id!==pid||pid!==origin.patient.id)throw Error('같은 환자의 기록인지 확인해주세요.');if(!canCreate(a,root.kind))throw Error('기준 기록의 수정 권한이 필요합니다.');const old=root.source.body.connectionEpisode||{title:root.title,members:[]};if(!old.members.some(x=>x.kind===kind&&x.id===id))await request('/practice/clinical/cases/'+encodeURIComponent(root.id)+'/events',{method:'POST',body:JSON.stringify({revision:root.revision,requestKey:crypto.randomUUID(),kind:'connection.episode',data:{title:old.title,members:[...old.members,{kind,id}]}})});job.done=true;job.error='';a.notice('기록 저장 · 진료 묶음 연결 완료');
  }catch(e){job.error=e.message;adapter?.notice('기록은 저장됐지만 진료 묶음 연결이 남았습니다. 관련 기록에서 다시 연결해주세요.');}finally{job.busy=false;}
 }
 const canRead=(a,k)=>['bookings'].includes(k)?a.can('operations.read'):a.can('records.read');
 const canCreate=(a,k)=>k==='bookings'?a.can('operations.manage'):a.access?.(k,'edit')?.allowed!==false&&(k==='surgery'?a.can('clinical.approve'):a.can('records.edit'));
 async function open(ref){if(!adapter?.ready()||!ref?.id)return;if(ref.dirty){adapter.notice('원본을 저장한 뒤 관련 기록을 열어주세요.');return;}const d=modal('관련 기록·다음 업무'),s=session(d),body=d.querySelector('[data-cx-body]'),message=d.querySelector('[data-cx-message]');message.textContent='저장된 원본 확인 중…';
  try{const c=await fresh(ref,s.request);if(ref.patientId&&c.patient.id!==ref.patientId)throw Error('원본의 환자 연결이 변경되었습니다.');message.textContent='';body.innerHTML='<p><b>'+esc(c.patient.name)+'</b> · '+esc(c.patient.chartNumber||'차트번호 없음')+' · '+esc(c.date)+'<br>'+esc(names[c.kind]+' · '+c.title)+'</p><div class="cx-actions" data-cx-next></div><p>'+(!c.patient.id?'등록 환자를 연결하면 같은 환자의 기록과 후속관리 업무를 확인할 수 있습니다.':'같은 환자의 기록입니다. 날짜·진료명을 확인하고 기존 기록을 먼저 열어주세요.')+'</p><div data-cx-lists></div>';
   const actions=body.querySelector('[data-cx-next]');const job=linkJobs.get(s.a.identity()+':'+c.kind+':'+c.id);if(job?.error&&job.identity===s.a.identity()){const retry=document.createElement('button');retry.textContent='저장된 기록의 진료 묶음 연결 재시도';retry.onclick=async()=>{retry.disabled=true;await created(job.kind,job.id,job.pid,job.origin);if(s.valid()){message.textContent=job.done?'진료 묶음 연결 완료':job.error;retry.disabled=job.done;}};actions.append(retry);}
   function action(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{if(!s.valid())return;b.disabled=true;try{await fn();}catch(e){if(s.valid())message.textContent=e.message;}finally{if(s.valid())b.disabled=false;}};actions.append(b);}
   if(c.kind==='intake'){for(const kind of ['healthcheck','chronic','dental','neuro','ophthalmic'])if(s.a.access?.(kind,'edit')?.allowed!==false&&s.a.can('records.edit'))action(names[kind]+' 기록 시작',async()=>{if(await s.a.navigate(kind,c)!==false)close();});}if(c.patient.id&&s.a.can('materials.read')){action('퇴원 안내 준비',()=>materials(c));action('복약표 준비',()=>materials(c,3));}
   if(g.ClinicContinuity?.revisitLinks(c).length&&s.a.can('followup.manage'))action('연결된 재검 업무',()=>g.ClinicContinuity.originalTasks(c));
   if(c.kind==='surgery'&&g.ClinicContinuity&&canRead(s.a,'ledger'))action('기존 수술대장 확인·비교',()=>g.ClinicContinuity.surgeryLedger(c));
   if(c.kind!=='patient'&&c.patient.id&&s.a.can('followup.manage'))action('재검·후속관리 업무',()=>recheck(c));
   if(c.kind==='healthcheck'&&s.a.can('followup.manage'))action('관리 항목별 재검 업무',()=>g.ClinicCareLinks.management(c));if(c.kind==='surgery')action('수술 준비 · 동의서·예약',()=>g.ClinicCareLinks.preparation(c));if(c.kind==='ward')action('퇴원 준비 · 안내·복약·재검',()=>g.ClinicCareLinks.discharge(c));if(g.ClinicCareHandoff){if(['ward','surgery'].includes(c.kind))action('연결 원본 변경 확인',()=>g.ClinicCareHandoff.reviewSources(c));if(c.kind==='ward'&&g.ClinicCareHandoff.originId(c))action('인계한 마취 원본 보기',()=>g.ClinicCareHandoff.openOrigin(c));if(c.kind==='surgery'&&canCreate(s.a,'ward'))action('입원실로 인계',()=>g.ClinicCareHandoff.handoff(c));if(['ward','surgery'].includes(c.kind)&&canCreate(s.a,c.kind)&&c.status!=='closed')action('환자 주의사항 연결',()=>g.ClinicCareHandoff.precautions(c));}
   if(c.patient.id&&s.a.can('records.read'))action('이번 진료 묶음',()=>episodes(c));
   if(c.patient.id&&s.a.can('operations.read'))action('예정된 예약 확인',()=>appointments(c));
   if(c.kind==='ward'&&c.status!=='closed')action('입원기록으로 돌아가기',async()=>{const ok=await s.a.navigate('ward',c,c.id);if(ok!==false)close();});
   const groups=['clinical','consents','bookings','ledger'];
   await Promise.all(groups.map(async kind=>{if(!canRead(s.a,kind))return;const section=document.createElement('section');section.innerHTML='<h3>'+esc(kind==='clinical'?'임상 기록':names[kind])+'</h3><p data-state role="status">조회 중…</p><div class="cx-records"></div>';body.querySelector('[data-cx-lists]').append(section);const state=section.querySelector('[data-state]'),list=section.querySelector('.cx-records');
    let cursor='',rows=[],seen=new Set();const load=async()=>{state.textContent='조회 중…';try{const page=await relatedPage(c,kind,s.request,cursor);if(page.next&&seen.has(page.next))throw Error('기록 조회가 반복되었습니다. 목록을 다시 열어주세요.');if(page.next)seen.add(page.next);rows=[...new Map([...rows,...page.items].map(x=>[x.kind+':'+x.id,x])).values()];cursor=page.next;list.replaceChildren();if(!s.valid())return;state.textContent=rows.length?rows.length+'건'+(cursor?' · 이전 기록 더 있음':''):cursor?'현재 범위에 기록 없음':'연결된 기록 없음';for(const row of rows.sort((x,y)=>String(y.date).localeCompare(x.date))){if(!names[row.kind]||s.a.access?.(row.kind,'read')?.allowed===false)continue;const b=document.createElement('button');b.type='button';b.textContent=[row.date,row.title,row.status==='signed'?'서명 완료':row.status==='draft'?'초안':row.status==='void'?'철회':row.status==='closed'?'종료':row.status==='complete'?'작성 완료':'기록 열기'].filter(Boolean).join(' · ');b.onclick=async()=>{b.disabled=true;try{if(await s.a.navigate(row.kind,row,row.id)!==false)close();}catch(e){if(s.valid())message.textContent=e.message;}finally{b.disabled=false;}};list.append(b);}
     for(const target of kind==='clinical'?['surgery','dental','neuro','ophthalmic','chronic','healthcheck']:[kind])if(canCreate(s.a,target)){const b=document.createElement('button');b.type='button';b.textContent='새 '+names[target]+' 작성';b.onclick=()=>target==='ledger'&&c.kind==='surgery'&&g.ClinicContinuity?g.ClinicContinuity.surgeryLedger(c):newEntry(c,target,rows);list.append(b);}
     if(cursor){const more=document.createElement('button');more.textContent='이전 기록 더 보기';more.onclick=async()=>{more.disabled=true;await load();};list.append(more);}
    }catch(e){if(s.valid()){state.textContent=e.message+' · 조회 실패';const b=document.createElement('button');b.textContent='다시 조회';b.onclick=load;list.append(b);}}};await load();}));
  }catch(e){if(s.valid())message.textContent=e.message;}
 }
 async function materials(c,step=1,selected=false){if(step===3&&!selected&&g.RecordHandoff?.medications(c).length)return medicationPicker(c); const a=adapter;if(!c.patient.id)throw Error('등록 환자를 먼저 연결해주세요.');const ok=await a.materials(c,step);if(ok!==false)close();}
 function addDischargeReturn(host,c,fromBuilder=false){
  const origin=c.dischargeReturn,a=adapter;
  if(!origin||!a||origin.identity!==a.identity()||!g.ClinicCareLinks)return;
  const back=document.createElement('button');back.type='button';back.dataset.dischargeReturn='';back.textContent='퇴원 준비로 돌아가기';
  const status=document.createElement('span');status.setAttribute('role','status');
  back.onclick=async()=>{
   if(!a.ready()||a.identity()!==origin.identity)return;
   back.disabled=true;
   try{
    if(fromBuilder){
     const current=g.crmMaterialContext?.()?.patientId;
     if(current&&current!==origin.ref.patientId)throw Error('작성 중인 자료의 환자가 달라졌습니다. 입원 보드에서 해당 환자 기록을 열어주세요.');
     if(await a.navigate('ward',c,origin.ref.id)===false||a.identity()!==origin.identity)return;
    }
    await g.ClinicCareLinks.discharge(origin.ref);
   }catch(e){status.textContent=e.message||'퇴원 준비를 다시 열지 못했습니다.';}
   finally{back.disabled=false;}
  };
  host.append(back,status);
 }
 const recheckDrafts=new Map();
 const recheckKey=c=>adapter.identity()+':'+taskKey(c);
 async function recheck(c){if(!adapter?.ready()||!adapter.can('followup.manage')||!c.patient.id)return;const d=modal('재검·후속관리 업무'),s=session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');out.textContent='기존 업무 확인 중…';
  addDischargeReturn(d.querySelector('header'),c);
  const key=taskKey(c);let prior=null;
  try{if(c.issueId){const latest=await fresh(c,s.request);if(latest.patient.id!==c.patient.id)throw Error('환자 연결이 변경되었습니다.');c=await g.ClinicCareLinks.ensureIssueContext({...latest,issueId:c.issueId});if(!s.valid())return;}try{prior=(await s.request('/followup/cases/'+encodeURIComponent(key))).case;}catch(e){if(![404].includes(Number(e.status||e.statusCode)))throw e;}
   if(prior&&prior.patientId!==c.patient.id)throw Error('기존 업무의 환자가 다릅니다.');const old=prior?.internalTasks?.find(x=>x.stageDay===0);const roster=await s.request('/members');if(!s.valid())return;roster.members=(roster.members||[]).filter(x=>x.status==='active');if(old?.assigneeUserId&&!roster.members.some(x=>x.userId===old.assigneeUserId))roster.members.push({userId:old.assigneeUserId,displayName:'기존 담당자 · 확인 필요',status:'active'});
   body.innerHTML='<p>'+esc(c.patient.name)+' · '+esc(names[c.kind])+' · '+esc(c.date)+'</p><form><label>업무 내용<input name="title" maxlength="160" required value="'+esc(old?.title||(c.issueId?c.title:c.title+' 재검 확인'))+'"></label><label>예정일·시간<input name="dueAt" type="datetime-local" required value="'+esc(old?.dueAt?new Date(Date.parse(old.dueAt)+32400000).toISOString().slice(0,16):(c.issueId?'':(c.followupDate||c.date)+'T10:00'))+'"></label><label>담당자<select name="assigneeUserId"><option value="">미배정</option>'+(roster.members||[]).filter(x=>x.status==='active').map(x=>'<option value="'+esc(x.userId)+'"'+(old?.assigneeUserId===x.userId?' selected':'')+'>'+esc(x.displayName||x.email)+'</option>').join('')+'</select></label><p>선택한 원본·관리 항목별로 한 건의 업무를 유지합니다. 다시 저장하면 기존 업무를 수정합니다.</p><button type="submit">'+(prior?'업무 변경 저장':'업무 등록')+'</button><button type="button" data-book>검사 일정 예약</button></form>';
   out.textContent=old?.status==='completed'?'이미 완료된 업무입니다. 완료 기록은 유지됩니다.':prior?'등록된 업무를 불러왔습니다.':'';const form=body.querySelector('form'),kept=recheckDrafts.get(recheckKey(c));if(kept)for(const [name,value] of Object.entries(kept.values))if(form.elements[name])form.elements[name].value=value;if(kept?.bookingId)out.textContent='예약 연결됨 · 원내 업무는 아래에서 저장해주세요.';if(old?.status==='completed'||prior?.status==='completed')form.querySelector('[type=submit]').disabled=true;
   form.querySelector('[data-book]').hidden=!canCreate(s.a,'bookings');form.querySelector('[data-book]').onclick=async()=>{if(!s.valid()||!canCreate(s.a,'bookings')||!form.reportValidity())return;const values=Object.fromEntries(['title','dueAt','assigneeUserId'].map(k=>[k,form.elements[k].value])),at=values.dueAt;recheckDrafts.set(recheckKey(c),{...recheckDrafts.get(recheckKey(c)),values});await appointments({...c,date:day(at),plannedAt:at,title:values.title,recheckOrigin:c},true);};
   let saving=false,needsReload=false;form.onsubmit=async e=>{e.preventDefault();if(saving||needsReload||old?.status==='completed'||prior?.status==='completed'||!s.valid()||!s.a.can('followup.manage')||!form.reportValidity())return;const dueAt=new Date(form.elements.dueAt.value+':00+09:00').toISOString(),startDate=day(form.elements.dueAt.value),title=text(form.elements.title.value);saving=true;form.querySelector('[type=submit]').disabled=true;try{if(c.issueId){const latest=await fresh(c,s.request);if(latest.patient.id!==c.patient.id)throw Error('환자가 변경되었습니다.');g.ClinicCareLinks.issueContext({...latest,issueId:c.issueId});}const payload=g.ClinicCareLinks?g.ClinicCareLinks.taskPayload(c,prior,{title,dueAt:form.elements.dueAt.value,assigneeUserId:form.elements.assigneeUserId.value}):{patientId:c.patient.id,startDate,stageDays:[0],status:'active',expectedRevision:prior?.revision||0,internalTasks:[{day:0,title,dueAt,assigneeUserId:form.elements.assigneeUserId.value,enabled:true}]};const r=await s.request('/followup/cases/'+encodeURIComponent(key),{method:'PUT',body:JSON.stringify(payload)});if(r.case?.patientId!==c.patient.id||r.case?.caseKey!==key)throw Error('업무 저장 결과를 확인해주세요.');prior=r.case;recheckDrafts.delete(recheckKey(c));out.textContent='저장했습니다. 오늘 업무·후속관리에서 확인할 수 있습니다.';g.ClinicFollowupTasks?.load?.();}catch(e){if(s.valid()){out.textContent=e.message+' · 기존 업무를 다시 확인한 뒤 재시도해주세요.';needsReload=true;const retry=document.createElement('button');retry.type='button';retry.textContent='기존 업무 다시 확인';retry.onclick=()=>recheck(c);out.append(retry);}}finally{saving=false;if(s.valid())form.querySelector('[type=submit]').disabled=needsReload||prior?.status==='completed';}};
  }catch(e){if(s.valid()){out.textContent=e.message;body.innerHTML='<button type="button" data-retry>다시 확인</button>';body.querySelector('button').onclick=()=>recheck(c);}}
 }
 async function futureBookings(c,request){
  const from=today(),to=new Date(Date.parse(from+'T00:00:00Z')+365*86400000).toISOString().slice(0,10);let cursor='',rows=[],seen=new Set();
  for(let i=0;i<100;i++){const r=await request('/practice/support/bookings?'+new URLSearchParams({patientId:c.patient.id,from,to,...(cursor?{cursor}:{})}));if(r.patientId!==c.patient.id)throw Error('예정 예약 조회 기능을 다시 확인해주세요.');rows.push(...(r.items||[]).filter(x=>x.body?.patientId===c.patient.id&&x.status!=='cancelled').map(x=>context('bookings',x)));cursor=r.nextCursor||'';if(!cursor)return rows;if(seen.has(cursor))throw Error('예약 조회가 반복되었습니다.');seen.add(cursor);}throw Error('예약이 많습니다. 예약 화면에서 확인해주세요.');
 }
 async function appointments(c,creating=false){
  const d=modal('예정된 예약 확인'),s=session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');out.textContent='오늘부터 1년간의 예약 확인 중…';
  addDischargeReturn(d.querySelector('header'),c);
  try{const rows=await futureBookings(c,s.request);if(!s.valid())return;out.textContent=rows.length?'기존 예약을 먼저 확인해주세요.':'오늘부터 1년간 예정된 예약이 없습니다.';body.innerHTML='<p>'+esc(c.patient.name)+' · 재검 계획 '+esc(c.followupDate||c.date)+'</p><div class="cx-records"></div>';const list=body.querySelector('.cx-records');if(c.recheckOrigin){const back=document.createElement('button');back.textContent='재검 업무로 돌아가기 · 입력 유지';back.onclick=()=>recheck(c.recheckOrigin);body.prepend(back);}
   for(const row of rows){const b=document.createElement('button');b.textContent=row.plannedAt.replace('T',' ')+' · '+row.title;b.onclick=async()=>{b.disabled=true;try{if(await s.a.navigate('bookings',row,row.id)!==false)close();}catch(e){if(s.valid())out.textContent=e.message;}finally{b.disabled=false;}};list.append(b);}
   if(canCreate(s.a,'bookings')){const b=document.createElement('button');b.textContent='별도 예약 작성';b.onclick=async()=>{if(!s.valid())return;const date=creating?c.date:c.followupDate||today();if(rows.some(x=>x.date===date)&&!g.confirm('같은 날짜에 예약이 있습니다. 별도로 작성할까요?'))return;b.disabled=true;try{if(await s.a.navigate('bookings',{...c,date,plannedAt:creating?c.plannedAt:date+'T10:00'})!==false)close();}catch(e){if(s.valid())out.textContent=e.message;}finally{b.disabled=false;}};list.append(b);}
  }catch(e){if(s.valid()){if(c.recheckOrigin){const back=document.createElement('button');back.textContent='재검 업무로 돌아가기 · 입력 유지';back.onclick=()=>recheck(c.recheckOrigin);body.append(back);}out.textContent=e.message+' · 조회 실패';const b=document.createElement('button');b.textContent='다시 조회';b.onclick=()=>appointments(c,creating);body.append(b);}}
 }
 async function startFrom(ref,target){
  if(!adapter?.ready()||!canCreate(adapter,target))return;if(ref.dirty){adapter.notice('현재 기록을 먼저 저장해주세요.');return;}
  const d=modal('이 환자로 새 '+names[target]+' 시작'),s=session(d),out=d.querySelector('[data-cx-message]'),body=d.querySelector('[data-cx-body]');out.textContent='환자와 기존 기록 확인 중…';
  try{const c=await fresh(ref,s.request);if(ref.patientId&&c.patient.id!==ref.patientId)throw Error('환자 연결이 변경되었습니다.');const allRows=await related(c,'clinical',s.request),rows=allRows.filter(x=>x.kind===target);if(!s.valid())return;out.textContent='기존 기록을 먼저 확인하거나 새 기록을 시작하세요.';body.innerHTML='<p>'+esc(c.patient.name)+'</p><div class="cx-records"></div>';const list=body.querySelector('.cx-records');for(const row of rows){const b=document.createElement('button');b.textContent=row.date+' · '+row.title;b.onclick=async()=>{if(await s.a.navigate(target,row,row.id)!==false)close();};list.append(b);}const b=document.createElement('button');b.textContent='새 '+names[target]+' 작성';b.onclick=()=>newEntry(c,target,allRows);list.append(b);
  }catch(e){if(s.valid())out.textContent=e.message;}
 }
 async function medicationPicker(c){
  const d=modal('복약표로 이어받을 처방 선택'),s=session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]'),rows=g.RecordHandoff.medications(c);
  addDischargeReturn(d.querySelector('header'),c);
  body.innerHTML='<p>'+esc(c.patient.name)+' · '+esc(c.date)+'<br>현재 사용할 처방만 선택하세요. 투약 시간은 복약표에서 직접 확인합니다.</p><div class="cx-selection">'+rows.map((r,i)=>'<label class="cx-import-row cx-check"><input type="checkbox" data-rx="'+i+'" '+(!r.allowed?'disabled':'')+'><span>'+esc([r.eye,r.original.name,r.original.amount,r.original.frequency,r.original.duration,r.original.note].filter(Boolean).join(' · '))+(!r.allowed?'<small>기간 또는 문구 길이 확인 필요 · 원문 참고 후 직접 입력</small>':'')+'</span></label>').join('')+'</div><label class="cx-check"><input type="checkbox" data-rx-confirm>현재 처방과 적용 눈·횟수·기간을 확인했습니다.</label><button data-rx-apply disabled>선택한 처방으로 복약표 준비</button><button data-rx-skip>원문만 참고해 직접 작성</button>';
  const update=()=>{body.querySelector('[data-rx-apply]').disabled=!body.querySelector('[data-rx-confirm]').checked||!body.querySelector('[data-rx]:checked');};body.onchange=update;
  body.querySelector('[data-rx-apply]').onclick=async()=>{const chosen=[...body.querySelectorAll('[data-rx]:checked')].map(x=>rows[+x.dataset.rx].value);if(chosen.length>8){out.textContent='복약표는 최대 8종입니다. 선택을 줄여주세요.';return;}const b=body.querySelector('[data-rx-apply]');b.disabled=true;try{await materials({...c,selectedMedications:chosen},3,true);}catch(e){if(s.valid()){out.textContent=e.message;update();}}};body.querySelector('[data-rx-skip]').onclick=()=>materials(c,3,true).catch(e=>{if(s.valid())out.textContent=e.message;});
 }
 function importChoice(x,i){
  const disabled=x.duplicate||x.type==='photo'&&!x.allowed;
  const eye=['eye','tooth'].includes(x.type)?'<div class="cx-value-compare"><p><strong>기존 값</strong><br>'+esc(x.current||x.context||'미입력')+'</p><p><strong>가져온 값</strong><br>'+esc(x.value)+'</p></div><label>반영 방법<select data-import-mode="'+i+'" '+(disabled?'disabled':'')+'>'+(x.allowed?(x.conflict?'<option value="keep">기존 값 유지</option>'+(x.type==='tooth'&&!x.current?'<option value="append">기존 소견을 유지하고 추가</option>':'<option value="replace">가져온 값으로 변경</option>')+'':'<option value="value">빈칸에 반영</option>'):'')+'<option value="reference">참고 자료로만 보관</option></select></label>':'';
  const lab=x.type==='lab'?'<label>반영 방법<select data-import-mode="'+i+'">'+(x.allowed?'<option value="value">현재 검사값으로 반영</option>':'')+'<option value="reference">과거 참고로 남기기</option></select></label>'+(x.current!==null&&x.current!==undefined&&x.current!==''?'<label class="cx-check"><input type="checkbox" data-import-replace="'+i+'">기존 값 '+esc(x.current)+'을 원본 값으로 변경</label>':''):'';
  return '<article class="cx-import-row"><label class="cx-check"><input type="checkbox" data-import-pick="'+i+'" '+(disabled?'disabled':'')+'><span>'+esc(x.label)+'</span></label>'+(x.reason?'<small>'+esc(x.reason)+'</small>':'')+eye+lab+(x.type==='finding'?'<details><summary>소견 전문 확인</summary><p style="white-space:pre-wrap">'+esc(x.value)+'</p></details>':'')+'</article>';
 }
 async function importInto(target){
  if(!adapter?.ready()||!target.allowed())return;const initial=target.get(),pid=initial.item.patient_id;if(!pid)return;const fingerprint=JSON.stringify(initial.chart),recordId=initial.item.id;
  const d=modal(target.sourceKind==='ophthalmic'?'안과기록에서 소견·사진 가져오기':target.sourceKind==='dental'?'치과기록에서 소견·사진 가져오기':'다른 기록에서 검사·사진 가져오기'),s=session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');out.textContent='같은 환자의 기록 조회 중…';
  const current=()=>{const v=target.get();return s.valid()&&target.allowed()&&v.item.id===recordId&&v.item.patient_id===pid&&JSON.stringify(v.chart)===fingerprint;};
  try{const records=(await related({patient:{id:pid}},'clinical',s.request)).filter(x=>['healthcheck','chronic','dental','ophthalmic'].includes(x.kind)&&(!target.sourceKind||x.kind===target.sourceKind)&&x.id!==recordId&&s.a.access?.(x.kind,'read')?.allowed!==false);if(!s.valid())return;
   body.innerHTML='<label>원본 기록<select data-import-source><option value="">선택하세요</option>'+records.map((r,i)=>'<option value="'+i+'">'+esc(r.date+' · '+names[r.kind]+' · '+r.title)+'</option>').join('')+'</select></label><div data-import-rows></div>';out.textContent=records.length?'현재 입력은 선택 반영 전까지 유지됩니다.':'가져올 같은 환자의 기록이 없습니다.';
   let loadEpoch=0;body.querySelector('[data-import-source]').onchange=async e=>{const n=++loadEpoch,box=body.querySelector('[data-import-rows]');box.replaceChildren();if(e.target.value==='')return;out.textContent='원본 확인 중…';
    try{const c=await fresh(records[+e.target.value],s.request);if(!current()||n!==loadEpoch)return;if(c.patient.id!==pid)throw Error('같은 환자의 원본을 선택해주세요.');const sourceFingerprint=JSON.stringify(c.source),fields=g.RecordHandoff.fields,rows=g.RecordHandoff.candidates(c,target.kind,initial.chart,fields);
     box.innerHTML='<p>원본 '+esc(c.date)+' → 현재 기록 '+esc(initial.chart.date)+' · 선택한 내용만 반영합니다.</p>'+(c.kind==='dental'&&target.kind==='healthcheck'?'<div class="cx-import-bulk cx-dental-import-bulk" aria-label="치과기록 일괄 선택"><button type=button data-dental-import-all>전체 선택</button><button type=button data-dental-import-clear>전체 해제</button><span data-dental-import-count role=status aria-live=polite></span></div>':'')+(rows.some(x=>x.type==='eye')?'<div class="cx-import-bulk"><span>같은 날짜의 빈 항목만 선택</span><button type=button data-eye-import-group="all">전체</button><button type=button data-eye-import-group="measure">측정값</button><button type=button data-eye-import-group="reflex">신경반응</button><button type=button data-eye-import-group="clear">선택 해제</button></div>':'')+rows.map(importChoice).join('')+'<label class="cx-check"><input type="checkbox" data-import-confirm>원본 검사일·단위·참고범위와 선택한 내용을 확인했습니다.</label><button data-import-apply disabled>선택한 항목 반영</button>';
     const submit=box.querySelector('[data-import-apply]'),picked=()=>[...box.querySelectorAll('[data-import-pick]:checked:not(:disabled)')].filter(e=>box.querySelector('[data-import-mode="'+e.dataset.importPick+'"]')?.value!=='keep'),update=()=>{const n=picked().length;submit.disabled=!box.querySelector('[data-import-confirm]').checked||!n;submit.textContent=n?'선택한 '+n+'개 반영':'선택한 항목 반영';const count=box.querySelector('[data-dental-import-count]');if(count){const available=[...box.querySelectorAll('[data-import-pick]:not(:disabled)')],selected=available.filter(e=>e.checked).length;count.textContent='선택 '+selected+' / '+available.length+'개'+(selected!==n?' · 반영 '+n+'개':'');box.querySelector('[data-dental-import-all]').disabled=!available.length||selected===available.length;box.querySelector('[data-dental-import-clear]').disabled=!selected;}};box.onchange=update;
     for(const action of ['all','clear']){const button=box.querySelector('[data-dental-import-'+action+']');if(button)button.onclick=()=>{box.querySelectorAll('[data-import-pick]:not(:disabled)').forEach(e=>{e.checked=action==='all';});box.querySelector('[data-import-confirm]').checked=false;update();};}update();
     box.querySelectorAll('[data-eye-import-group]').forEach(b=>{
      const group=b.dataset.eyeImportGroup,eligible=x=>x.type==='eye'&&x.allowed&&!x.duplicate&&!x.current&&(group==='all'||(group==='measure'?['stt','iop'].includes(x.key.split(':').at(-1)):!['stt','iop'].includes(x.key.split(':').at(-1))));
      b.disabled=group!=='clear'&&!rows.some(eligible);
      b.onclick=()=>{for(const el of box.querySelectorAll('[data-import-pick]')){const i=+el.dataset.importPick,x=rows[i];if(group==='clear'){el.checked=false;continue;}if(!el.disabled&&eligible(x)){el.checked=true;box.querySelector('[data-import-mode="'+i+'"]').value='value';}}box.querySelector('[data-import-confirm]').checked=false;update();};
     });out.textContent=rows.length?'날짜가 다른 값은 현재 검사값에 넣지 않습니다. 사진·소견에는 원본 날짜를 남깁니다.':'반영할 검사·사진·소견이 없습니다.';
     submit.onclick=async()=>{submit.disabled=true;try{if(!current())throw Error('현재 입력이 변경되었습니다. 창을 닫고 다시 선택해주세요.');const latest=await fresh(c,s.request);if(JSON.stringify(latest.source)!==sourceFingerprint)throw Error('원본이 변경되었습니다. 다시 선택해주세요.');const selected=[];for(const el of picked()){const i=+el.dataset.importPick,x=rows[i],entry={key:x.key,mode:box.querySelector('[data-import-mode="'+i+'"]')?.value,reference:box.querySelector('[data-import-mode="'+i+'"]')?.value==='reference',replace:!!box.querySelector('[data-import-replace="'+i+'"]')?.checked};if(x.type==='photo'){const image=await s.request('/practice/clinical/cases/'+encodeURIComponent(c.id)+'/'+c.kind+'-images?id='+encodeURIComponent(x.image.id));entry.dataUrl=image.dataUrl;}selected.push(entry);}if(!current())throw Error('기록 또는 병원이 변경되었습니다. 다시 선택해주세요.');if(!selected.length)throw Error('반영할 항목을 선택해주세요.');const next=g.RecordHandoff.apply(c,target.kind,initial.chart,selected,fields);target.apply(next);close();s.a.notice('선택한 '+selected.length+'개를 반영했습니다. 작성 내용과 검사 대조 상태를 확인해주세요.');}catch(e){if(s.valid()){out.textContent=e.message;update();}}};
    }catch(e){if(s.valid()&&n===loadEpoch)out.textContent=e.message;}
   };
  }catch(e){if(s.valid())out.textContent=e.message;}
 }
 async function episodes(c){
  const d=modal('이번 진료 묶음'),s=session(d),body=d.querySelector('[data-cx-body]'),out=d.querySelector('[data-cx-message]');out.textContent='환자 기록 확인 중…';
  try{const clinical=await related(c,'clinical',s.request);if(!s.valid())return;const roots=clinical.filter(x=>canRead(s.a,x.kind)&&s.a.access?.(x.kind,'read')?.allowed!==false);body.innerHTML='<p>하나의 기준 기록에 관련 문서를 연결합니다. 같은 날짜의 다른 진료는 별도로 선택하세요.</p><label>기준 진료<select data-episode-root><option value="">선택하세요</option>'+roots.map((r,i)=>'<option value="'+i+'">'+esc((r.episode?'[묶음] ':'')+r.date+' · '+(r.episode?.title||r.title))+'</option>').join('')+'</select></label><div data-episode-content></div>';out.textContent=roots.length?'기준 기록과 함께 볼 문서를 선택하세요.':'환자의 진료 기록을 먼저 저장해주세요.';
   let loadEpoch=0;const select=body.querySelector('[data-episode-root]');select.onchange=async()=>{const n=++loadEpoch,box=body.querySelector('[data-episode-content]');box.replaceChildren();if(select.value==='')return;out.textContent='문서와 진행 상태 확인 중…';
    try{const root=await fresh(roots[+select.value],s.request);if(root.patient.id!==c.patient.id)throw Error('환자 연결을 확인해주세요.');const saved=root.source.body.connectionEpisode||{title:root.title,members:[]},groups=await Promise.all(['consents','bookings','ledger'].map(async k=>{if(!canRead(s.a,k))return [];try{return await related(root,k,s.request);}catch(e){return [{loadError:names[k]+' · '+e.message}];}})),future=canRead(s.a,'bookings')?await futureBookings(root,s.request).catch(e=>[{loadError:'예정 예약 · '+e.message}]):[];const failed=[...groups.flat(),...future].filter(x=>x.loadError);
     const rows=[...new Map([...clinical,...groups.flat(),...future].filter(x=>!x.loadError&&x.id!==root.id&&s.a.access?.(x.kind,'read')?.allowed!==false).map(x=>[x.kind+':'+x.id,x])).values()];if(!s.valid()||n!==loadEpoch)return;
     const missing=saved.members.filter(x=>!rows.some(r=>r.kind===x.kind&&r.id===x.id));const allowed=canCreate(s.a,root.kind);box.innerHTML='<label>진료 묶음 이름<input data-episode-title maxlength="120" value="'+esc(saved.title)+'" '+(!allowed?'disabled':'')+'></label><p>기준: '+esc(root.date+' · '+root.title)+'</p><div class="cx-episode-status"></div><div class="cx-selection">'+rows.map((r,i)=>'<label class="cx-check"><input type="checkbox" data-episode-pick="'+i+'" '+(saved.members.some(x=>x.kind===r.kind&&x.id===r.id)?'checked ':'')+(!allowed?'disabled':'')+'><span>'+esc(r.date+' · '+names[r.kind]+' · '+r.title+' · '+({signed:'서명 완료',draft:'초안',void:'철회',booked:'예약',active:'진행 중',closed:'종료',complete:'작성 완료',inProgress:'작성 중',amended:'완료 후 수정'}[r.status]||'상태 확인'))+'</span><button type="button" data-episode-open="'+i+'">열기</button></label>').join('')+'</div>'+(missing.length?'<p>조회 범위·권한 밖의 기존 연결 '+missing.length+'개는 그대로 유지합니다.</p>':'')+'<div data-episode-followup></div>'+(allowed?'<button data-episode-save>묶음 저장</button>':'');
     const status=()=>{const chosen=[root,...[...box.querySelectorAll('[data-episode-pick]:checked')].map(el=>rows[+el.dataset.episodePick])],stages=[['예약',['bookings']],['동의서',['consents']],['진료 기록',['surgery','dental','healthcheck','neuro','ophthalmic','chronic']],['수술대장',['ledger']],['입원',['ward']]];box.querySelector('.cx-episode-status').innerHTML=stages.map(([label,kinds])=>{const docs=chosen.filter(x=>kinds.includes(x.kind));return '<span>'+label+' '+(docs.length?docs.length+'건':'미연결')+'</span>';}).join('');};box.onchange=status;status();
     box.querySelectorAll('[data-episode-open]').forEach(b=>b.onclick=async()=>{const row=rows[+b.dataset.episodeOpen];if(await s.a.navigate(row.kind,row,row.id)!==false)close();});
     const followup=box.querySelector('[data-episode-followup]');if(s.a.can('followup.read')||s.a.can('followup.manage')){const refs=[root,...rows.filter(r=>saved.members.some(m=>m.kind===r.kind&&m.id===r.id))];for(const ref of refs){const line=document.createElement('p');line.textContent=(names[ref.kind]||'기록')+' · 후속관리 조회 중…';followup.append(line);const load=async()=>{try{const response=await s.request('/followup/cases/'+encodeURIComponent(taskKey(ref)));if(response.case?.patientId!==root.patient.id)throw Error('후속관리 환자를 확인해주세요.');if(!s.valid()||n!==loadEpoch)return;const tasks=response.case.internalTasks||[];line.textContent=names[ref.kind]+' · 재검·후속관리 '+tasks.filter(t=>t.status==='completed').length+' / '+tasks.length+'건 완료';}catch(e){if(!s.valid()||n!==loadEpoch)return;line.textContent=names[ref.kind]+(Number(e.status||e.statusCode)===404?' · 업무 미등록':' · 조회 실패');if(Number(e.status||e.statusCode)!==404){const retry=document.createElement('button');retry.textContent='다시 조회';retry.onclick=load;line.append(retry);}}};void load();}}
     if(s.a.can('followup.manage')){const b=document.createElement('button');b.textContent='재검·후속관리 업무 열기';b.onclick=()=>recheck(root);followup.append(b);}
     out.textContent=failed.length?'일부 목록 조회 실패 · 기존 연결은 보존됩니다. '+failed.map(x=>x.loadError).join(' / '):'문서의 실제 상태를 표시하며, 서명·승인 상태는 바꾸지 않습니다.';if(failed.length){const retry=document.createElement('button');retry.textContent='실패 목록 다시 확인';retry.onclick=()=>episodes(c);out.append(retry);}const save=box.querySelector('[data-episode-save]');if(save)save.onclick=async()=>{if(!s.valid()||!canCreate(s.a,root.kind))return;const title=text(box.querySelector('[data-episode-title]').value);if(!title){out.textContent='묶음 이름을 입력해주세요.';return;}save.disabled=true;try{const members=[...missing,...[...box.querySelectorAll('[data-episode-pick]:checked')].map(el=>{const row=rows[+el.dataset.episodePick];return {kind:row.kind,id:row.id};})];await s.request('/practice/clinical/cases/'+encodeURIComponent(root.id)+'/events',{method:'POST',body:JSON.stringify({revision:root.revision,requestKey:crypto.randomUUID(),kind:'connection.episode',data:{title,members}})});if(s.valid()){out.textContent='진료 묶음을 저장했습니다. 원본 기록의 내용은 유지됩니다.';save.textContent='저장 완료';}}catch(e){if(s.valid()){out.textContent=e.message+' · 다시 조회한 후 저장해주세요.';const b=document.createElement('button');b.textContent='최신 묶음 다시 조회';b.onclick=()=>episodes(c);box.append(b);}}};
    }catch(e){if(s.valid()&&n===loadEpoch)out.textContent=e.message;}
   };const preferred=episodeRoot(roots,c),index=roots.indexOf(preferred);if(index>=0){select.value=String(index);await select.onchange();}
  }catch(e){if(s.valid())out.textContent=e.message;}
 }

 function attach(root,getRef){
  let scheduled=false;
  const sync=()=>{
   scheduled=false;
   if(!adapter?.ready())return;
   const ref=getRef(),wardHost=root.querySelector('[data-ward-connection-actions]');
   if(!ref?.id){
    root.querySelectorAll('[data-connections-open],[data-care-transition]').forEach(x=>x.remove());
    if(wardHost)wardHost.hidden=true;
    return;
   }
   const controls=[['related','관련 기록·다음 업무',()=>open(getRef())]];
   if(g.ClinicContinuity&&ref.kind==='surgery'&&canRead(adapter,'ledger'))controls.push(['ledger-compare','수술대장 확인·비교',()=>g.ClinicContinuity.surgeryLedger(getRef())]);
   if(g.ClinicCareLinks){
    if(ref.kind==='healthcheck'&&adapter.can('followup.manage'))controls.push(['management','관리 항목별 재검 업무',()=>g.ClinicCareLinks.management(getRef())]);
    if(ref.kind==='surgery')controls.push(['preparation','수술 준비 · 동의서·예약',()=>g.ClinicCareLinks.preparation(getRef())]);
    if(ref.kind==='ward')controls.unshift(['discharge',wardHost?'퇴원 준비':'퇴원 준비 · 안내·복약·재검',()=>g.ClinicCareLinks.discharge(getRef())]);
   }
   if(g.ClinicCareHandoff){
    if(ref.kind==='surgery'||ref.kind==='ward'&&ref.linkedSources)controls.push(['source-review','연결 원본 변경 확인',()=>g.ClinicCareHandoff.reviewSources(getRef())]);
    if(ref.kind==='surgery'&&canCreate(adapter,'ward'))controls.push(['handoff','입원실로 인계',()=>g.ClinicCareHandoff.handoff(getRef())]);
    if(['ward','surgery'].includes(ref.kind)&&canCreate(adapter,ref.kind)){
     const entry=['precautions',ref.kind==='ward'?'환자 주의사항':'환자 주의사항 연결',()=>g.ClinicCareHandoff.precautions(getRef())];
     if(ref.kind==='ward')controls.unshift(entry);else controls.push(entry);
    }
   }
   if(wardHost)wardHost.hidden=!controls.length;
   root.querySelectorAll('[data-care-transition]').forEach(b=>{if(!controls.some(x=>x[0]===b.dataset.careTransition))b.remove();});
   for(const [kind,label,run] of controls){
    let b=root.querySelector(kind==='related'?'[data-connections-open]':'[data-care-transition="'+kind+'"]');
    if(!b){
     b=document.createElement('button');b.type='button';
     if(kind==='related')b.dataset.connectionsOpen='';else b.dataset.careTransition=kind;
     b.className='cs-connections-open';b.textContent=label;b.onclick=run;
     if(wardHost)wardHost.append(b);else root.prepend(b);
    }else if(wardHost&&b.parentElement!==wardHost)wardHost.append(b);
    b.disabled=!!ref.dirty;b.title=ref.dirty?'저장 후 연결할 수 있습니다.':'';
    if(kind==='source-review')g.ClinicCareHandoff?.updateSourceBadge(b,ref);
   }
  };
  const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(sync);}};
  const observer=new MutationObserver(schedule);
  observer.observe(root,{subtree:true,childList:true});
  root.addEventListener('input',schedule);root.addEventListener('change',schedule);schedule();
  return ()=>{observer.disconnect();root.removeEventListener('input',schedule);root.removeEventListener('change',schedule);};
 }
 function shortage(p){if(!adapter?.ready()||!adapter.can('purchases.read')){adapter?.notice('물품 요청 메뉴 권한을 확인해주세요.');return false;}return adapter.navigate('purchases',{product:p});}
 function materialReference(c){const r=c.record||{};return [names[c.kind]+' · '+c.date+' · '+c.title,r.medications&&'기록된 약물: '+r.medications,...(r.prescriptions||[]).map(x=>'처방 원문: '+[{od:'우안',os:'좌안',ou:'양안',systemic:'전신'}[x.eye],x.name,x.amount,x.frequency,x.duration,x.note].filter(Boolean).join(' · ')),r.followup&&'재검 계획: '+r.followup,r.plan&&'계획: '+r.plan,...(r.tasks||[]).filter(x=>!['cancelled','canceled','deleted'].includes(x.status)&&x.medication).map(x=>'입원 투약 참고: '+x.title)].filter(Boolean).join('\n');}
 function showMaterialReference(c){
  document.querySelectorAll('[data-clinical-material-reference],[data-ward-save-from-builder]').forEach(node=>node.remove());
  const host=document.getElementById('wizardSteps');if(!host)return;
  const wrapper=document.createElement('section');wrapper.dataset.clinicalMaterialReference='';
  addDischargeReturn(wrapper,c,true);
  const box=document.createElement('details'),title=document.createElement('summary'),p=document.createElement('p');
  title.textContent='원본 진료 참고 · 처방 확인 후 작성';p.style.whiteSpace='pre-wrap';p.textContent=materialReference(c);
  box.append(title,p);wrapper.append(box);host.before(wrapper);
  const panel=document.querySelector('#builder .builder-delivery-options'),origin=c.dischargeReturn,continuity=g.ClinicContinuity;
  if(!origin||origin.ref.kind!=='ward'||!panel||!adapter?.ready()||origin.identity!==adapter.identity()||!continuity?.canSaveDocument(adapter))return;
  const action=document.createElement('div');action.dataset.wardSaveFromBuilder='';action.className='cx-builder-discharge-save';
  const save=document.createElement('button');save.type='button';save.className='btn btn-secondary';save.textContent='입원기록에 저장·연결';
  const status=document.createElement('p');status.setAttribute('role','status');
  action.append(save,status);panel.prepend(action);
  save.onclick=async()=>{
   if(!action.isConnected)return;
   save.disabled=true;status.textContent='';
   try{await continuity.builderDischarge(c,()=>g.wardBuilderDischargeDraft());}
   catch(e){status.textContent=e.message||'작성한 안내문을 확인해주세요.';}
   finally{save.disabled=false;}
  };
 }
 const api={adapter:()=>adapter,notice:message=>adapter?.notice(message),modal,session,materials,canCreate,relatedPage,episodeRoot,newEntry,created,recheckDrafts,recheckKey,importInto,appointments,episodes,startFrom,futureBookings,fresh,names,materialReference,showMaterialReference,addDischargeReturn,config,context,sexCode,sexParts,species,breedEnglish,ledgerDraft,taskKey,taskSource,intakeNote,related,attach,open,recheck,shortage,close};if(typeof module==='object'&&module.exports)module.exports=api;else g.ClinicConnections=api;
})(typeof window==='undefined'?globalThis:window);
