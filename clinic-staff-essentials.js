(function(g){
 'use strict';
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const day=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
 const localDateTime=value=>value?new Date(Date.parse(value)+32400000).toISOString().slice(0,16).replace('T',' '):'';
 const documentDateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'medium'});
 function documentOption(doc,selected){
  const date=new Date(doc.addedAt||'');
  const registered=Number.isFinite(date.getTime())?documentDateFormat.format(date):'등록일시 미확인';
  const size=Number.isSafeInteger(doc.bytes)&&doc.bytes>=0?(doc.bytes<1024?doc.bytes+' B':(doc.bytes/1024).toLocaleString('ko-KR',{maximumFractionDigits:1})+' KB'):'크기 미확인';
  return '<option value="'+esc(doc.id)+'" '+(doc.id===selected?'selected':'')+'>'+esc(doc.name+' · '+registered+' · '+size)+'</option>';
 }
 const btn=(title,key)=>'<button type="button" data-staff-action="'+key+'">'+title+'</button>';
 const field=(title,key,value='',type='text',attrs='')=>'<label>'+title+'<input data-staff-field="'+key+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
 const csvCell=value=>typeof value==='number'&&Number.isFinite(value)?String(value):'"'+String(value??'').replace(/^(?:[\t\r\n]|\s*[=+@-])/,"'$&").replace(/"/g,'""')+'"';
 function keepThrough(date){
  if(!date)return '';
  const [y,m,d]=date.split('-').map(Number),last=new Date(Date.UTC(y+3,m,0)).getUTCDate();
  return (y+3)+date.slice(4,8)+String(Math.min(d,last)).padStart(2,'0');
 }
 const departureKinds={enroll:'자격 취득',withdraw:'자격 상실',retirement:'퇴직급여'};
 const departureTypes={pension:'국민연금',health:'건강보험',employment:'고용보험',industrial:'산재보험',severance:'퇴직급여'};
 const departureStates={pending:'확인 대기',submitted:'전달·신고함',completed:'완료',notApplicable:'해당 없음'};
 const departureCase=entry=>JSON.stringify([entry.kind,entry.type,entry.eventOn]);
 const departureVersion=entry=>JSON.stringify([departureCase(entry),entry.at,entry.status,entry.submittedOn,entry.reference,entry.evidenceId]);
 const canFollowDeparture=entry=>entry.kind!=='retirement'&&!!entry.submittedOn&&['pending','submitted'].includes(entry.status);
 const certificateLabels={service:'재직 기간',job:'업무',position:'직책',salary:'임금'};
 const issuedCertificateFacts=c=>Object.entries(c.facts||{}).filter(([key])=>Object.hasOwn(certificateLabels,key)).map(([key,value])=>[certificateLabels[key],value]);
 const select=(title,key,options,current)=>'<label>'+title+'<select data-staff-field="'+key+'">'+Object.entries(options).map(([id,label])=>'<option value="'+id+'" '+(current===id?'selected':'')+'>'+label+'</option>').join('')+'</select></label>';
 const contractDateFields=['signedOn','start','end'];
 const contractFields=[...contractDateFields,'documentId'];
 const deliveryWays={paper:'종이',electronic:'전자문서',portal:'직원 본인 공개'};
 const statusLabel={active:'재직',leave:'휴직',retired:'퇴직'};
 const payLabel={unpaid:'지급 전',paid:'지급 완료',balance:'정산 차액 있음',review:'지급 내역 확인 필요'};
 const ledgerStage=stage=>stage==='none'?'미작성':stage==='draft'?'초안 작성 중':'확정';
 const ledgerWon=n=>Number.isSafeInteger(n)?n.toLocaleString('ko-KR')+'원':'미확인';
 let ledgerPanelCount=0;
 const exitChecks=[['attendance','마지막 근태 확인'],['leave','연차·미사용분 확인'],['payroll','마지막 급여·금품 정산 확인'],['documents','증명서·문서 교부 확인']];
 function download(filename,rows){
  const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function table(rows,hasTotal=false){
  if(rows.length<2)return '<p>출력할 자료가 없습니다.</p>';
  return '<div class="personnel-table"><table><thead><tr>'+rows[0].map(n=>'<th scope="col">'+esc(n)+'</th>').join('')+'</tr></thead><tbody>'+rows.slice(1).map((r,i)=>'<tr'+(hasTotal&&i===rows.length-2?' class="ledger-total"':'')+'>'+r.map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 }
 function trackButtonFocus(button,isTemporary=()=>false){
  const doc=button.ownerDocument;
  const withinAction=target=>target===button||target===doc.body||target===doc.documentElement||isTemporary(target);
  let stayed=withinAction(doc.activeElement);
  const track=event=>{if(!withinAction(event.target))stayed=false;};
  if(stayed)doc.addEventListener('focusin',track,true);
  return restore=>{
   doc.removeEventListener('focusin',track,true);
   if(restore&&stayed&&withinAction(doc.activeElement)&&button.isConnected&&!button.disabled&&button.getClientRects().length){
    button.focus({preventScroll:true});
   }
  };
 }
 const ledgerStyle='body.ledger{color:#172b33} .ledger-person+ .ledger-person{break-before:page} .ledger-person h2{margin:0 0 7px;font-size:16pt;color:#183c43;break-after:avoid} .ledger-person h3{margin:12px 0 4px;font-size:11pt;color:#183c43;break-after:avoid} .ledger-meta{font-size:9pt;line-height:1.5;margin:4px 0} .ledger-person th{background:#e9f2f1;text-align:left} .ledger-person th,.ledger-person td{padding:5px 7px;border:1px solid #bccccc} .ledger-person .ledger-total td{font-weight:700;background:#f2f7f6} .ledger-values th:first-child{width:23%} .ledger-values td:nth-child(2){width:20%;text-align:right;font-variant-numeric:tabular-nums} .ledger-events th:first-child{width:20%} .ledger-events th:nth-child(2){width:34%} .ledger-events td:last-child{text-align:right;font-variant-numeric:tabular-nums} .ledger-person p{widows:2;orphans:2} .ledger-person td{line-height:1.45} .ledger-person td:last-child{word-break:keep-all} .ledger-person h2,.ledger-person h3,.ledger-total{print-color-adjust:exact}';
 function print(title,clinic,content,ledger=false,headerDate=day(),request=null){
  const frame=document.createElement('iframe');frame.title=title;frame.style.cssText='position:fixed;width:1px;height:1px;left:-10000px';document.body.append(frame);
  let startTimer,cleanupTimer,finished=false;
  function finish(failed=false,closed=false){
   if(finished)return;
   finished=true;clearTimeout(startTimer);clearTimeout(cleanupTimer);frame.remove();
   request?.finish(failed,closed);
  }
  try{
   const doc=frame.contentDocument;doc.open();doc.write('<!doctype html><html lang="ko"><meta charset="utf-8"><title>'+esc(title)+'</title><style>body{font:11pt sans-serif;color:#183639}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aabdbd;padding:7px;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}@page{size:A4;margin:15mm}'+(ledger?ledgerStyle:'')+'</style><body class="'+(ledger?'ledger':'')+'"><h1>'+esc(title)+'</h1><p>'+esc(clinic)+' · '+esc(headerDate)+'</p>'+content+'</body></html>');doc.close();
   frame.contentWindow.onafterprint=()=>finish(false,true);
   startTimer=setTimeout(()=>{
    if(!frame.isConnected||request?.canStart()===false){finish();return;}
    try{
     request?.start(frame);
     frame.contentWindow.print();
     if(!finished)cleanupTimer=setTimeout(finish,60000);
    }catch{finish(true);}
   },150);
  }catch{finish(true);}
  return finish;
 }
 function registerIssues(x){
  const fields=[
   ['성별',x.sex,'sex','basic'],['생년월일',x.birthDate,'birthDate','basic'],
   ['주소',x.address,'address','basic'],['이력',x.career,'career','basic'],['업무',x.job,'job','basic'],
   ['입사일',x.joined,'joined','employment']
  ];
  if(x.status==='retired')fields.push(['퇴직일',x.left,'left','employment'],['퇴직 사유',x.endReason,'endReason','employment']);
  return fields.filter(([,value])=>!value).map(([label,,field,tab])=>({label,field,tab}));
 }
 function registerRows(items){
  const headers=['성명','성별','생년월일','주소','이력','업무','입사일','최근 계약 체결·갱신일','계약 시작','계약 종료','고용 형태','재직 상태','퇴직일','퇴직 사유','보존 기준일','보존 기한','확인 필요'];
  return [headers,...items.map(x=>{
   const issues=registerIssues(x).map(issue=>issue.label);
   return [x.name,({male:'남',female:'여',unspecified:'미기재'})[x.sex]||'',x.birthDate,x.address,x.career,x.job,x.joined,x.renewed,x.contractStart,x.contractEnd,x.employmentType,statusLabel[x.status]||x.status,x.left,x.endReason,x.left,x.keepThrough,issues.join(' · ')];
  })];
 }
 function bindRegisterCorrections(result,items,open,busy){
  result.querySelectorAll('tbody tr').forEach((row,index)=>{
   const person=items[index];
   if(!person?.id)return;
   row.dataset.registerPerson=person.id;
   const issues=registerIssues(person);
   if(!issues.length)return;
   const actions=document.createElement('div');
   let opening=false,denied=false;
   const firstByTab=new Map();
   for(const issue of issues)if(!firstByTab.has(issue.tab))firstByTab.set(issue.tab,issue);
   for(const issue of firstByTab.values()){
    const button=document.createElement('button');
    button.type='button';
    const label=firstByTab.size===1?'인사카드에서 보완':issue.tab==='basic'?'기본정보 보완':'재직·계약 보완';
    const status=document.createElement('small');
    status.setAttribute('role','status');
    const setLabel=text=>{button.textContent=text;button.setAttribute('aria-label',person.name+' · '+text);};
    setLabel(label);
    button.onclick=async()=>{
     if(opening||denied||busy()||!button.isConnected)return;
     opening=true;button.setAttribute('aria-busy','true');button.setAttribute('aria-disabled','true');
     status.textContent='인사카드를 불러오는 중입니다.';
     try{
      const opened=await open(person.id,issue);
      if(!button.isConnected||opened?.opened)return;
      denied=!!opened?.denied;
      if(denied){
       setLabel(label);status.textContent='인사카드 조회 권한을 확인해주세요.';
       for(const control of actions.querySelectorAll('button'))control.setAttribute('aria-disabled','true');
      }else{
       setLabel(label+' 다시 시도');status.textContent='인사카드를 불러오지 못했습니다.';
      }
     }finally{
      opening=false;button.removeAttribute('aria-busy');button.setAttribute('aria-disabled',String(denied));
     }
    };
    actions.append(button,status);
   }
   row.lastElementChild.append(actions);
  });
 }
 function originalPaymentNote(event){
  return Number.isSafeInteger(event.originalAmount)?'최초 기록 '+event.originalAmount.toLocaleString('ko-KR')+'원 · '+event.amountCorrectionReason:'';
 }
 function ledgerRows(items,month){
  const headers=['급여 월','성명','생년월일','입사일','업무','상태','명세서 차수','명세서 지급일','실제 지급·환급일','실제 지급·환급 금액','근로일수','근로시간(분)','연장(분)','야간(분)','휴일(분)','미확정 근태','구분','항목','금액','계산방법','명세서 실지급액','직원 식별번호','계산 근거 상태','가족수당 산정 근거','보존 기준일','보존 기한'];
  const rows=[headers];
  for(const x of items){
   const v=x.versions.at(-1),identity=v?.identity;
   const prefix=[month,identity?.name||x.name,identity?(identity.birthDate||''):x.birthDate,identity?(identity.joined||''):x.joined,identity?(identity.job||''):x.job];
   const stage=ledgerStage(x.stage);
   const label=[stage,payLabel[x.payment]].filter(Boolean).join(' · ');
   if(!v){rows.push([...prefix,label]);continue;}
   const condition=v.minutes===null?'근태 계정 미연결':v.attendanceClosed?'근태 마감':'근태 미마감';
   const base=[...prefix,label+' · '+condition,v.version,v.payDate];
   const time=[v.days,v.minutes,v.overtime,v.night,v.holiday,v.unreviewed];
   const amounts=[...v.earnings.map(l=>['지급',l]),...v.deductions.map(l=>['공제',l])];
   const evidence=[identity?.identifier||x.employeeNumber,identity?.legacy?'당시 인사정보 일부만 보존':identity?'확정 시 보존':'이전 장부',identity?.familyBasis||'',x.retentionFrom||'',keepThrough(x.retentionFrom)];
   rows.push([...base,'','',...time,'최신 확정 금액','','','',v.net,...evidence]);
   for(const item of identity?.basis||[])rows.push([...base,'','',...time,'급여 기준',item.name,item.amount,item.calculation,'',...evidence]);
   for(const [kind,line] of amounts)rows.push([...base,'','',...time,kind,line.name,line.amount,line.calculation]);
   for(const e of x.events){
    const reconciled=e.type==='payroll.reconciled',needsReview=x.payment==='review';
    const kind=reconciled?'누적 지급액 확인':e.type==='payroll.adjusted'?(e.amount<0?'실제 환급':'실제 추가 지급'):'실제 지급';
    const version=x.versions.find(row=>row.version===e.version),amount=e.amount??(e.type==='payroll.paid'?version?.net:'');
    const accounted=reconciled||needsReview;
    rows.push([...prefix,label,e.version,version?.payDate||'',e.date,accounted?'':amount,'','','','','','',kind+(needsReview?' · 이체 내역 확인 필요':''),'','',[accounted&&typeof amount==='number'?'이력상 '+amount.toLocaleString('ko-KR')+'원':'',originalPaymentNote(e)].filter(Boolean).join(' · ')]);
   }
  }
  return rows;
 }
 function ledgerPayments(x){
  return x.events.map(e=>{
   const reconciled=e.type==='payroll.reconciled',needsReview=x.payment==='review';
   const kind=reconciled?'누적 지급액 확인':e.type==='payroll.adjusted'?(e.amount<0?'실제 환급':'실제 추가 지급'):'실제 지급';
   const amount=e.amount??(e.type==='payroll.paid'?x.versions.find(row=>row.version===e.version)?.net:null);
   return [e.date,kind+' · '+e.version+'차',[needsReview||reconciled?'이력상 '+ledgerWon(amount)+(needsReview?' · 확인 필요':''):ledgerWon(amount),originalPaymentNote(e)].filter(Boolean).join(' · ')];
  });
 }
 function ledgerSummary(items,month,prefix,canOpenPayroll){
  if(!items.length)return '<p>출력할 자료가 없습니다.</p>';
  const headers=['직원','작성·지급 상태','명세서 실지급액','명세서 지급일','작업'];
  const cell=(key,label,content,tag='td')=>'<'+tag+' role="'+(tag==='th'?'rowheader':'cell')+'"'+(tag==='th'?' scope="row"':'')+' class="personnel-ledger-'+key+'">'+
   (label?'<span class="personnel-ledger-mobile-label" aria-hidden="true">'+label+'</span>':'')+content+'</'+tag+'>';
  const groups=new Map();
  const employees=items.map(item=>{
   const version=item.versions.at(-1),identity=version?.identity;
   const name=(identity?.name||item.name||'').normalize('NFC').trim().replace(/\s+/g,' ')||'직원';
   const joined=item.joined;
   const group=groups.get(name)||{count:0,dates:new Map()};
   group.count++;
   if(joined)group.dates.set(joined,(group.dates.get(joined)||0)+1);
   groups.set(name,group);
   return {item,version,name,joined,job:identity?identity.job:item.job,number:item.employeeNumber||identity?.identifier,group};
  });
  const rows=employees.map(({item:x,version:v,name,joined,job,number,group},index)=>{
   const showHireDate=group.count>1&&joined&&group.dates.get(joined)===1;
   const distinction=showHireDate?'현재 입사일 '+joined:group.count>1&&number?'직원번호 '+number:'';
   const distinctionHTML=showHireDate?'현재 입사일 <time datetime="'+esc(joined)+'">'+esc(joined)+'</time>':esc(distinction);
   const label=[name,distinction].filter(Boolean).join(' · ');
   const id=prefix+'-'+index;
   const employee='<strong>'+esc(name)+'</strong>'+(job?'<small>'+esc(job)+'</small>':'')+
    (distinction?'<small data-ledger-distinction>'+distinctionHTML+'</small>':'');
   const state='<span class="personnel-ledger-stage">'+ledgerStage(x.stage)+'</span>'+
    (v?'<small>'+[payLabel[x.payment],v.version+'차 명세서'].filter(Boolean).map(esc).join(' · ')+'</small>':'');
   const date=v?.payDate?'<time datetime="'+esc(v.payDate)+'">'+esc(v.payDate)+'</time>':'—';
   const payroll=canOpenPayroll&&x.id?'<button type="button" data-ledger-payroll="'+esc(x.id)+'" aria-label="'+esc(label+' · '+month+' 월별 급여 열기')+'">월별 급여 열기</button>':'';
   const actions='<div class="personnel-ledger-row-actions"><button type="button" data-ledger-details-toggle aria-expanded="false" aria-controls="'+id+
    '" aria-label="'+esc(label+' 상세 보기')+'">상세 보기</button>'+payroll+'</div><small role="status" data-ledger-payroll-state></small>';
   return '<tr role="row" data-ledger-row="'+esc(label)+'" data-ledger-employee="'+esc(x.id||'')+'">'+cell('employee','',employee,'th')+cell('state',headers[1],state)+
    cell('net',headers[2],v?'<strong>'+esc(ledgerWon(v.net))+'</strong>':'—')+
    cell('date',headers[3],date)+cell('actions','',actions)+'</tr>'+
    '<tr role="row" class="personnel-ledger-detail-row" hidden><td role="cell" colspan="5" id="'+id+'"></td></tr>';
  });
  return '<table role="table" class="personnel-ledger-summary"><caption><strong>'+esc(month)+'</strong><span>직원 '+items.length+
   '명</span></caption><thead role="rowgroup"><tr role="row">'+headers.map(h=>'<th role="columnheader" scope="col">'+h+
   '</th>').join('')+'</tr></thead><tbody role="rowgroup">'+rows.join('')+'</tbody></table>';
 }
 function bindLedgerSearch(panel,result,readyReport){
  const input=panel.querySelector('[data-staff-field=ledgerSearch]'),button=panel.querySelector('[data-staff-action=find]');
  const notice=panel.querySelector('[data-ledger-find-status]'),list=panel.querySelector('[data-ledger-find-results]');
  const normalize=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/\s+/g,'');
  const displayName=value=>String(value??'').normalize('NFC').trim().replace(/\s+/g,' ');
  let nameNotice=null;
  function clear(){
   notice.textContent='';
   list.hidden=true;
   list.replaceChildren();
   if(nameNotice){
    const row=nameNotice.closest('[data-ledger-row]');
    row?.querySelector('[data-ledger-details-toggle]').removeAttribute('aria-describedby');
    nameNotice.remove();
    nameNotice=null;
   }
  }
  function setReady(ready){
   input.disabled=!ready;
   button.disabled=!ready||!normalize(input.value);
   if(!ready)clear();
  }
  function goTo({row,nameChange}){
   if(!row.isConnected||!readyReport())return;
   clear();
   const target=row.querySelector('[data-ledger-details-toggle]');
   if(nameChange){
    nameNotice=document.createElement('small');
    nameNotice.id=target.getAttribute('aria-controls')+'-search-name';
    nameNotice.dataset.ledgerFindName='';
    nameNotice.textContent='검색 결과 · '+nameChange;
    row.querySelector('.personnel-ledger-employee').append(nameNotice);
    target.setAttribute('aria-describedby',nameNotice.id);
   }
   row.scrollIntoView({block:'nearest',inline:'nearest'});
   target.focus({preventScroll:true});
  }
  function find(){
   const report=readyReport(),term=normalize(input.value);
   if(!report||!term)return;
   clear();
   const rows=result.querySelectorAll('[data-ledger-row]');
   const entries=report.items.map((item,index)=>{
    const identity=item.versions.at(-1)?.identity;
    const numbers=[...new Set([item.employeeNumber,identity?.identifier].filter(Boolean))];
    const current=displayName(item.name),confirmed=displayName(identity?.name);
    const nameChange=current&&confirmed&&current!==confirmed?'현재 이름 '+current+' · 급여 확정 당시 이름 '+confirmed:'';
    return {row:rows[index],names:[current,confirmed],nameChange,job:identity?.job||item.job,numbers};
   });
   const exact=entries.filter(entry=>entry.numbers.some(number=>normalize(number)===term));
   const matches=exact.length?exact:entries.filter(entry=>[...entry.names,...entry.numbers].some(value=>normalize(value).includes(term)));
   if(matches.length===1){goTo(matches[0]);return;}
   notice.textContent=matches.length?'직원 '+matches.length+'명 · 이동할 직원을 선택해주세요.':'일치하는 직원이 없습니다.';
   if(!matches.length)return;
   list.hidden=false;
   for(const match of matches){
    const {row,nameChange,job,numbers}=match;
    const item=document.createElement('li'),link=document.createElement('button');
    link.type='button';
    const distinction=row.querySelector('[data-ledger-distinction]')?.textContent||'';
    const identifiers=numbers.filter(number=>distinction!=='직원번호 '+number);
    link.textContent=[nameChange||row.dataset.ledgerRow,nameChange&&distinction,job,...identifiers.map(number=>'직원번호 '+number)].filter(Boolean).join(' · ');
    link.onclick=()=>goTo(match);
    item.append(link);
    list.append(item);
   }
  }
  input.oninput=()=>{clear();setReady(readyReport());};
  input.onkeydown=event=>{
   if(event.key==='Enter'&&!event.isComposing){event.preventDefault();find();}
  };
  button.onclick=find;
  return {input,setReady};
 }
 function ledgerDetails(x){
  const v=x.versions.at(-1),id=v?.identity;
  const facts=(title,values)=>'<section><h3>'+title+'</h3><dl class="personnel-ledger-facts">'+values.map(([label,value])=>
   '<div><dt>'+label+'</dt><dd>'+esc(value??'—')+'</dd></div>').join('')+'</dl></section>';
  const section=(title,headers,rows,kind='amounts')=>rows.length?
   '<section class="personnel-ledger-'+kind+'"><h3>'+title+'</h3>'+table([headers,...rows])+'</section>':'';
  const amountRows=lines=>lines.map(l=>[l.name,ledgerWon(l.amount),l.calculation]);
  const meta=facts('직원 정보',[
   ['생년월일',(id?id.birthDate:x.birthDate)||'—'],[v?'확정 당시 입사일':'현재 입사일',(v?id?.joined:x.joined)||'—'],
   ['직원 식별번호',id?.identifier||x.employeeNumber||'—'],
   ['보존 기준일',x.retentionFrom||'—'],['보존 기한',keepThrough(x.retentionFrom)||'—']
  ]);
  if(!v)return '<div class="personnel-ledger-detail">'+meta+'<p>확정 금액이 없습니다.</p></div>';
  const attendance=facts('근태',[
   ['근태 상태',v.minutes===null?'근태 계정 미연결':v.attendanceClosed?'근태 마감':'근태 미마감'],
   ['근로일수',v.days],['근로시간(분)',v.minutes],['연장(분)',v.overtime],['야간(분)',v.night],['휴일(분)',v.holiday],['미확정 근태',v.unreviewed]
  ]);
  const headers=['항목','금액','계산방법'];
  const basis=section('확정 당시 급여 기준',headers,amountRows(id?.basis||[]))+
   (id?.familyBasis?'<p>가족수당 산정 근거 · '+esc(id.familyBasis)+'</p>':'')+
   '<p>계산 근거 상태 · '+(id?.legacy?'당시 인사정보 일부만 보존':id?'확정 시 보존':'이전 장부')+'</p>';
  return '<div class="personnel-ledger-detail">'+meta+attendance+
   section('지급 항목',headers,amountRows(v.earnings))+section('공제 항목',headers,amountRows(v.deductions))+
   section('실제 지급·환급 기록',['처리 날짜','구분','금액·확인 상태'],ledgerPayments(x),'transfers')+basis+'</div>';
 }
 function ledgerPrint(items,month,clinic){
  const won=ledgerWon;
  const label=(name,value)=>name+' '+(value===null||value===undefined||value===''?'미기재':value);
  const line=(title,text)=>'<p class="ledger-meta">'+esc(title+' · '+text)+'</p>';
  const section=(title,rows,style,hasTotal=false)=>rows.length<2?'':'<h3>'+esc(title)+'</h3><div class="'+style+'">'+table(rows,hasTotal)+'</div>';
  return items.map(x=>{
   const v=x.versions.at(-1),id=v?.identity;
   const name=id?.name||x.name||'직원',stage=ledgerStage(x.stage);
   const meta=[label('생년월일',id?id.birthDate:x.birthDate),label('입사일',id?id.joined:x.joined),label('업무',id?id.job:x.job),label('식별번호',id?.identifier||x.employeeNumber)].join(' · ');
   const intro='<section class="ledger-person"><h2>'+esc(name)+'</h2>'+line('사업장·급여월',[clinic,month].filter(Boolean).join(' · '))+line('직원 정보',meta)+line('상태',[stage,payLabel[x.payment]].filter(Boolean).join(' · '));
   if(!v)return intro+'<p>확정 금액이 없습니다.</p></section>';
   const time=[label('근로일수',v.days),label('실제 근로(분)',v.minutes),label('연장(분)',v.overtime),label('야간(분)',v.night),label('휴일(분)',v.holiday),label('미확정 근태',v.unreviewed)].join(' · ');
   const values=(lines,totalName)=>[['항목','금액','계산방법'],...lines.map(l=>[l.name,won(l.amount),l.calculation]),[totalName,won(lines.reduce((n,l)=>n+l.amount,0)),'']];
   return intro+line('확정 명세서',v.version+'차 · 명세서 지급일 '+(v.payDate||'미기재')+' · '+(v.minutes===null?'근태 계정 미연결':v.attendanceClosed?'근태 마감':'근태 미마감'))+line('근태',time)+
    section('지급 항목',values(v.earnings,'지급 합계'),'ledger-values',true)+section('공제 항목',values(v.deductions,'공제 합계'),'ledger-values',true)+
    '<p><strong>명세서 실지급액 '+esc(won(v.net))+'</strong></p>'+
    section('실제 지급·환급 기록',[['처리 날짜','구분','금액·확인 상태'],...ledgerPayments(x)],'ledger-events')+
    section('확정 당시 급여 기준',[['항목','금액','계산방법'],...(id?.basis||[]).map(l=>[l.name,won(l.amount),l.calculation])],'ledger-values')+
    (id?.familyBasis?line('가족수당 산정 근거',id.familyBasis):'')+
    (id?.legacy?line('확정 당시 정보','이전 장부의 일부 항목만 보존됨'):'')+
    (x.retentionFrom?line('보존','기준일 '+x.retentionFrom+' · 기한 '+keepThrough(x.retentionFrom)):'')+'</section>';
  }).join('');
 }
 function create(a){
  const forms=new Map(),receipt=new Map();let registerOpen=false,ledgerOpen=false,ledgerMonth=day().slice(0,7),payrollLedgerMonth=null,ledgerFocus=null;
  let ledgerPrintJob=null,syncLedgerPrint=null;
  function exports(host,kind,requestedMonth,focusPerson=''){
   const ledger=kind==='ledger',title=ledger?'사업장 임금대장':'근로자 명부';
   const fromPayroll=ledger&&!!requestedMonth;
   const initialMonth=fromPayroll?(payrollLedgerMonth??requestedMonth):ledgerMonth;
   const reportPrefix=ledger?'personnel-ledger-'+ ++ledgerPanelCount:'';
   const panel=document.createElement('details');panel.className='personnel-panel';panel.dataset.staffExport=kind;panel.open=ledger?ledgerOpen:registerOpen;
   const actions='<div class="personnel-bar">'+btn('다시 조회','read')+btn('CSV 다운로드','download')+btn('인쇄·PDF','print')+'</div>';
   const status='<p role="status" data-staff-export-state'+(ledger?' tabindex="-1"':'')+'></p>';
   panel.innerHTML='<summary>'+title+'</summary>'+(ledger?
    '<div class="personnel-ledger-tools">'+field('급여 월','ledgerMonth',initialMonth,'month')+status+'<p role="status" data-ledger-print-error></p>'+actions+'</div>'+
    '<div class="personnel-ledger-search" role="search" aria-label="임금대장 직원 찾기"><div>'+field('직원명·직원번호','ledgerSearch','','search')+btn('찾기','find')+'</div>'+
    '<p role="status" data-ledger-find-status></p><ul data-ledger-find-results hidden></ul></div>':
    status+actions)+'<div data-staff-report></div>'+
    (ledger?'<footer class="personnel-ledger-footer" data-ledger-csv-footer hidden>'+btn('선택 월 전체 CSV 다운로드','downloadMonth')+'</footer>':'');
   host.append(panel);
   const msg=panel.querySelector('[data-staff-export-state]'),result=panel.querySelector('[data-staff-report]'),input=panel.querySelector('[data-staff-field=ledgerMonth]');
   const printError=panel.querySelector('[data-ledger-print-error]');
   const csvFooter=panel.querySelector('[data-ledger-csv-footer]');
   const footerDownload=csvFooter?.querySelector('[data-staff-action=downloadMonth]');
   let report=null,displayedLedgerMonth=null,pendingMonth=null,serial=0,openingPayroll=false;
   function clearReportView(){
    displayedLedgerMonth=null;
    result.replaceChildren();
   }
   const printButton=panel.querySelector('[data-staff-action=print]'),downloadButton=panel.querySelector('[data-staff-action=download]');
   function readyReport(){return report?.rows.length>1&&(!ledger||input.value===report.month)?report:null;}
   const search=ledger?bindLedgerSearch(panel,result,readyReport):null;
   function expandedEmployees(){
    const buttons=result.querySelectorAll('[data-ledger-details-toggle][aria-expanded=true]');
    return new Set([...buttons].map(button=>button.closest('[data-ledger-employee]').dataset.ledgerEmployee).filter(Boolean));
   }
   function syncPrint(){
    const job=ledger?ledgerPrintJob:null;
    printButton.disabled=!readyReport()||!!job;
    printButton.textContent=job?(job.started?'인쇄 중…':'인쇄 준비 중…'):'인쇄·PDF';
    printButton.setAttribute('aria-busy',String(!!job));
   }
   if(ledger)syncLedgerPrint=syncPrint;
   function setReady(){
    const ready=readyReport();
    downloadButton.disabled=!ready;
    if(ledger){
     csvFooter.hidden=!ready;
     footerDownload.disabled=!ready;
     search.setReady(ready);
    }
    syncPrint();
   }
   const focusForMonth=m=>ledger&&ledgerFocus?.fromPayroll===fromPayroll&&ledgerFocus.month===m?ledgerFocus:null;
   function restoreLedgerFocus(m){
    const target=focusForMonth(m);
    if(!target||a.busy())return;
    const active=document.activeElement;
    if(panel.open&&(active===document.body||active===panel.querySelector('summary')||active===panel.querySelector('[data-staff-action=read]'))){
     const row=[...result.querySelectorAll('[data-ledger-employee]')].find(el=>el.dataset.ledgerEmployee===target.employeeId);
     const footer=target.fromDetail?row?.nextElementSibling.querySelector('[data-ledger-detail-payroll]'):null;
     const control=footer||row?.querySelector('[data-ledger-payroll]');
     control?.scrollIntoView({block:'nearest',inline:'nearest'});
     control?.focus({preventScroll:true});
    }
    ledgerFocus=null;
   }
   setReady();
   async function read(force=false){
    const m=input?.value||'';
    if(openingPayroll||pendingMonth===m||!force&&report?.month===m)return;
    const seq=++serial;
    if(printError)printError.textContent='';
    report=null;pendingMonth=null;setReady();
    const hasPrevious=ledger&&displayedLedgerMonth===m;
    if(hasPrevious)for(const control of result.querySelectorAll('[data-ledger-payroll],[data-ledger-detail-payroll]'))control.disabled=true;
    else clearReportView();
    if(ledger&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)){msg.textContent='급여 월을 선택해주세요.';return;}
    pendingMonth=m;
    msg.textContent=hasPrevious?'임금대장 최신 자료를 불러오는 중입니다. 이전 조회 결과를 읽기 전용으로 표시합니다.':'자료를 불러오고 있습니다…';
    try{
     const data=await a.request('/personnel?'+(ledger?'wageLedger=1&month='+encodeURIComponent(m):'staffRegister=1'));
     if(!panel.isConnected||seq!==serial||ledger&&input.value!==m)return;
     if(ledger&&data.month!==m){
      clearReportView();
      throw Error('선택한 월의 임금대장을 다시 조회해주세요.');
     }
     const rows=ledger?ledgerRows(data.items,m):registerRows(data.items);
     report={rows,items:data.items,month:m};
     // Read the latest interaction state before replacing this month's rows.
     const openDetails=hasPrevious?expandedEmployees():new Set(),active=document.activeElement;
     const focusedDetail=hasPrevious&&result.contains(active)&&active.matches('[data-ledger-details-toggle]')?
      active.closest('[data-ledger-employee]').dataset.ledgerEmployee:null;
     result.innerHTML=ledger?ledgerSummary(data.items,m,reportPrefix,!!a.openLedgerPayroll):table(rows);
     if(ledger){
      displayedLedgerMonth=m;
      const restored=focusForMonth(m)?.view;
      if(restored)search.input.value=restored.query;
      bindLedgerRows(data.items,m,openDetails,focusedDetail);
      if(a.openLedgerPayroll)restoreLedgerFocus(m);
     }
     if(!ledger&&a.openRegisterPerson)bindRegisterCorrections(result,data.items,(id,issue)=>{registerOpen=true;return a.openRegisterPerson(id,issue);},a.busy);
     if(focusPerson){
      const row=[...result.querySelectorAll('[data-register-person]')].find(el=>el.dataset.registerPerson===focusPerson);
      const active=document.activeElement;
      if(row&&panel.open&&(active===document.body||active===panel.querySelector('summary')||active===panel.querySelector('[data-staff-action=read]'))){
       row.tabIndex=-1;
       row.scrollIntoView({block:'nearest',inline:'nearest'});
       row.focus({preventScroll:true});
      }
      focusPerson='';
     }
     msg.textContent=ledger?m+' 확정본과 실제 처리 기록을 표시합니다. 초안 금액은 장부에 포함하지 않습니다.':'기존 인사정보 기준입니다. 확인이 필요한 항목은 인사카드에서 보완할 수 있습니다.';
     setReady();
    }catch(error){
     if(panel.isConnected&&seq===serial){
      const code=Number(error.status||error.statusCode||0);
      const denied=code===401||code===403,active=document.activeElement;
      const focusDenial=ledger&&denied&&panel.open&&result.contains(active)&&active.matches('[data-ledger-details-toggle]');
      const retryable=!code||code===408||code===429||code>=500;
      if(!retryable)clearReportView();
      if([401,403,404].includes(code)&&focusForMonth(m))ledgerFocus=null;
      const message=denied&&ledger?'임금대장 조회 권한을 확인해주세요.':error.message||'조회하지 못했습니다. 다시 조회해주세요.';
      msg.textContent=message+(retryable&&ledger&&displayedLedgerMonth===m?' 이전 조회 결과를 읽기 전용으로 표시합니다. 다시 조회해주세요.':'');
      if(focusDenial)msg.focus();
     }
    }
    finally{if(seq===serial)pendingMonth=null;}
   }
   function bindLedgerRows(items,month,openDetails,focusedDetail){
    const restore=focusForMonth(month);
    let refocus;
    result.querySelectorAll('[data-ledger-row]').forEach((row,index)=>{
     const employee=items[index],toggle=row.querySelector('[data-ledger-details-toggle]');
     const detail=row.nextElementSibling,label=row.dataset.ledgerRow;
     const control=row.querySelector('[data-ledger-payroll]'),status=row.querySelector('[data-ledger-payroll-state]');
     let footerControl,footerStatus;
     const controls=[control].filter(Boolean);
     if(control)control.onclick=async event=>{
      if(openingPayroll||a.busy()||!panel.isConnected||report?.month!==month||input.value!==month)return;
      const button=event.currentTarget,fromDetail=button===footerControl;
      const currentStatus=fromDetail?footerStatus:status;
      const finishFocus=trackButtonFocus(button);
      let retry=false;
      openingPayroll=true;
      input.disabled=true;
      controls.forEach(button=>button.disabled=true);
      status.textContent='';
      if(footerStatus)footerStatus.textContent='';
      currentStatus.textContent='급여 자료를 불러오는 중입니다.';
      try{
       const opened=await a.openLedgerPayroll(employee.id,month,requestedMonth,()=>({
        expanded:expandedEmployees(),query:search.input.value
       }),fromDetail);
       if(!panel.isConnected)return;
       if(!opened?.opened){
        retry=!opened?.denied;
        const text=opened?.denied?'월별 급여 열기':'다시 열기';
        controls.forEach(button=>{
         button.textContent=text;
         button.setAttribute('aria-label',label+' · '+month+' '+text);
         if(opened?.denied)button.onclick=null;
        });
        currentStatus.textContent=opened?.denied?'급여 조회 권한을 확인해주세요.':'급여 자료를 불러오지 못했습니다.';
       }
      }finally{
       openingPayroll=false;
       input.disabled=false;
       controls.forEach(button=>button.disabled=!button.onclick);
       finishFocus(retry&&panel.open&&(!fromDetail||!detail.hidden));
      }
     };
     const setDetail=opening=>{
      const cell=detail.firstElementChild;
      if(opening&&!cell.firstChild){
       cell.innerHTML=ledgerDetails(employee);
       if(control){
        const footer=document.createElement('footer');
        footer.className='personnel-ledger-row-actions';
        footerControl=control.cloneNode(true);
        delete footerControl.dataset.ledgerPayroll;
        footerControl.dataset.ledgerDetailPayroll=employee.id;
        footerControl.onclick=control.onclick;
        footerStatus=status.cloneNode(false);
        footer.append(footerControl,footerStatus);
        cell.firstElementChild.append(footer);
        controls.push(footerControl);
       }
      }
      detail.hidden=!opening;
      toggle.setAttribute('aria-expanded',String(opening));
      toggle.textContent=opening?'상세 닫기':'상세 보기';
      toggle.setAttribute('aria-label',label+' '+toggle.textContent);
     };
     toggle.onclick=()=>setDetail(detail.hidden);
     if(openDetails.has(employee.id)||restore?.view?.expanded.has(employee.id))setDetail(true);
     if(focusedDetail&&employee.id===focusedDetail)refocus=toggle;
    });
    if(panel.open)refocus?.focus();
   }
   panel.ontoggle=()=>{if(ledger)ledgerOpen=panel.open;else registerOpen=panel.open;if(panel.open)void read(true);};
   if(panel.open)queueMicrotask(()=>{if(panel.isConnected)void read();});
   if(input)input.oninput=input.onchange=()=>{
    if(ledgerFocus?.fromPayroll===fromPayroll&&ledgerFocus.month!==input.value)ledgerFocus=null;
    if(fromPayroll)payrollLedgerMonth=input.value;
    else ledgerMonth=input.value;
    void read();
   };
   panel.querySelector('[data-staff-action=read]').onclick=()=>void read(true);
   downloadButton.onclick=()=>{
    const ready=readyReport();
    if(ready)download(title+'-'+(ledger?ready.month:day())+'.csv',ready.rows);
   };
   if(footerDownload)footerDownload.onclick=downloadButton.onclick;
   printButton.onclick=()=>{
    const ready=readyReport();
    if(!ready||ledger&&ledgerPrintJob)return;
    const clinic=a.clinicName();
    if(!ledger){print(title,clinic,table(ready.rows));return;}
    const content=ledgerPrint(ready.items,ready.month,clinic);
    let printFrame;
    const finishFocus=trackButtonFocus(printButton,target=>target===printFrame);
    const job={started:false,cancel:null};
    ledgerPrintJob=job;
    syncPrint();
    job.cancel=print(title+' · '+ready.month,clinic,content,true,undefined,{
     canStart:()=>panel.isConnected&&readyReport()===ready,
     start:frame=>{printFrame=frame;job.started=true;syncLedgerPrint?.();},
     finish:(failed,closed)=>{
      const sameJob=ledgerPrintJob===job;
      if(sameJob){
       ledgerPrintJob=null;
       syncLedgerPrint?.();
       if(panel.isConnected&&readyReport()===ready){
        if(failed)printError.textContent='인쇄 창을 열지 못했습니다. 다시 시도해주세요.';
        else if(closed)printError.textContent='';
       }
      }
      finishFocus(sameJob&&(closed||failed)&&panel.open&&input.value===ready.month);
     }
    });
   };
  }
  function person(host,p,kind,resume=null){
   const key=p.id+'|'+kind,state=forms.get(key)||{open:false,input:{},note:'',changed:false};forms.set(key,state);
   if(kind==='departure'&&!state.departure)state.departure={mode:'enroll',insurers:new Map(),drafts:new Map(),followups:new Map(),activeFollowup:''};
   const departure=state.departure;
   const departureType=()=>departure.mode==='retirement'?'severance':departure.insurers.get(departure.mode)||'pension';
   const departureKey=()=>departure.mode+'|'+departureType();
   if(kind==='exit'){
    state.exitDrafts??=new Map();
    if(resume){state.open=true;state.exitLeft=resume.left;}
   }
   if(kind==='contracts'){
    state.openDeliveries??=new Set();
    state.importedContractDates??=new Set();
    state.deliveryReadFailures??=new Set();
    state.deliveryConflicts??=new Map();
   }
   if(kind==='contracts'&&resume){
    state.open=true;
    if(resume.contractDates)for(const name of contractDateFields){
     if(!Object.hasOwn(state.input,name)||state.importedContractDates.has(name)){
      state.input[name]=resume.contractDates[name];
      state.importedContractDates.add(name);
      state.changed=true;
     }
    }
    if(p.documents?.some(d=>d.id===resume.documentId&&!d.archived)){state.input.documentId=resume.documentId;state.changed=true;}
   }
   if(departure&&resume?.archivedEvidence){
    state.open=true;
    const {followup}=resume.archivedEvidence;
    if(departure.followups.has(followup))departure.activeFollowup=followup;
   }
   if(departure&&resume?.departure){
    const {mode,insurer}=resume.departure;
    state.open=true;departure.mode=mode;
    if(mode!=='retirement')departure.insurers.set(mode,insurer);
    if(p.documents?.some(d=>d.id===resume.documentId&&!d.archived)){
     const key=departureKey();
     departure.drafts.set(key,{...departure.drafts.get(key),evidenceId:resume.documentId});
     state.changed=true;
    }
   }
   const panel=document.createElement('details');panel.className='personnel-panel';panel.dataset.staffPerson=kind;panel.open=state.open;
   panel.innerHTML='<summary>'+({contracts:'근로계약서 이력·교부',rehire:'재직 이력·재입사',exit:'퇴직 마감',certificate:'사용증명서 발급',departure:'4대보험 신고·퇴직급여'})[kind]+'</summary><div data-staff-person-body></div>';host.append(panel);
   const body=panel.querySelector('[data-staff-person-body]');
   let exit=null,loadingExit=false,requestedExitLeft='',loadTicket=0,returnAction=resume?.action;
   const formInput=()=>kind==='exit'?state.exitDrafts.get(exit?.left):departure?departure.drafts.get(departureKey()):state.input;
   const v=(name,fallback='')=>formInput()?.[name]??fallback;
   const lastExitReview=()=>exit?.review?.left===exit?.left?exit?.review:null;
   function canSaveExit(values){
    if(!exit?.left||exit.historical||loadingExit||receipt.has(key))return false;
    const prior=lastExitReview();
    return !prior||exit.reviewAccountChanged||
     values.checkedOn!==(prior.checkedOn||'')||values.agreedDue!==(prior.agreedDue||'')||
     values.agreementReason.trim()!==(prior.agreementReason||'')||
     exitChecks.some(([field])=>values[field]!==Boolean(prior[field]));
   }
   function syncExitSave(){
    const save=body.querySelector('[data-staff-action=exit]');
    if(save)save.disabled=!canSaveExit(collect());
   }
   function matchingContract(values){
    return (a.current()||p).staffRecords?.contracts?.findLast(contract=>
     contract.signedOn===values.signedOn&&contract.start===values.start&&(contract.end||'')===values.end&&contract.documentId===values.documentId);
   }
   function contractById(id){
    return (a.current()||p).staffRecords?.contracts?.find(contract=>contract.id===id);
   }
   function contractRow(id){
    return [...body.querySelectorAll('[data-contract-record]')].find(row=>row.dataset.contractRecord===id);
   }
   function showContract(contract,delivery=false){
    if(!contract||!panel.open)return false;
    const row=contractRow(contract.id);
    if(!row)return false;
    let target=row;
    if(delivery){
     const details=row.querySelector('details');
     details.open=true;state.openDeliveries.add(contract.id);
     const date=details.querySelector('input[type=date]'),method=details.querySelector('select');
     const history=row.querySelector('[data-contract-delivery-history]');
     target=state.deliveryReadFailures.has(contract.id)?details.querySelector('[data-staff-action^="contract-delivery-retry:"]')||row:
      !date.value&&!method.value&&contract.deliveries?.length?history:!date.value?date:!method.value?method:date;
    }
    target.scrollIntoView({block:'nearest'});
    target.focus({preventScroll:true});
    return true;
   }
   const showMatchingContract=()=>showContract(matchingContract(collect()));
   function savedContract(){
    if(!state.contractResult||receipt.has(key))return null;
    return matchingContract(state.contractResult.contract)||null;
   }
   async function openDelivery(contract){
    if(!contract||!panel.isConnected||a.busy()||state.loadingDelivery)return;
    const id=contract.id;
    state.deliveryReadFailures.delete(id);
    state.loadingDelivery=id;
    state.openDeliveries.add(id);
    paint();
    const loaded=await a.readContractDeliveries(p.id);
    state.loadingDelivery='';
    if(!panel.isConnected)return;
    if(!loaded)state.deliveryReadFailures.add(id);
    else state.deliveryConflicts.delete(id);
    paint();
    showContract(contractById(id),true);
   }
   const deliveryMethod=method=>method==='paper'?'종이':'전자문서';
   const deliveryHistory=contract=>(contract.deliveries||[]).map(entry=>
    '<p>'+esc(entry.date)+' · '+deliveryMethod(entry.method)+' 교부</p>').join('');
   function deliveryConflictNotice(id){
    const conflict=state.deliveryConflicts.get(id);
    if(!conflict)return '';
    const content=conflict.failed?'최신 교부 기록을 확인하지 못했습니다. 작성 내용은 유지됩니다.':
     conflict.recorded?'<strong>이미 기록된 교부</strong> · '+esc(conflict.date)+' · '+deliveryMethod(conflict.method):
     '교부 이력이 변경되었습니다. 최신 이력을 확인한 후 다시 저장할 수 있습니다.';
    return '<p data-delivery-conflict-result tabindex="-1" role="status">'+content+'</p>'+
     (conflict.failed?btn('교부 기록 다시 불러오기','contract-conflict-retry:'+id):'');
   }
   function showDeliveryConflict(id,date,method,loaded){
    const contract=contractById(id),row=contractRow(id);
    if(!contract||!row)return;
    const recorded=!!loaded&&contract.deliveries?.some(entry=>entry.date===date&&entry.method===method);
    state.deliveryConflicts.set(id,{date,method,recorded,failed:!loaded,revision:loaded?.revision});
    row.querySelector('[data-contract-delivery-history]').innerHTML=deliveryHistory(contract);
    const area=row.querySelector('[data-delivery-conflict-area]');
    area.innerHTML=deliveryConflictNotice(id);
    const retry=area.querySelector('[data-staff-action]');
    if(retry)retry.onclick=()=>void handle(retry.dataset.staffAction);
    syncContractDelivery(row,contract);
    area.querySelector('[data-delivery-conflict-result]').focus();
   }
   function syncContractSave(values){
    const save=body.querySelector('[data-staff-action=contract]');
    if(!save)return false;
    const missing=[];
    if(!values.signedOn)missing.push('체결일');
    if(!values.start)missing.push('적용 시작일');
    if(!(a.current()||p).documents?.some(doc=>doc.id===values.documentId&&!doc.archived))missing.push('계약서');
    const end=body.querySelector('[data-staff-field=end]');
    const validation=missing.length?missing.join(' · ')+' 항목을 확인해주세요.':
     values.signedOn.length!==10||values.signedOn>day()?'오늘까지의 체결일을 입력해주세요.':
     values.start.length!==10?'적용 시작일을 확인해주세요.':
     end.validity.badInput||values.end&&values.end.length!==10?'적용 종료일을 확인해주세요.':
     values.end&&values.end<values.start?'적용 종료일은 시작일과 같거나 이후여야 합니다.':'';
    const duplicate=!validation&&matchingContract(values);
    const issue=validation||(duplicate?'이미 등록된 계약입니다.':'');
    const status=body.querySelector('[data-contract-validation]');
    if(status.textContent!==issue)status.textContent=issue;
    status.hidden=!issue;
    body.querySelector('[data-contract-existing]').hidden=!duplicate;
    save.disabled=!!issue||receipt.has(key)||!!a.contractDocumentPending?.(p.id);
    return !save.disabled;
   }
   function syncContractDelivery(row,contract){
    const date=row.querySelector('[data-staff-field^="delivery-"]');
    const method=row.querySelector('[data-staff-field^="method-"]');
    const save=row.querySelector('[data-staff-action^="deliver:"]');
    const notice=row.querySelector('[data-delivery-validation]');
    const dateIssue=!date.value?'실제 교부일을 입력해주세요.':
     date.value<contract.signedOn?'실제 교부일은 체결일과 같거나 이후여야 합니다.':
     date.value>day()?'오늘까지의 실제 교부일을 입력해주세요.':'';
    const methodIssue=!['paper','electronic'].includes(method.value)?'교부 방법을 선택해주세요.':'';
    const duplicate=!dateIssue&&!methodIssue&&contract.deliveries?.some(x=>x.date===date.value&&x.method===method.value);
    const conflict=state.deliveryConflicts.get(contract.id);
    const identified=conflict?.recorded&&conflict.date===date.value&&conflict.method===method.value;
    const issue=dateIssue||methodIssue||(duplicate&&!identified?'같은 날짜와 방법의 교부 기록이 이미 있습니다.':'');
    const waiting=state.loadingDelivery===contract.id||state.deliveryReadFailures.has(contract.id);
    if(notice.textContent!==issue)notice.textContent=issue;
    notice.hidden=waiting||!issue;
    date.setAttribute('aria-invalid',String(!!date.value&&!!dateIssue));
    date.disabled=method.disabled=waiting;
    save.disabled=waiting||!!conflict?.failed||!!issue||duplicate||receipt.has(key);
    return !save.disabled;
   }
   function syncDepartureSave(values){
    const save=body.querySelector('[data-staff-action="departure"]');
    if(!save)return false;
    const notice=body.querySelector('[data-departure-validation]');
    const {kind,status,eventOn,submittedOn,completedOn,evidenceId,reference,amount}=values;
    const retirement=kind==='retirement',completed=status==='completed',today=day();
    const completedLabel=retirement?'실제 지급일':'접수 완료일';
    const current=a.current()||p;
    const evidence=current.documents?.some(doc=>doc.id===evidenceId&&!doc.archived);
    const amountField=body.querySelector('[data-staff-field="amount"]');
    let issue='';
    if(!eventOn||eventOn>today)issue='오늘까지의 '+(retirement?'퇴사일':'자격 변동일')+'을 입력해주세요.';
    else if(status==='submitted'&&!submittedOn)issue='전달·신고일을 입력해주세요.';
    else if(submittedOn>today)issue='전달·신고일은 오늘까지 입력할 수 있습니다.';
    else if(completed&&!completedOn)issue=completedLabel+'을 입력해주세요.';
    else if(completedOn>today)issue=completedLabel+'은 오늘까지 입력할 수 있습니다.';
    else if(submittedOn&&completedOn&&completedOn<submittedOn)issue=completedLabel+'은 전달·신고일과 같거나 이후여야 합니다.';
    else if(evidenceId&&!evidence)issue='조회할 수 있는 증빙 문서를 선택해주세요.';
    else if(completed&&!reference.trim()&&!evidence)issue='접수번호·증빙 설명을 입력하거나 증빙 문서를 선택해주세요.';
    else if(status==='notApplicable'&&!reference.trim())issue='해당 없음 사유를 입력해주세요.';
    else if(retirement&&(amountField.validity.badInput||amount&&!amountField.validity.valid))issue='확정 금액은 0원 이상 100억원 이하의 정수로 입력해주세요.';
    else if(retirement&&completed&&!amount)issue='확정한 실제 퇴직급여 금액을 입력해주세요.';
    if(notice.textContent!==issue)notice.textContent=issue;
    notice.hidden=!issue;
    save.disabled=!!issue;
    return !issue;
   }
   function paint(){
    const current=a.current()||p,records=current.staffRecords||{};
    if(kind==='certificate'&&state.certificateResult&&!receipt.has(key)){
     const result=state.certificateResult;
     const matches=(records.certificates||[]).filter(row=>row.id&&row.issuedOn===result.date&&
      (result.unchanged||!result.before.has(row.id))&&Object.keys(row.facts||{}).length===result.fields.length&&
      result.fields.every(field=>Object.hasOwn(row.facts,field))&&(!result.fields.includes('salary')||row.facts.salary===result.salary));
     if(matches.length===1){
      state.openCertificate=state.focusCertificate=matches[0].id;
      if(result.unchanged)state.note='동일한 발급 이력이 이미 저장되어 있습니다.';
     }else state.note='발급 이력을 확인했습니다. 발급일과 항목을 확인해 열어주세요.';
     state.certificateResult=null;
    }
    const delivery=state.deliveryResult,deliveryPending=!!delivery&&receipt.has(key),saved=kind==='contracts'?savedContract():null;
    const savedMessage=saved&&['저장했습니다.','저장된 내역을 확인했습니다.'].includes(state.note)?'':state.note;
    const note='<p data-staff-person-state role="status">'+esc(savedMessage)+'</p>'+(receipt.has(key)&&!deliveryPending?btn('저장된 내역 다시 불러오기','refresh'):'');
    if(kind==='contracts'){
     const documents=current.documents||[],docs=documents.filter(x=>!x.archived),renewal=state.contractRenewal;
     const pendingDocument=a.contractDocumentPending?.(p.id);
     const original=records.contracts?.find(contract=>contract.id===renewal?.id);
     const useDefaults=!renewal||renewal.useExistingDefaults;
     const reference=original?'<p class="personnel-muted" data-contract-renewal-reference role="status">이전 계약 · '+esc(original.start+' ~ '+(original.end||'종료일 미정'))+
      (renewal.keptDraft?' · 작성 중인 새 계약을 이어서 작성합니다.':' · 새 체결일과 적용 기간, 계약서를 입력하세요.')+'</p>':'';
     const savedRecord=saved?'<div class="personnel-bar" data-contract-registration-result><span role="status">'+
      (state.contractResult.renewal?'계약 갱신 저장 완료':'계약 이력 등록 완료')+' · '+
      esc(saved.start+' ~ '+(saved.end||'종료일 미정'))+'</span>'+btn('교부 기록 열기','contract-saved-delivery')+'</div>':'';
     const uploadStatus=pendingDocument?'<p role="status">'+esc(pendingDocument.denied?'문서 조회 권한을 확인해주세요.':pendingDocument.done+' 문서 목록만 다시 불러올 수 있습니다.')+'</p>'+
      btn('문서 목록 다시 불러오기','contract-retry-documents'):
      state.contractFile?'<p role="status">'+esc(state.contractFile.name)+'</p>'+btn('서명본 올리기 다시 시도','contract-retry-upload'):'';
     body.innerHTML=note+savedRecord+reference+'<div class="personnel-grid">'+field('계약 체결·갱신일','signedOn',v('signedOn'),'date','max="'+day()+'"')+field('적용 시작일','start',v('start',useDefaults?p.contractStart:''),'date')+field('적용 종료일','end',v('end',useDefaults?p.contractEnd:''),'date')+
      '<label>저장된 계약서<select data-staff-field="documentId"><option value="">문서 선택</option>'+docs.map(doc=>documentOption(doc,v('documentId'))).join('')+'</select></label></div><p data-contract-validation role="status" hidden></p><button type="button" data-contract-existing hidden>등록된 계약 보기</button>'+btn('계약 이력 등록','contract')+
      (a.uploadContractDocument?'<button type="button" data-staff-action="contract-upload" '+(pendingDocument||receipt.has(key)?'disabled':'')+'>서명본 올리기</button>'+
       '<span hidden><input type="file" data-contract-file accept=".pdf,.jpg,.jpeg,.png" aria-label="서명본 파일"></span>':'')+
      btn('문서 탭 열기','documents')+btn('선택 파일 열기','preview-document')+uploadStatus+
      (records.contracts||[]).slice().reverse().map(c=>{
       const linkedDocument=documents.find(x=>x.id===c.documentId),result=delivery?.id===c.id?delivery:null;
       const saved=result&&c.deliveries?.some(x=>x.date===result.date&&x.method===result.method);
       const notice=!result?'':saved?'<p data-delivery-result role="status">교부 기록을 저장했습니다.</p>':
        '<p data-delivery-result role="status">저장은 완료됐습니다. 최신 교부 기록을 확인해주세요.</p>'+btn('저장된 내역 다시 불러오기','refresh');
       const loading=state.loadingDelivery===c.id;
       const failed=state.deliveryReadFailures.has(c.id);
       const readNotice=loading?'<p role="status" data-delivery-read-status>최신 교부 기록을 불러오고 있습니다…</p>':
        failed?'<p role="status" data-delivery-read-status>최신 교부 기록을 조회하지 못했습니다. 작성 내용은 유지됩니다.</p>'+
         btn('교부 기록 다시 불러오기','contract-delivery-retry:'+c.id):'';
       const history='<div data-contract-delivery-history tabindex="-1">'+deliveryHistory(c)+'</div>';
       return '<article class="personnel-panel" data-contract-record="'+esc(c.id)+'" tabindex="-1"><strong>'+esc(c.signedOn)+' 체결 · '+esc(c.start)+' ~ '+esc(c.end||'종료일 미정')+'</strong>'+(current.profile?.left?'<small> · 보존 기한 '+esc(keepThrough(current.profile.left))+'</small>':'')+'<p>'+esc(linkedDocument?.name||'연결 문서')+'</p>'+
       (linkedDocument&&a.previewDocument?btn('계약서 미리보기','contract-preview:'+esc(c.id))+' ':'')+
       (linkedDocument&&a.downloadDocument?btn('계약서 다운로드','contract-download:'+esc(c.id))+' ':'')+
       btn('갱신 작성','contract-renew:'+encodeURIComponent(c.id))+
       notice+history+
       '<details '+(state.openDeliveries.has(c.id)?'open':'')+'><summary>실제 교부 기록</summary>'+readNotice+field('교부일','delivery-'+c.id,v('delivery-'+c.id),'date','max="'+day()+'"')+
       '<label>교부 방법<select data-staff-field="method-'+esc(c.id)+'"><option value="">선택</option><option value="paper" '+(v('method-'+c.id)==='paper'?'selected':'')+'>종이</option><option value="electronic" '+(v('method-'+c.id)==='electronic'?'selected':'')+'>전자문서</option></select></label>'+
       '<div data-delivery-conflict-area>'+(readNotice?'':deliveryConflictNotice(c.id))+'</div><p data-delivery-validation role="status" hidden></p>'+
       btn('교부 기록 저장','deliver:'+c.id)+'</details></article>';
      }).join('');
    }else if(kind==='exit'){
     const periods=state.exitPeriods||[],selected=state.exitLeft||state.exitDefaultLeft;
     const periodSelect=periods.length>1?'<label>퇴직 차수<select data-exit-period>'+periods.map((x,i)=>
      '<option value="'+esc(x.left)+'" '+(x.left===selected?'selected':'')+'>'+String(i+1)+'차 · '+esc((x.joined||'입사일 미등록')+' ~ '+x.left)+'</option>').join('')+'</select></label>':'';
     if(!exit){
      body.innerHTML=note+periodSelect+(loadingExit?'':btn(state.note?'퇴직 자료 다시 불러오기':'퇴직 자료 조회','read-exit'));
      bind();return;
     }
     if(!exit.left){body.innerHTML=note+'<p>재직·계약에 실제 퇴사일을 저장하면 이 날짜를 기준으로 마감 업무를 확인할 수 있습니다.</p>'+btn('재직·계약 열기','employment');bind();return;}
     const prior=lastExitReview();
     const reviewLabel=kind=>kind==='criteria'?'급여 기준 재확인 필요':'근태 변경으로 급여 재확인 필요';
     body.innerHTML=note+periodSelect+(exit.historical?'<p>이전 재직 기간의 퇴직 마감입니다.</p>':'')+'<p>퇴사일 '+esc(exit.left)+' · 청산 기한 '+esc(exit.deadline)+'</p><p>'+esc(exit.payrollMonth)+' 급여 · '+esc(({draft:'초안',finalized:'확정',none:'미작성'})[exit.payState])+' · '+esc(payLabel[exit.payment])+' · '+(exit.delivered?'명세서 교부 기록 있음':'명세서 교부 기록 없음')+'</p>'+
      (exit.finalStatement?'<p><strong>최종 임금명세서 '+exit.finalStatement.version+'차</strong>'+(exit.deliveries?.length?' · '+exit.deliveries.map(x=>esc(x.date+' · '+(deliveryWays[x.method]||'방법 미기록')+(x.reissued?' · 재교부':''))).join(' / '):' · 교부 확인 필요')+'</p>':'')+
      (exit.payrollRecheck?'<p>'+reviewLabel(exit.payrollRecheck)+' '+btn('퇴직 월 급여 비교 열기','exit-payroll-review')+'</p>':'')+
      (exit.pendingPayroll?.length?'<section data-exit-prior-payroll><h4>이전 달 급여 확인</h4><div class="personnel-table"><table><thead><tr><th>급여 월</th><th>지급·교부 상태</th><th></th></tr></thead><tbody>'+
       exit.pendingPayroll.map(item=>{
        const unstarted=item.payment==='not_started';
        const recorded=[item.paidLeaveOnly?'유급휴가':'',item.paidLongLeaveOnly?'장기 유급휴직':'',item.paidAbsenceOnly?'유급 미출근':''].filter(Boolean);
        const payment=unstarted?'급여 미작성 · '+(recorded.length?recorded.join('·')+' 있음':'근무 기록 있음'):item.payment==='unpaid'?'미지급':item.payment==='balance'?(item.remaining<0?'환급 차액 ':'추가 지급 차액 ')+won(Math.abs(item.remaining)):item.payment==='review'?'지급 내역 확인 필요':item.payment==='draft'?'명세서 작성 중':'지급 완료';
        return '<tr><th scope="row">'+esc(item.month)+'</th><td>'+esc([payment,unstarted?'':item.delivered?'교부 완료':'미교부',item.correctionDraft?'정정 초안 있음':'',item.payrollRecheck?reviewLabel(item.payrollRecheck):''].filter(Boolean).join(' · '))+'</td><td>'+
         btn(item.month+(item.payrollRecheck?' 급여 비교 열기':unstarted?' 급여 열기':item.correctionDraft?' 정정 초안 열기':item.version?' 명세서 열기':' 급여 초안 열기'),'exit-payroll:'+item.month)+'</td></tr>';
       }).join('')+'</tbody></table></div></section>':'')+
      '<p data-exit-account>계정 상태 · '+esc(({active:exit.left<=exit.today?'이용 중 · 중지 필요':'이용 중',unlinked:'인사카드에 연결된 계정 없음',suspended:exit.historical?'당시 이용 중지 확인됨':'이용 중지 확인됨',historical:'이전 퇴직 당시 중지 확인 기록 없음',disabled:'이용 중지 확인됨',inactive:'이용 중지 확인됨'})[exit.accountStatus]||exit.accountStatus)+'</p>'+
      '<p data-exit-last-review>'+(prior?.checkedOn?'마지막 확인일 '+esc(prior.checkedOn):'저장된 확인 기록 없음')+'</p>'+
      (exit.historical?'<p>당시 확인 완료 · '+esc(exitChecks.filter(([key])=>prior?.[key]).map(([,label])=>label).join(' · ')||'기록 없음')+'</p>':exitChecks.map(([key,label])=>'<label><input type="checkbox" data-staff-field="'+key+'" '+(v(key,prior?.[key])?'checked':'')+'> '+label+'</label>').join(' '))+
      (exit.historical?'':'<div class="personnel-grid">'+field('실제 확인일','checkedOn',v('checkedOn',prior?.checkedOn||day()),'date','max="'+day()+'"')+field('별도로 합의한 청산 기한','agreedDue',v('agreedDue',prior?.agreedDue),'date')+field('합의 사유','agreementReason',v('agreementReason',prior?.agreementReason),'text','maxlength="500"')+'</div>')+
      (exit.excludedSchedules?.length?'<details data-exit-excluded><summary>퇴사 후 배정 제외 · '+exit.excludedSchedules.length+(exit.moreExcludedSchedules?'+':'')+'건</summary><ul>'+exit.excludedSchedules.map(x=>'<li>'+esc(localDateTime(x.startAt)+' ~ '+localDateTime(x.endAt))+'</li>').join('')+'</ul></details>':'')+
      '<div class="personnel-bar">'+(exit.historical?'':btn('확인 기록 저장','exit'))+btn(exit.finalStatement?'명세서 교부 기록 열기':'퇴직 월 급여 열기','exit-payroll')+(exit.finalStatement&&a.printStatement?btn('최종 명세서 인쇄·PDF','exit-print'):'')+(a.canReadAttendance?.()!==false?btn('근태·연차 열기','attendance'):'')+(exit.historical?'':btn('계정·권한 열기','account'))+btn('퇴직 자료 새로 확인','read-exit')+'</div>';
    }else if(kind==='rehire'){
     const current=a.current()||p,periods=current.employmentPeriods||[],left=current.profile?.left||'';
     body.innerHTML=note+(periods.length?'<ol>'+periods.map(x=>'<li>'+esc((x.joined||'입사일 미등록')+' ~ '+(x.left||'재직 중'))+'</li>').join('')+'</ol>':'<p>재직 기간을 등록하면 여기에서 확인할 수 있습니다.</p>');
     if(left&&left<day()){
      body.insertAdjacentHTML('beforeend','<p>이전 재직과 퇴직 마감이 보존됩니다. 직원의 계정 이용 상태는 병원 설정에서 확인할 수 있습니다.</p><div class="personnel-grid">'+
       field('실제 재입사일','rehireOn',v('rehireOn'),'date','max="'+day()+'"')+field('재입사 등록 사유','rehireReason',v('rehireReason'),'text','maxlength="500"')+'</div>'+btn('재입사 등록','rehire'));
     }
    }else if(kind==='departure'){
     const current=a.current()||p,profile=current.profile||{},mode=departure.mode,retirement=mode==='retirement';
     const docs=(current.documents||[]).filter(x=>!x.archived),entries=(records.departure||[]).slice().reverse();
     if(departure.activeFollowup){paintDepartureFollowup(current,entries,note);return;}
     body.innerHTML=note+'<p>외부에서 실제로 처리한 신고·퇴직급여의 날짜와 증빙을 기록합니다.</p><div class="personnel-grid">'+
      select('업무','kind',departureKinds,mode)+(retirement?'':select('보험','type',Object.fromEntries(Object.entries(departureTypes).slice(0,4)),departureType()))+
      field(retirement?'퇴사일':'자격 변동일','eventOn',v('eventOn',mode==='enroll'?profile.joined:profile.left),'date','max="'+day()+'"')+
      select('처리 상태','status',departureStates,v('status','pending'))+field('세무사 전달·신고일','submittedOn',v('submittedOn'),'date','max="'+day()+'"')+
      field(retirement?'실제 지급일':'접수 완료일','completedOn',v('completedOn'),'date','max="'+day()+'"')+
      (retirement?field('확정 금액(원)','amount',v('amount'),'number','min="0" max="10000000000" step="1"'):'')+
      field('접수번호·증빙 설명·해당 없음 사유','reference',v('reference'),'text','maxlength="300"')+
      '<label>저장된 증빙<select data-staff-field="evidenceId"><option value="">선택</option>'+docs.map(doc=>documentOption(doc,v('evidenceId'))).join('')+'</select></label></div>'+
      '<p data-departure-validation role="status" hidden></p><div class="personnel-bar">'+btn('처리 기록 저장','departure')+btn('문서 탭 열기','documents')+btn('선택 파일 열기','preview-document')+'</div>'+
      (entries.length?'<div data-departure-history><div class="personnel-bar"><label><input type="checkbox" data-departure-history-filter '+(departure.filterHistory?'checked':'')+'> '+(retirement?'선택한 업무만 보기':'선택한 업무·보험만 보기')+'</label><small data-departure-history-count role="status"></small></div><p data-departure-history-empty hidden>선택한 업무의 기록이 없습니다.</p>'+table([['업무','기준일','상태','전달일','완료일','금액','증빙','후속 기록'],
       ...entries.map(x=>[departureKinds[x.kind]+' · '+departureTypes[x.type],x.eventOn,departureStates[x.status],
        x.submittedOn,x.completedOn,x.amount==null?'':x.amount.toLocaleString('ko-KR')+'원',
        [x.reference,(current.documents||[]).find(d=>d.id===x.evidenceId)?.name].filter(Boolean).join(' · '),''])])+'</div>':'');
     const seen=new Set();
     const history=body.querySelector('[data-departure-history]');
     history?.querySelectorAll('tbody tr').forEach((row,index)=>{
      const entry=entries[index],group=departureCase(entry),latest=!seen.has(group);seen.add(group);
      const evidence=docs.find(doc=>doc.id===entry.evidenceId);
      const evidenceCell=row.lastElementChild.previousElementSibling;
      if(evidence&&a.previewDocument)evidenceCell.insertAdjacentHTML('beforeend',' '+btn('증빙 열기','departure-evidence:'+encodeURIComponent(evidence.id)));
      if(latest&&canFollowDeparture(entry)&&!receipt.has(key))row.lastElementChild.innerHTML=btn('후속 기록 작성','departure-followup:'+encodeURIComponent(departureVersion(entry)));
     });
     if(history){
      const filter=history.querySelector('[data-departure-history-filter]');
      const list=[...history.querySelectorAll('tbody tr')];
      const table=history.querySelector('table');
      const count=history.querySelector('[data-departure-history-count]');
      const empty=history.querySelector('[data-departure-history-empty]');
      const updateHistory=()=>{
       let shown=0;
       list.forEach((row,index)=>{
        const entry=entries[index];
        row.hidden=!!departure.filterHistory&&(entry.kind!==mode||entry.type!==departureType());
        if(!row.hidden)shown++;
       });
       count.textContent=departure.filterHistory?shown+'건 / 전체 '+entries.length+'건':'전체 '+entries.length+'건';
       table.hidden=!shown;
       empty.hidden=!!shown;
      };
      filter.onchange=()=>{departure.filterHistory=filter.checked;updateHistory();};
      updateHistory();
     }
    }else{
     body.innerHTML=note+'<p>근로자가 요청한 항목을 선택하고 인쇄하세요. 실제 교부 후 발급 기록을 남길 수 있습니다.</p>'+
      '<fieldset><legend>요청받은 항목</legend>'+Object.entries(certificateLabels).map(([key,label])=>
       '<label><input type="checkbox" data-staff-field="'+key+'" '+(key==='salary'?'':'aria-describedby="certificate-'+key+'" ')+
       (v(key,false)?'checked':'')+'> '+label+(key==='salary'?'':'<small id="certificate-'+key+'" data-certificate-issue="'+key+'" hidden></small>')+
       '</label>').join(' ')+'<p role="status" data-certificate-issue="selection" hidden></p></fieldset>'+
      '<div class="personnel-grid"><div data-certificate-salary '+(v('salary',false)?'':'hidden')+'><label>요청받은 임금 기재 내용'+
       '<input data-staff-field="salaryText" type="text" maxlength="300" aria-describedby="certificate-salary-text" value="'+esc(v('salaryText'))+'">'+
       '<small id="certificate-salary-text" data-certificate-issue="salaryText" hidden></small></label></div>'+
       '<label>실제 발급일<input data-staff-field="issuedOn" type="date" max="'+day()+'" aria-describedby="certificate-issued-on" value="'+
       esc(v('issuedOn',day()))+'"><small id="certificate-issued-on" data-certificate-issue="issuedOn" hidden></small></label></div>'+
      '<div class="personnel-bar">'+btn('증명서 인쇄·PDF','certificate-print')+btn('발급 기록 저장','certificate')+'</div>'+
      (records.certificates||[]).slice().reverse().map(c=>{
       const facts=issuedCertificateFacts(c);
       return '<details class="personnel-panel" data-certificate-history="'+esc(c.id||'')+'" '+(c.id&&state.openCertificate===c.id?'open':'')+'><summary>'+esc([c.issuedOn,...facts.map(([label])=>label)].join(' · '))+'</summary>'+
        table([['항목','발급 당시 내용'],['성명',c.name||'미기록'],...facts])+
         (c.id?btn('사본 인쇄·PDF','certificate-copy:'+esc(c.id)):'')+'</details>';
      }).join('');
    }
    bind();
   }
   function collect(){
    const values={};
    for(const input of body.querySelectorAll('[data-staff-field]'))values[input.dataset.staffField]=input.type==='checkbox'?input.checked:input.value;
    return values;
   }
   function hasDepartureDrafts(){
    return departure.drafts.size>0||[...departure.followups.values()].some(draft=>!draft.resolved&&(draft.status||draft.completedOn));
   }
   function paintDepartureFollowup(current,entries,note){
    const active=departure.activeFollowup,draft=departure.followups.get(active);
    const entry=entries.find(item=>departureCase(item)===active);
    const back=btn('신고 기록 목록으로','departure-followup-back');
    if(!entry){
     body.innerHTML=note+back+'<p role="status">이 신고의 최신 기록을 찾지 못했습니다. 작성 내용은 유지됩니다.</p>';
     bind();return;
    }
    const documents=current.documents||[],doc=documents.find(item=>item.id===entry.evidenceId),evidenceBlocked=!!entry.evidenceId&&(!doc||doc.archived);
    const evidenceName=id=>documents.find(item=>item.id===id)?.name||(id?'문서 확인 필요':'등록된 증빙 없음');
    const changed=[['전달·신고일','submittedOn'],['처리 상태','status',value=>departureStates[value]],
     ['접수번호·증빙 설명','reference'],['증빙','evidenceId',evidenceName],['접수 완료일','completedOn']]
     .filter(([,field])=>(draft.entry[field]||'')!==(entry[field]||''))
     .map(([label,field,format=value=>value])=>[label,format(draft.entry[field])||'미입력',format(entry[field])||'미입력']);
    const identity=[departureKinds[entry.kind],departureTypes[entry.type],entry.eventOn].join(' · ');
    const comparison=changed.length?'<div data-followup-comparison><h4>달라진 신고 내용</h4>'+table([['항목','이전 기록','최신 기록'],...changed])+'</div>':'';
    draft.resolved=['completed','notApplicable'].includes(entry.status);
    state.changed=hasDepartureDrafts();
    if(!canFollowDeparture(entry)){
     const result=(entry.status==='completed'?'이미 완료된 신고입니다.':entry.status==='notApplicable'?'이미 해당 없음으로 처리된 신고입니다.':'후속 기록을 추가할 수 없는 상태입니다.')+
      (entry.completedOn?' 접수 완료일 '+entry.completedOn:'');
     body.innerHTML=note+back+'<h4>4대보험 후속 기록</h4><p>'+esc(identity)+'</p>'+comparison+'<p role="status" data-followup-result>'+esc(result)+'</p>';
     bind();return;
    }
    const source=changed.length?'<p>'+esc(identity)+'</p>'+comparison:
     table([['항목','기존 신고 정보'],['업무',departureKinds[entry.kind]+' · '+departureTypes[entry.type]],
      ['기준일',entry.eventOn],['전달·신고일',entry.submittedOn],['현재 상태',departureStates[entry.status]],
      ['접수번호·증빙 설명',entry.reference||'미입력'],['증빙',evidenceName(entry.evidenceId)]]);
    body.innerHTML=note+back+'<h4>4대보험 후속 기록</h4>'+source+
     (doc?doc.archived?btn('보관 증빙 보기','departure-followup-archive'):btn('증빙 파일 열기','departure-followup-preview'):'')+
     '<div class="personnel-grid"><label>새 처리 상태<select data-followup-status><option value="">선택</option>'+
     Object.entries(departureStates).filter(([status])=>status!==entry.status).map(([status,label])=>
      '<option value="'+status+'">'+label+'</option>').join('')+
     '</select></label><label>접수 완료일<input type="date" data-followup-completed min="'+esc(entry.submittedOn)+'" max="'+day()+'"></label></div>'+
     '<p data-followup-status-message role="status"></p>'+btn('후속 기록 저장','departure-followup-save');
    bind();
    const status=body.querySelector('[data-followup-status]'),date=body.querySelector('[data-followup-completed]');
    const save=body.querySelector('[data-staff-action=departure-followup-save]'),message=body.querySelector('[data-followup-status-message]');
    status.value=draft.status;date.value=draft.completedOn;
    function sync(){
     draft.status=status.value;draft.completedOn=date.value;state.changed=hasDepartureDrafts();
     const completed=draft.status==='completed';
     date.disabled=!completed;date.required=completed;
     const warning=evidenceBlocked?(doc?'증빙이 보관 중입니다. 복원한 뒤 후속 기록을 저장할 수 있습니다.':'연결된 증빙을 확인한 뒤 저장해주세요.'):
      completed&&!entry.reference&&!doc?'기존 신고에 접수번호나 증빙이 필요합니다.':
      draft.status==='notApplicable'&&!entry.reference?'해당 없음으로 기록하려면 신고 화면에서 사유를 입력해주세요.':
      completed&&date.value&&!date.validity.valid?'접수 완료일은 최신 전달·신고일과 같거나 이후여야 합니다.':'';
     message.textContent=warning;
     save.disabled=!draft.status||!!warning||completed&&(!date.value||!date.checkValidity())||receipt.has(key);
    }
    status.onchange=date.oninput=sync;sync();
    save.onclick=async()=>{
     if(save.disabled||a.busy()||!panel.isConnected)return;
     const ack=await a.save({action:'staff.departure',entry:{kind:entry.kind,type:entry.type,eventOn:entry.eventOn,
      submittedOn:entry.submittedOn,reference:entry.reference,evidenceId:entry.evidenceId,status:draft.status,
      completedOn:draft.status==='completed'?draft.completedOn:''}},()=>{
      departure.followups.delete(active);departure.activeFollowup='';state.changed=hasDepartureDrafts();
      state.note='후속 기록을 저장했습니다.';receipt.delete(key);
     },()=>{
      state.note='최신 신고를 확인했습니다.';
      return true;
     });
     if(!panel.isConnected||!ack)return;
     if(ack.pending){state.note='저장은 완료됐습니다. 최신 내역만 다시 불러오세요.';receipt.set(key,true);}
     paint();
    };
   }
   function retainDeparture(values){
    const {kind,type,...draft}=values;
    departure.drafts.set(departureKey(),draft);
    state.changed=true;
   }
   function syncCertificate(values){
    const employee=a.current()||p,profile=employee.profile||{};
    const fields=Object.keys(certificateLabels).filter(field=>values[field]);
    const facts={service:profile.joined&&(profile.left||employee.status!=='retired')?profile.joined+' ~ '+(profile.left||'재직 중'):'',
     job:employee.job,position:employee.position,salary:values.salaryText?.trim()};
    const missing=fields.filter(field=>!facts[field]);
    const date=body.querySelector('[data-staff-field=issuedOn]'),salary=body.querySelector('[data-staff-field=salaryText]');
    const validDate=!!values.issuedOn&&date.validity.valid;
    salary.closest('[data-certificate-salary]').hidden=!values.salary;
    salary.disabled=!values.salary;
    const messages={selection:fields.length?'':'요청받은 항목을 하나 이상 선택해주세요.',
     service:missing.includes('service')?'재직·계약에서 재직 기간을 확인해주세요.':'',
     job:missing.includes('job')?'기본·인사정보에서 업무를 입력해주세요.':'',
     position:missing.includes('position')?'기본·인사정보에서 직책을 입력해주세요.':'',
     salaryText:missing.includes('salary')?'요청받은 임금 기재 내용을 입력해주세요.':'',
     issuedOn:validDate?'':'실제 발급일을 확인해주세요.'};
    for(const [field,message] of Object.entries(messages)){
     const feedback=body.querySelector('[data-certificate-issue="'+field+'"]');
     if(feedback.textContent!==message)feedback.textContent=message;
     feedback.hidden=!message;
     body.querySelector('[data-staff-field="'+field+'"]')?.setAttribute('aria-invalid',String(!!message));
    }
    const valid=!!fields.length&&!missing.length&&validDate;
    body.querySelector('[data-staff-action=certificate-print]').disabled=!valid;
    body.querySelector('[data-staff-action=certificate]').disabled=!valid||receipt.has(key);
    return {valid,fields,facts,employee};
   }
   function bind(){
    if(kind==='certificate'){
     syncCertificate(collect());
     const rows=[...body.querySelectorAll('[data-certificate-history]')];
     for(const row of rows)row.ontoggle=()=>{
      if(row.isConnected&&!row.open&&state.openCertificate===row.dataset.certificateHistory)state.openCertificate='';
     };
     if(state.focusCertificate&&panel.open){
      const target=rows.find(row=>row.dataset.certificateHistory===state.focusCertificate)?.querySelector('[data-staff-action^="certificate-copy:"]');
      if(target){target.focus();state.focusCertificate='';}
     }
    }
    if(kind==='contracts'){
     const rows=[...body.querySelectorAll('[data-contract-record]')],delivery=state.deliveryResult;
     for(const row of rows){
      const details=row.querySelector('details'),id=row.dataset.contractRecord;
      details.querySelector('summary').onclick=event=>{
       if(details.open)return;
       event.preventDefault();
       void openDelivery(contractById(id));
      };
      details.ontoggle=()=>{
       if(!details.isConnected)return;
       if(details.open)state.openDeliveries.add(id);
       else state.openDeliveries.delete(id);
      };
      const contract=contractById(id);
      const sync=()=>syncContractDelivery(row,contract);
      details.addEventListener('input',sync);
      details.addEventListener('change',sync);
      sync();
     }
     if(delivery&&receipt.has(key))body.querySelectorAll('[data-staff-action="contract"],[data-staff-action^="deliver:"]').forEach(control=>control.disabled=true);
     if(delivery?.focus){
      const row=rows.find(el=>el.dataset.contractRecord===delivery.id);
      if(row&&panel.open){row.focus();delivery.focus=false;}
     }
    }
    const preview=body.querySelector('[data-staff-action=preview-document]');
    if(preview){
     const selection=body.querySelector(departure?'[data-staff-field=evidenceId]':'[data-staff-field=documentId]');
     const sync=()=>{preview.disabled=!selection.value||!a.previewDocument;};
     selection.addEventListener('change',sync);sync();
    }
    body.querySelector('[data-exit-period]')?.addEventListener('change',e=>{state.exitLeft=e.target.value;void readExit();});
    for(const input of body.querySelectorAll('[data-staff-field]')){
     const field=input.dataset.staffField;
     if(departure&&(field==='kind'||field==='type')){
      input.onchange=()=>{
       if(field==='kind')departure.mode=input.value;
       else departure.insurers.set(departure.mode,input.value);
       if(!receipt.has(key))state.note='';
       paint();
       body.querySelector('[data-staff-field="'+field+'"]')?.focus();
      };
     }else input.oninput=()=>{
      if(departure){const values=collect();retainDeparture(values);syncDepartureSave(values);}
      else if(kind==='exit'&&exit?.left){state.exitDrafts.set(exit.left,collect());state.changed=true;syncExitSave();}
      else {
       if(kind==='contracts'){state.input[field]=input.value;state.importedContractDates.delete(field);}
       else state.input=collect();
       state.changed=true;
      }
      if(kind==='contracts'&&contractFields.includes(field))syncContractSave(collect());
      if(kind==='certificate')syncCertificate(state.input);
     };
    }
    if(kind==='contracts'){
     syncContractSave(collect());
     body.querySelector('[data-contract-existing]').onclick=()=>{if(!a.busy()&&panel.isConnected)showMatchingContract();};
     const file=body.querySelector('[data-contract-file]');
     if(file)file.onchange=()=>{if(file.files.length)void uploadContract(file.files[0]);};
     if(state.focusExistingContract&&showMatchingContract())state.focusExistingContract=false;
    }
    if(departure&&!departure.activeFollowup)syncDepartureSave(collect());
    syncExitSave();
    for(const control of body.querySelectorAll('[data-staff-action]'))control.onclick=()=>void handle(control.dataset.staffAction);
   }
   async function readExit(){
    const left=state.exitLeft||'';
    if(loadingExit&&requestedExitLeft===left)return;
    const seq=++loadTicket,current=()=>panel.isConnected&&seq===loadTicket;
    const repaint=()=>{
     const focused=body.querySelector('[data-exit-period]')===document.activeElement;
     paint();
     if(focused)body.querySelector('[data-exit-period]')?.focus({preventScroll:true});
    };
    requestedExitLeft=left;loadingExit=true;exit=null;
    state.note='퇴직 자료를 불러오고 있습니다…';repaint();
    try{
     const result=await a.request('/personnel?id='+encodeURIComponent(p.id)+'&staffExit=1'+(left?'&staffExitLeft='+encodeURIComponent(left):''));
     if(!current())return;
     if(left&&result.left!==left)throw Error('선택한 퇴직 차수의 자료를 확인하지 못했습니다.');
     exit=result;state.exitPeriods=result.periods||[];state.exitDefaultLeft=result.left;state.note='';
    }catch(error){
     if(!current())return;
     state.note=error.message||'퇴직 자료를 불러오지 못했습니다.';
    }
    loadingExit=false;repaint();
    if(exit&&returnAction){
     const target=[...body.querySelectorAll('[data-staff-action]')].find(b=>b.dataset.staffAction===returnAction);
     (target||panel.querySelector('summary'))?.focus();
     returnAction='';
    }
   }
   async function uploadContract(file){
    if(!file||!panel.isConnected||a.busy()||receipt.has(key)||a.contractDocumentPending?.(p.id))return;
    state.contractFile=file;
    await a.uploadContractDocument(p.id,file,()=>{state.contractFile=null;});
    if(panel.isConnected&&state.contractFile===file)paint();
   }
   async function handle(action){
    if(!panel.isConnected||a.busy())return;
    if(kind==='contracts'&&action==='contract-upload'){
     const input=body.querySelector('[data-contract-file]');
     input.value='';input.click();return;
    }
    if(kind==='contracts'&&action==='contract-retry-upload')return uploadContract(state.contractFile);
    if(kind==='contracts'&&action==='contract-retry-documents')return a.retryContractDocument?.(p.id);
    if(kind==='exit'&&(!exit||loadingExit)&&action!=='read-exit'&&action!=='refresh')return;
    if(departure&&action.startsWith('departure-followup:')){
     const entries=(a.current()?.staffRecords?.departure||[]).slice().reverse();
     const version=action.slice('departure-followup:'.length);
     const entry=entries.find(item=>encodeURIComponent(departureVersion(item))===version);
     if(!entry||!canFollowDeparture(entry)||entries.find(item=>departureCase(item)===departureCase(entry))!==entry||receipt.has(key))return;
     const active=departureCase(entry);
     if(!departure.followups.has(active))departure.followups.set(active,{entry,status:'',completedOn:''});
     departure.activeFollowup=active;state.note='';paint();
     body.querySelector('[data-followup-status]')?.focus();
     return;
    }
    if(departure&&action==='departure-followup-back'){
     if(departure.followups.get(departure.activeFollowup)?.resolved)departure.followups.delete(departure.activeFollowup);
     departure.activeFollowup='';paint();return;
    }
    if(departure&&action.startsWith('departure-evidence:')){
     const current=a.current(),id=action.slice('departure-evidence:'.length);
     const doc=current?.documents?.find(item=>!item.archived&&encodeURIComponent(item.id)===id);
     if(current?.id===p.id&&doc&&current.staffRecords?.departure?.some(entry=>entry.evidenceId===doc.id))
      await a.previewDocument?.(p.id,doc.id);
     return;
    }
    if(departure&&action==='departure-followup-archive'){
     const current=a.current(),followup=departure.activeFollowup;
     const entry=current?.staffRecords?.departure?.findLast(item=>departureCase(item)===followup);
     const doc=current?.documents?.find(item=>item.id===entry?.evidenceId&&item.archived);
     if(current?.id===p.id&&entry&&canFollowDeparture(entry)&&doc&&departure.followups.has(followup))a.openDocuments?.('departure',null,{id:doc.id,followup});
     return;
    }
    if(departure&&action==='departure-followup-preview'){
     const entry=a.current()?.staffRecords?.departure?.findLast(item=>departureCase(item)===departure.activeFollowup);
     if(entry&&canFollowDeparture(entry)&&entry.evidenceId)await a.previewDocument?.(p.id,entry.evidenceId);
     return;
    }
    const contractPreview=action.startsWith('contract-preview:');
    if(kind==='contracts'&&(contractPreview||action.startsWith('contract-download:'))){
     const id=action.slice((contractPreview?'contract-preview:':'contract-download:').length);
     const current=a.current(),contract=current?.staffRecords?.contracts?.find(row=>row.id===id);
     if(current?.id===p.id&&contract&&current.documents?.some(doc=>doc.id===contract.documentId)){
      const open=contractPreview?a.previewDocument:a.downloadDocument;
      await open?.(p.id,contract.documentId);
     }
     return;
    }
    if(kind==='certificate'&&action.startsWith('certificate-copy:')){
     const current=a.current(),id=action.slice('certificate-copy:'.length);
     const issued=current?.id===p.id&&current.staffRecords?.certificates?.find(item=>item.id===id);
     if(issued)print('사용증명서 사본',a.clinicName(),
      table([['항목','발급 당시 내용'],['성명',issued.name||'미기록'],...issuedCertificateFacts(issued)]),false,'발급일 '+issued.issuedOn);
     return;
    }
    const values=collect();
    if(action==='preview-document'){
     const id=departure?values.evidenceId:values.documentId;
     if(id)await a.previewDocument?.(p.id,id);
     return;
    }
    if(action==='documents'&&a.openDocuments){
     a.openDocuments(kind,departure?{mode:departure.mode,insurer:departureType()}:null);
     return;
    }
    if(['documents','employment','attendance','account'].includes(action)){a.navigate(action,kind==='exit'&&action==='attendance'?exit.payrollMonth:undefined);return;}
    if(action==='exit-payroll-review'){a.navigate('payroll',exit.payrollMonth,'compare',{left:exit.left,action});return;}
    if(action==='exit-payroll'){a.navigate('payroll',exit.payrollMonth,undefined,{left:exit.left,action});return;}
    if(action.startsWith('exit-payroll:')){
     const item=exit?.pendingPayroll?.find(x=>x.month===action.slice('exit-payroll:'.length));
     if(item)a.navigate('payroll',item.month,item.payrollRecheck?'compare':undefined,{left:exit.left,action});
     return;
    }
    if(action==='exit-print'){if(exit?.finalStatement)a.printStatement?.(exit.finalStatement);return;}
    if(action==='read-exit'){await readExit();return;}
    if(action==='refresh'){
     if(await a.refresh(kind==='rehire')){
      receipt.delete(key);
      if(state.deliveryResult)state.deliveryResult.focus=true;
      else state.note='저장된 내역을 확인했습니다.';
      if(kind==='exit'){await readExit();return;}
     }
     paint();return;
    }
    if(kind==='contracts'&&action==='contract-saved-delivery'){
     return openDelivery(savedContract());
    }
    if(kind==='contracts'&&action.startsWith('contract-delivery-retry:')){
     return openDelivery(contractById(action.slice('contract-delivery-retry:'.length)));
    }
    if(kind==='contracts'&&action.startsWith('contract-conflict-retry:')){
     const id=action.slice('contract-conflict-retry:'.length),conflict=state.deliveryConflicts.get(id);
     if(!conflict?.failed)return;
     const loaded=await a.readContractDeliveries(p.id,id);
     if(panel.isConnected)showDeliveryConflict(id,conflict.date,conflict.method,loaded);
     return;
    }
    let payload;
    if(kind==='contracts'&&action.startsWith('contract-renew:')){
     const id=action.slice('contract-renew:'.length),current=a.current()||p;
     const original=current.id===p.id&&current.staffRecords?.contracts?.find(contract=>encodeURIComponent(contract.id)===id);
     if(!original||receipt.has(key))return;
     const keptDraft=contractFields.some(field=>Object.hasOwn(state.input,field));
     state.contractRenewal={id:original.id,keptDraft,useExistingDefaults:state.contractRenewal?.useExistingDefaults??keptDraft};
     state.note='';paint();
     const next=contractFields.find(field=>!body.querySelector('[data-staff-field="'+field+'"]').value)||'start';
     body.querySelector('[data-staff-field="'+next+'"]')?.focus();
     return;
    }
    if(action==='contract'){
     if(!syncContractSave(values))return;
     payload={action:'contract.record',contract:{signedOn:values.signedOn,start:values.start,end:values.end,documentId:values.documentId}};
    }
    else if(action.startsWith('deliver:')){
     const id=action.slice(8);
     const contract=(a.current()||p).staffRecords?.contracts?.find(item=>item.id===id);
     const row=contractRow(id);
     if(!contract||!row||!syncContractDelivery(row,contract))return;
     payload={action:'contract.deliver',contractId:id,date:values['delivery-'+id],method:values['method-'+id]};
    }else if(action==='exit'&&canSaveExit(values))payload={action:'exit.review',left:exit.left,review:values};
    else if(action==='rehire'){
     const previousLeft=(a.current()||p).profile?.left;
     if(!a.canRehire?.()){state.note='재직 기준이나 상태의 작성 내용이 있습니다. 먼저 저장하거나 원래 값으로 돌려주세요.';paint();return;}
     if(!values.rehireOn||values.rehireOn<=previousLeft||values.rehireOn>day()||!values.rehireReason?.trim()){state.note='이전 퇴사일 이후의 실제 재입사일과 사유를 입력해주세요.';paint();return;}
     payload={action:'employment.rehire',joined:values.rehireOn,previousLeft,profileRevision:a.profileRevision(),reason:values.rehireReason.trim()};
    }
    else if(action==='departure'){
     if(!syncDepartureSave(values))return;
     payload={action:'staff.departure',entry:{...values,type:values.kind==='retirement'?'severance':values.type,amount:values.amount?Number(values.amount):null}};
    }
    else if(action.startsWith('certificate')){
     const {valid,fields,facts,employee}=syncCertificate(values),issuedOn=values.issuedOn;
     if(!valid)return;
     if(action==='certificate-print'){
      print('사용증명서',a.clinicName(),table([['항목','내용'],['성명',employee.name],...fields.map(k=>[certificateLabels[k],facts[k]])]),false,'발급일 '+issuedOn);
      return;
     }
     payload={action:'staff.certificate',certificate:{fields,salary:values.salary?values.salaryText:'',issuedOn}};
    }
    if(!payload)return;
    const savedDeparture=departure?departureKey():null,savedExit=kind==='exit'?exit.left:null;
    const deliveryId=payload.contractId;
    if(['contracts','certificate'].includes(kind)&&receipt.has(key))return;
    const certificate=payload.certificate?{date:payload.certificate.issuedOn,fields:payload.certificate.fields,
     salary:String(payload.certificate.salary||'').trim(),before:new Set(((a.current()||p).staffRecords?.certificates||[]).map(row=>row.id))}:null;
    if(departure)retainDeparture(values);else if(savedExit)state.exitDrafts.set(savedExit,values);else if(kind!=='contracts')state.input=values;
    const recordingContract=payload.action==='contract.record';
    let duplicateContract=false;
    const acknowledgeDuplicate=()=>{
     duplicateContract=true;
     state.focusExistingContract=true;
     state.note='이미 등록된 계약입니다.';
    };
    const ack=await a.save(payload,result=>{
     if(recordingContract&&result.unchanged){acknowledgeDuplicate();return;}
     if(departure){departure.drafts.delete(savedDeparture);state.changed=hasDepartureDrafts();}
     else if(savedExit){state.exitDrafts.delete(savedExit);state.changed=state.exitDrafts.size>0;}
     else if(kind==='contracts'){
      const savedFields=deliveryId?['delivery-'+deliveryId,'method-'+deliveryId]:contractFields;
      for(const field of savedFields)delete state.input[field];
      if(recordingContract){
       state.importedContractDates.clear();
       state.contractResult={contract:payload.contract,renewal:!!state.contractRenewal};
       state.contractRenewal=null;
      }else if(deliveryId&&deliveryId===savedContract()?.id){
       state.contractResult=null;
      }
      state.changed=Object.keys(state.input).length>0;
      state.deliveryResult=deliveryId?{id:deliveryId,date:payload.date,method:payload.method,focus:true}:null;
      if(deliveryId){state.openDeliveries.add(deliveryId);state.deliveryConflicts.delete(deliveryId);}
     }else if(certificate&&!values.salary&&values.salaryText){
      state.changed=true;state.input={salaryText:values.salaryText};
     }else{state.changed=false;state.input={};}
     if(certificate){
      state.openCertificate=state.focusCertificate='';
      state.certificateResult={...certificate,unchanged:!!result.unchanged};
     }
     state.note=deliveryId?'':'저장했습니다.';receipt.delete(key);
    },recordingContract?()=>{
     if(!matchingContract(values))return false;
     acknowledgeDuplicate();return true;
    }:null,deliveryId?state.deliveryConflicts.get(deliveryId)?.revision:undefined);
    if(!panel.isConnected)return;
    if(!ack)return;
    if(deliveryId&&Object.hasOwn(ack,'deliveryConflict')){
     showDeliveryConflict(deliveryId,payload.date,payload.method,ack.deliveryConflict);
     return;
    }
    if(ack.pending){
     if(!deliveryId)state.note=duplicateContract?'이미 등록된 계약입니다. 최신 이력만 다시 불러오세요.':'저장은 완료됐습니다. 최신 내역만 다시 불러오세요.';
     receipt.set(key,true);paint();return;
    }
    if(kind==='exit')await readExit();else paint();
   }
   panel.ontoggle=()=>{state.open=panel.open;if(panel.open&&kind==='exit')void readExit();};
   paint();
   if(panel.open&&kind==='exit')void readExit();
   if(kind==='contracts'&&resume){
    const selector=resume.contractDates?'[data-staff-field=signedOn]':'[data-staff-field=documentId]';
    body.querySelector(selector)?.focus();
   }
   if(departure&&resume)body.querySelector(resume.archivedEvidence?'[data-followup-status]':'[data-staff-field=evidenceId]')?.focus();
  }
  function dirty(person){return [...forms].some(([key,state])=>(!person||key.startsWith(person.id+'|'))&&state.changed);}
  function reset(){ledgerPrintJob?.cancel?.();ledgerPrintJob=syncLedgerPrint=null;forms.clear();receipt.clear();registerOpen=false;ledgerOpen=false;ledgerMonth=day().slice(0,7);payrollLedgerMonth=ledgerFocus=null;}
  function resumeLedger(month,fromPayroll,employeeId,view,fromDetail=false){
   ledgerOpen=true;
   ledgerFocus=employeeId?{month,fromPayroll,employeeId,view,fromDetail}:null;
   if(fromPayroll)payrollLedgerMonth=month;
   else ledgerMonth=month;
  }
  return {exports,person,dirty,reset,resumeLedger};
 }
 function shiftMonth(date,months){
  const [y,m,d]=date.split('-').map(Number),x=new Date(Date.UTC(y,m-1+months,1));
  x.setUTCDate(Math.min(d,new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate()));
  return x.toISOString().slice(0,10);
 }
 function previousDay(date){return new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);}
 function leaveEstimate(joined,asOf,qualified){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(joined||'')||asOf<joined)return null;
  let months=(Number(asOf.slice(0,4))-Number(joined.slice(0,4)))*12+Number(asOf.slice(5,7))-Number(joined.slice(5,7));
  if(shiftMonth(joined,months)>asOf)months--;
  if(months<12){
   const cap=Math.min(11,months),days=Math.min(cap,qualified||0),next=shiftMonth(joined,Math.min(12,months+1));
   return {days,cap,from:joined,to:previousDay(shiftMonth(joined,12)),next,first:true};
  }
  const years=Math.floor(months/12),eligible=Math.min(25,15+Math.max(0,Math.floor((years-1)/2)));
  return {days:qualified?eligible:0,cap:eligible,from:shiftMonth(joined,years*12),priorFrom:shiftMonth(joined,(years-1)*12),priorTo:previousDay(shiftMonth(joined,years*12)),to:previousDay(shiftMonth(joined,(years+1)*12)),next:shiftMonth(joined,(years+1)*12),first:false};
 }
 g.ClinicStaffEssentials={create,leaveEstimate};
})(globalThis);
