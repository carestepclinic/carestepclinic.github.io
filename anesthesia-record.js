(function(g){
 'use strict';
 const metrics={heartRate:['심박수','회/분',0,300],respiratoryRate:['호흡수','회/분',0,100],etco2:['EtCO₂','mmHg',0,100],spo2:['SpO₂','%',50,100],temperature:['체온','°C',30,42],systolic:['수축기 혈압','mmHg',0,250],diastolic:['이완기 혈압','mmHg',0,150],meanPressure:['평균 혈압','mmHg',0,180]};
 const markers={anesthesiaStart:'마취 시작',anesthesiaEnd:'마취 종료',surgeryStart:'수술 시작',surgeryEnd:'수술 종료',intubation:'삽관',extubation:'발관',medication:'투약',infusion:'수액·CRI 설정',settings:'마취·환기 설정 변경',team:'수술 담당자 변경',other:'기타 사건'};
 const fields={diagnosis:'진단',operation:'수술명',surgeon:'집도의',assistant1:'제1 보조자',assistant2:'제2 보조자',anesthetist:'마취 담당자',breed:'품종',birthDate:'생년월일',age:'나이',sex:'성별·중성화',tube:'기도 기구·규격',reviewMinutes:'측정 재확인 표시 주기 · 분 · 병원에서 지정',note:'비고'};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const displayAmount=n=>Number.isFinite(Number(n))?String(Number(Number(n).toPrecision(12))):String(n??'');
 const medicationNote=s=>String(s??'').replace(/\b\d+\.\d{12,}\b/g,n=>displayAmount(n));
 const local=t=>new Date(new Date(t).getTime()+32400000).toISOString().slice(0,16);
 const when=t=>local(t).replace('T',' ');
 const clock=t=>local(t).slice(11);
 const input=(name,label,value='',type='text')=>`<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${type==='number'?'step="any"':''}></label>`;
 const btn=(act,text,extra='')=>`<button type="button" data-ar="${act}" ${extra}>${esc(text)}</button>`;

 const sexOptions=['미확인','미중성화 수컷','미중성화 암컷','중성화 수컷','중성화 암컷','수컷 · 중성화 미확인','암컷 · 중성화 미확인','성별 미확인 · 중성화','성별 미확인 · 미중성화'];
 function sexLabel(p={}){const sex=p.sex,neutered=p.neutered;if(!['male','female'].includes(sex))return neutered==='yes'?'성별 미확인 · 중성화':neutered==='no'?'성별 미확인 · 미중성화':'미확인';const label=sex==='male'?'수컷':'암컷';return neutered==='yes'?'중성화 '+label:neutered==='no'?'미중성화 '+label:label+' · 중성화 미확인';}
 function validBirthDate(value){return /^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;}
 function ageAt(birthDate,day){if(!validBirthDate(birthDate)||!validBirthDate(day)||birthDate>day)return '';const [y,m,d]=day.split('-').map(Number),[by,bm,bd]=birthDate.split('-').map(Number);const months=(y-by)*12+m-bm-(d<bd?1:0);if(months<1)return '1개월 미만';return [months>=12?Math.floor(months/12)+'세':'',months%12?months%12+'개월':''].filter(Boolean).join(' ');}
 function patientDemographics(item,rows=[],now=Date.now()){
  const sheet=item.body?.anesthesiaSheet||{},p={...item.patient,...item.body?.patientDemographics},modern=Object.hasOwn(sheet,'birthDate');
  const active=rows.filter(r=>!r.voided&&Number.isFinite(Date.parse(r.observedAt))).slice().sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
  const date=local(active.find(r=>r.marker==='anesthesiaStart')?.observedAt||active.find(r=>r.marker==='surgeryStart')?.observedAt||item.created_at||now).slice(0,10);
  const birthDate=modern?sheet.birthDate||'':sheet.age?'':p.birthDate||'';
  return {breed:Object.hasOwn(sheet,'breed')?sheet.breed:p.breed||'',birthDate,age:birthDate?ageAt(birthDate,date):sheet.age||'',sex:sheet.sex||(modern?'미확인':sexLabel(p)),date};
 }
 function patientSummary(item,rows=[]){const d=patientDemographics(item,rows);return [item.patient?.guardianName?'보호자 '+item.patient.guardianName:'',item.patient?.chartNumber||item.patient?.externalPatientId?'차트 '+(item.patient.chartNumber||item.patient.externalPatientId):'',d.breed,d.age||(d.birthDate?'생년월일 확인 필요':''),d.sex==='미확인'?'':d.sex].filter(Boolean).join(' · ');}
 function records(events){
  const result=new Map();for(const e of [...events].sort((a,b)=>a.revision-b.revision)){
   if(e.kind==='anesthesia.entry')result.set(e.body.recordId,{...e.body,revision:e.revision,eventId:e.id});
   else if(e.kind==='observation'&&Object.keys(e.body.values||{}).some(k=>metrics[k]))result.set(e.id,{...e.body,recordId:e.id,revision:e.revision,type:'measurement',legacy:true});
  }return [...result.values()].sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)||a.revision-b.revision);
 }
 // Keep the time axis relative to the actual anesthetic start, not wall-clock bins.
 function courseRange(rows,now=Date.now()){
  const active=rows.filter(r=>!r.voided&&Number.isFinite(Date.parse(r.observedAt))).sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
  const first=active.find(r=>r.marker==='anesthesiaStart')||active.find(r=>r.type==='measurement')||active[0];
  const start=first?Date.parse(first.observedAt):Math.floor(now/60000)*60000;
  const end=Math.max(start,...active.map(r=>Date.parse(r.observedAt)));
  return {start,minutes:Math.max(60,Math.ceil((end-start)/300000)*5)};
 }
 function printRanges(rows,maxMinutes=120){
  const range=courseRange(rows),parts=[];for(let elapsed=0;elapsed<range.minutes;elapsed+=maxMinutes)parts.push({start:range.start+elapsed*60000,minutes:Math.min(maxMinutes,range.minutes-elapsed)});return parts;
 }
 function pointFromClick(x,y,rect,start,minutes,lo,hi){
  const sx=(x-rect.left)/rect.width*720,sy=(y-rect.top)/rect.height*300;
  if(sx<54||sx>704||sy<14||sy>268)return null;
  const offset=Math.round(((sx-54)/650*minutes)/5)*5,value=lo+(268-sy)/254*(hi-lo);
  return {observedAt:new Date(start+offset*60000).toISOString(),value:Math.round(value*10)/10};
 }
 function graphEventMarkup(rows,start,minutes,left,right,top,bottom){
  const names={anesthesiaStart:'마취 시작',surgeryStart:'수술 시작',surgeryEnd:'수술 종료',anesthesiaEnd:'마취 종료',extubation:'발관'},colors={anesthesiaStart:'#3858a5',surgeryStart:'#9a5600',surgeryEnd:'#9a5600',anesthesiaEnd:'#3858a5',extubation:'#526273'};
  const events=rows.filter(r=>!r.voided&&names[r.marker]&&Number.isFinite(Date.parse(r.observedAt))&&Date.parse(r.observedAt)>=start&&Date.parse(r.observedAt)<=start+minutes*60000).slice().sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
  const lanes=[];return events.map(r=>{const x=left+(Date.parse(r.observedAt)-start)/(minutes*60000)*(right-left),label=names[r.marker]+' '+clock(r.observedAt),w=126,tx=Math.min(Math.max(x+3,left),right-w),lane=lanes.findIndex(end=>end+5<tx),i=lane<0?lanes.length:lane;lanes[i]=tx+w;const y=top+4+i*19,color=colors[r.marker];
   return '<g data-ar-event="'+esc(r.marker)+'" style="pointer-events:none"><line class="ar-phase-line" x1="'+x+'" x2="'+x+'" y1="'+top+'" y2="'+bottom+'" style="stroke:'+color+';stroke-dasharray:4 3;stroke-width:1.3"/><rect x="'+tx+'" y="'+y+'" width="'+w+'" height="17" rx="3" style="fill:white;fill-opacity:.94;stroke:none"/><text class="ar-phase-label" x="'+(tx+3)+'" y="'+(y+12)+'" style="fill:'+color+';font-size:12px;font-weight:600">'+esc(label)+'</text><title>'+esc(label)+'</title></g>';
  }).join('');
 }
 function graph(key,rows,start,minutes,events=[]){
  const [label,unit,min,max]=metrics[key],end=start+minutes*60000;
  const points=rows.filter(r=>!r.voided&&r.type==='measurement'&&r.values?.[key]!=null&&Date.parse(r.observedAt)>=start&&Date.parse(r.observedAt)<=end);
  const lo=Math.min(min,...points.map(r=>r.values[key])),hi=Math.max(max,...points.map(r=>r.values[key]));
  const x=t=>54+(Date.parse(t)-start)/(minutes*60000)*650,y=v=>268-(v-lo)/(hi-lo)*254;
  let svg='';for(let i=0;i<=4;i++){const yy=14+i*63.5;svg+=`<line x1="54" x2="704" y1="${yy}" y2="${yy}"/><text x="48" y="${yy+4}" text-anchor="end">${Number((hi-(hi-lo)*i/4).toFixed(key==='temperature'?1:0))}</text>`;}
  const gridStep=Math.max(5,Math.ceil(minutes/96/5)*5),labelStep=gridStep*Math.max(1,Math.ceil(minutes/8/gridStep));for(let i=0;i<=minutes;i+=gridStep){const xx=54+i/minutes*650;svg+=`<line x1="${xx}" x2="${xx}" y1="14" y2="268" class="ar-minor"/>`;if(i%labelStep===0)svg+=`<text x="${xx}" y="292" text-anchor="${i===0?'start':i===minutes?'end':'middle'}">${clock(start+i*60000)}</text>`;}
  // Only connect adjacent observations within two 5-minute columns; missing intervals remain visible.
  for(let i=1;i<points.length;i++)if(Date.parse(points[i].observedAt)-Date.parse(points[i-1].observedAt)<=600000)svg+=`<path class="ar-trace" d="M${x(points[i-1].observedAt)} ${y(points[i-1].values[key])} L${x(points[i].observedAt)} ${y(points[i].values[key])}"/>`;
  svg+=graphEventMarkup(events,start,minutes,54,704,14,268);
  for(const r of points)svg+=`<circle tabindex="0" role="button" aria-label="${esc(label+' '+r.values[key]+' '+unit+' · '+when(r.observedAt))}" data-ar-point="${esc(r.recordId)}" cx="${x(r.observedAt)}" cy="${y(r.values[key])}" r="5"><title>${when(r.observedAt)} · ${r.values[key]} ${unit}</title></circle>`;
  return `<section class="ar-chart"><h4>${label} <small>${unit}</small></h4><svg viewBox="0 0 720 300" data-ar-chart="${key}" data-start="${start}" data-minutes="${minutes}" data-lo="${lo}" data-hi="${hi}" role="img" aria-label="${label} 시간별 기록">${svg}</svg></section>`;
 }
 const ventilationNames={spontaneous:'자발호흡',assisted:'보조환기',mechanical:'기계환기'};
 function settingsText(d={}){return [d.agent!=null?d.agent+' · 설정 농도 '+d.concentration+'%':'',d.ventilation?ventilationNames[d.ventilation]:'',d.oxygen?'산소 '+d.oxygen:''].filter(Boolean).join(' · ');}
 function latestSettings(rs){const out={};for(const r of rs.filter(r=>!r.voided&&r.marker==='settings').slice().sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)||a.revision-b.revision)){if(r.settings?.agent!=null)out.agent={text:settingsText({agent:r.settings.agent,concentration:r.settings.concentration}),at:r.observedAt};if(r.settings?.ventilation)out.ventilation={text:ventilationNames[r.settings.ventilation],at:r.observedAt};if(r.settings?.oxygen)out.oxygen={text:r.settings.oxygen,at:r.observedAt};}return out;}
 function latestInfusions(rs){const out=new Map();for(const r of rs.filter(r=>!r.voided&&r.marker==='infusion'&&r.administration).slice().sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)||a.revision-b.revision))out.set(r.administration.name,{...r.administration,at:r.observedAt});return [...out.values()];}
 function settingsSummary(rs,label='현재 설정',actions=false,leading=''){const x=latestSettings(rs),fluids=latestInfusions(rs);return '<section class="ar-settings-summary"><b>'+esc(label)+'</b><div>'+leading+[['agent','흡입마취제'],['ventilation','환기 방식'],['oxygen','산소 공급']].map(([k,l])=>'<p>'+l+' · '+(x[k]?esc(x[k].text)+' <small>'+when(x[k].at)+'</small>':(actions?'':'미기록'))+(actions?' <button type="button" data-ar="adjust-setting" data-key="'+k+'">'+(x[k]?'변경':'입력')+'</button>':'')+'</p>').join('')+'<div class="ar-fluid-settings">'+fluids.map(r=>'<p>수액·CRI · '+esc(r.name)+' · '+r.rate+' mL/hr'+(r.rate===0?' · 중단':'')+' <small>'+when(r.at)+'</small>'+(actions?' <button type="button" data-ar="adjust-infusion" data-key="'+esc(r.name)+'">변경</button>':'')+'</p>').join('')+(actions?'<p><button type="button" data-ar="infusion">'+(fluids.length?'수액·CRI 추가':'수액·CRI 입력')+'</button></p>':(!fluids.length?'<p>수액·CRI · 미기록</p>':''))+'</div></div></section>';}
 function metricRecency(rs,key,now=Date.now(),reviewMinutes=0){const r=rs.filter(r=>!r.voided&&r.type==='measurement'&&r.values?.[key]!=null).at(-1),age=r?Math.max(0,Math.floor((now-Date.parse(r.observedAt))/60000)):null;return {record:r,age,stale:!!r&&reviewMinutes>0&&age>=reviewMinutes};}
 function mergeEvents(previous,incoming){const out=new Map(previous.map(e=>[e.id,e]));for(const e of incoming)out.set(e.id,e);return [...out.values()].sort((a,b)=>a.revision-b.revision);}
 // Print uses a transposed measurement matrix: every value, recorder and note is retained.
 function printMatrix(rs){
  const measured=rs.filter(r=>!r.voided&&r.type==='measurement'),presentMetrics=Object.entries(metrics).filter(([k])=>measured.some(r=>r.values?.[k]!=null)),missingMetrics=Object.entries(metrics).filter(([k])=>!presentMetrics.some(([id])=>id===k));let html='';
  for(let offset=0;offset<measured.length;offset+=12){const batch=measured.slice(offset,offset+12);
   html+='<table class="ap-matrix"><thead><tr><th>측정 · 단위</th>'+batch.map(r=>'<th>'+clock(r.observedAt)+'</th>').join('')+'</tr></thead><tbody>'+presentMetrics.map(([k,m])=>'<tr><th>'+m[0]+' <small>'+m[1]+'</small></th>'+batch.map(r=>'<td>'+esc(r.values?.[k]??'—')+'</td>').join('')+'</tr>').join('')+'<tr><th>기록자</th>'+batch.map(r=>'<td>'+esc(r.recorder?.name||'미기록')+(r.legacy?' · 기존 관찰':'')+'</td>').join('')+'</tr></tbody></table>';
  }
  if(measured.length&&missingMetrics.length)html+='<p class="cp-unrecorded">미측정: '+missingMetrics.map(([,m])=>m[0]).join(' · ')+'</p>';
  const notes=measured.filter(r=>r.note);return html+(notes.length?'<div class="ap-notes">'+notes.map(r=>'<p>'+when(r.observedAt)+' · 측정 메모: '+esc(r.note)+'</p>').join('')+'</div>':'');
 }
 function printGraph(k,rs,range){
  const [label,unit,min,max]=metrics[k],points=rs.filter(r=>r.type==='measurement'&&r.values?.[k]!=null),lo=Math.min(min,...points.map(r=>r.values[k])),hi=Math.max(max,...points.map(r=>r.values[k]));
  const phases=rs.filter(r=>['anesthesiaStart','intubation','surgeryStart','surgeryEnd','anesthesiaEnd','extubation'].includes(r.marker));
  const x=t=>32+(Date.parse(t)-range.start)/(range.minutes*60000)*272;
  // Keep ordinary phase numbers on one baseline. Move only badges, never event times.
  const badges=[];for(let offset=0;offset<phases.length;offset+=16){const batch=phases.slice(offset,offset+16),xs=batch.map(r=>x(r.observedAt));for(let i=1;i<xs.length;i++)xs[i]=Math.max(xs[i],xs[i-1]+18);if(xs.at(-1)>304){xs[xs.length-1]=304;for(let i=xs.length-2;i>=0;i--)xs[i]=Math.min(xs[i],xs[i+1]-18);}batch.forEach((r,i)=>badges.push({r,n:offset+i+1,x:xs[i],y:2+Math.floor(offset/16)*19}));}
  const plotTop=phases.length?28+(Math.ceil(phases.length/16)-1)*19:16,plotBottom=plotTop+64,y=v=>plotBottom-(v-lo)/(hi-lo)*64;let s='';
  for(let i=0;i<=2;i++){const v=lo+(hi-lo)*i/2,yy=y(v);s+='<line x1="32" x2="304" y1="'+yy+'" y2="'+yy+'"/><text x="28" y="'+(yy+3)+'" text-anchor="end">'+Number(v.toFixed(1))+'</text>';}
  for(let i=0;i<=3;i++){const t=range.start+range.minutes*60000*i/3,xx=32+i*272/3;s+='<line x1="'+xx+'" x2="'+xx+'" y1="'+plotTop+'" y2="'+plotBottom+'"/><text x="'+xx+'" y="'+(plotBottom+15)+'" text-anchor="'+(i===0?'start':i===3?'end':'middle')+'">'+clock(t)+'</text>';}
  for(let i=1;i<points.length;i++)if(Date.parse(points[i].observedAt)-Date.parse(points[i-1].observedAt)<=600000)s+='<path d="M'+x(points[i-1].observedAt)+' '+y(points[i-1].values[k])+' L'+x(points[i].observedAt)+' '+y(points[i].values[k])+'"/>';
  s+=badges.map(b=>'<g class="ap-phase" data-phase-number="'+b.n+'"><line class="ap-phase-line" x1="'+x(b.r.observedAt)+'" x2="'+x(b.r.observedAt)+'" y1="'+plotTop+'" y2="'+plotBottom+'" style="stroke:#667d70;stroke-dasharray:3 3"/><line class="ap-phase-leader" x1="'+b.x+'" y1="'+(b.y+15)+'" x2="'+x(b.r.observedAt)+'" y2="'+plotTop+'" style="stroke:#667d70;stroke-width:.8"/><rect class="ap-phase-badge" x="'+(b.x-7)+'" y="'+b.y+'" width="14" height="15" rx="3" style="fill:#f0f5f2;stroke:#667d70;stroke-width:.8"/><text class="ap-phase-number" x="'+b.x+'" y="'+(b.y+11)+'" text-anchor="middle" style="font-size:11px;font-weight:600">'+b.n+'</text><title>'+esc(markers[b.r.marker]+' '+when(b.r.observedAt))+'</title></g>').join('');
  s+=points.map(r=>'<circle cx="'+x(r.observedAt)+'" cy="'+y(r.values[k])+'" r="2"/>').join('');
  return '<section class="ap-chart"><h3>'+label+' <small>'+unit+'</small></h3><svg viewBox="0 0 320 '+(plotBottom+22)+'" role="img" aria-label="'+label+' 시간별 기록 · 번호는 진행·처치 표의 사건 번호">'+s+'</svg></section>';
 }

 function elapsedText(milliseconds){const seconds=Math.floor(milliseconds/1000);if(!Number.isFinite(seconds)||seconds<0)return '시각 확인 필요';const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;return [h?h+'시간':'',m?m+'분':'',s?s+'초':''].filter(Boolean).join(' ')||'0분';}
 function procedureDurations(rs){const rows=rs.filter(r=>!r.voided&&r.type==='marker'&&Number.isFinite(Date.parse(r.observedAt))).slice().sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));return [['surgery','수술 소요시간','surgeryStart','surgeryEnd'],['anesthesia','마취 소요시간','anesthesiaStart','anesthesiaEnd']].map(([key,label,startKey,endKey])=>{const start=rows.find(r=>r.marker===startKey),end=rows.filter(r=>r.marker===endKey).at(-1);return {key,label,text:start&&end?elapsedText(Date.parse(end.observedAt)-Date.parse(start.observedAt)):start?'종료 시각 미기록':end?'시작 시각 미기록':'미기록'};});}
 function durationSummary(rs){return '<aside class="ar-duration-summary" aria-label="수술·마취 소요시간">'+procedureDurations(rs).map(d=>'<span><small>'+d.label+'</small><strong title="'+esc(d.text)+'">'+esc(/초/.test(d.text)?(d.text.replace(/\s*\d+초$/,'')||'1분 미만'):d.text)+'</strong></span>').join('')+'</aside>';}
 function printTiming(rs){return '<section class="ap-timing"><div>'+['anesthesiaStart','intubation','surgeryStart','surgeryEnd','anesthesiaEnd','extubation'].map(key=>{const r=rs.filter(r=>r.type==='marker'&&r.marker===key).at(-1);return '<span><small>'+markers[key]+'</small><b>'+(r?when(r.observedAt):'미기록')+'</b></span>';}).join('')+'</div>'+durationSummary(rs)+'</section>';}
 function printDocument({rows:source,ranges,item,fieldValues={},plan='',legacy='',administration=()=>'',complete=true,detailed=true,bodyOnly=false}){
  const rows=source.filter(r=>!r.voided).slice().sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
  // Half-open intervals keep boundary events and measurements exactly once.
  ranges=ranges.flatMap(range=>{const out=[];for(let offset=0;offset<range.minutes;offset+=120)out.push({start:range.start+offset*60000,minutes:Math.min(120,range.minutes-offset)});return out;});
  const events=(rs,showDate=false,compact=false)=>{const phases=rs.filter(r=>['anesthesiaStart','intubation','surgeryStart','surgeryEnd','anesthesiaEnd','extubation'].includes(r.marker)),items=rs.filter(r=>r.type==='marker');if(!items.length)return '';const time=r=>showDate?when(r.observedAt):clock(r.observedAt),label=r=>(phases.includes(r)?'<b class="ap-phase-key">'+(phases.indexOf(r)+1)+'</b> ':'')+esc(markers[r.marker]||r.marker),details=r=>esc([administration(r),r.marker==='settings'?settingsText(r.settings):'',r.note].filter(Boolean).filter((x,i,arr)=>arr.indexOf(x)===i).join(' · ')||'—');return compact?'<table class="ap-event-table ap-event-compact"><thead><tr><th>시각</th><th>진행·처치·설정</th></tr></thead><tbody>'+items.map(r=>'<tr><th>'+time(r)+'</th><td>'+label(r)+(details(r)!=='—'?'<p>'+details(r)+'</p>':'')+'<small>기록 '+esc(r.recorder?.name||'미기록')+'</small></td></tr>').join('')+'</tbody></table>':'<table class="ap-event-table"><thead><tr><th>시각</th><th>진행·처치</th><th>내용·투약량·설정</th><th>기록자</th></tr></thead><tbody>'+items.map(r=>'<tr><th>'+time(r)+'</th><td>'+label(r)+'</td><td>'+details(r)+'</td><td>'+esc(r.recorder?.name||'미기록')+'</td></tr>').join('')+'</tbody></table>' ;};
  const before=complete?rows.filter(r=>Date.parse(r.observedAt)<ranges[0].start):[];
  fieldValues={...patientDemographics(item,rows),...fieldValues};
  const metadata=Object.entries(fields).filter(([k])=>!['breed','birthDate','age','sex','reviewMinutes'].includes(k)&&fieldValues[k]&&fieldValues[k]!=='미입력').map(([k,l])=>'<span><b>'+l+'</b> '+esc(fieldValues[k])+'</span>').join('');
  const buckets=ranges.map((range,i)=>({range,rs:rows.filter(r=>Date.parse(r.observedAt)>=range.start&&(i===ranges.length-1?Date.parse(r.observedAt)<=range.start+range.minutes*60000:Date.parse(r.observedAt)<range.start+range.minutes*60000))}));
  let sections=buckets.map(({range,rs},i)=>{const end=range.start+range.minutes*60000,prior=rows.filter(r=>Date.parse(r.observedAt)<range.start),settings=latestSettings(prior),fluids=latestInfusions(prior),carried=[...Object.values(settings).map(v=>v.text+' ('+when(v.at)+')'),...fluids.map(v=>v.name+' '+v.rate+' mL/hr ('+when(v.at)+')')];const eventRows=rs.filter(r=>r.type==='marker'),compact=eventRows.length>0&&eventRows.length<=6&&eventRows.reduce((n,r)=>n+String(r.note||'').length+String(administration(r)).length+String(r.recorder?.name||'').length,0)<500&&Object.keys(metrics).some(k=>rs.some(r=>r.type==='measurement'&&r.values?.[k]!=null))&&Object.keys(metrics).filter(k=>rs.some(r=>r.type==='measurement'&&r.values?.[k]!=null)).length<=4;const overview=(eventRows.length?'<div class="ap-interval-events"><h2>이 구간의 투약·처치·진행</h2>'+events(rs,false,compact)+'</div>':'')+'<div class="ap-interval-charts"><h2 class="ap-section-title">모니터링 · '+clock(range.start)+'–'+clock(end)+'</h2><div class="ap-charts">'+Object.keys(metrics).map(k=>printGraph(k,rs,range)).join('')+'</div></div>';return '<section class="print-page"><header data-print-range="'+esc(when(range.start)+' ~ '+when(end)+' · 구간 '+(i+1)+' / '+ranges.length)+'"><h1>마취 기록지 · '+esc(item.patient.name)+'</h1><p>'+esc([item.body.species==='cat'?'고양이':'개',item.body.weight!=null?item.body.weight+' kg':'',patientSummary(item,rows)].filter(Boolean).join(' · '))+' · '+when(range.start)+' ~ '+when(end)+' · 구간 '+(i+1)+' / '+ranges.length+'</p></header>'+(i===0?'<div class="ap-meta">'+metadata+'</div>'+printTiming(rows)+legacy+(before.length?'<h2>마취 시작 전 진행·처치</h2>'+events(before,true):''):'')+(carried.length?'<p class="ap-carry"><b>구간 시작 전 설정</b> '+esc(carried.join(' · '))+'</p>':'')+'<div class="'+(compact?'ap-interval-pair':'ap-interval-flow')+'">'+overview+'</div></section>';}).join('');
  if(detailed){if(before.some(r=>r.type==='measurement')||buckets.some(({rs})=>rs.some(r=>r.type==='measurement')))sections+='<section class="ap-data-appendix"><h2>상세 측정값·기록자</h2><p>— 미측정 · 그래프의 번호는 각 구간 진행·처치 표의 번호입니다.</p>'+(before.length?'<h3>마취 시작 전 · '+when(before[0].observedAt)+'</h3>'+printMatrix(before):'')+buckets.filter(({rs})=>rs.some(r=>r.type==='measurement')).map(({range,rs})=>'<section><h3>'+when(range.start)+' ~ '+when(range.start+range.minutes*60000)+'</h3>'+printMatrix(rs)+'</section>').join('')+'</section>';if(plan)sections+='<section class="ap-plan"><h2>계산기 준비량 · 실제 투약 아님</h2><pre>'+esc(plan)+'</pre></section>';}
  else {const notes=rows.filter(r=>r.type==='measurement'&&r.note&&(complete||ranges.some(range=>Date.parse(r.observedAt)>=range.start&&Date.parse(r.observedAt)<=range.start+range.minutes*60000)));if(notes.length)sections+='<section class="ap-notes"><h2>측정 중 특이사항</h2>'+notes.map(r=>'<p>'+when(r.observedAt)+' · '+esc(r.note)+' · 기록 '+esc(r.recorder?.name||'미기록')+'</p>').join('')+'</section>';}
  if(bodyOnly)return sections;
  const footer=JSON.stringify('마취 기록지 · '+item.patient.name+' · '+when(ranges[0].start)+' · — 미측정').replace(/</g,'\\3c ').replace(/[\n\r\f]/g,' ');
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>마취 기록지</title><style>'+`@page{size:A4 landscape;page-orientation:upright;margin:7mm 7mm 10mm;@bottom-left{content:${footer};font:9px "Malgun Gothic",sans-serif}@bottom-right{content:counter(page) " / " counter(pages);font:9px Arial}}*{box-sizing:border-box}body{margin:0;font:11px/1.35 "Malgun Gothic",Arial,sans-serif;color:#142b48}h1{font-size:17px;margin:0}h2{font-size:11px;margin:5px 0 2px}header{display:flex;justify-content:space-between;align-items:baseline;gap:12px;border-bottom:1px solid #506680;padding-bottom:4px}header p{margin:0;font-size:10px}p{margin:2px 0;overflow-wrap:anywhere}.ap-meta{display:flex;flex-wrap:wrap;gap:3px 16px;padding:5px 0}.ap-meta span{overflow-wrap:anywhere;max-width:100%}.ap-meta b{color:#40516c}.ap-charts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3px 10px;margin:5px 0}.ap-chart{break-inside:avoid;min-width:0}.ap-chart h3{font-size:11px;margin:0}.ap-chart h3 small{font-size:9px;font-weight:400}.ap-chart svg{display:block;width:100%;height:auto}svg line{stroke:#d5dbe2;stroke-width:.7}svg path{fill:none;stroke:#183e78;stroke-width:1.4}svg circle{fill:#183e78}svg text{font:11px Arial,sans-serif;fill:#243954}.ap-matrix{border-collapse:collapse;table-layout:fixed;width:100%;font-size:10px;margin:5px 0;break-inside:avoid}.ap-matrix th,.ap-matrix td{border:1px solid #b3bfcc;text-align:center;padding:1px 2px;overflow-wrap:anywhere}.ap-matrix th:first-child{width:101px;text-align:left}.ap-matrix th{background:#f0f3f7}.ap-matrix small{font-size:9px;font-weight:400}.ap-events p{border-bottom:1px solid #dfe4ea;padding:2px 0;break-inside:avoid}.ap-events span{color:#475569}.ap-notes p{break-inside:avoid}.ap-plan pre{font:10px/1.4 "Malgun Gothic",sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;margin:2px 0}.print-page+.print-page{break-before:page}.ap-controls{padding:12px;background:#eef3fb;margin-bottom:10px;font-size:13px}.ap-controls button{padding:8px 18px;margin-right:12px}.ar-legacy-settings{font-size:10px}.ap-carry{font-size:10px}.ap-timing{border:1px solid #bccbda;border-radius:4px;padding:5px 8px;margin:4px 0;break-inside:avoid;background:#f3f6fa}.ap-timing>div{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}.ap-timing span small,.ap-timing span b{display:block}.ap-timing small{font-size:9px;color:#52657b}.ar-duration-summary{display:flex;gap:24px;align-items:center;margin-top:4px;padding-top:4px;border-top:1px solid #cbd5e1}.ar-duration-summary span{display:flex;align-items:center;gap:8px}.ar-duration-summary strong{font-size:12px}.ap-section-title{padding:3px 0;border-bottom:1px solid #bdc9d5;margin:6px 0 3px}.ap-meta{font-size:10px;border-bottom:1px solid #e1e6eb}.ap-events{columns:2;column-gap:16px}.ap-events p{font-size:10px;break-inside:avoid}.ap-plan{border-top:1px solid #cbd5e1;margin-top:5px;padding-top:3px}.ap-chart{border:1px solid #e0e6ed;padding:3px;border-radius:3px}.ap-matrix tr:nth-child(even){background:#f7f9fc}@media screen{body{max-width:1100px;margin:16px auto;padding:12px}.print-page{margin-bottom:24px;border:1px solid #cbd5e1;padding:15px}}@media print{.ap-controls{display:none}thead{display:table-header-group}header{break-after:avoid}.ap-plan h2{break-after:avoid}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}*{box-sizing:border-box}p,td,th{overflow-wrap:anywhere}.ap-controls{font:13px/1.5 "Malgun Gothic",sans-serif;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;padding:0;background:transparent}.ap-controls button{padding:9px 14px;border:1px solid #bdcece;border-radius:6px;background:white;color:#19334a;font:inherit;font-weight:600;cursor:pointer}.ap-controls button:disabled{opacity:.55;cursor:wait}@media screen{html{background:#e9eeed}body{margin:0;padding:16px;max-width:none}.ap-controls{max-width:297mm;margin:0 auto 14px}.print-page{width:297mm;max-width:100%;min-height:210mm;margin:0 auto 24px;padding:7mm;background:white;border:0;box-shadow:0 2px 12px #19334a20;overflow-wrap:anywhere}}@media print{html,body{background:white;margin:0;padding:0;width:auto;max-width:none;transform:none;zoom:1}.ap-controls{display:none!important}.print-page{width:auto;max-width:none;min-height:0;margin:0;padding:0;border:0;box-shadow:none;transform:none;zoom:1}h1,h2,h3{break-after:avoid}p{orphans:2;widows:2}}@media screen{.print-page{padding-bottom:10mm}}@media screen and (max-width:900px){.print-page{max-width:none}.ap-controls{position:sticky;left:0}}`+'</style></head><body><div class="ap-controls"><button onclick="window.print()">인쇄 · PDF 저장</button>A4 가로 · 인쇄 미리보기 · 시간 구간마다 새 페이지에서 시작하며 긴 기록은 다음 장으로 이어집니다. 빈칸(—)은 미측정입니다.</div>'+sections+'</body></html>';
 }
 function agentFields(name,value=''){
  const known=['Isoflurane','Sevoflurane'].find(x=>x.toLowerCase()===String(value).trim().toLowerCase()),choice=known||(value?'custom':'');
  return '<label>흡입마취제<select data-agent-choice="'+name+'"><option value="">선택</option>'+['Isoflurane','Sevoflurane','custom'].map(x=>'<option value="'+x+'" '+(x===choice?'selected':'')+'>'+(x==='custom'?'직접 입력':x)+'</option>').join('')+'</select></label><label data-agent-custom="'+name+'" '+(choice==='custom'?'':'hidden')+'>흡입마취제 직접 입력<input name="'+name+'" value="'+esc(known||value)+'" '+(choice==='custom'?'required':'')+' maxlength="100"></label>';
 }
 function bindAgentFields(root){for(const select of root.querySelectorAll('[data-agent-choice]'))select.onchange=()=>{const name=select.dataset.agentChoice,label=root.querySelector('[data-agent-custom="'+name+'"]'),field=label.querySelector('input');label.hidden=select.value!=='custom';field.required=select.value==='custom';field.value=select.value==='custom'?'':select.value;field.dispatchEvent(new Event('input',{bubbles:true}));if(!label.hidden)field.focus();};}
 function reminderState(rs,item,now=Date.now()){
  const list=rs.filter(r=>!r.voided&&r.type==='marker'&&Number.isFinite(Date.parse(r.observedAt))).sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
  const start=list.filter(r=>r.marker==='anesthesiaStart').at(-1),at=Date.parse(start?.observedAt);
  if(!start||item.status==='closed'||item.body?.deleted||['recovery','closed'].includes(item.body?.phase)||list.some(r=>['anesthesiaEnd','extubation'].includes(r.marker)&&Date.parse(r.observedAt)>=at))return null;
  const bucket=Math.max(0,Math.floor((now-at)/300000));return {key:start.recordId+':'+at,start:at,bucket,next:at+(bucket+1)*300000};
 }

 let reminderAudio=null,reminderSound=false,reminderVibration=false;
 function createReminder({root,valid,state,view}){
  root.anesthesiaReminder?.stop();
  let disposed=false,signalling=false,note='',soundBusy=false;
  const noteText='화면을 열어두세요. 잠금·백그라운드에서는 알림이 제한됩니다.';
  function stop(){if(disposed)return;disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);}
  async function beep(){
   if(!reminderSound)return false;
   const Audio=g.AudioContext||g.webkitAudioContext;if(!Audio)throw Error('소리 미지원');
   if(!reminderAudio||reminderAudio.state==='closed')reminderAudio=new Audio();
   if(reminderAudio.state!=='running'){
    let timeout;try{await Promise.race([reminderAudio.resume(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('소리 재개 대기')),1500);})]);}finally{clearTimeout(timeout);}
   }
   if(disposed||!valid()||!reminderSound)return false;
   if(reminderAudio.state!=='running')throw Error('소리 재개 필요');
   for(const offset of [0,.4,.8]){
    const oscillator=reminderAudio.createOscillator(),gain=reminderAudio.createGain(),at=reminderAudio.currentTime+offset;
    oscillator.connect(gain);gain.connect(reminderAudio.destination);oscillator.frequency.value=880;
    gain.gain.setValueAtTime(.18,at);gain.gain.exponentialRampToValueAtTime(.001,at+.28);
    oscillator.onended=()=>{oscillator.disconnect?.();gain.disconnect?.();};oscillator.start(at);oscillator.stop(at+.3);
   }return true;
  }
  function vibrate(){
   if(!reminderVibration)return false;
   try{return g.navigator?.vibrate?.([250,150,250,150,400])===true;}catch{return false;}
  }
  async function signal(test=false){
   if(signalling||disposed)return;signalling=true;
   const vibration=vibrate();let sounded=false,failed=false;
   try{ sounded=await beep(); }catch{failed=true;}
   finally{
    signalling=false;
    if(disposed)return;
    note=failed?'소리 재생이 중단됐습니다. 소리 시험을 눌러 다시 켜주세요.':
     test?(sounded?'시험음 재생 요청 · 들리지 않으면 기기 미디어 음량을 확인하세요.':reminderVibration?'진동 시험 요청 · 실제 진동을 확인하세요.':'소리 또는 진동을 먼저 켜주세요.'):'';
    if(reminderVibration&&!vibration)note+=(note?' ':'')+'진동을 실행하지 못했습니다. 기기 설정을 확인하세요.';
    paint();
   }
  }
  function onVisible(){if(!document.hidden)paint();}
  function paint(){
   if(disposed)return;if(!root.isConnected&&root.closest('[data-record-workspace]'))return;if(!valid()){stop();return;}const host=root.querySelector('[data-ar-reminder]');if(!host)return;
   const current=state();host.hidden=!current;if(!current){view.fiveMinuteReminder=null;return;}
   if(view.fiveMinuteReminder?.key!==current.key)view.fiveMinuteReminder={key:current.key,seen:0,ack:0};const memo=view.fiveMinuteReminder;
   if(current.bucket>memo.seen&&!document.hidden&&root.getClientRects().length){memo.seen=current.bucket;void signal();}
   const due=current.bucket>0&&memo.ack<current.bucket,text=host.querySelector('[data-reminder-text]');
   host.classList.toggle('ar-reminder-due',due);const message=due?'마취 '+(current.bucket*5)+'분 경과 · 측정·기록을 확인하세요.':'5분 알림 · 다음 '+clock(current.next);if(text.textContent!==message)text.textContent=message;
   text.setAttribute('role',due?'alert':'status');const ack=host.querySelector('[data-reminder-ack]');ack.hidden=!due;ack.onclick=()=>{memo.ack=current.bucket;g.navigator?.vibrate?.(0);paint();};
   const sound=host.querySelector('[data-reminder-sound]');sound.textContent=reminderSound?'소리 끄기':'소리 켜기';sound.disabled=soundBusy;sound.setAttribute('aria-pressed',String(reminderSound));
   sound.onclick=async()=>{if(soundBusy)return;if(reminderSound){reminderSound=false;note='소리 알림 꺼짐';paint();return;}soundBusy=true;reminderSound=true;paint();await signal(true);soundBusy=false;paint();};
   let vibration=host.querySelector('[data-reminder-vibration]');
   if(!vibration){vibration=document.createElement('button');vibration.type='button';vibration.dataset.reminderVibration='';sound.after(vibration);}
   const supported=typeof g.navigator?.vibrate==='function';vibration.disabled=!supported;vibration.textContent=supported?(reminderVibration?'진동 끄기':'진동 켜기'):'진동 미지원';vibration.setAttribute('aria-pressed',String(reminderVibration));
   vibration.onclick=()=>{reminderVibration=!reminderVibration;if(reminderVibration){const ok=vibrate();note=ok?'진동 시험 요청 · 실제 진동을 확인하세요.':'진동을 실행하지 못했습니다. 기기 설정을 확인하세요.';}else{g.navigator?.vibrate?.(0);note='진동 알림 꺼짐';}paint();};
   let test=host.querySelector('[data-reminder-test]');
   if(!test){test=document.createElement('button');test.type='button';test.dataset.reminderTest='';test.textContent='소리·진동 시험';vibration.after(test);}
   test.disabled=soundBusy;test.onclick=()=>signal(true);
   let settings=host.querySelector('.cs-reminder-settings');if(!settings){settings=document.createElement('details');settings.className='cs-reminder-settings';settings.open=!!view.reminderSettingsOpen;settings.innerHTML='<summary>알림 설정</summary><div></div><small>'+noteText+'</small>';host.append(settings);settings.querySelector('div').append(sound,vibration,test);settings.addEventListener('toggle',()=>{view.reminderSettingsOpen=settings.open;});}const status=host.querySelector('[data-reminder-note]');status.textContent=note;status.hidden=!note;status.title='휴대폰의 무음·진동 모드는 자동 감지할 수 없습니다. 진동을 별도로 켜주세요. 기기·브라우저 설정에 따라 소리·진동이 제한될 수 있습니다.';
  }
  const timer=setInterval(paint,1000);document.addEventListener('visibilitychange',onVisible);const controller={paint,stop};root.anesthesiaReminder=controller;paint();return controller;
 }

 function mount(root,a){
  const item=a.item,context=a.context,valid=()=>root.isConnected&&a.valid(context,item.id);
  const view=a.view||{},groups={all:Object.keys(metrics),circulation:['heartRate','systolic','diastolic','meanPressure'],respiration:['respiratoryRate','etco2','spo2'],temperature:['temperature']};
  let all=[],events=[],ready=false,loading=false,error='',start=view.start||0,minutes=view.minutes||120,filter=view.filter||'circulation',display=view.display||'summary',editRevision=item.revision,followCourse=view.followCourse??!view.start,planLoading=false,planError='',plan=view.calculationPlan||null;
  let reminder,graphFrame=0,graphsPainted=false,rendered=false;
  const selectedMetrics=()=>groups[filter]||[filter];
  function administration(r){if(r.marker==='team')return Object.entries(r.team||{}).map(([k,v])=>fields[k]+' '+v.name).join(' · ');if(r.marker==='settings')return settingsText(r.settings);const d=r.administration;return d?(r.marker==='infusion'?d.name+' · '+displayAmount(d.rate)+' mL/hr · '+d.route:d.name+' · '+displayAmount(d.amount)+' '+d.unit+' · '+d.route):'';}
  function latestSummary(){return '<section class="ar-latest" aria-label="최근 측정"><b>최근 측정값</b><p>항목별 실제 측정 시각 · '+(item.body.anesthesiaSheet?.reviewMinutes?'재확인 표시 주기 '+esc(item.body.anesthesiaSheet.reviewMinutes)+'분':'재확인 표시 주기는 기본정보에서 지정')+'</p><div>'+Object.entries(metrics).map(([k,m])=>{const x=metricRecency(rows(),k,Date.now(),Number(item.body.anesthesiaSheet?.reviewMinutes)),r=x.record,previous=rows().filter(v=>v.type==='measurement'&&v.values?.[k]!=null).at(-2),delta=r&&previous?r.values[k]-previous.values[k]:null;return '<span class="'+(x.stale?'ar-stale':'')+'">'+m[0]+' <strong>'+(r?r.values[k]:'—')+'</strong> '+m[1]+(r?' <small>'+when(r.observedAt)+' · '+x.age+'분 전'+(x.stale?' · 재확인 필요':'')+'</small>':'<small>미측정</small>')+(delta!=null?'<small>이전 대비 '+(delta>0?'+':'')+Number(delta.toFixed(2))+'</small>':'')+'</span>';}).join('')+'</div></section>';}
  const sheetValue=k=>['breed','birthDate','age','sex'].includes(k)?(patientDemographics(item,rows())[k]||'미입력'):rows().filter(r=>r.marker==='team'&&r.team?.[k]).at(-1)?.team[k].name||item.body.anesthesiaSheet?.[k]||(['surgeon','assistant1','assistant2','anesthetist'].includes(k)?'미지정':'미입력');
  function legacySettings(print=false){const b=item.body.anesthesiaSheet||{};return b.agent||b.ventilation||b.fluid||b.fluidRate||b.oxygen?'<details class="ar-legacy-settings" '+(print?'open':'')+'><summary>이전 기본정보에 저장된 설정 · 변경 시각 미기록</summary><p>흡입마취제: '+esc(b.agent||'미기록')+' · 환기: '+esc(b.ventilation||'미기록')+' · 수액 '+esc(b.fluid||'미기록')+' / '+esc(b.fluidRate||'미기록')+' mL/hr · 산소 '+esc(b.oxygen||'미기록')+'</p><p>과거 입력값을 보존한 참고 기록입니다. 현재 설정은 변경 시각과 함께 별도로 기록해주세요.</p></details>':'';}
  function remember(){Object.assign(view,{start,minutes,filter,display,followCourse,top:scrollY});}

  const writable=()=>a.canRecord&&item.status!=='closed'&&ready&&!loading&&!error;
  const rows=()=>all.filter(r=>!r.voided),windowRows=()=>rows().filter(r=>Date.parse(r.observedAt)>=start&&Date.parse(r.observedAt)<=start+minutes*60000);
  const syncLabel=()=>{const st=a.syncState?.();return st?(st.error?'연결 확인 필요 · 입력 유지':'서버 연결됨')+(st.at?' · 목록 확인 '+clock(st.at):''):'';};
  const efficiency=g.AnesthesiaEfficiency?.create({...a,view,valid,writable,render,performer:a.performer||(()=>'' )});
  function table(rs,actions=true){const groups=new Map();for(const r of rs.filter(r=>r.type==='measurement')){const list=groups.get(r.observedAt)||[];list.push(r);groups.set(r.observedAt,list);}return `<div class="ar-table"><table><thead><tr><th>시각 · 한국 시간</th>${Object.values(metrics).map(m=>`<th>${m[0]}<small>${m[1]}</small></th>`).join('')}<th>기록자</th><th>메모${actions?'·수정':''}</th></tr></thead><tbody>${[...groups].map(([at,list])=>`<tr><td>${when(at)}</td>${Object.keys(metrics).map(k=>{const found=list.filter(r=>r.values?.[k]!=null);return `<td>${found.length?found.map(r=>`<span title="${esc(r.recorder?.name||'미기록')}" ${found.length>1?'class="ar-value-conflict"':''}>${r.values[k]}${list.length>1?`<small>${esc(r.recorder?.name||'미기록')}</small>`:''}</span>`).join(' / '):'—'}</td>`;}).join('')}<td>${[...new Set(list.map(r=>r.recorder?.name||'미기록'))].map(esc).join(' · ')}</td><td>${list.map(r=>esc(r.note)+(actions&&a.medical&&!r.legacy?btn('edit',list.length>1?'수정 · '+esc(r.recorder?.name||'기록자'):'수정',`data-id="${esc(r.recordId)}"`):'')+(r.legacy?' · 기존 관찰 기록':'')).join('<br>')}</td></tr>`).join('')||'<tr><td colspan="11">이 구간에 측정 기록이 없습니다.</td></tr>'}</tbody></table></div>`;}


  function nextEvent(){const ordered=['anesthesiaStart','intubation','surgeryStart','surgeryEnd','anesthesiaEnd','extubation'],done=rows().filter(r=>ordered.includes(r.marker));let index=done.reduce((n,r)=>Math.max(n,ordered.indexOf(r.marker)),-1);if(item.body.phase==='recovery')index=Math.max(index,4);if(item.body.phase==='closed')return '';const key=ordered[index+1];return key?btn('next-event',markers[key]+' 기록','data-key="'+key+'" title="현재 시각으로 기록"'):'';}
  function recordBar(){const started=rows().find(r=>r.marker==='anesthesiaStart'),ended=rows().filter(r=>r.marker==='anesthesiaEnd').at(-1),elapsed=started?Math.max(0,Math.floor((Date.parse(ended?.observedAt||new Date().toISOString())-Date.parse(started.observedAt))/60000)):null;return '<div class="ar-record-bar"><div><span class="cs-original-patient"><b>'+esc(item.patient.name)+'</b> · '+(item.body.species==='cat'?'고양이':'개')+' · '+(item.body.weight?esc(item.body.weight)+' kg':'체중 미입력')+(a.editWeight&&a.medical&&writable()?btn('weight',item.body.weight?'체중 수정':'체중 입력','class="ar-weight-edit" '+(view.recordSaving?'disabled':'')):'')+'<small class="ar-demographics">'+esc(patientSummary(item,rows()))+'</small></span><small>'+(!ready?'마취기록 불러오는 중…':item.status==='closed'?'종료 기록':elapsed==null?'마취 시작 시각 미기록':'마취 '+(ended?'기록 구간 ':'경과 ')+(ended?elapsed+'분':'<span data-ar-elapsed="'+esc(started.observedAt)+'">'+elapsed+'분</span>'))+' · '+esc(item.body.anesthesiaSheet?.operation||item.body.title)+'</small></div><div class="ar-quick-actions">'+(ready&&writable()?nextEvent()+ '<details class="ar-other-events"><summary>기타 기록</summary>'+btn('infusion','새 수액·CRI 추가')+btn('marker','사건 직접 선택·과거 기록')+'</details>':'')+'</div></div>';}

  function tubeSetting(){const current=item.body.anesthesiaSheet?.tube||'';if(!writable())return '<div class="ar-tube-setting"><small>기도 기구·규격</small><strong>'+esc(current||'미기록')+'</strong></div>';return '<form class="ar-tube-setting" data-ar-tube><label>기도 기구·규격<input name="tube" aria-label="기도 기구·규격" value="'+esc(view.tubeDraft?.value??current)+'" maxlength="100" placeholder="예: 4.5 / 4.5 cuffed"></label><button type="submit">저장</button><span role="status"></span></form>';}
  function bindTube(){const f=root.querySelector('[data-ar-tube]');if(!f)return;const input=f.elements.tube,button=f.querySelector('button'),out=f.querySelector('[role=status]');button.disabled=!view.tubeDraft;input.oninput=()=>{view.tubeDraft={value:input.value,revision:view.tubeDraft?.revision??item.revision};button.disabled=false;};g.RecordInputChoices?.airway(input,{species:item.body.species,allowed:()=>writable()&&!view.recordSaving});f.onsubmit=async e=>{e.preventDefault();if(!writable()||view.recordSaving||!view.tubeDraft)return;const draft=view.tubeDraft;if(draft.revision!==item.revision){out.textContent='다른 기록이 변경됐습니다. 최신 정보를 확인한 뒤 다시 저장해주세요.';return;}view.recordSaving=true;button.disabled=true;out.textContent='저장 중…';try{await a.save('anesthesia.sheet',{tube:input.value.trim()},draft.revision);if(!valid())return;delete view.tubeDraft;out.textContent='저장됨';await a.reload();}catch(e){if(valid()){out.textContent=e.message||'저장하지 못했습니다. 다시 시도해주세요.';button.disabled=false;}}finally{view.recordSaving=false;}};}

  async function recordNow(marker){
   if(!writable()||view.recordSaving||!['anesthesiaStart','intubation','surgeryStart','surgeryEnd','anesthesiaEnd','extubation'].includes(marker))return;
   if(rows().some(r=>r.marker===marker)){view.directMessage=markers[marker]+' 시각이 이미 기록되어 있습니다. 시각을 눌러 수정하세요.';render();return;}
   view.directRequests=view.directRequests||{};
   const q=view.directRequests[marker]||(view.directRequests[marker]={data:{type:'marker',marker,observedAt:new Date().toISOString(),note:marker==='intubation'&&item.body.anesthesiaSheet?.tube?'튜브 '+item.body.anesthesiaSheet.tube:''},revision:item.revision,recorder:a.performer(),key:crypto.randomUUID()});
   view.recordSaving=true;view.directMessage=markers[marker]+' 저장 중…';render();let written=false;
   try{
    await a.save('anesthesia.entry',q.data,q.revision,q.recorder,q.key);written=true;
    // Keep a local acknowledgement until the server's record is reloaded.
    all.push({...q.data,recordId:'saved-'+q.key,pendingSync:true,recorder:{id:q.recorder},revision:q.revision+1});
    delete view.directRequests[marker];view.directMessage=markers[marker]+' · '+clock(q.data.observedAt)+' 기록 완료';
    view.recordSaving=false;if(valid())render();if(valid())await a.reload();
   }catch(e){view.directMessage=written?'기록은 저장됐습니다. 새로고침해 최신 내용을 확인해주세요.':markers[marker]+' 저장 실패 · '+(e.message||'연결 확인 후 같은 버튼으로 다시 시도해주세요.');if(e.status===409||e.statusCode===409)delete view.directRequests[marker];}
   finally{view.recordSaving=false;if(valid())render();}
  }
  function timingSummary(){
   return '<section class="ar-timing" aria-label="마취·수술 시각"><header><h4>마취·수술 시각</h4>'+(ready&&writable()?'<div class="ar-stage-action">'+nextEvent()+'</div>':'')+'</header><div>'+['anesthesiaStart','intubation','surgeryStart','surgeryEnd','anesthesiaEnd','extubation'].map(key=>{
    const entries=rows().filter(r=>r.type==='marker'&&r.marker===key);
    return '<section data-timing="'+key+'"><b>'+markers[key]+'</b>'+(entries.length?entries.map(r=>'<p>'+(a.medical&&!r.pendingSync?btn('edit-time',clock(r.observedAt),'data-id="'+esc(r.recordId)+'" aria-label="'+markers[key]+' 시각 수정 · '+when(r.observedAt)+'" title="'+when(r.observedAt)+' · 시각 수정" '+(loading||error?'disabled':'')):'<time title="'+when(r.observedAt)+'">'+clock(r.observedAt)+'</time>')+'</p>').join(''):(writable()?btn('add-time','입력','data-key="'+key+'" aria-label="'+markers[key]+' 시각 입력"'):'<p>—</p>'))+'</section>';
   }).join('')+'</div>'+durationSummary(rows())+'<p class="ar-direct-status" role="status">'+esc(view.directMessage||(item.status==='closed'?'종료된 기록입니다. 시각을 선택해 정정할 수 있습니다.':g.AnesthesiaDashboard?.recordPhase(item,rows())==='recovery'?'회복 상태와 발관 시각을 확인하세요.':''))+'</p></section>';
  }
  function pendingMedicationSection(){
   const plans=(item.body.anesthesiaMedicationPlans||[]).filter(p=>p.status==='pending');if(!plans.length)return '';
   const row=p=>{const m=p.medication,stale=p.weight!==item.body.weight||p.species!==item.body.species;return '<article class="cs-pending-row"><b>'+esc(m.drug)+'</b><strong>'+displayAmount(m.amount)+' mL · '+esc(m.route)+'</strong><details><summary>계산 기준</summary><small>'+(m.doseUnit==='mL'?'고정 부피':esc(m.strength+' '+m.strengthUnit+'/mL · '+p.weight+' kg 기준'))+'</small></details><div class="cs-pending-actions">'+btn('plan-give',view.planRequests?.[p.id]?'저장 재확인':'투약 완료','data-id="'+esc(p.id)+'" '+(!writable()||view.recordSaving||stale?'disabled':''))+(a.medical?btn('plan-cancel','대기 취소','data-id="'+esc(p.id)+'" '+(!writable()||view.recordSaving?'disabled':'')):'')+'</div>'+(stale?'<p role="alert">체중·종 변경 · 취소 후 다시 계산하세요.</p>':'')+'</article>';};
   return '<section class="ar-pending-medications" aria-label="투약 대기"><header><h4>투약 대기 · '+plans.length+'개</h4><span>투여자 '+esc((a.members||[]).find(m=>(m.id||m.user_id)===a.performer())?.display_name||'현재 선택된 투여자')+' · 투약 완료 시 기록</span></header>'+(view.planMessage?'<p role="status">'+esc(view.planMessage)+'</p>':'')+'<div class="cs-pending-phases">'+[['premedication','전처치'],['induction','유도약물']].map(([phase,label])=>{const items=plans.filter(p=>phase==='induction'?p.phase==='induction':p.phase!=='induction');return items.length?'<section><h5>'+label+'</h5><div class="ar-pending-grid">'+items.map(row).join('')+'</div></section>':'';}).join('')+'</div></section>';
  }
  async function givePlannedMedication(id){
   if(!writable()||view.recordSaving)return;const plan=(item.body.anesthesiaMedicationPlans||[]).find(p=>p.id===id);if(!plan||plan.status!=='pending')return;
   if(plan.weight!==item.body.weight||plan.species!==item.body.species){view.planMessage='체중·종이 변경되었습니다. 대기를 취소하고 다시 계산해주세요.';render();return;}
   view.planRequests=view.planRequests||{};const request=view.planRequests[id]||(view.planRequests[id]={data:{planId:id,observedAt:new Date().toISOString()},revision:item.revision,recorder:a.performer(),key:crypto.randomUUID()});
   view.recordSaving=true;view.planMessage='투약 기록 저장 중…';render();let written=false;
   try{await a.save('anesthesia.entry',request.data,request.revision,request.recorder,request.key);written=true;delete view.planRequests[id];view.planMessage=plan.medication.drug+' · '+clock(request.data.observedAt)+' 투약 기록 완료';view.recordSaving=false;if(valid())await a.reload();}
   catch(e){if(!written&&/이미 투약했거나 취소/.test(e.message)){delete view.planRequests[id];view.recordSaving=false;view.planMessage=e.message;if(valid())await a.reload();return;}view.planMessage=written?'투약 기록은 저장됐습니다. 새로고침하여 확인해주세요.':'저장 여부를 재확인해주세요. 재확인은 추가 투약이 아닙니다. '+e.message;}
   finally{view.recordSaving=false;if(valid())render();}
  }
  function cancelPlannedMedication(id){
   if(!writable()||!a.medical||view.recordSaving)return;const p=(item.body.anesthesiaMedicationPlans||[]).find(p=>p.id===id);if(!p||p.status!=='pending')return;
   a.modal('투약 대기 취소','<p>'+esc(p.medication.drug)+' · '+displayAmount(p.medication.amount)+' mL · '+esc(p.medication.route)+'</p><p>선택한 약물을 투약 대기 목록에서 취소할까요?</p>',f=>a.save('anesthesia.medication-cancel',{planId:id},item.revision));
  }
  function medicationSection(){
   const meds=rows().filter(r=>r.marker==='medication');
   return pendingMedicationSection()+'<section class="ar-medication" aria-label="투약 계획·이력">'+
    (planLoading?'<p role="status">연결된 계산 계획 확인 중…</p>':planError?'<p role="alert">'+esc(planError)+'</p>'+btn('plan-retry','계산 계획 다시 불러오기'):plan?'<details open><summary>계산기에서 연결한 준비량 · '+when(plan.recorded_at)+'</summary><pre>'+esc(plan.body.summary)+'</pre><small>계산 계획입니다. 실제 투여량·시각은 아래에서 기록하세요.</small></details>':'')+
    (writable()&&a.medical?'<details class="ar-drug-actions"><summary>약물 준비</summary>'+btn('premedication','전처치 준비')+btn('induction','유도약물 준비')+'</details>':'')+
    (meds.length?'<details class="ar-medication-history"><summary>투약 완료 '+meds.length+'건</summary><div class="ar-medication-list">'+meds.map(r=>'<p><b>'+when(r.observedAt)+' · '+esc(administration(r))+'</b> · '+esc(medicationNote(r.note))+' · '+esc(r.recorder?.name||'투여자 미지정')+(a.medical?btn('edit','수정','data-id="'+esc(r.recordId)+'"')+btn('delete-medication','삭제','data-id="'+esc(r.recordId)+'" aria-label="'+esc((r.administration?.name||'투약')+' '+when(r.observedAt)+' 기록 삭제')+'"'):'')+'</p>').join('')+'</div></details>':'')+'</section>';
  }
  async function fetchPlan(){
   if(planLoading||!a.caseHistory)return;planLoading=true;planError='';
   try{let page=a.caseHistory;while(true){
    const found=(page.events||[]).filter(e=>e.kind==='calculation'&&e.body?.calculator==='anesthesia').sort((a,b)=>b.revision-a.revision)[0];
    if(found){plan=found;break;}if(view.planRevision&&(page.events||[]).some(e=>e.revision<=view.planRevision))break;if(!page.hasMoreEvents){plan=null;break;}
    const before=page.next;if(!Number.isInteger(before)||before<1)throw Error('이전 계산 기록의 조회 위치를 확인해주세요.');
    page=await a.api('/cases/'+item.id+'?before='+before);if(!valid())return;
    if(page.hasMoreEvents&&page.next>=before)throw Error('이전 계산 기록 조회가 중단됐습니다.');
   }view.calculationPlan=plan;view.planRevision=item.revision;
   }catch(e){if(valid())planError='계산 계획 조회 실패 · '+e.message;}finally{planLoading=false;if(rendered&&valid())render();}
  }
  function render(){
   if(!valid())return;
   if(graphFrame){cancelAnimationFrame(graphFrame);graphFrame=0;}
   rendered=true;
   const deferGraphs=ready&&!graphsPainted,externalSupport=ready?(root.querySelector('.cl-surgery-support')||a.takeSupport?.()):null;const activeInput=document.activeElement,keepFocus=view.restoreFocus|| (root.contains(activeInput)&&activeInput.closest('[data-ae-inline],[data-ae-quick]')?{name:activeInput.name,form:activeInput.closest('[data-ae-inline]')?'[data-ae-inline]':'[data-ae-quick]',top:scrollY,start:activeInput.selectionStart,end:activeInput.selectionEnd}:null);if(ready&&followCourse){const range=courseRange(rows());start=range.start;minutes=range.minutes;}remember();const disclosed={};for(const selector of ['.ar-summary','.ar-last-values','.ar-event-history','.ar-print-menu','.ar-history-archive']){const d=root.querySelector(selector);if(d)disclosed[selector]=d.open;}
   root.innerHTML=`<section class="ar-sheet">${recordBar()}<div class="ar-toolbar ar-secondary"><h3>마취 기록지</h3><div><details class="ar-print-menu"><summary>마취기록지 인쇄·PDF</summary>${btn('print','현재 구간',!ready?'disabled':'')}${btn('print-all','전체 마취기록',!ready?'disabled':'')}</details></div></div><details class="ar-summary ae-setup"><summary>환자·수술 정보${item.body.anesthesiaSheet?.operation?' · '+esc(item.body.anesthesiaSheet.operation):''}</summary><dl>${Object.entries(fields).map(([k,l])=>`<div><dt>${l}</dt><dd>${esc(sheetValue(k))}</dd></div>`).join('')}</dl>${a.medical&&item.status!=='closed'?btn('sheet','기본정보 작성·수정',writable()?'':'disabled'):''}${efficiency?.setup()||''}${legacySettings()}${ready?efficiency?.teamSummary(rows())||'':''}</details>
   <p class="ar-sync-status" role="status">${esc(error?(error+' · 마지막 확인 '+(view.cache?.checkedAt?when(view.cache.checkedAt):'없음')): (loading?(ready?'최신 기록 확인 중…':'마취기록 불러오는 중…'):ready?syncLabel():''))}</p>${error?btn('refresh','다시 불러오기'):''}
   ${ready?`${timingSummary()}${writable()?'<section class="ar-reminder" data-ar-reminder hidden><span data-reminder-text></span><button type="button" data-reminder-ack hidden>확인</button><button type="button" data-reminder-sound>소리 켜기</button><small data-reminder-note>마취기록 화면에서 동작 · 앱 종료·화면 잠금 시 알림 제한</small></section>':''}${medicationSection()}${settingsSummary(rows(),'현재 설정',writable(),tubeSetting())}${efficiency?.quick(rows())||''}<div class="ar-live-workspace">${efficiency?.inline(rows())||''}<aside class="ar-live-trend"><h4>마취 시작부터 추이</h4><div data-ar-summary-graphs></div></aside></div>${efficiency?.summary(rows())||''}<nav class="ar-display" aria-label="기록 보기">${[['summary','요약'],['graphs','그래프'],['table','수치표']].map(([k,l])=>btn('display',l,`data-key="${k}" aria-pressed="${display===k}"`)).join('')}</nav>${display==='summary'&&!g.AnesthesiaDashboard?'<details class="ar-last-values"><summary>최근 측정값 상세</summary>'+latestSummary()+'</details>':''}<details class="ar-range" ${display!=='summary'?'open':''}><summary>조회 구간 · ${when(start)}부터 ${Math.floor(minutes/60)}시간 ${minutes%60}분</summary><div class="ar-toolbar"><div>${btn('course','마취 시작부터 전체',`aria-pressed="${followCourse}"`)}${btn('previous','← 이전 구간')}${input('arStart','조회 시작 · 한국 시간',local(start),'datetime-local')}<label>표시 범위<select name="arMinutes">${[...new Set([60,120,240,minutes])].sort((a,b)=>a-b).map(n=>`<option value="${n}" ${n===minutes?'selected':''}>${Math.floor(n/60)}시간 ${n%60}분</option>`).join('')}</select></label>${btn('next','다음 구간 →')}${btn('latest','최근 기록')}</div></div></details>${display!=='summary'?settingsSummary(rows().filter(r=>Date.parse(r.observedAt)<start),'조회 구간 시작 전 설정'):''}<section class="ar-detail-graphs" ${display==='graphs'?'':'hidden'}><p class="ar-help">측정값 입력으로 숫자를 기록하세요. 그래프 입력 모드를 켜면 5분 눈금 위치를 눌러 입력할 수 있습니다. 빈칸은 미측정입니다.</p><label class="ar-graph-mode"><input type="checkbox" data-ar-graph-input ${view.graphInput?'checked':''}> 그래프 위치로 수치 입력</label><nav aria-label="그래프 항목">${[['all','전체'],['circulation','순환'],['respiration','호흡'],['temperature','체온'],...Object.entries(metrics).filter(([k])=>k!=='temperature').map(([k,v])=>[k,v[0]])].map(([k,v])=>btn('filter',v,`data-key="${k}" aria-pressed="${filter===k}"`)).join('')}</nav><div class="ar-charts"></div></section><details class="ar-event-history"><summary>사건·설정 기록 ${windowRows().filter(r=>r.type==='marker').length}건</summary><div class="ar-markers">${windowRows().filter(r=>r.type==='marker').map(r=>`<p><b>${clock(r.observedAt)} · ${markers[r.marker]}</b> ${esc(administration(r))} ${esc(r.note)} · ${esc(r.recorder?.name||'미기록')} ${a.medical&&r.marker!=='team'?btn('edit','수정',`data-id="${r.recordId}"`):''}</p>`).join('')}</div></details><details ${display==='table'?'open':''} ${display==='graphs'?'hidden':''}><summary>측정 수치표 · ${when(start)}부터 ${Math.floor(minutes/60)}시간 ${minutes%60}분</summary><div data-ar-lazy="table">${display==='table'?table(windowRows()):''}</div></details>`:''}</section>`;
   const drawDashboardGraphs=g.AnesthesiaDashboard?.arrange(root,{deferGraphs,onePage:a.onePage,phaseAction:a.phaseAction,rows:rows(),view,item,start,minutes,display,medical:a.medical,writable:writable(),btn,markers,administration,seriesChanged:keys=>{view.overviewKeys=keys;render();},edit:id=>{const old=all.find(r=>r.recordId===id);if(old&&!old.legacy)entry(old);}});
   const eventHistory=root.querySelector('.ar-event-history');
   if(eventHistory){const archive=document.createElement('details');archive.className='ar-history-archive';archive.innerHTML='<summary>변경 이력</summary>';archive.setAttribute('aria-label','변경 이력');for(const extra of root.querySelectorAll('[data-ar-archive]'))archive.append(extra);if(eventHistory)archive.append(eventHistory);if(externalSupport)root.querySelector('.ar-sheet')?.append(externalSupport);root.querySelector('.ar-sheet')?.append(archive);if(!archive.isConnected)root.append(archive);}
   efficiency?.bind(root);efficiency?.bindQuick(root);
   if(!writable())root.querySelectorAll('[data-ae-inline] :is(input,select,textarea,button)').forEach(el=>{el.disabled=true;});for(const [selector,open] of Object.entries(disclosed)){const d=root.querySelector(selector);if(d)d.open=open;}root.querySelectorAll('[data-ar-lazy]').forEach(el=>{const d=el.closest('details'),fill=()=>{if(!el.dataset.filled){el.innerHTML=table(windowRows());el.dataset.filled='1';el.querySelectorAll('[data-ar]').forEach(b=>b.onclick=()=>action(b));}};d.querySelector(':scope>summary')?.addEventListener('click',()=>{if(!d.open)fill();});d.addEventListener('toggle',()=>{if(d.open)fill();});if(d.open)fill();});
   root.querySelector('[data-ar-graph-input]')?.addEventListener('change',e=>{view.graphInput=e.target.checked;});
   root.querySelectorAll('[data-cl-elapsed]').forEach(e=>{e.textContent=Math.max(0,Math.floor((Date.now()-Date.parse(e.dataset.clElapsed))/60000))+'분 경과';});
   root.querySelectorAll('[data-ar]').forEach(b=>{b.onclick=()=>action(b);if(view.recordSaving&&['next-event','airway'].includes(b.dataset.ar))b.disabled=true;});bindTube();reminder?.paint();
   root.querySelector('[name=arStart]')?.addEventListener('change',e=>{const n=Date.parse(e.target.value+'+09:00');if(Number.isFinite(n)){start=n;followCourse=false;render();}});
   root.querySelector('[name=arMinutes]')?.addEventListener('change',e=>{minutes=Number(e.target.value);followCourse=false;render();});
   if(ready){
    const sheet=root.firstElementChild;
    const chartArea=display==='graphs'?root.querySelector('.ar-charts'):!g.AnesthesiaDashboard&&display==='summary'?root.querySelector('[data-ar-summary-graphs]'):null;
    const drawGraphs=()=>{
     if(!valid()||root.firstElementChild!==sheet)return;
     drawDashboardGraphs?.();
     if(chartArea){
      const range=display==='graphs'?{start,minutes}:courseRange(rows());
      const keys=display==='graphs'?selectedMetrics():['heartRate','meanPressure'];
      chartArea.innerHTML=keys.map(k=>graph(k,rows(),range.start,range.minutes,rows())).join('');
      chartArea.removeAttribute('aria-busy');
     }
     bindGraphControls();graphsPainted=true;
    };
    if(deferGraphs&&(drawDashboardGraphs||chartArea)){
     if(chartArea){chartArea.setAttribute('aria-busy','true');chartArea.innerHTML='<p class="ad-empty" role="status">그래프 준비 중…</p>';}
     graphFrame=requestAnimationFrame(()=>{graphFrame=requestAnimationFrame(()=>{graphFrame=0;drawGraphs();});});
    }else drawGraphs();
   }
   if(keepFocus?.name){const el=root.querySelector(keepFocus.form+' [name="'+CSS.escape(keepFocus.name)+'"]');if(el){delete view.restoreFocus;el.focus({preventScroll:true});if(keepFocus.start!=null&&el.setSelectionRange)try{el.setSelectionRange(keepFocus.start,keepFocus.end);}catch{}window.scrollTo(0,keepFocus.top);}}
  }
  function bindGraphControls(){
    root.querySelectorAll('[data-ar-chart]').forEach(svg=>svg.onclick=e=>{
     const id=e.target.closest('[data-ar-point]')?.dataset.arPoint;if(id){const r=all.find(r=>r.recordId===id);if(a.medical&&!r.legacy)entry(r);return;}
     if(!writable()||!view.graphInput||svg.closest('.ad-trend-panels'))return;const value=pointFromClick(e.clientX,e.clientY,svg.getBoundingClientRect(),+svg.dataset.start,+svg.dataset.minutes,+svg.dataset.lo,+svg.dataset.hi);if(!value)return;
     const key=svg.dataset.arChart;value.value=key==='temperature'?value.value:Math.round(value.value);
     const old=all.find(r=>!r.voided&&!r.legacy&&r.type==='measurement'&&r.observedAt===value.observedAt);
     if(old&&!a.medical){error='해당 시각에 기록이 있습니다. 의료진에게 수정을 요청하거나 실제 측정 시각을 직접 입력해주세요.';render();return;}
     entry(old||null,{observedAt:value.observedAt,values:{...(old?.values||{}),[key]:value.value}});
    });
    root.querySelectorAll('[data-ar-point]').forEach(p=>p.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();const r=all.find(r=>r.recordId===p.dataset.arPoint);if(a.medical&&!r.legacy)entry(r);}});
  }
  async function fetchAll(){if(loading)return;loading=true;error='';const cached=view.cache&&view.cache.revision<=item.revision?view.cache:null;events=cached?[...cached.events]:[];all=records(events);ready=!!cached;
   let after=cached?.revision||0;const through=item.revision,early=a.historyRead;
   if(early?.state!=='ready'||early.after!==after||early.through!==through)render();
   try{
   let fresh=[];
   if(early?.promise&&early.after===after&&early.through===through){
    fresh=early.events??await early.promise;
    if(!valid())return;
   }else{
    do{const r=await a.api('/cases/'+item.id+'/anesthesia?after='+after+'&through='+through);if(!valid())return;fresh.push(...r.events);if(!r.hasMore)break;if(!Number.isInteger(r.next)||r.next<=after)throw Error('기록 조회가 중단됐습니다. 다시 불러와 주세요.');after=r.next;}while(true);
   }
   events=mergeEvents(events,fresh);all=records(events);ready=true;view.cache={revision:through,events,all,checkedAt:new Date().toISOString()};if(!start){const latest=all.filter(r=>!r.voided).at(-1)?.observedAt||new Date().toISOString();start=Math.floor(Date.parse(latest)/3600000)*3600000;}
  }catch(e){if(valid()){error='최신 기록 확인 실패 · '+(e.message||'다시 불러와 주세요.');ready=!!cached;}}finally{loading=false;if(valid()){render();if(view.restoreTop!=null){window.scrollTo(0,view.restoreTop);delete view.restoreTop;}if(ready&&view.next){delete view.next;entry();}}}}
  function deleteMedication(old){
   if(!valid()||!a.medical||!ready||loading||error||!old||old.voided||old.marker!=='medication'||old.legacy)return;
   remember();view.restoreTop=scrollY;const revision=item.revision;
   const d=a.modal('투약 기록 삭제','<p><b>'+esc(item.patient.name)+'</b> · '+when(old.observedAt)+'</p><p>'+esc(administration(old))+'</p><p>선택한 투약 기록을 삭제합니다.</p><label><input name="confirm" type="checkbox" required>삭제할 환자·약물·시각을 확인했습니다.</label>',async f=>{
    if(!valid()||!a.medical)throw Error('현재 환자와 권한을 다시 확인해주세요.');
    if(!f.elements.confirm.checked)throw Error('삭제할 기록을 확인해주세요.');
    await a.save('anesthesia.entry',{type:old.type,marker:old.marker,recordId:old.recordId,supersedes:old.revision,observedAt:old.observedAt,note:old.note||'',...(old.administration?{administration:old.administration}:{}),voided:true},revision);
   });if(d)d.querySelector('[type=submit]').textContent='이 기록 삭제';
  }
  function entry(old=null,seed={},type='measurement',timeOnly=false){
   if(!ready||loading||error||(!old&&!writable())||(old&&!a.medical)||timeOnly&&!old)return;
   remember();view.restoreTop=scrollY;
   const v={type,observedAt:new Date().toISOString(),values:{},...old,...seed};
   let html=`<p><b>${esc(item.patient.name)}</b> · ${v.type==='measurement'?'측정값 확인':'사건 기록'} · ${esc(item.body.location||'')} · ${item.body.species==='cat'?'고양이':'개'}</p>`+input('observedAt',v.type==='measurement'?'측정 시각 · 한국 시간':v.marker==='medication'?'투약 시각 · 한국 시간':'기록 시각 · 한국 시간',local(v.observedAt),'datetime-local');
   if(v.type==='measurement')html+='<div class="cl-form-grid">'+Object.entries(metrics).map(([k,m])=>'<div '+(!old&&display==='graphs'&&!selectedMetrics().includes(k)?'hidden':'')+'>'+input(k,m[0]+' · '+m[1],v.values?.[k]??'','number')+'</div>').join('')+'</div><p>측정한 항목만 입력하세요. 빈칸은 0으로 저장하지 않습니다.</p>';
   else html+='<label>사건 종류<select name="marker">'+Object.entries(markers).filter(([k])=>k!=='team').map(([k,l])=>`<option value="${k}" ${k===v.marker?'selected':''}>${l}</option>`).join('')+'</select></label>';
   if(v.type==='measurement'&&!old){const previous=rows().filter(r=>r.type==='measurement').at(-1);html+='<small>이전 측정 참고 · '+(previous?when(previous.observedAt)+' · '+Object.entries(previous.values).filter(([k])=>(display!=='graphs'||selectedMetrics().includes(k))).map(([k,n])=>metrics[k][0]+' '+n+' '+metrics[k][1]).join(' · '):'없음')+' · 이전 수치는 자동 입력하지 않습니다.</small><label><input type="checkbox" name="continueEntry">저장 후 다음 측정 입력</label>';}
   if(v.type==='marker'){const d=v.administration||{};const preparations=[...(item.body.anesthesiaPreparation||[])];if(d.preparation&&!preparations.some(p=>p.id===d.preparation.id))preparations.push(d.preparation);html+='<label>준비 약물 · 선택 시 실제 투여량은 비움<select name="preparationId"><option value="">직접 입력</option>'+preparations.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===d.preparation?.id?'selected':'')+'>'+esc(p.name)+' · '+p.strength+' '+esc(p.strengthUnit)+' · '+esc(p.route)+'</option>').join('')+'</select></label>';html+='<fieldset data-ar-admin><legend>실제 투약·주입 설정</legend>'+input('adminName','약물·수액명',d.name||'')+'<datalist id="ar-drug-names">'+[...new Set(rows().filter(r=>r.administration).map(r=>r.administration.name))].map(name=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist>'+'<div data-ar-med>'+input('adminAmount','실제 1회 투여량 · 체중당 값 아님',d.amount??'','number')+'<label>단위<select name="adminUnit">'+['mg','mcg','IU','mEq','mL','정','캡슐'].map(x=>'<option '+(x===d.unit?'selected':'')+'>'+x+'</option>').join('')+'</select></label></div><div data-ar-fluid>'+input('adminRate','실제 설정 속도 · mL/hr',d.rate??'','number')+'</div><label>투여 경로<select name="adminRoute">'+[['','선택'],['PO','경구'],['IV','정맥'],['IM','근육'],['SC','피하'],['inhalation','흡입'],['other','기타 · 메모에 기재']].map(([k,l])=>'<option value="'+k+'" '+(k===d.route?'selected':'')+'>'+l+'</option>').join('')+'</select></label><small>투약 전 계산 결과와 별도의 실제 투약 기록입니다.</small></fieldset>';}
   if(v.type==='marker'){const z=v.settings||{};html+='<fieldset data-ar-settings><legend>변경한 설정만 기록</legend><p>농도를 변경할 때 약제와 새 농도를 함께 확인하세요. 농도가 빈칸이면 약제는 변경하지 않습니다. 중단은 해당 약제의 0%로 기록합니다. 환기 방식만 변경하면 약제·농도는 비워두세요.</p>'+agentFields('settingAgent',z.agent||'')+input('settingConcentration','기화기 설정 농도 · %',z.concentration??'','number')+'<label>환기 방식<select name="settingVentilation"><option value="">변경 내용 없음</option>'+Object.entries(ventilationNames).map(([k,l])=>'<option value="'+k+'" '+(k===z.ventilation?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+input('settingOxygen','산소 공급 · 유량(L/min) 또는 FiO₂(%)와 단위를 함께 기재',z.oxygen||'')+'<small>실제 변경 시각을 확인하고, 필요하면 메모에 환기 장비의 세부 설정을 남기세요.</small></fieldset>';}
   if(!old&&v.type==='marker'&&['settings','infusion'].includes(v.marker))html+='<div data-ar-change-preview></div>';
   html+=`<label>메모<textarea name="note">${esc(v.note)}</textarea></label>`;
   if(old)html+=`<label><input type="checkbox" name="voided" ${old.voided?'checked':''}>이 기록 삭제</label>`;
   html+='<label><input type="checkbox" name="confirm" required>환자·시각·수치·단위를 확인했습니다.</label>';
   if(timeOnly)html='<p><b>'+esc(markers[v.marker])+' 시각 수정</b> · 기존 '+when(v.observedAt)+'</p>'+html;
   const dialog=a.modal(timeOnly?'마취·수술 시각 수정':old?'마취 기록 수정':'마취 측정·사건 기록',html,async f=>{
    if(!Number.isFinite(Date.parse(f.elements.observedAt.value+'+09:00')))throw Error('실제 시각을 입력해주세요.');

    const values={};if(v.type==='measurement')for(const k of Object.keys(metrics)){const error=g.AnesthesiaEfficiency?.measurementError(k,f.elements[k].value,f.elements[k].validity.badInput);if(error)throw Error(metrics[k][0]+' · '+error);if(f.elements[k].value!=='')values[k]=Number(f.elements[k].value);}
    const data={type:v.type,observedAt:new Date(f.elements.observedAt.value+'+09:00').toISOString(),note:f.elements.note.value,...(v.type==='measurement'?{values}:{marker:f.elements.marker.value}),...(old?{recordId:old.recordId,supersedes:old.revision,voided:f.elements.voided.checked}:{})};
    if(v.type==='marker'&&['medication','infusion'].includes(data.marker)&&!(old?.marker==='medication'&&!old.administration&&data.marker==='medication'&&!f.elements.adminName.value.trim()&&!f.elements.adminAmount.value&&!f.elements.adminRoute.value)){
     const form=f.elements;
     data.administration={name:form.adminName.value,route:form.adminRoute.value,...(data.marker==='infusion'?{rate:form.adminRate.value===''?null:Number(form.adminRate.value)}:{amount:form.adminAmount.value===''?null:Number(form.adminAmount.value),unit:form.adminUnit.value,...(form.preparationId.value?{preparationId:form.preparationId.value}:{})})};
     if(!data.administration.name.trim()||!data.administration.route||data.marker==='infusion'&&data.administration.rate==null||data.marker==='medication'&&!(data.administration.amount>0))throw Error('실제 약물·수액명, 투여량 또는 속도와 경로를 입력해주세요.');
    }
    if(v.type==='marker'&&data.marker==='settings'){
     const form=f.elements,z={},agent=form.settingAgent.value.trim(),concentration=form.settingConcentration.value,ventilation=form.settingVentilation.value;
     if(concentration!==''){if(!agent||concentration===''||!Number.isFinite(Number(concentration))||Number(concentration)<0||Number(concentration)>100)throw Error('흡입마취제 이름과 설정 농도(%)를 함께 확인해주세요.');z.agent=agent;z.concentration=Number(concentration);}
     if(ventilation)z.ventilation=ventilation;if(form.settingOxygen.value.trim())z.oxygen=form.settingOxygen.value.trim();if(!Object.keys(z).length)throw Error('변경한 설정을 한 개 이상 입력해주세요.');data.settings=z;
    }
    await a.save('anesthesia.entry',data,editRevision);
    view.recorderId=f.elements.recordedPersonId?.value||'';view.next=!!f.elements.continueEntry?.checked;
   });
   if(dialog){g.AnesthesiaEfficiency?.bindTimeControls(dialog.querySelector('form'));if(v.type==='measurement')g.AnesthesiaEfficiency?.bindMeasurements(dialog.querySelector('form'));}
   if(v.type==='marker'&&dialog){const f=dialog.querySelector('form');bindAgentFields(f);g.RecordInputChoices?.oxygen(f.elements.settingOxygen,{allowed:()=>writable()&&!view.recordSaving});if(seed.marker)f.elements.marker.closest('label').hidden=true;f.elements.adminName.setAttribute('list','ar-drug-names');f.elements.preparationId.onchange=()=>{const p=[...(item.body.anesthesiaPreparation||[]),...(v.administration?.preparation?[v.administration.preparation]:[])].find(p=>p.id===f.elements.preparationId.value);if(p){f.elements.adminName.value=p.name;f.elements.adminRoute.value=p.route;f.elements.adminUnit.value=p.strengthUnit.split('/')[1];f.elements.adminAmount.value='';f.elements.confirm.checked=false;}f.elements.adminName.readOnly=!!p;};const update=()=>{const type=f.elements.marker.value,enabled=['medication','infusion'].includes(type);f.querySelector('[data-ar-admin]').hidden=!enabled;f.elements.preparationId.closest('label').hidden=type!=='medication';f.querySelector('[data-ar-settings]').hidden=type!=='settings';f.querySelectorAll('.ric-oxygen select,.ric-oxygen input').forEach(el=>el.disabled=type!=='settings'||!writable()||!!view.recordSaving||(el.matches('[data-oxygen-amount]')&&f.querySelector('[data-oxygen-unit]').value==='custom'));f.elements.settingAgent.required=type==='settings'&&f.querySelector('[data-agent-choice=settingAgent]').value==='custom';f.querySelector('[data-ar-med]').hidden=type!=='medication';f.querySelector('[data-ar-fluid]').hidden=type!=='infusion';if(type==='infusion')f.elements.adminRoute.value='IV';};f.elements.marker.addEventListener('change',update);f.elements.adminName.addEventListener('change',()=>{const r=rows().findLast(r=>r.marker===f.elements.marker.value&&r.administration?.name===f.elements.adminName.value);if(r){f.elements.adminRoute.value=r.administration.route;if(r.administration.unit)f.elements.adminUnit.value=r.administration.unit;}});update();}
   if(!old&&v.type==='marker'&&dialog&&['settings','infusion'].includes(v.marker)){const f=dialog.querySelector('form'),box=f.querySelector('[data-ar-change-preview]');const update=()=>{if(v.marker==='settings'){const previous=latestSettings(rows());box.innerHTML='<b>변경 전 → 이번 입력</b><p>'+esc(Object.values(previous).map(x=>x.text+' ('+when(x.at)+')').join(' · ')||'미기록')+'</p><p>→ '+esc([f.elements.settingAgent.value,f.elements.settingConcentration.value!==''?f.elements.settingConcentration.value+'%':'농도 미입력',f.elements.settingVentilation.selectedOptions[0].text,f.elements.settingOxygen.value].join(' · '))+'</p>';}else{const old=latestInfusions(rows()).find(x=>x.name===f.elements.adminName.value);box.textContent='변경 전 '+(old?old.name+' '+old.rate+' mL/hr · '+when(old.at):'미기록')+' → '+f.elements.adminName.value+' '+(f.elements.adminRate.value||'새 속도 미입력')+' mL/hr';}};f.addEventListener('input',update);f.addEventListener('change',update);update();}
   if(v.type==='marker'&&dialog&&a.presets&&!timeOnly){void a.presets().then(result=>{if(!dialog.isConnected||!valid())return;const names=dialog.querySelector('#ar-drug-names');for(const p of result.items||[]){const name=p.body?.strength?.name||p.body?.formulary?.name||p.body?.title;if(!name)continue;const option=document.createElement('option');option.value=name;names?.append(option);}}).catch(()=>{});}
   const recorder=dialog?.querySelector('[name=recordedPersonId]');if(recorder){const id=old?.recorder?.id||view.recorderId;if(id&&[...recorder.options].some(o=>o.value===id))recorder.value=id;}
   if(old&&dialog){const f=dialog.querySelector('form'),time=f.elements.observedAt;const meta=time?.closest('details');if(meta)meta.open=true;time?.dispatchEvent(new Event('change',{bubbles:true}));
    if(timeOnly){f.elements.marker.closest('label').hidden=true;f.elements.voided.closest('label').hidden=true;}
   }
  }
  function sheet(){
   const teamKeys=['surgeon','assistant1','assistant2','anesthetist'],demographics=patientDemographics(item,rows()),sex=demographics.sex;
   const options=sexOptions.includes(sex)?sexOptions:[sex,...sexOptions];
   const content=Object.entries(fields).filter(([k])=>!teamKeys.includes(k)).map(([k,l])=>{
    if(k==='sex')return '<label>'+l+'<select name="sex">'+options.map(v=>'<option '+(v===sex?'selected':'')+' value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></label>';
    return input(k,k==='age'?'나이 · 생년월일 입력 시 자동 계산':l,['breed','birthDate','age'].includes(k)?demographics[k]:item.body.anesthesiaSheet?.[k]||'',k==='birthDate'?'date':'text');
   }).join('');
   const d=a.modal('마취기록 기본정보','<p>'+esc(item.patient.name)+' · '+esc(item.body.species==='cat'?'고양이':'개')+'</p><small>이 기록지에 저장됩니다. 나이 기준일 '+demographics.date+'</small><div class="cl-form-grid">'+content+'</div><button type="button" data-ar-apply-reminder>서식의 재확인 주기 적용</button><p>서식 재확인 주기: '+esc(view.reviewMinutes?view.reviewMinutes+'분':'미지정')+'</p>',f=>{
    const birthDate=f.elements.birthDate.value;if(birthDate&&(!validBirthDate(birthDate)||birthDate>demographics.date))throw Error('생년월일은 나이 기준일 이전의 실제 날짜로 입력해주세요.');
    const data={...item.body.anesthesiaSheet,...Object.fromEntries(Object.keys(fields).filter(k=>!teamKeys.includes(k)).map(k=>[k,f.elements[k].value]))};if(birthDate)data.age=ageAt(birthDate,demographics.date);return a.save('anesthesia.sheet',data,editRevision);
   });
   if(!d)return;const f=d.querySelector('form'),birth=f.elements.birthDate,age=f.elements.age;birth.max=demographics.date;g.RecordInputChoices?.airway(f.elements.tube,{species:item.body.species,allowed:()=>writable()});
   const updateAge=()=>{age.readOnly=!!birth.value;if(birth.value)age.value=ageAt(birth.value,demographics.date);};updateAge();birth.addEventListener('input',updateAge);birth.addEventListener('change',updateAge);
   d.querySelector('[data-ar-apply-reminder]').addEventListener('click',()=>{if(view.reviewMinutes!==undefined)f.elements.reviewMinutes.value=view.reviewMinutes;f.dispatchEvent(new Event('input',{bubbles:true}));});
  }

  function print(complete=false){
   const ranges=complete?printRanges(rows()):[{start,minutes}];
   const win=window.open('','_blank');if(!win){error='인쇄 창이 차단됐습니다. 팝업을 허용한 후 다시 눌러주세요.';render();return;}
   const html=printDocument({rows:rows(),ranges,item,fieldValues:Object.fromEntries(Object.keys(fields).map(k=>[k,sheetValue(k)])),plan:plan?.body.summary||'',legacy:legacySettings(true),administration,complete});
   win.document.open();win.document.write(html);win.document.close();
   if(g.ClinicalPrint){const demo=patientDemographics(item,rows());void g.ClinicalPrint.prepare(win,{kind:'anesthesia',title:'마취 기록지',clinic:a.clinicName?.()||'',landscape:true,date:demo.date,patient:{...item.patient,...demo,sexLabel:demo.sex,species:item.body.species,weight:item.body.weight},veterinarian:sheetValue('anesthetist'),status:complete?'전체 시간':'선택 시간 구간',summaryHTML:printDocument({rows:rows(),ranges,item,fieldValues:Object.fromEntries(Object.keys(fields).map(k=>[k,sheetValue(k)])),legacy:legacySettings(true),administration,complete,detailed:false,bodyOnly:true})});}
  }
  function action(b){if(b.dataset.ar==='weight'){if(a.medical&&writable()&&!view.recordSaving)return a.editWeight?.();return;}if(['procedure','premedication','induction','prepared-use','adjust-setting','adjust-infusion','add-time','next-event','preparation','equipment','team','medication','infusion','airway','sheet','measurement','settings','marker'].includes(b.dataset.ar)&&!writable())return;switch(b.dataset.ar){case 'plan-give':return givePlannedMedication(b.dataset.id);case 'plan-cancel':return cancelPlannedMedication(b.dataset.id);case 'entry-tab':view.entryTab=b.dataset.key;render();return;case 'entry-focus':view.entryTab=b.dataset.key;render();{const target=root.querySelector('.ad-entry');target?.scrollIntoView({block:'nearest',behavior:'auto'});if(b.dataset.key==='measurement')target?.querySelector('input[type=number]')?.focus({preventScroll:true});}return;case 'procedure':return entry(null,{marker:'other'},'marker');case 'plan-retry':return fetchPlan();case 'premedication':if(a.injectionBatch&&g.PracticeInjectionWorkflow)return a.injectionBatch('premedication');return entry(null,{marker:'medication',note:'전처치'},'marker');case 'induction':if(a.injectionBatch&&g.PracticeInjectionWorkflow)return a.injectionBatch('induction');return entry(null,{marker:'medication',note:'마취 유도'},'marker');case 'prepared-use':return efficiency?.openQuick('drug',b.dataset.id);case 'adjust-setting':return efficiency?.openQuick('setting',b.dataset.key);case 'adjust-infusion':return efficiency?.openQuick('infusion',b.dataset.key);case 'add-time':return efficiency?.openQuick('marker',b.dataset.key,markers[b.dataset.key]);case 'next-event':return recordNow(b.dataset.key);case 'preparation':return efficiency?.preparation().catch(e=>{error=e.message;render();});case 'equipment':return efficiency?.configure().catch(e=>{error=e.message;render();});case 'team':return efficiency?.team(rows());case 'refresh':return a.reload();case 'display':display=b.dataset.key;break;case 'medication':return entry(null,{marker:'medication'},'marker');case 'infusion':{const last=latestInfusions(rows()).at(-1);return entry(null,{marker:'infusion',administration:last?{name:last.name,route:'IV'}:{}},'marker');}case 'airway':return recordNow('intubation');case 'course':followCourse=true;break;case 'previous':followCourse=false;start-=minutes*60000;break;case 'next':followCourse=false;start+=minutes*60000;break;case 'latest':followCourse=false;start=Math.floor(Date.parse(rows().at(-1)?.observedAt||new Date().toISOString())/3600000)*3600000;break;case 'filter':filter=b.dataset.key;break;case 'sheet':return sheet();case 'measurement':return root.querySelector('[data-ae-inline] input[type=number]')?.focus();case 'settings':{const last=rows().filter(r=>r.marker==='settings'&&r.settings?.agent).at(-1);return entry(null,{marker:'settings',settings:last?{agent:last.settings.agent}:{}},'marker');}case 'marker':return entry(null,{},'marker');case 'edit-time':{const old=all.find(r=>r.recordId===b.dataset.id);if(old&&!old.voided&&!old.pendingSync)return entry(old,{},old.type,true);return;}case 'delete-medication':return deleteMedication(all.find(r=>r.recordId===b.dataset.id));case 'edit':{const old=all.find(r=>r.recordId===b.dataset.id);if(old&&!old.pendingSync)return entry(old);return;}case 'print':return print();case 'print-all':return print(true);}render();}
  root.addEventListener('anesthesia-clock',()=>{if(!valid()||loading)return;g.ClinicalCompact?.updateTimes(root);g.AnesthesiaEfficiency?.updateTimeNotes(root);const sync=root.querySelector('.ar-sync-status');if(sync&&!error)sync.textContent=syncLabel();const el=root.querySelector('.ar-latest');if(el)el.outerHTML=latestSummary();const elapsed=root.querySelector('[data-ar-elapsed]');if(elapsed)elapsed.textContent=Math.max(0,Math.floor((Date.now()-Date.parse(elapsed.dataset.arElapsed))/60000))+'분';});
  if(a.caseHistory&&view.planRevision!==item.revision)void fetchPlan();
  if(view.cache?.revision===item.revision){events=view.cache.events;all=view.cache.all;ready=true;render();}else void fetchAll();
  reminder=createReminder({root,valid,state:()=>ready&&!error&&a.canRecord?reminderState(rows(),item):null,view});
 }
 const api={elapsedText,procedureDurations,durationSummary,agentFields,bindAgentFields,reminderState,createReminder,ageAt,sexLabel,patientDemographics,patientSummary,courseRange,printRanges,printDocument,metrics,markers,records,pointFromClick,graphEventMarkup,graph,latestSettings,latestInfusions,metricRecency,mergeEvents,settingsText,mount};if(typeof module==='object'&&module.exports)module.exports=api;else g.AnesthesiaRecord=api;
})(typeof window==='undefined'?globalThis:window);
