(function(g){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const day=x=>new Date(new Date(x||Date.now()).getTime()+32400000).toISOString().slice(0,10),local=x=>x?new Date(Date.parse(x)+32400000).toISOString().slice(0,16):'',utc=x=>x?new Date(x+':00+09:00').toISOString():'';
 const minutes=n=>n===null||n===undefined?'미확정':Math.floor(n/60)+'시간 '+n%60+'분';
 const time=x=>local(x).slice(11)||'미기록',labels={empty:'기록 없음',open:'퇴근 미기록',unplanned:'근무표 미등록',review:'확인 대기',confirmed:'확인 완료'};
 // Official 2026/2027 almanacs, including 2026 public-holiday amendments; verified 2026-12-08. Calendar display and explicitly selected hospital date exceptions only; never infer payroll rules.
 // https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=431
 // https://astro.kasi.re.kr/life/post/calendardata
 const publicHolidays={"2026":{"01-01":"신정","02-16":"설날 연휴","02-17":"설날","02-18":"설날 연휴","03-01":"삼일절","03-02":"대체공휴일(삼일절)","05-01":"노동절","05-05":"어린이날","05-24":"부처님오신날","05-25":"대체공휴일(부처님오신날)","06-03":"전국동시지방선거","06-06":"현충일","07-17":"제헌절","08-15":"광복절","08-17":"대체공휴일(광복절)","09-24":"추석 연휴","09-25":"추석","09-26":"추석 연휴","10-03":"개천절","10-05":"대체공휴일(개천절)","10-09":"한글날","12-25":"성탄절"},"2027":{"01-01":"신정","02-06":"설날 연휴","02-07":"설날","02-08":"설날 연휴","02-09":"대체공휴일(설날)","03-01":"삼일절","05-01":"노동절","05-03":"대체공휴일(노동절)","05-05":"어린이날","05-13":"부처님오신날","06-06":"현충일","07-17":"제헌절","07-19":"대체공휴일(제헌절)","08-15":"광복절","08-16":"대체공휴일(광복절)","09-14":"추석 연휴","09-15":"추석","09-16":"추석 연휴","10-03":"개천절","10-04":"대체공휴일(개천절)","10-09":"한글날","10-11":"대체공휴일(한글날)","12-25":"성탄절","12-27":"대체공휴일(성탄절)"}};
 const holidayName=date=>publicHolidays[date.slice(0,4)]?.[date.slice(5)]||'';
 const holidayBadge=date=>holidayName(date)?'<small class="att-public-holiday">'+esc(holidayName(date))+'</small>':'';
 function mount(root,a){
  root.classList.add('att');let scope='',epoch=0,seq=0,data=null,month=day().slice(0,7),selected=day(),user='',rosterFilter='',inboxOpen=false,priorInboxOpen=false,loading=false,dialog=null,busy=false,disposed=false,error='',retry=null,selfToday=null,selfDate='',selfClock=null,clockChoice='';
  let priorReturn=null,pendingIssue=null,ownReturn=null,reassignReturn=null,weeklyReturn=null,historyReturn=null,processedIssue=null,clockRecovery=false,clockStatus='';
  let dataUser='',clockSeq=0,clockLoading=false,clockError='',checkoutConfirmed=false,ownAfterDenial='';
  let allInbox=null,allInboxOrigin=null;
  const calendarDates=new Map(),leavePanelStates=new Map(),pendingLeaveViews=new Set(),settlementFiltersByScope=new Map(),settlementDrafts=new Map(),allowanceDrafts=new Map();let leavePanelView=null,processedLeave=null;
  const calendarResults=new Map();
  let monthPreview=null,deniedMonth=0,calendarManager;
  const historyFilters=new Map();
  let rosterReceipt=null;
  let breakFieldSerial=0;
  const leavePanelKey=()=>month+'|'+user;
  function rememberLeavePanel(force=false){
   if(!leavePanelView?.el.isConnected)return;
   const {el,key,lastOpen}=leavePanelView;
   if(force||el.open!==lastOpen)leavePanelStates.set(key,el.open);
   leavePanelView.lastOpen=el.open;
  }
  let personnelLink=null;const returnLabel=()=>personnelLink?.tab==='payroll'?'월별 급여로 돌아가기':'인사카드로 돌아가기',returnPersonnel=()=>{if(personnelLink&&valid(personnelLink.epoch))a.navigate('practice',{practiceTab:'personnel'});};
  const valid=k=>!disposed&&a.ready()&&scope===a.identity()&&k===epoch;
  const name=(id,source=data)=>source?.members.find(m=>m.id===id)?.name||source?.roster?.members.find(m=>m.id===id)?.name||'직원';
  const orderedIds=(ids,source=data)=>[...new Set(ids)].sort((a,b)=>name(a,source).localeCompare(name(b,source),'ko')||a.localeCompare(b));
  const record=(id,date)=>data?.items.find(x=>x.user_id===id&&x.work_date===date),plan=(id,date,source=data)=>source?.plans.find(x=>x.user_id===id&&x.work_date===date);
  // Presentation only: keep stored timestamps, calculated hours and approval states unchanged.
  function attendanceStatus(r,p,date,source=data){
   const now=Date.parse(source?.serverNow),today=day(source?.serverNow);
   if(r&&!r.out_at){const end=p?.kind==='work'?Date.parse(p.end_at):NaN,running=Number.isFinite(end)?now<=end&&Date.parse(r.in_at)<=now:date===today&&Date.parse(r.in_at)<=now;return {kind:running?'running':'open',label:running?'근무 중':'퇴근 기록 확인 필요'};}
   if(r)return {kind:r.calculation.state,label:labels[r.calculation.state]};
   if(p?.kind==='leave')return {kind:'leave',label:leaveLabel(p.user_id,date,source)};
   if(p?.kind==='holiday')return {kind:'holiday',label:'휴무'};
   if(p?.kind==='work')return Date.parse(p.end_at)<now?{kind:'open',label:'출근 기록 확인 필요'}:{kind:'work',label:'근무 예정'};
   return {kind:'empty',label:'기록 없음'};
  }
  function visibleStats(t){const opened=data.items.filter(r=>r.user_id===t.userId&&!r.out_at),running=opened.filter(r=>attendanceStatus(r,plan(r.user_id,r.work_date),r.work_date).kind==='running').length;return {...t,running,pending:Math.max(0,t.pending-opened.length),needsCheck:t.missing+opened.length-running};}
  function dispose(){allInbox=allInboxOrigin=null;rosterReceipt=null;priorReturn=pendingIssue=ownReturn=reassignReturn=weeklyReturn=historyReturn=processedIssue=null;personnelLink=null;disposed=true;epoch++;seq++;clearPendingReads();clearCalendarResults();calendarDates.clear();settlementFiltersByScope.clear();settlementDrafts.clear();allowanceDrafts.clear();historyFilters.clear();leavePanelStates.clear();pendingLeaveViews.clear();leavePanelView=processedLeave=null;dialog?.remove();dialog=null;data=null;retry=null;checkoutConfirmed=false;root.replaceChildren();}
  function close(force=false){if(busy&&!force)return false;if(dialog){dialog.remove();dialog=null;}return true;}
  function restoreDialogFocus(d){
   if(![document.body,document.documentElement].includes(document.activeElement))return;
   let trigger=d.trigger?.isConnected?d.trigger:d.triggerSelector?root.querySelector(d.triggerSelector):null;
   // An inbox action refreshes the month before opening the dialog, replacing its original button.
   if(!trigger&&d.inboxContext){
    const {issue,absence}=d.inboxContext;
    const index=(data?.issues||[]).filter(row=>!user||row.userId===user).findIndex(row=>
     row.id===issue.id&&row.type===issue.type&&row.date===issue.date&&row.userId===issue.userId);
    if(index>=0)trigger=root.querySelector('['+(absence?'data-issue-absence':'data-issue-confirm')+'="'+index+'"]');
   }
   if(trigger&&!trigger.disabled&&trigger.getClientRects().length){trigger.focus({preventScroll:true});return;}
   if(d.inboxContext)focusInbox();
   else (root.querySelector('[data-prior-return]:not(:disabled)')||root.querySelector('[data-day-heading]'))?.focus({preventScroll:true});
  }
  function leave(resume){if(busy)return false;if(dialog?.dataset.dirty==='true')return g.ClinicDialog.gate(dialog,'작성한 근태 정보가 아직 저장되지 않았습니다.',()=>{priorReturn=pendingIssue=ownReturn=reassignReturn=weeklyReturn=historyReturn=null;personnelLink=null;allInbox=allInboxOrigin=null;close(true);resume?.();},{valid:()=>valid(epoch)});priorReturn=pendingIssue=ownReturn=reassignReturn=weeklyReturn=historyReturn=null;personnelLink=null;allInbox=allInboxOrigin=null;close();return true;}
  const pendingReads=new Map(),pendingMonthReads=new Map();
  function clearPendingReads(){pendingReads.clear();pendingMonthReads.clear();}
  async function parseMonthResponse(response,onCalendar){
   if(!response.headers.get('Content-Type')?.startsWith('application/x-ndjson'))return response.json();
   const reader=response.body.getReader(),decoder=new TextDecoder();
   const interrupted=()=>Error('근태 상세 조회가 중단되었습니다. 다시 조회해주세요.');
   let buffer='',detail;
   try{
    for(;;){
     const {value,done}=await reader.read();
     buffer+=decoder.decode(value,{stream:!done});
     let newline;
     while((newline=buffer.indexOf('\n'))!==-1){
      const {type,data:result}=JSON.parse(buffer.slice(0,newline));
      buffer=buffer.slice(newline+1);
      if(type==='error')throw Object.assign(Error(result.message),{status:result.status});
      if(detail)throw interrupted();
      if(type==='calendar')onCalendar(result);
      else if(type==='detail')detail=result;
      else throw interrupted();
     }
     if(done){
      if(buffer||!detail)throw interrupted();
      return detail;
     }
    }
   }finally{
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
   }
  }
  function readAttendanceMonth(path,onCalendar){
   const key=epoch+'|'+path,inflight=pendingMonthReads.get(key);
   if(inflight){
    inflight.onCalendar=onCalendar;
    if(inflight.calendar)onCalendar(inflight.calendar);
    return inflight.promise;
   }
   const entry={onCalendar};
   const publish=calendar=>{
    if(pendingMonthReads.get(key)!==entry)return;
    entry.calendar=calendar;
    entry.onCalendar(calendar);
   };
   entry.promise=Promise.resolve().then(()=>a.request(path,{
    headers:{Accept:'application/x-ndjson'},
    readResponse:response=>parseMonthResponse(response,publish)
   }));
   pendingMonthReads.set(key,entry);
   const cleanup=()=>{if(pendingMonthReads.get(key)===entry)pendingMonthReads.delete(key);};
   entry.promise.then(cleanup,cleanup);
   return entry.promise;
  }
  function readAttendance(path){const key=epoch+'|'+path;if(pendingReads.has(key))return pendingReads.get(key);const request=Promise.resolve().then(()=>a.request(path));pendingReads.set(key,request);const cleanup=()=>{if(pendingReads.get(key)===request)pendingReads.delete(key);};request.then(cleanup,cleanup);return request;}
  async function load(part='both',focusDate='',{waitForClock=false}={}){
   if(!valid(epoch))return;
   const queryMonth=month,queryUser=user;
   const monthPath=attendancePath(queryMonth,queryUser);
   const knownUser=selfClock?.userId||data?.userId,clockMonth=day().slice(0,7);
   const monthRead=part==='clock'?null:loadMonth(monthPath,queryUser,focusDate);
   const clockRead=part==='month'?null:loadClock(attendanceClockPath(clockMonth,knownUser));
   if(part==='clock')renderClock();else render();
   if(waitForClock)await clockRead;
   else await Promise.all([monthRead,clockRead]);
  }
  const attendancePath=(ym,uid)=>'/attendance?month='+ym+(uid?'&userId='+encodeURIComponent(uid):'');
  const attendanceClockPath=(ym,uid)=>attendancePath(ym,uid)+'&settings=clock';
  function calendarSnapshot(result){
   return {
    month:result.month,manager:result.manager,serverNow:result.serverNow,members:result.members,roster:result.roster,
    items:result.items.map(({user_id,work_date,in_at,out_at,calculation})=>({user_id,work_date,in_at,out_at,calculation:{state:calculation.state}})),
    plans:result.plans.map(({user_id,work_date,kind,start_at,end_at,outsideEmployment})=>({user_id,work_date,kind,start_at,end_at,outsideEmployment})),
    requests:result.requests.filter(r=>r.status==='pending').map(({user_id,work_date,status})=>({user_id,work_date,status})),
    leaves:result.leaves?.map(({userId,date,label,status})=>({userId,date,label,status})),
    staffLeavePeriods:result.staffLeavePeriods?.map(({userId,from,to})=>({userId,from,to}))
   };
  }
  function rememberCalendar(path,result){
   calendarResults.delete(path);
   calendarResults.set(path,calendarSnapshot(result));
   if(calendarResults.size>8)calendarResults.delete(calendarResults.keys().next().value);
  }
  function clearCalendarResults(){calendarResults.clear();monthPreview=null;calendarManager=undefined;}
  function updateCalendarAccess(manager){
   if(calendarManager!==undefined&&manager!==calendarManager){
    clearCalendarResults();data=null;dataUser='';rosterReceipt=null;allInbox=null;
   }
   calendarManager=manager;
  }
  async function loadMonth(path,queryUser,focusDate){
   const key=epoch,ticket=++seq,queryMonth=month,current=()=>valid(key)&&ticket===seq;
   loading=true;error='';ownAfterDenial='';
   const previous=calendarResults.get(path);
   monthPreview=previous?{source:previous,previous:true}:null;
   const deny=e=>{
    const status=e.status||e.statusCode;
    if(status!==401&&status!==403)return false;
    if(deniedMonth===ticket)return true;
    deniedMonth=ticket;
    const ownId=selfClock?.userId||data?.userId;
    clearCalendarResults();data=null;dataUser='';rosterReceipt=null;
    pendingIssue=processedIssue=priorReturn=ownReturn=reassignReturn=weeklyReturn=historyReturn=null;allInbox=null;historyFilters.clear();
    if(status===403&&ownId&&queryUser&&queryUser!==ownId)ownAfterDenial=ownId;
    error=e.message||'근태 기록을 조회할 권한이 없습니다.';
    return true;
   };
   try{
    const result=await readAttendanceMonth(path,calendar=>{
     if(!current()||!loading||calendar.calendarOnly!==true||calendar.month!==queryMonth)return;
     if(previous&&calendar.manager===calendarManager)return;
     updateCalendarAccess(calendar.manager);
     monthPreview={source:calendar,previous:false};
     render();
    });
    if(!current()||deniedMonth===ticket)return;
    updateCalendarAccess(result.manager);
    data=result;dataUser=queryUser;if(!data.manager){rosterReceipt=null;allInbox=null;}
    rememberCalendar(path,result);monthPreview=null;
   }catch(e){
    if(current()&&!deny(e)&&deniedMonth!==ticket)error=e.message||'근태 기록을 불러오지 못했습니다.';
   }finally{
    if(valid(key)&&ticket===seq){
     loading=false;render();
     if(!error&&focusDate&&selected===focusDate)root.querySelector('[data-day-details]')?.scrollIntoView({block:'nearest'});
     if(!error&&pendingIssue)resumeIssue();
     const link=personnelLink;
     if(!error&&link?.pending&&link.epoch===epoch&&link.month===month&&link.user===user&&data?.month===month&&root.isConnected){
      link.pending=false;if(data.operationsEnabled&&data.manager)operationsDialog('summary',link.user);
     }
    }
   }
  }
  async function loadClock(path){
   const key=epoch,ticket=++clockSeq,current=()=>valid(key)&&ticket===clockSeq;
   clockLoading=true;clockError='';if(!clockRecovery)clockStatus='';
   try{
    let own=await readAttendance(path);
    if(!current())return;
    let today=day(own.serverNow);
    if(own.month!==today.slice(0,7)){
     own=await readAttendance(attendanceClockPath(today.slice(0,7),own.userId));
     if(!current())return;
     today=day(own.serverNow);
     if(own.month!==today.slice(0,7))throw Error('날짜가 변경됐습니다. 내 출퇴근 상태를 다시 확인해주세요.');
    }
    selfClock={today,userId:own.userId,open:own.open,serverNow:own.serverNow,observedAt:performance.now(),date:own.clock?.date??today,choices:own.clock?.choices||[],todayRecord:Object.hasOwn(own,'todayRecord')?own.todayRecord:own.items.find(x=>x.user_id===own.userId&&x.work_date===today)||null};
    if(own.open)checkoutConfirmed=false;
    if(!selfClock.choices.some(x=>x.date===clockChoice))clockChoice='';
    selectClock((clockRecovery&&clockChoice)||selfClock.date||clockChoice);
    if(clockRecovery){
     clockRecovery=false;
     if(own.open){
      retry=null;clockStatus='출근 기록이 저장된 것을 확인했습니다.';
     }else{
      clockStatus='현재 진행 중인 출근 기록이 없습니다. 출근을 다시 기록할 수 있습니다.';
     }
    }
   }catch(e){
    if(current()){
      if([401,403].includes(e.status||e.statusCode)){selfClock=selfToday=null;selfDate=clockChoice='';checkoutConfirmed=false;}
     clockError=e.message||'내 출퇴근을 불러오지 못했습니다.';
     if(clockRecovery)clockStatus='출근 상태를 확인하지 못했습니다. 다시 확인해주세요.';
    }
   }finally{if(current()){clockLoading=false;renderClock();}}
  }
  function selectClock(date){selfDate=date;selfToday=date===selfClock.today?selfClock.todayRecord:selfClock.choices.find(x=>x.date===date)?.record||null;}
  const clockBlocked=()=>!selfClock||clockLoading||busy||!!clockError||clockRecovery;
  async function open(targetDate,targetUser,options={}){
   if(scope!==a.identity()){
    epoch++;allInbox=allInboxOrigin=null;priorReturn=pendingIssue=ownReturn=reassignReturn=weeklyReturn=historyReturn=processedIssue=null;clearPendingReads();clearCalendarResults();scope=a.identity();data=null;dataUser=ownAfterDenial='';
    selfToday=null;selfDate='';selfClock=null;clockChoice='';clockRecovery=false;clockStatus='';clockError='';clockLoading=checkoutConfirmed=false;
    retry=null;rosterReceipt=null;user='';rosterFilter='';inboxOpen=false;priorInboxOpen=false;calendarDates.clear();settlementFiltersByScope.clear();settlementDrafts.clear();allowanceDrafts.clear();historyFilters.clear();leavePanelStates.clear();pendingLeaveViews.clear();leavePanelView=processedLeave=null;month=day().slice(0,7);selected=day();close(true);
   }
   disposed=false;if(dialog)return;
   historyReturn=null;
   if(options.weeklyOrigin!==weeklyReturn)weeklyReturn=null;
   const hasDate=/^\d{4}-\d{2}-\d{2}$/.test(targetDate||'');
   if(hasDate||options.personnelReturn)ownReturn=reassignReturn=null;
   if(hasDate){month=targetDate.slice(0,7);selected=targetDate;user='';rosterFilter='';}
   if(typeof targetUser==='string')user=targetUser;
   personnelLink=null;
   if(['attendance','payroll'].includes(options.personnelReturn)&&targetUser&&/^\d{4}-(0[1-9]|1[0-2])$/.test(options.attendanceMonth)){
    month=options.attendanceMonth;
    if(!hasDate||targetDate.slice(0,7)!==month)selected=month===day().slice(0,7)?day():month+'-01';
    rosterFilter='';personnelLink={user:targetUser,month,tab:options.personnelReturn,epoch,pending:options.personnelReturn==='payroll'&&!hasDate};
   }
   pendingIssue=options.allIssue?{...options.allIssue,month,user,selected}:
    options.priorIssue?{issue:options.priorIssue,prior:true,month,user,selected}:null;
   const k=epoch;
   const pending=load('both',hasDate?targetDate:'');
   const ticket=seq;
   await pending;
   if(options.attendanceAllowance===true&&options.personnelReturn==='attendance'&&valid(k)&&!dialog&&!error&&
    month===options.attendanceMonth&&user===targetUser&&data?.month===month&&dataUser===user&&
    data.allowanceEnabled&&(data.manager||data.userId===user))allowanceDialog(true);
   if(options.attendanceNotice)return valid(k)&&ticket===seq&&root.isConnected&&!loading&&!error&&
    selected===targetDate&&data?.month===month&&dataUser===user;
  }
  async function send(body){const clean=JSON.stringify(body);if(!retry||retry.clean!==clean)retry={clean,key:crypto.randomUUID()};const k=epoch;const r=await a.request('/attendance',{method:'POST',body:JSON.stringify({...body,requestKey:retry.key})});if(!valid(k))throw Error('계정이 변경되었습니다.');retry=null;clearPendingReads();return r;}
  function button(label,attrs='',kind=''){return '<button type="button" '+attrs+' class="'+kind+'">'+label+'</button>';}
  function renderClock(){
   const panel=root.querySelector('[data-clock-pane]');if(!panel)return;
   const current=selfClock?.open,completed=!current&&!!selfToday?.out_at,needsChoice=!current&&selfClock?.choices.length>1;
   const disabled=clockBlocked(),clockMessage=checkoutConfirmed?'퇴근 기록이 저장된 것을 확인했습니다.':clockStatus;
   const showRetry=!clockLoading&&(clockRecovery||clockError);
   const inAt=current&&(activeSegment(current)?.inAt||current.in_at);
   let status='출근 버튼을 누른 시각이 기록됩니다.';
   if(clockLoading)status='내 출퇴근을 확인하고 있습니다.';
   else if(clockError)status='';
   else if(current)status=(current.work_date===day(current.in_at)?current.work_date+' '+time(inAt):current.work_date+' 근무표 · '+local(inAt).replace('T',' '))+' 출근 · 퇴근 전';
   else if(completed)status=(selfDate===selfClock.today?'오늘':selfDate)+' 근무 완료 · '+time(selfToday.out_at)+' 퇴근';
   else if(selfDate&&selfDate!==selfClock.today)status=selfDate+' 근무표에 연결 · 실제 출근 시각 기록';
   panel.innerHTML='<section class="att-clock"><div><b>내 출퇴근</b>'+(status?'<span>'+esc(status)+'</span>':'')+
    (needsChoice?'<label>연결할 근무표<select data-clock-shift '+(disabled?'disabled':'')+'><option value="">근무표 선택</option>'+selfClock.choices.map(x=>'<option value="'+esc(x.date)+'" '+(x.date===selfDate?'selected':'')+'>'+esc(x.date+' · '+leaveRange(x.date,x.startAt,x.endAt))+'</option>').join('')+'</select></label>':'')+'</div>'+
    button(current?'퇴근 기록':completed?'내 기록 보기':'출근 기록','data-clock '+(completed?'data-clock-record ':'')+(disabled||needsChoice&&!selfDate?'disabled':''),'att-primary')+
    (completed?button('다시 출근','data-clock-resume '+(disabled?'disabled':'')):'')+'</section>'+
    (clockMessage?'<p role="status" data-clock-status>'+esc(clockMessage)+'</p>':'')+
    (showRetry?'<div class="att-toolbar">'+(clockError&&!clockRecovery?'<p role="status" data-clock-error>내 출퇴근 조회 실패 · '+esc(clockError)+'</p>':'')+
     button(clockRecovery?'출근 상태 다시 확인':'내 출퇴근 다시 불러오기','data-clock-recheck '+(busy?'disabled':''))+'</div>':'');
   panel.querySelector('[data-clock-recheck]')?.addEventListener('click',async e=>{
    if(busy||clockLoading)return;
    if(e.detail!==0||document.activeElement!==e.currentTarget){void load('clock');return;}
    const k=epoch,defaultFocus=[document.body,document.documentElement];
    let focusMoved=false;
    const trackFocus=e=>{if(!defaultFocus.includes(e.target))focusMoved=true;};
    document.addEventListener('focusin',trackFocus,true);
    try{
     const read=load('clock'),ticket=clockSeq;
     await read;
     if(focusMoved||!valid(k)||ticket!==clockSeq||dialog||!defaultFocus.includes(document.activeElement))return;
     const target=clockError?'data-clock-recheck':'data-clock-record';
     const next=root.querySelector('['+target+']:not(:disabled)');
     if(next?.getClientRects().length)next.focus({preventScroll:true});
    }finally{document.removeEventListener('focusin',trackFocus,true);}
   });
   panel.querySelector('[data-clock]').onclick=()=>current?checkout(current):completed?void ownRecord():void clockIn();
   panel.querySelector('[data-clock-resume]')?.addEventListener('click',()=>void clockIn(selfToday));
   panel.querySelector('[data-clock-shift]')?.addEventListener('change',e=>{clockChoice=e.target.value;selectClock(clockChoice);renderClock();});
   if(current&&current.work_date>='2026-12-10'&&day(current.in_at)===local(selfClock.serverNow).slice(0,10)){
    const requested=current.breakRequest?.state==='requested',section=document.createElement('div');section.className='att-actions';
    section.innerHTML=button(requested?'휴게 미사용 요청 철회':'4시간 근무일 휴게 미사용 요청','data-rest-request '+(disabled?'disabled':''));
    if(requested)section.insertAdjacentHTML('afterbegin','<small>본인 요청 기록됨 · 실제 근로가 4시간인 경우에만 적용됩니다.</small>');
    panel.querySelector('.att-clock').after(section);
    section.querySelector('button').onclick=()=>restRequest(current,requested);
   }
   const refresh=root.querySelector('[data-refresh]');
   if(refresh)refresh.disabled=loading||clockLoading||busy;
  }
  function loadCalendar(){
   const todayChanged=selfClock&&day(Date.parse(selfClock.serverNow)+performance.now()-selfClock.observedAt)!==selfClock.today;
   return load(todayChanged&&!clockLoading?'both':'month');
  }
  async function changeCalendarMonth(nextMonth,date=''){
   if(loading||busy||dialog||!/^\d{4}-(0[1-9]|1[0-2])$/.test(nextMonth))return;
   const today=day();
   if(nextMonth===month){
    if(date&&date!==selected){selected=date;render();}
    return;
   }
   calendarDates.set(month,selected);
   allInbox=null;month=nextMonth;
   selected=date||calendarDates.get(month)||(month===today.slice(0,7)?today:month+'-01');
   await loadCalendar();
  }
  function render(){
   if(disposed)return;
   const clockFocus=['data-clock','data-clock-resume','data-clock-shift','data-clock-recheck','data-rest-request']
    .find(attr=>root.querySelector('[data-clock-pane] ['+attr+']')===document.activeElement);
   if(pendingIssue&&(pendingIssue.month!==month||pendingIssue.user!==user||pendingIssue.selected!==selected))pendingIssue=null;
   if(processedIssue&&(processedIssue.month!==month||processedIssue.user!==user))processedIssue=null;
   rememberLeavePanel();leavePanelView=null;
   if(processedLeave&&processedLeave.key!==leavePanelKey())processedLeave=null;
   const manager=data?.manager;
   const filterSource=monthPreview?.source||data;
   const visible=data?.month===month&&dataUser===user;
   const origin=ownReturn||reassignReturn;
   const returning=origin?.month===month&&origin.user===user&&origin.selected===selected;
   const filtered=visible?data.stats.filter(x=>!user||x.userId===user).map(visibleStats):[],sum=k=>filtered.reduce((n,x)=>n+x[k],0);
   root.innerHTML='<div class="att-toolbar att-main-toolbar"><div>'+(document.getElementById('viewTitle')?.textContent.trim()==='직원 근태 관리'?'':'<h3>직원 근태 관리</h3>')+(personnelLink?button(returnLabel(),'data-personnel-return'):'')+(allInboxOrigin?button('전체 직원 근태 업무로 돌아가기','data-all-inbox-return '+(loading||busy?'disabled':'')):'')+(priorReturn&&manager?button('미처리 근태 업무로 돌아가기','data-prior-return '+(loading||busy?'disabled':'')):'')+(reassignReturn&&manager?button('이전 조회로 돌아가기','data-reassign-return '+(loading||busy?'disabled':'')):'')+'</div><div>'+(manager?button('근무표 등록','data-plan','att-primary')+(data.scheduleSwapEnabled?button('근무일 교환','data-swap'):'')+button('누락·정정 등록','data-manual '+(user&&!canEditAttendance(user,selected)?'disabled title="퇴직일과 재직 기간을 확인해주세요."':''))+button('빈 날짜 휴무로 채우기','data-fill-holidays')+(data.hoursEnabled?button('병원 진료시간·휴진일','data-hours-settings'):''):'')+(data?.leaveEnabled?button(manager?'휴가 등록':'휴가 신청','data-leave-new'):'')+(manager&&data.staffLeavePeriods?button('장기 휴직·복귀','data-long-leave'):'')+(data?.allowanceEnabled?button(manager?'연차 부여·잔여':'내 연차·잔여','data-allowance'): '')+(data?.operationsEnabled?button(manager?'정산·월 마감':'내 근태·정산','data-operations'):'')+(data?.continuityEnabled?button('주간 요약','data-weekly'):'')+button('새로고침','data-refresh '+(loading||clockLoading||busy?'disabled':''))+'</div></div>'+
    '<div data-clock-pane></div>'+
    '<div class="att-filters"><div class="att-month-filter"><label for="att-month">조회 월</label><div class="att-month-controls">'+button('‹','data-prev aria-label="이전 달" '+(loading?'disabled':''))+'<input id="att-month" data-month type="month" value="'+month+'" '+(loading?'disabled':'')+'>'+button('›','data-next aria-label="다음 달" '+(loading?'disabled':''))+button('오늘','data-calendar-today '+(loading||busy?'disabled':''))+'</div></div>'+(filterSource?.manager?'<label>직원<select data-user'+(loading?' disabled':'')+'><option value="">전체 직원</option>'+filterSource.members.map(m=>'<option value="'+esc(m.id)+'" '+(user===m.id?'selected':'')+'>'+esc(m.name)+(m.status!=='active'?' · 비활성':'')+'</option>').join('')+'</select></label>':'')+(filterSource?.roster?'<label>근무 구분<select data-roster-filter>'+[['','전체'],['work','근무자'],['holiday','휴무자'],['leave','휴가자'],['unregistered','근무표 미등록']].map(([v,l])=>'<option value="'+v+'" '+(rosterFilter===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>':'')+'</div>'+
    '<p class="att-status" role="status">'+esc(error?month+' 근태: '+error+(visible||monthPreview?.previous?' 이전 조회 결과입니다. 읽기 전용입니다.':monthPreview?' 표시된 달력은 읽기 전용입니다.':''):loading?(monthPreview?.previous?'이전 조회 결과 · 읽기 전용 · 최신 기록을 확인하고 있습니다.':monthPreview?'달력 표시 완료 · 상세 기록을 확인하고 있습니다.':'기록을 확인하고 있습니다.'):'')+'</p>'+
    (error&&!returning?(ownAfterDenial?button('내 근태 보기','data-own-after-denial'):button('선택한 달 다시 불러오기','data-month-retry '+(loading||busy?'disabled':''))):'')+
    (!visible&&ownReturn?button('이전 조회로 돌아가기','data-own-return '+(loading||busy?'disabled':'')):'')+
    (!visible&&weeklyReturn?weeklyReturnButton():'')+
    (!visible&&historyReturn?historyReturnButton():'')+
    (!visible?(monthPreview?'<section data-month-preview="'+(monthPreview.previous?'previous':'fresh')+'" aria-label="읽기 전용 근태 달력">'+calendar(monthPreview.source,true)+'</section>':''): '<div data-month-content><div class="att-summary">'+[['근태 기록',sum('days')+'건'],['실제 근무',minutes(sum('minutes'))],['확인된 계획 초과',minutes(sum('overtime'))],['확인된 휴무일 근무',minutes(sum('holiday'))],['확인 대기',sum('pending')+'건'],['기록 확인 필요',sum('needsCheck')+'건']].map(([l,v])=>'<div><small>'+l+'</small><b>'+v+'</b>'+(l==='기록 확인 필요'&&sum('running')?'<small class="att-running-note">근무 중 '+sum('running')+'건</small>':'')+'</div>').join('')+'</div>'+issuePanel()+priorIssuePanel()+calendar()+rosterPanel()+details()+leavePanel()+statistics()+leaveStatistics()+'</div>');
   if(data?.monthClosed)root.querySelectorAll('[data-plan-edit],[data-roster-plan],[data-manual],[data-edit],[data-absence-edit],[data-issue-absence],[data-segment-edit],[data-review],[data-request]').forEach(b=>{b.disabled=true;b.title='마감된 달입니다. 정산·월 마감에서 해제 후 수정할 수 있습니다.';});
   root.querySelector('[data-swap]')?.addEventListener('click',swapDialog);
   root.querySelector('[data-prior-return]')?.addEventListener('click',returnToPriorIssues);
   root.querySelector('[data-all-inbox-return]')?.addEventListener('click',()=>void returnToAllInbox());
   root.querySelector('[data-personnel-return]')?.addEventListener('click',returnPersonnel);root.querySelector('[data-operations]')?.addEventListener('click',()=>operationsDialog('summary',personnelLink?.tab==='payroll'&&personnelLink.user===user&&personnelLink.month===month?user:'',user));bindIssues();bindAllInbox();bindPriorIssues();root.querySelector('[data-weekly]')?.addEventListener('click',()=>weeklyDialog());
   root.querySelector('[data-weekly-return]')?.addEventListener('click',returnToWeekly);
   root.querySelector('[data-history-return]')?.addEventListener('click',returnToHistory);
   if(loading||error||busy)root.querySelectorAll('[data-hours-settings],[data-swap],[data-weekly],[data-operations],[data-issue],[data-prior-issue],[data-issue-confirm],[data-allowance],[data-leave-new],[data-long-leave],[data-leave-group],[data-day-leave-group],[data-fill-holidays],[data-plan],[data-plan-edit],[data-roster-plan],[data-manual],[data-edit],[data-reassign],[data-att-void],[data-att-restore],[data-absence-edit],[data-issue-absence],[data-segment-edit],[data-review],[data-request],[data-request-view],[data-csv]').forEach(b=>b.disabled=true);
   if(visible&&(loading||error))root.querySelectorAll('[data-month-content] button:not([data-day],[data-roster-saved-open])').forEach(button=>button.disabled=true);
   root.querySelector('[data-allowance]')?.addEventListener('click',allowanceDialog);root.querySelector('[data-leave-new]')?.addEventListener('click',()=>leaveDialog());root.querySelector('[data-long-leave]')?.addEventListener('click',longLeaveDialog);root.querySelectorAll('[data-leave-group]').forEach(b=>b.onclick=()=>leaveReview(b.dataset.leaveGroup));
   root.querySelectorAll('[data-day-leave-group]').forEach(b=>b.onclick=()=>leaveReview(b.dataset.dayLeaveGroup,false,selected));
   const leaveList=root.querySelector('.att-leave-panel details');
   if(leaveList){
    const view={el:leaveList,key:leavePanelKey(),lastOpen:leaveList.open};
    leavePanelView=view;
    leaveList.ontoggle=()=>{if(leavePanelView===view)rememberLeavePanel();};
    const filter=leaveList.querySelector('[data-leave-pending-only]');
    filter.onchange=()=>{
     if(filter.checked)pendingLeaveViews.add(view.key);
     else pendingLeaveViews.delete(view.key);
     render();
     root.querySelector('[data-leave-pending-only]')?.focus({preventScroll:true});
    };
    if(processedLeave&&!loading&&!error&&!dialog){
     const updated=[...leaveList.querySelectorAll('[data-leave-group]')].find(b=>b.dataset.leaveGroup===processedLeave.group);
     if(leaveList.open){
      if(updated)updated.focus();
      else if(filter.checked){
       leaveList.querySelector('[data-leave-filter-result]').textContent='처리 결과는 전체 내역에서 확인할 수 있습니다.';
       filter.focus({preventScroll:true});
      }
     }
     processedLeave=null;
    }
   }
   root.querySelector('[data-own-return]')?.addEventListener('click',()=>void returnToCalendarOrigin());
   root.querySelector('[data-reassign-return]')?.addEventListener('click',()=>void returnToCalendarOrigin(true));
   root.querySelector('[data-month-retry]')?.addEventListener('click',async()=>{
    if(busy||loading)return;
    const state=allInbox;
    await load('month');
    if(state&&state===allInbox&&!error)await readAllInbox(state.message,true);
   });
   root.querySelector('[data-refresh]').onclick=async()=>{
    const state=allInbox;
    const part=error&&!clockError?'month':clockError&&!error?'clock':'both';
    await load(part);
    if(part!=='clock'&&state&&state===allInbox&&!error)await readAllInbox('',true);
   };
   renderClock();
   if(clockFocus&&document.activeElement===document.body)root.querySelector('['+clockFocus+']:not(:disabled)')?.focus({preventScroll:true});
   root.querySelector('[data-hours-settings]')?.addEventListener('click',hoursDialog);
   root.querySelector('[data-fill-holidays]')?.addEventListener('click',()=>bulkScheduleDialog(true));root.querySelector('[data-plan]')?.addEventListener('click',()=>scheduleDialog());root.querySelector('[data-manual]')?.addEventListener('click',openManualAttendance);
   root.querySelector('[data-month]').onchange=e=>void changeCalendarMonth(e.target.value);
   for(const [attr,delta] of [['prev',-1],['next',1]])root.querySelector('[data-'+attr+']').onclick=()=>{const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);void changeCalendarMonth(d.toISOString().slice(0,7));};
   root.querySelector('[data-calendar-today]').onclick=async()=>{
    const date=day(),k=epoch;
    await changeCalendarMonth(date.slice(0,7),date);
    if(valid(k)&&selected===date&&document.activeElement===document.body)root.querySelector('[data-calendar-today]')?.focus({preventScroll:true});
   };
   root.querySelector('[data-own-after-denial]')?.addEventListener('click',()=>{
    if(!ownAfterDenial||loading||busy)return;
    user=ownAfterDenial;
    rosterFilter='';
    void load('month',selected);
   });
   root.querySelector('[data-roster-filter]')?.addEventListener('change',e=>{rosterFilter=e.target.value;render();});
   root.querySelector('[data-user]')?.addEventListener('change',e=>{allInbox=null;user=e.target.value;void loadCalendar();});
   root.querySelectorAll('[data-day]:not(:disabled)').forEach(b=>b.onclick=e=>{
    selected=b.dataset.day;
    render();
    if(e.detail===0){
     root.querySelector('[data-day-heading]')?.focus();
     return;
    }
    root.querySelector(data.roster?'[data-roster]':'[data-day-details]')?.scrollIntoView({block:'nearest'});
   });
   root.querySelector('[data-roster-saved-open]')?.addEventListener('click',()=>void openRosterReceipt());
   root.querySelectorAll('[data-roster-plan]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.rosterPlan;
    if(!loading&&!error&&!busy&&!data.monthClosed&&canRegisterRosterPlan(id,selected))scheduleDialog(id,selected,undefined,'등록');
   });
   root.querySelectorAll('[data-plan-edit]').forEach(b=>b.onclick=()=>scheduleDialog(b.dataset.planEdit,selected));root.querySelectorAll('[data-request-view]').forEach(b=>b.onclick=()=>requestView(b.dataset.requestView));
   root.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editDialog(b.dataset.edit,selected));root.querySelectorAll('[data-reassign]').forEach(b=>b.onclick=()=>reassignDialog(b.dataset.reassign));
   root.querySelectorAll('[data-att-void]').forEach(b=>b.onclick=()=>voidOrRestoreDialog(b.dataset.attVoid,false));
   root.querySelectorAll('[data-att-restore]').forEach(b=>b.onclick=()=>voidOrRestoreDialog(b.dataset.attRestore,true));
   root.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>reviewDialog(b.dataset.review));root.querySelectorAll('[data-absence-edit]').forEach(b=>b.onclick=()=>absenceDialog(b.dataset.absenceEdit,selected));root.querySelectorAll('[data-segment-edit]').forEach(b=>b.onclick=()=>segmentDialog(b.dataset.segmentEdit,selected,record(b.dataset.segmentEdit,selected)));
   root.querySelectorAll('[data-request]').forEach(b=>b.onclick=()=>requestDialog(b.dataset.request,true));root.querySelector('[data-history]')?.addEventListener('click',historyDialog);root.querySelector('[data-csv]')?.addEventListener('click',exportCsv);
  }
  function employmentAt(profile,date){
   if(!profile)return {};
   return [...(profile.priorEmployments||[]),profile].find(p=>(!p.joined||p.joined<=date)&&(!p.left||date<=p.left))||null;
  }
  function periodIntersects(period,id,start,end){
   return period.userId===id&&Date.parse(start)<Date.parse(period.returnOn+'T00:00:00+09:00')&&Date.parse(end)>Date.parse(period.from+'T00:00:00+09:00');
  }
  function canEditAttendance(id,date){
   const profile=data.employmentProfiles?.find(x=>x.userId===id),period=employmentAt(profile,date);
   if(!data.manager||data.members.find(m=>m.id===id)?.status==='active')return !profile?.priorEmployments?.length||!!period||!!record(id,date);
   return !!period?.left&&period.left<=day(data.serverNow);
  }
  const matchesRoster=(id,date,source=data)=>!rosterFilter||(rosterFilter==='leave'?!!sharedLeave(id,date,source)||!!ownLeave(id,date,source):rosterKind(id,date,source)===rosterFilter);
  function rosterKind(id,date,source=data){return source.roster?.days.find(x=>x.userId===id&&x.date===date)?.kind||plan(id,date,source)?.kind||'unregistered';}
  function canRegisterRosterPlan(id,date){
   return data.manager&&data.members.some(m=>m.id===id&&m.status==='active')&&rosterKind(id,date)==='unregistered'&&
    !sharedLeave(id,date)&&!ownLeave(id,date)&&!longLeaveFor(id,date)&&!!employmentAt(data.employmentProfiles?.find(x=>x.userId===id),date);
  }
  function rosterScheduleLabel(kind,start,end,date){
   if(kind==='holiday')return '휴무';
   return time(start)+'~'+time(end)+(day(end)!==date?' (다음 날)':'')+' 근무표';
  }
  function rosterReceiptHTML(){
   const receipt=rosterReceipt;
   if(!receipt||!data.manager||receipt.date!==selected||user&&user!==receipt.userId)return '';
   const label=name(receipt.userId)+' · '+rosterScheduleLabel(receipt.kind,receipt.startAt,receipt.endAt,receipt.date)+' '+receipt.action+' 완료';
   return '<div class="att-toolbar" data-roster-receipt tabindex="-1"><span role="status">'+esc(label+(receipt.message?' · '+receipt.message:''))+'</span>'+
    button('저장한 근무표 열기','data-roster-saved-open '+(busy||loading?'disabled':''))+'</div>';
  }
  async function openRosterReceipt(){
   const receipt=rosterReceipt,k=epoch;
   if(!receipt||!data?.manager||busy||loading||dialog||selected!==receipt.date||user&&user!==receipt.userId)return;
   receipt.message='';
   await load('month');
   if(!valid(k)||dialog||rosterReceipt!==receipt||selected!==receipt.date||user&&user!==receipt.userId||!data?.manager)return;
   const stored=plan(receipt.userId,receipt.date);
   if(error||!stored){
    receipt.message=error?'최신 근무표를 불러오지 못했습니다. 다시 열어주세요.':'현재 근무표가 변경되었거나 사라졌습니다.';
    render();root.querySelector('[data-roster-saved-open]')?.focus({preventScroll:true});
    return;
   }
   root.querySelector('[data-roster-saved-open]')?.focus({preventScroll:true});
   if(!data.monthClosed&&['work','holiday'].includes(stored.kind)&&data.members.some(member=>member.id===receipt.userId&&member.status==='active')){
    scheduleDialog(receipt.userId,receipt.date,undefined,'수정');return;
   }
   const label=['work','holiday'].includes(stored.kind)?rosterScheduleLabel(stored.kind,stored.start_at,stored.end_at,receipt.date):'휴가';
   const detail=show('저장된 근무표','<p>'+esc(name(receipt.userId)+' · '+receipt.date)+'</p><p>'+esc(label)+'</p><p>'+
    (data.monthClosed?'마감된 달 · 읽기 전용':'현재 근무표 · 읽기 전용')+'</p>',()=>{});
   if(detail){
    detail.canSave=()=>false;
    detail.querySelector('[type=submit]').hidden=true;
    detail.refresh();
   }
  }
  function rosterPanel(){
   if(!data.roster)return '';const labels={work:'근무',holiday:'휴무',leave:'휴가',unregistered:'근무표 미등록'},members=data.roster.members.filter(m=>!user||m.id===user).slice().sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id)),items=members.map(m=>({...m,kind:rosterKind(m.id,selected),attendance:data.roster.days.find(x=>x.userId===m.id&&x.date===selected)?.attendance||'none'})),shown=items.filter(m=>matchesRoster(m.id,selected));
   return '<section data-roster class="att-roster"><div class="att-toolbar"><h4>'+selected+' · 직원 명단</h4><small>근무표 기준 · 근무 '+items.filter(x=>x.kind==='work').length+'명 · 휴무 '+items.filter(x=>x.kind==='holiday').length+'명 · 휴가 '+items.filter(x=>sharedLeave(x.id,selected)||ownLeave(x.id,selected)).length+'명 · 미등록 '+items.filter(x=>x.kind==='unregistered').length+'명</small></div>'+rosterReceiptHTML()+'<div class="att-roster-list">'+shown.map(m=>'<div class="att-roster-person '+m.kind+'"><b>'+esc(m.name)+'</b><span>'+(sharedLeave(m.id,selected)||ownLeave(m.id,selected)?leaveLabel(m.id,selected):labels[m.kind])+'</span>'+rosterTimes(m)+
    (canRegisterRosterPlan(m.id,selected)?button('근무표 등록','data-roster-plan="'+esc(m.id)+'" aria-label="'+esc(m.name+' · '+selected+' 근무표 등록')+'"'):'')+'</div>').join('')+'</div>'+(!shown.length?'<p>이 조건에 해당하는 직원이 없습니다.</p>':'')+'<small>미등록은 휴무가 아닙니다. 근무표와 실제 출근 기록을 구분해 표시합니다.</small></section>';
  }
  function rosterTimes(m){const r=record(m.id,selected),p=plan(m.id,selected),shared=sharedLeave(m.id,selected);return (!p&&shared?.part!=='full'&&shared?.startAt?'<small>근무 '+time(shared.startAt)+'–'+time(shared.endAt)+'</small>':'')+ (p?.kind==='work'?'<small>예정 '+(day(p.start_at)!==selected?leaveRange(selected,p.start_at,p.end_at):time(p.start_at)+'–'+time(p.end_at)+(local(p.end_at).slice(0,10)!==selected?' (다음 날)':''))+'</small>':'')+(r?'<small>출근 '+time(r.in_at)+(r.out_at?' · 퇴근 '+time(r.out_at):' · '+attendanceStatus(r,p,selected).label)+'</small>':m.attendance==='in'?'<small>출근 기록 있음 · 퇴근 전</small>':m.attendance==='out'?'<small>출퇴근 기록 있음</small>':'');}
  function calendar(source=data,readOnly=false){
   const count=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate(),offset=new Date(month+'-01T00:00:00Z').getUTCDay();
   let html='<div class="att-calendar" aria-label="월별 근태 캘린더">'+['일','월','화','수','목','금','토'].map(x=>'<div class="att-weekday">'+x+'</div>').join('');
   for(let i=0;i<offset;i++)html+='<div class="att-blank"></div>';
   for(let i=1;i<=count;i++){
    const date=month+'-'+String(i).padStart(2,'0'),records=source.items.filter(r=>r.work_date===date),plans=source.plans.filter(p=>p.work_date===date);
    const pending=source.requests.filter(r=>r.work_date===date&&r.status==='pending'&&(!user||r.user_id===user)&&matchesRoster(r.user_id,date,source)).length;
    const shared=source.roster?.days.filter(x=>x.date===date&&(!user||x.userId===user))||[],missing=rosterFilter==='unregistered'?(source.roster?.members||[]).filter(m=>(!user||m.id===user)&&rosterKind(m.id,date,source)==='unregistered').map(m=>m.id):[];
    const ids=[...new Set([...records.map(r=>r.user_id),...plans.map(p=>p.user_id),...shared.map(x=>x.userId),...missing])].filter(id=>matchesRoster(id,date,source));
    const chips=orderedIds(ids,source).map(id=>{const sharedDay=shared.find(x=>x.userId===id);if(!records.some(x=>x.user_id===id)&&!plans.some(x=>x.user_id===id)){const kind=sharedDay?.kind||'unregistered',status=sharedDay?.leave?.label||{work:'근무',holiday:'휴무',leave:'휴가',unregistered:'근무표 미등록'}[kind],actual=sharedDay?.leave?.part!=='full'&&sharedDay?.leave?.startAt?'근무 '+time(sharedDay.leave.startAt)+'–'+time(sharedDay.leave.endAt):sharedDay?.attendance==='in'?'출근 기록 있음':sharedDay?.attendance==='out'?'출퇴근 기록 있음':'';return '<span class="att-chip '+kind+'" title="'+esc(name(id,source)+' · '+status+(actual?' · '+actual:''))+'"><span>'+esc(name(id,source))+'</span><small>'+status+(actual?'<br>'+actual:'')+'</small></span>';}const r=records.find(x=>x.user_id===id),p=plans.find(x=>x.user_id===id),display=attendanceStatus(r,p,date,source),state=p?.outsideEmployment&&!r?'unregistered':display.kind,status=r?(r.out_at?'퇴근 '+time(r.out_at):'출근 '+time(r.in_at)):(p?.outsideEmployment?'재직 기간 밖':longLeaveFor(id,date,source)?'장기 휴직':ownLeave(id,date,source)?leaveLabel(id,date,source)+(p.kind==='work'?' · '+time(p.start_at):''):p.kind==='holiday'?'휴무':p.kind==='leave'?'휴가':'예정 '+time(p.start_at));return '<span class="att-chip '+state+'" title="'+esc(name(id,source)+' · '+status+(r?' · '+display.label:''))+'"><span>'+esc(name(id,source))+'</span><small>'+esc(status)+'</small></span>';}).join('');
    const mobileIds=orderedIds([...ids,...(source.roster?.members||[]).filter(m=>(!user||m.id===user)&&(matchesRoster(m.id,date,source))).map(m=>m.id)],source),counts=[['work','근무'],['holiday','휴무'],['leave','휴가'],['unregistered','미등록']].map(([kind,label])=>({kind,label,count:mobileIds.filter(id=>rosterKind(id,date,source)===kind).length})).filter(x=>x.count),compact='<span class="att-day-counts">'+counts.map(x=>'<span class="att-count '+x.kind+'">'+x.label+' '+x.count+'</span>').join('')+'</span>';
    html+='<button type="button" '+(readOnly?'disabled ':'')+'data-day="'+date+'" aria-pressed="'+(selected===date)+'" aria-label="'+esc(date+' · '+(holidayName(date)?holidayName(date)+' · ':'')+(mobileIds.length?mobileIds.map(id=>name(id,source)).join(', ')+' · '+counts.map(x=>x.label+' '+x.count+'명').join(' · '):'근무표·기록 없음')+(pending?' · 정정 요청 '+pending+'건':''))+'" class="att-day '+(date===day()?'att-today':'')+'"><b class="'+(holidayName(date)||new Date(date+'T00:00:00Z').getUTCDay()===0?'att-red-date':'')+'">'+i+'</b>'+holidayBadge(date)+'<span class="att-day-people">'+(chips||'<span class="att-day-muted">'+(rosterFilter?'해당 없음':'—')+'</span>')+'</span>'+compact+(!counts.length?'<span class="att-day-mobile-empty">'+(rosterFilter?'해당 없음':'미등록')+'</span>':'')+(pending?'<small class="att-pending">정정 요청 '+pending+'</small>':'')+'</button>';
   }
   return html+'</div><details class="att-holiday-source"><summary>공휴일 표시 안내</summary><p>2026–2027년 대한민국 공휴일·대체공휴일 · 2026-12-08 확인. 공휴일 표시는 직원별 휴무·근무표·근무시간 계산을 변경하지 않습니다. 이후 지정되는 임시공휴일은 자료 갱신이 필요합니다.</p><a href="https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=431" target="_blank" rel="noopener">우주항공청 월력요항</a></details>'+(!publicHolidays[month.slice(0,4)]?'<p class="att-holiday-unavailable">이 연도의 공휴일 자료는 아직 제공되지 않습니다. 병원 휴진일은 별도로 확인해주세요.</p>':'');
  }
  const activeSegment=r=>r?.segments?.at(-1);
  const noWorkPay={review:'급여 정산에서 확인',paid:'유급',unpaid:'무급'};
  const absenceFor=(id,date)=>(data?.absences||[]).find(x=>x.userId===id&&x.date===date);
  const absenceText=x=>[x.needsReview?'미출근 재확인 필요':x.label,x.remainingWork?'남은 근무 '+leaveRange(x.date,x.remainingWork.startAt,x.remainingWork.endAt)+' · '+x.remainingWork.minutes+'분':'',noWorkPay[x.payTreatment],x.reason].filter(Boolean).join(' · ');
  const segmentSummary=(segments=[])=>segments.map((x,i)=>(i+1)+'회 '+local(x.inAt).replace('T',' ')+' ~ '+(x.outAt?local(x.outAt).replace('T',' '):'퇴근 전')+' · 휴게 '+x.breakMinutes+'분'+(x.breaks?.length?'\n'+breakSummary(x.breaks):'')).join('\n');
  function archivedRecordTimes(row){
   const format=value=>value?local(value).replace('T',' '):'미기록';
   const actual='출근 '+format(row.inAt)+' · 퇴근 '+format(row.outAt);
   return actual+((row.originalIn&&row.originalIn!==row.inAt)||(row.originalOut&&row.originalOut!==row.outAt)?
    ' / 최초 출근 '+format(row.originalIn)+' · 최초 퇴근 '+format(row.originalOut):'');
  }
  function archivedRows(id){
   return (data.voided||[]).filter(row=>row.userId===id&&row.date===selected).map(row=>
    '<div class="att-request" data-voided-attendance><strong>무효 처리된 출퇴근</strong><p>'+esc(archivedRecordTimes(row))+'</p><p>사유 · '+esc(row.reason)+'</p>'+
    (data.manager?button('기록 복원','data-att-restore="'+esc(row.id)+'"'+(data.monthClosed?' disabled':'')):'')+'</div>').join('');
  }
  function details(){
   const leaves=data.leaveEnabled?(data.leaves||[]).filter(row=>row.date===selected&&(data.manager||row.userId===data.userId)):[];
   const ids=orderedIds([...leaves.map(row=>row.userId),...data.plans.filter(p=>p.work_date===selected).map(p=>p.user_id),...data.items.filter(p=>p.work_date===selected).map(p=>p.user_id),...data.requests.filter(p=>p.work_date===selected).map(p=>p.user_id),...(data.voided||[]).filter(p=>p.date===selected).map(p=>p.userId)]);if(data.manager&&rosterFilter==='unregistered')ids.push(...data.members.filter(m=>m.status==='active'&&(!user||m.id===user)&&rosterKind(m.id,selected)==='unregistered').map(m=>m.id));if(!ids.length)ids.push(user||data.userId);const shown=orderedIds(ids).filter(id=>(!user||id===user)&&(matchesRoster(id,selected)));return '<section data-day-details class="att-details"><div class="att-toolbar"><h4 data-day-heading tabindex="-1">'+selected+' · '+(data.manager?'근태 상세':'내 출퇴근 상세')+'</h4>'+button('변경 이력','data-history')+(historyReturn?historyReturnButton():'')+(weeklyReturn?weeklyReturnButton():'')+(ownReturn?button('이전 조회로 돌아가기','data-own-return '+(busy||loading?'disabled':'')):'')+'</div>'+(!shown.length?'<p>선택한 날짜에 이 조건에 해당하는 '+(data.manager?'직원이':'내 기록이')+' 없습니다.</p>':'')+shown.map(id=>{const r=record(id,selected),p=plan(id,selected),c=r?.calculation,display=attendanceStatus(r,p,selected),absence=absenceFor(id,selected),missing=(data.issues||[]).some(x=>x.type==='missing'&&x.userId===id&&x.date===selected),req=data.requests.filter(q=>q.user_id===id&&q.work_date===selected);return '<article><div class="att-toolbar"><b>'+esc(name(id))+'</b><span class="att-chip '+display.kind+'">'+esc((absence?.needsReview?'미출근 재확인 필요':absence?.remainingWork?'남은 근무 미출근':absence?.label)||(longLeaveFor(id,selected)?'장기 휴직':display.label))+'</span></div><p>근무표: '+(p?(p.kind==='leave'?leaveLabel(id,selected):p.kind==='holiday'?'휴무':(ownLeave(id,selected)?leaveLabel(id,selected)+' · ':'')+time(p.start_at)+'–'+time(p.end_at)+(local(p.end_at).slice(0,10)!==selected?' (다음 날)':'')+' · 휴게 '+p.break_minutes+'분'):'미등록')+'</p>'+(p?.outsideEmployment?'<p>퇴사 후 배정 제외 · 보관된 근무표</p>':'')+'<p>'+(r?'출근 '+time(r.in_at)+(r.out_at?' · 퇴근 '+local(r.out_at).replace('T',' '):' · '+display.label)+' · 실제 휴게 '+r.break_minutes+'분':'등록된 출퇴근 기록 없음')+'</p>'+(absence?'<p>'+esc(absenceText(absence))+'</p>':'')+(r?.segments?.length?'<details><summary>실제 근무 구간 · '+r.segments.length+'회</summary><pre>'+esc(segmentSummary(r.segments))+'</pre></details>':'')+ (r?.breakOutcome?'<small>'+esc(({applied:'4시간 휴게 미사용 요청 반영',review:'휴게시간 확인 필요',notApplied:r.breakRequest?.state==='withdrawn'?'휴게 미사용 요청 철회':'휴게 미사용 요청 미반영'})[r.breakOutcome]||'')+'</small>':'')+(r?.out_at?'<p>실제 근무 '+minutes(c.net)+' · 계획 초과 '+minutes(c.overtime)+' · 휴일근무 '+minutes(c.holiday)+'</p>':'')+(r?.note?'<p>'+esc(r.note)+'</p>':'')+(r?.breaks?.length?'<details><summary>휴게 시각 · '+r.breaks.length+'구간</summary><pre>'+esc(breakSummary(r.breaks))+'</pre></details>':'')+differenceNote(r?.id)+'<div class="att-actions">'+dayLeaveButtons(leaves,id)+(data.manager&&data.members.find(m=>m.id===id)?.status==='active'&&!ownLeave(id,selected)?button(p?'근무표 수정':'근무표 등록','data-plan-edit="'+esc(id)+'"'):'')+(!data.manager&&req.some(q=>q.status==='pending')?button('승인 대기 · 제출 내용','data-request-view="'+esc(req.find(q=>q.status==='pending').id)+'"'):button(data.manager?'기록 보완':'누락·정정 요청','data-edit="'+esc(id)+'" '+(!canEditAttendance(id,selected)?'disabled title="퇴직일과 재직 기간을 확인해주세요."':'')))+(data.manager&&r?button('기록 무효 처리','data-att-void="'+esc(r.id)+'"'+(data.monthClosed?' disabled':'')):'')+(data.manager&&r?.out_at?button('근무일 정정','data-reassign="'+esc(r.id)+'"'):'')+((absence||missing)&&data.manager?button(absence?'미출근 처리 수정':'미출근 사유 확정','data-absence-edit="'+esc(id)+'"'):'')+(data.manager&&r?.out_at&&!r?.segments?.length?button('근무 구간 추가','data-segment-edit="'+esc(id)+'" '+(!canEditAttendance(id,selected)?'disabled':'')):'')+(data.manager&&r?.out_at&&p&&!c.confirmed?button('근무시간 확인','data-review="'+esc(r.id)+'" '+(!canEditAttendance(id,selected)?'disabled':'')):'')+'</div>'+archivedRows(id)+req.map(q=>'<div class="att-request">정정 요청 · '+requestStates[q.status]+' · '+esc(q.reason)+(q.decision?' · '+esc(q.decision):'')+(data.manager&&q.status==='pending'?button('검토','data-request="'+esc(q.id)+'"'):'')+((q.status!=='pending'||data.manager)&&q.user_id===data.userId?button(q.status==='pending'?'내 요청 보기':'제출 내역','data-request-view="'+esc(q.id)+'"'):'')+'</div>').join('')+'</article>';}).join('')+'</section>';}
  function statistics(){return '<section class="att-stats"><div class="att-toolbar"><h4>월별 통계</h4>'+button('CSV 다운로드','data-csv')+'</div><small>선택한 직원의 한 달 전체 기록입니다. 근무·휴무 필터와 관계없이 집계합니다.</small><div class="att-table-wrap"><table><thead><tr><th>직원</th><th>근태 기록(건)</th><th>실제 근무</th><th>확인된 계획 초과</th><th>확인된 휴무일 근무</th><th>확인 대기</th><th>기록 확인 필요</th></tr></thead><tbody>'+data.stats.filter(t=>!user||t.userId===user).map(visibleStats).map(t=>'<tr><th>'+esc(t.name)+'</th><td>'+t.days+'</td><td>'+minutes(t.minutes)+'</td><td>'+minutes(t.overtime)+'</td><td>'+minutes(t.holiday)+'</td><td>'+t.pending+'</td><td>'+t.needsCheck+(t.running?'<small class="att-running-note">근무 중 '+t.running+'건</small>':'')+'</td></tr>').join('')+'</tbody></table></div><small>근무 중인 기록은 확인 대기·기록 확인 필요 건수에서 제외합니다. 예정 종료 후 미퇴근 기록은 확인 필요로 표시하며, 퇴근 전 기록은 근무시간 합계에서 제외합니다. 야간·월말 근무도 출근일에 집계합니다. 계획 초과 시간은 근무표 대비 계산값이며, 수당은 별도로 정산합니다.</small></section>';}
  const leaveStates={pending:'승인 대기',approved:'승인 완료',rejected:'반려',withdrawn:'신청 취소',cancel_pending:'취소 승인 대기',cancelled:'휴가 취소'};
  const ownLeave=(id,date,source=data)=>source?.leaves?.find(l=>l.userId===id&&l.date===date&&['approved','cancel_pending'].includes(l.status));
  const sharedLeave=(id,date,source=data)=>source?.roster?.days.find(r=>r.userId===id&&r.date===date)?.leave;
  const leaveLabel=(id,date,source=data)=>ownLeave(id,date,source)?.label||sharedLeave(id,date,source)?.label||'휴가';
  function dayLeaveButtons(leaves,id){
   const groups=new Map(leaves.filter(row=>row.userId===id).map(row=>[row.groupId,row]));
   return [...groups.values()].map(row=>{
    const status=leaveStates[row.status]||'';
    const label=groups.size>1?'휴가 상세 · '+row.label+(status?' · '+status:''):'휴가 상세';
    return button(esc(label),'data-day-leave-group="'+esc(row.groupId)+'" aria-label="'+
     esc(row.date+' '+name(id)+' '+row.label+(status?' '+status:'')+' 휴가 상세')+'"');
   }).join('');
  }
  function leavePanel(){
   if(!data.leaveEnabled)return '';
   const groups=new Map();
   for(const leave of data.leaves||[]){
    if(!groups.has(leave.groupId))groups.set(leave.groupId,[]);
    groups.get(leave.groupId).push(leave);
   }
   const awaitsReview=leave=>leave.status==='pending'||leave.status==='cancel_pending';
   const rows=[...groups.values()],waiting=rows.filter(group=>awaitsReview(group[0]));
   const key=leavePanelKey(),onlyPending=pendingLeaveViews.has(key),open=leavePanelStates.get(key)??!!waiting.length;
   const visible=onlyPending?waiting:rows;
   return '<section class="att-leave-panel"><details '+(open?'open':'')+'><summary>휴가 신청·처리 내역 · '+rows.length+'건'+(waiting.length?' · 확인 대기 '+waiting.length+'건':'')+'</summary>'+
    '<label class="att-check att-leave-filter"><input type="checkbox" data-leave-pending-only '+(onlyPending?'checked':'')+'> 확인 대기만</label><div data-leave-filter-result role="status"></div>'+
    '<div class="att-leave-list">'+(visible.map(group=>{
     const leave=group[0],action=data.manager&&!data.monthClosed&&awaitsReview(leave)?'검토':'상세';
     return '<article><div><b>'+esc(name(leave.userId))+' · '+esc(leave.label)+'</b><small>'+group.map(x=>x.date.slice(5)).join(', ')+'</small></div>'+
      '<span class="att-leave-state '+leave.status+'">'+leaveStates[leave.status]+'</span>'+button(action,'data-leave-group="'+esc(leave.groupId)+'"')+'</article>';
    }).join('')||'<p>'+(onlyPending?'확인 대기인 휴가 내역이 없습니다.':'이 달의 휴가 내역이 없습니다.')+'</p>')+'</div></details></section>';
  }
  function leaveStatistics(){if(!data.leaveEnabled)return '';return '<details class="att-leave-stats"><summary>월별 휴무·휴가 통계</summary><div class="att-table-wrap"><table><thead><tr><th>직원</th><th>일반 휴무</th><th>휴가 합계</th><th>연차·반차</th><th>병가</th><th>기타</th><th>휴가 시간</th><th>대기 날짜</th></tr></thead><tbody>'+(data.leaveStats||[]).filter(t=>!user||t.userId===user).map(t=>'<tr><th>'+esc(t.name)+'</th><td>'+t.holidayDays+'일</td><td>'+t.leaveDays+'일</td><td>'+t.annualDays+'일</td><td>'+t.sickDays+'일</td><td>'+t.otherDays+'일</td><td>'+minutes(t.leaveMinutes)+'</td><td>'+t.pending+'일</td></tr>').join('')+'</tbody></table></div><small>승인된 휴가만 집계합니다. 반차는 0.5일이며 시간은 원래 근무표와 실제 근무할 시간의 차이입니다. 취소 승인 전까지는 휴가로 집계합니다. 연차 부여·잔여는 상단 메뉴에서 확인합니다. 급여는 별도로 정산합니다.</small></details>';}
  function mountLeaveEstimate(editor,source,members,d){
   const section=document.createElement('details');section.className='att-allowance-unmatched';
   section.innerHTML='<summary>연차 부여 예정과 산정 근거</summary><div class="att-form-grid"><label>직원<select name="estimateWorker"><option value="">직원 선택</option>'+members.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+'</option>').join('')+'</select></label>'+
    '<label>부여 기준<select name="estimateMode"><option value="statutory">법정 적용 확인 · 입사일 기준</option><option value="clinic">병원 자체 부여 기준</option></select></label>'+
    input('기준일','estimateDay',day(),'date')+input('확인한 월 개근 개월 수','estimateMonths','','number','min="0" max="11" step="1"')+
    '<label><input type="checkbox" name="estimateApplicable"> 법정 적용과 저장된 근무 기준을 확인했습니다</label><label><input type="checkbox" name="estimateQualified"> 직전 1년 출근율 80% 이상을 확인했습니다</label>'+
    input('병원 기준으로 확인한 일수','estimateClinicDays','','number','min="0" max="366" step="0.5"')+'</div><p role="status" data-estimate-guide></p>'+button('선택한 직원의 부여 양식에 넣기','data-estimate-use')+button('출근율 확인 자료 조회','data-estimate-evidence')+'<div data-estimate-evidence-result role="status"></div>';
   editor.querySelector('.att-allowance-rows').before(section);
   const named=name=>section.querySelector('[name="'+name+'"]'),guide=section.querySelector('[data-estimate-guide]'),apply=section.querySelector('[data-estimate-use]');
   const evidenceButton=section.querySelector('[data-estimate-evidence]'),evidenceResult=section.querySelector('[data-estimate-evidence-result]');let candidate=null,evidenceQuery='',evidenceTicket=0;
   function update(){
    const id=named('estimateWorker').value,mode=named('estimateMode').value,asOf=named('estimateDay').value;
    const profile=source.profiles?.find(x=>x.userId===id);
    const result=profile&&asOf&&g.ClinicStaffEssentials.leaveEstimate(profile.joined,asOf,named('estimateMonths').value);
    const clinic=mode==='clinic';
    const query=clinic||!result||!id?'':'/attendance?settings=leave-evidence&userId='+encodeURIComponent(id)+'&from='+(result.first?profile.joined:result.priorFrom)+'&to='+(result.first?asOf:result.priorTo);
    if(query!==evidenceQuery){evidenceQuery=query;evidenceTicket++;evidenceButton.disabled=false;evidenceResult.replaceChildren();}
    evidenceButton.hidden=!query;
    for(const name of ['estimateApplicable','estimateQualified','estimateMonths'])named(name).closest('label').hidden=clinic;
    named('estimateClinicDays').closest('label').hidden=!clinic;
    candidate=null;apply.disabled=true;
    if(!id){guide.textContent='먼저 부여할 직원을 선택하세요.';return;}
    if(clinic){
     const input=named('estimateClinicDays');
     guide.textContent='병원에서 확정한 일수를 기존 부여 양식에 넣습니다. 사용 기간을 확인하세요.';
     if(input.value!==''&&input.checkValidity())candidate={id,days:Number(input.value),reason:'병원 자체 부여 기준'};
    }else{
     if(!result||profile.kind!=='employee'||profile.weeklyHours<15){guide.textContent='입사일이나 주당 근무 기준을 확인해주세요. 개별 기준이 필요한 경우 병원 자체 부여 기준을 선택하세요.';return;}
     const months=named('estimateMonths'),qual=named('estimateQualified'),eligible=named('estimateApplicable').checked;
     months.closest('label').hidden=!result.first&&qual.checked;qual.closest('label').hidden=result.first;months.max=result.first?result.cap:12;
     if(result.first){
      guide.textContent='입사 첫해 · 확인 가능한 개근 최대 '+result.cap+'개월 · 다음 기준일 '+result.next;
      if(eligible&&months.value!==''&&months.checkValidity()&&Number(months.value)<=result.cap&&result.days>0)candidate={...result,id,reason:'입사일 기준, 확인한 월 개근 '+months.value+'개월'};
     }else{
      guide.textContent='입사일 기준 최대 '+result.cap+'일 · 다음 확인일 '+result.next;
      if(eligible&&qual.checked)candidate={...result,days:result.cap,id,reason:'입사일 기준, 직전 근속연도 출근율 확인'};
      else {
       guide.textContent+=' · 출근율이 80% 미만이면 직전 근속연도의 확인한 개근 월수를 입력하세요.';
       if(eligible&&months.value!==''&&months.checkValidity()&&Number(months.value)>0)candidate={...result,days:Number(months.value),id,reason:'직전 근속연도 출근율 80% 미만 · 확인한 월 개근 '+months.value+'개월'};
      }
     }
    }
    apply.disabled=!candidate;
   }
   evidenceButton.onclick=async()=>{
    if(!evidenceQuery)return;
    const ticket=++evidenceTicket;evidenceButton.disabled=true;evidenceResult.textContent='승인된 휴가를 조회하고 있습니다.';
    try{
     const r=await a.request(evidenceQuery);
     if(ticket!==evidenceTicket||!section.isConnected)return;
     const labels={maternity:'출산전후휴가',parental:'육아휴직',partner:'배우자 출산전후휴가',family:'가족돌봄휴가',reduced:'근로시간 단축'};
     const periods=r.leavePeriods||[];
     evidenceResult.innerHTML='<p>'+esc(r.from)+' ~ '+esc(r.to)+'</p>'+(!r.items.length?(periods.length?'':'<p>연결된 휴가·휴직 기록이 없습니다.</p>'):'<p>'+Object.entries(labels).map(([key,label])=>{const days=r.items.filter(x=>x.category===key);return days.length?esc(label)+' '+days.length+'일'+(key==='reduced'?' · '+days.reduce((n,x)=>n+x.minutes,0)+'분':''):'';}).filter(Boolean).join(' / ')+'</p><small>출근으로 보는 기간과 적용 요건을 확인한 후 위의 출근율·개근에 반영하세요.</small>')+(periods.length?'<h5>산정 기간에 포함된 장기 휴직</h5>'+periods.map(p=>'<p>'+esc((periodLeaveTypes[p.category]||p.category)+' · '+p.from+' ~ '+p.to+' · '+(p.countsAsAttendance?'출근으로 보는 기간':'출근율 처리 별도 확인'))+'</p>').join('')+'<small>표시된 기간과 실제 소정근로일을 대조한 뒤 부여 일수를 확인해주세요.</small>':'')+((r.absences||[]).length?'<details><summary>확정된 미출근 · '+r.absences.length+(r.absences.some(x=>x.remainingWork)?'건':'일')+'</summary>'+r.absences.map(x=>'<p>'+esc(x.date+' · '+x.label+(x.remainingWork?' · 남은 근무 '+leaveRange(x.date,x.remainingWork.startAt,x.remainingWork.endAt)+' · '+x.remainingWork.minutes+'분':''))+'</p>').join('')+'</details>':'');
    }catch(error){if(ticket===evidenceTicket&&section.isConnected)evidenceResult.textContent=error.message||'조회하지 못했습니다. 다시 조회해주세요.';}
    finally{if(section.isConnected&&ticket===evidenceTicket)evidenceButton.disabled=false;}
   };
   section.addEventListener('change',update);section.addEventListener('input',update);
   apply.onclick=()=>{
    if(!candidate)return;
    const rows=[...editor.querySelectorAll('[data-allowance-row]')],selected=rows.find(row=>row.dataset.allowanceRow===candidate.id);
    if(!selected)return;
    if(rows.some(row=>row!==selected&&row.querySelector('[data-allowance-chosen]').checked&&row.querySelector('[data-base]').value!=='')){
     guide.textContent='다른 직원의 일수가 입력되어 있습니다. 기존 내용을 저장하거나 선택을 정리한 뒤 넣어주세요.';return;
    }
    for(const row of rows)row.querySelector('[data-allowance-chosen]').checked=row===selected;
    const value=name=>editor.querySelector('[name="'+name+'"]');
    if(candidate.from){value('grantYear').value=candidate.from.slice(0,4);value('grantFrom').value=candidate.from;value('grantTo').value=candidate.to;}
    selected.querySelector('[data-base]').value=candidate.days;
    if(!value('grantReason').value.trim())value('grantReason').value=candidate.reason;
    guide.textContent='부여 양식에 넣었습니다. 사용 기간과 일수를 확인하고 저장하세요.';d.refresh();
   };
   update();
  }
  function allowanceDialog(linked=false){
   const k=epoch;let source=null,sourceYear='',sourceFresh=false,reading=false,editing=false,rechecking=false,old=null,year=month.slice(0,4),latest=null,listScroll=0,savedNotice=false,allowanceUser=user;
   const d=show(data.manager?'연차 부여·잔여 관리':'내 연차·잔여 확인','<div class="att-toolbar"><label>조회 연도<input name="allowanceYear" data-dirty-ignore type="number" min="2000" max="2199" value="'+year+'"></label>'+button('다시 조회','data-allowance-refresh')+'</div><p data-allowance-state role="status"></p><div data-allowance-content></div><div data-allowance-editor hidden></div>',async()=>{await send({action:'allowance.save',revision:source.revision,accounts:drafts()});});
   if(!d)return;d.classList.add('att-allowance-dialog');const content=d.querySelector('[data-allowance-content]'),editor=d.querySelector('[data-allowance-editor]'),yearInput=d.querySelector('[name=allowanceYear]'),state=d.querySelector('[data-allowance-state]'),submit=d.querySelector('[type=submit]');
   if(linked===true){
    d.querySelector('[data-close]').textContent=returnLabel();
    d.onReturn=()=>returnPersonnel();
   }
   const canEditList=()=>sourceFresh&&!reading&&!busy&&!preparingGrant;
   let activeGrant=null,preparingGrant=false;
   const grantKey=account=>JSON.stringify([year,account?.id||'']);
   const grantFields=()=>[...editor.querySelectorAll('[name]')];
   const grantValues=()=>Object.fromEntries(grantFields().map(input=>[input.name,input.type==='checkbox'?input.checked:input.value]));
   const grantBasis=result=>({accounts:result.accounts,carrySources:result.carrySources||[]});
   const accountMatches=(result,draft)=>result.accounts.filter(row=>draft.id?row.id===draft.id:
    row.userId===draft.userId&&row.from<=draft.to&&row.to>=draft.from);
   const carryMatch=(result,draft)=>result.carrySources?.find(row=>row.id===draft.carrySourceId&&row.userId===draft.userId);
   const carryStamp=row=>row&&[row.id,row.from,row.to,row.remaining];
   const accountStamp=row=>[row.id,row.year,row.from,row.to,row.base,row.carry,row.adjustment,row.remaining,row.employmentScope,row.carrySourceId,row.disposition];
   function grantChanged(draft,before,after){
    return !fieldEqual(accountMatches(before,draft).map(accountStamp),accountMatches(after,draft).map(accountStamp))||
     !fieldEqual(carryStamp(carryMatch(before,draft)),carryStamp(carryMatch(after,draft)));
   }
   function trackGrantDraft(){
    if(!activeGrant)return;
    const values=grantValues(),changed=!fieldEqual(values,activeGrant.initial);
    activeGrant.values=values;
    if(changed)allowanceDrafts.set(activeGrant.key,activeGrant);
    else allowanceDrafts.delete(activeGrant.key);
    const discard=editor.querySelector('[data-allowance-discard]');
    discard.hidden=!changed;discard.disabled=busy;
   }
   const syncListActions=()=>{
    for(const button of content.querySelectorAll('[data-allowance-new],[data-allowance-edit],[data-allowance-settlement-review]'))button.disabled=!canEditList();
   };
   const memberName=id=>source?.members.find(m=>m.id===id)?.name||'직원',field=n=>editor.querySelector('[name="'+n+'"]'),value=n=>field(n)?.value||'';
   const allowanceRows=()=>[...editor.querySelectorAll('[data-allowance-row]')].filter(r=>r.querySelector('[data-allowance-chosen]').checked);
   const carryChanged=r=>Number(r.querySelector('[data-carry]').value)!==(old?.carry||0)||(r.querySelector('[data-carry-source]')?.value||'')!==(old?.carrySourceId||'');
   function requireCarry(r){
    const profile=source.profiles.find(p=>p.userId===r.dataset.allowanceRow),period=employmentAt(profile,value('grantFrom'));
    return (old?!!old.employmentScope:!!profile?.priorEmployments?.length&&!!period&&period.joined>profile.priorEmployments[0].left)&&Number(r.querySelector('[data-carry]').value)>0;
   }
   const days=n=>esc(n)+'일',line=x=>x?x.from+' ~ '+x.to+' · 기본 '+x.base+' / 이월 '+x.carry+' / 조정 '+x.adjustment+'일':'미등록';
   const settling=()=>!!old&&['pay','carry'].includes(value('disposition'))&&value('disposition')!==old.disposition?.choice;
   function proposedRemaining(){
    const row=allowanceRows()[0];
    if(!row||!settling()||value('grantFrom')!==old.from||value('grantTo')!==old.to)return null;
    const total=['base','carry','adjustment'].reduce((n,key)=>n+Number(row.querySelector('[data-'+key+']').value)-old[key],old.remaining);
    return Number(total.toFixed(4));
   }
   function drafts(){
    if(rechecking)return [{id:old.id,userId:old.userId,recheckSettlement:true,expectedRemaining:old.remaining,expectedChoice:old.disposition.choice,expectedDate:old.disposition.date,reason:value('grantReason').trim(),...(old.settlement.state==='legacy'?{settledDays:Number(value('settledDays'))}:{})}];
    const remaining=proposedRemaining();
    return allowanceRows().map(r=>({id:old?.id||'',userId:r.dataset.allowanceRow,year:value('grantYear'),from:value('grantFrom'),to:value('grantTo'),base:Number(r.querySelector('[data-base]').value),carry:Number(r.querySelector('[data-carry]').value),adjustment:Number(r.querySelector('[data-adjustment]').value),reason:value('grantReason').trim(),...(r.querySelector('[data-carry-source]')?{carrySourceId:r.querySelector('[data-carry-source]').value,confirmCarry:r.querySelector('[data-carry-confirm]').checked}:{}),...(field('disposition')?{disposition:value('disposition'),dispositionDate:value('dispositionDate'),...(remaining===null?{}:{expectedRemaining:remaining}),...(settling()&&value('actualSettlementDays')!==''?{settledDays:Number(value('actualSettlementDays'))}:{})}:{})}));
   }
   function changed(){return !old||drafts().some(x=>['year','from','to','base','carry','adjustment'].some(key=>x[key]!==old[key])||!!x.carry&&(x.carrySourceId||'')!==(old.carrySourceId||'')||field('disposition')&&(x.disposition!==(old.disposition?.choice||'review')||x.dispositionDate!==(old.disposition?.date||'')));}
   d.canSave=()=>{
    if(!editing||!canEditList()||!source||!value('grantReason').trim())return false;
    if(rechecking)return old.settlement.state==='changed'||old.settlement.state==='legacy'&&!!value('settledDays')&&field('settledDays').checkValidity();
    return drafts().length>0&&changed()&&(!settling()||!!value('dispositionDate')&&(!value('actualSettlementDays')||field('actualSettlementDays').checkValidity()))&&allowanceRows().every(r=>[...r.querySelectorAll('input[type=number]')].every(x=>x.value!==''&&x.checkValidity())&&(!requireCarry(r)||!!r.querySelector('[data-carry-source]')?.value&&(!carryChanged(r)||!r.querySelector('[data-carry-source]').selectedOptions[0]?.disabled&&r.querySelector('[data-carry-confirm]').checked)));
   };
   d.updateFields=()=>{submit.hidden=!editing;yearInput.disabled=busy||editing||reading;d.querySelector('[data-allowance-refresh]').disabled=busy||reading||editing;syncListActions();
    if(rechecking)field('settledDays').disabled=busy||old.settlement.state!=='legacy';
    const preview=editor.querySelector('[data-allowance-settlement-preview]'),projected=proposedRemaining();
    if(preview){preview.hidden=projected===null;preview.textContent=projected===null?'':value('actualSettlementDays')!==''?'현재 잔여 '+projected+'일 · 실제 처리 '+value('actualSettlementDays')+'일':'이번 처리 시 보존할 잔여 '+projected+'일';}
    const actual=editor.querySelector('[data-allowance-settlement-actual]');
    if(actual){actual.hidden=!settling();field('actualSettlementDays').disabled=busy||!settling();}
    editor.querySelectorAll('[data-allowance-row]').forEach(r=>{const selected=r.querySelector('[data-allowance-chosen]').checked;r.querySelector('[data-allowance-chosen]').disabled=busy||!!old;r.querySelector('.att-form-grid').hidden=!selected;r.querySelectorAll('input[type=number]').forEach(x=>{x.required=selected;x.disabled=busy||!selected;});const carry=r.querySelector('[data-carry-panel]');if(carry){const visible=selected&&requireCarry(r);r.querySelector('[data-carry]').step=visible?'0.0001':'0.5';carry.hidden=!visible;carry.querySelectorAll('select,input').forEach(x=>x.disabled=busy||!visible);}});
    trackGrantDraft();
   };
   const settlementLabel=x=>x?.choice==='pay'?'지급':x?.choice==='carry'?'이월':'';
   function settlementDetails(account){
    const s=account.settlement;if(!s)return '';
    const label=settlementLabel(account.disposition);
    if(s.state==='legacy')return '<p data-allowance-settlement-status>기존 '+label+' 당시 일수 미기록</p><p>현재 잔여 '+days(s.remaining)+'</p>';
    const status=s.state==='changed'?' · 정산 재확인 필요':s.state==='reviewed'?' · 차이 확인 완료':'';
    return '<p data-allowance-settlement-status>'+esc(label)+' 당시 '+days(s.days)+' / 현재 잔여 '+days(s.remaining)+
     (s.difference?' · 차이 '+(s.difference>0?'+':'')+days(s.difference):'')+status+'</p>';
   }
   const historySettlement=x=>x?.disposition?(settlementLabel(x.disposition)+' '+x.disposition.date+(Number.isFinite(x.disposition.days)?' · 당시 '+x.disposition.days+'일':' · 당시 일수 미기록')+(x.dispositionReview?' · 재확인 잔여 '+x.dispositionReview.remaining+'일':'')):'';
   function settlementHistory(before,after){
    const previous=historySettlement(before),current=historySettlement(after);
    return previous===current?'':'<br>'+esc([previous,current].filter(Boolean).join(' → '));
   }
   function draw(){
    if(!source.manager||!source.members.some(m=>m.id===allowanceUser))allowanceUser='';
    const visible=row=>!allowanceUser||row.userId===allowanceUser;
    const accounts=source.accounts.filter(visible),unallocated=source.unallocated.filter(visible);
    const employeeFilter=source.manager?'<label>직원<select data-allowance-user><option value="">전체 직원</option>'+
     source.members.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===allowanceUser?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label>':'';
    content.innerHTML='<div class="att-actions">'+employeeFilter+(source.manager?button('연차 부여','data-allowance-new','att-primary')+(allowanceDrafts.has(grantKey(null))?' <small>작성 중</small>':''):'')+
     '</div><p>승인된 연차·반차를 사용일과 재직 차수에 맞춰 연결합니다. 승인된 예정 휴가도 차감하며, 취소 승인 시 복원됩니다.</p><div class="att-allowance-list">'+accounts.map(x=>'<article><div class="att-toolbar"><div><b>'+esc(memberName(x.userId))+'</b><small>'+esc(x.year)+'년 · '+esc(x.from)+' ~ '+esc(x.to)+(x.priorEmployment?' · 이전 재직':'')+(x.periodStatus==='expired'?' · 기간 종료':x.periodStatus==='upcoming'?' · 사용 기간 전':'')+'</small></div>'+(source.manager?button('부여 내역 수정','data-allowance-edit="'+esc(x.id)+'"')+(allowanceDrafts.has(grantKey(x))?' <small>작성 중</small>':''):'')+'</div><div class="att-allowance-numbers"><span>부여 <b>'+days(x.total)+'</b></span><span>승인 사용·예정 <b>'+days(x.used)+'</b></span><span>승인 대기 <b>'+days(x.pending)+'</b></span><span class="'+(x.remaining<0?'att-allowance-over':'')+'">'+(x.periodStatus==='expired'?'기간 종료 미사용':'잔여')+' <b>'+days(x.remaining)+'</b>'+(x.remaining<0?' · 부여 초과':'')+'</span></div><small>기본 '+days(x.base)+' · 이월 '+days(x.carry)+' · 조정 '+days(x.adjustment)+(x.transferred?' · 승계한 일수 '+days(x.transferred):'')+(x.carrySourceId?' · 이전 재직 잔여 승계 확인':'')+((x.periodStatus==='expired'||x.priorEmployment)?' · 미사용 '+({carry:'이월 확인',pay:'지급 확인'}[x.disposition?.choice]||'확인 대기')+(x.disposition?.date?' '+esc(x.disposition.date):''):'')+'</small>'+settlementDetails(x)+(source.manager&&['legacy','changed'].includes(x.settlement?.state)?button(x.settlement.state==='legacy'?'당시 일수 확인':'정산 차이 확인','data-allowance-settlement-review="'+esc(x.id)+'"'):'')+'<details><summary>부여·조정 이력</summary>'+[...(x.history||[])].reverse().map(h=>'<p><b>'+esc(local(h.at).replace('T',' '))+' · '+esc(h.by)+'</b><br>'+esc(h.reason)+'<br>'+esc(h.before?line(h.before)+' → '+line(h.after):line(h.after))+settlementHistory(h.before,h.after)+'</p>').join('')+'</details></article>').join('')+'</div>'+(!accounts.length?'<p>'+(allowanceUser?'선택한 직원에게 이 연도에 부여된 연차가 없습니다.':'조회 연도에 부여된 연차가 없습니다.')+'</p>':'')+(unallocated.length?'<div class="att-allowance-unmatched"><b>부여 기간에 연결되지 않은 연차</b>'+unallocated.map(x=>'<p>'+esc(memberName(x.userId))+' · 승인 사용·예정 '+days(x.used)+' · 대기 '+days(x.pending)+'</p>').join('')+'<small>해당 사용 날짜를 포함하도록 연차를 부여하면 자동 연결됩니다. 기존 휴가 기록은 유지됩니다.</small></div>':'')+'<small>일반 휴무·병가·기타 휴가는 차감하지 않습니다. 승인 대기는 별도 표시하며, 연차 발생일수·이월일수는 관리자가 확정해 입력합니다.</small>';
    const filter=content.querySelector('[data-allowance-user]');
    if(filter)filter.onchange=()=>{
     allowanceUser=filter.value;draw();
     content.querySelector('[data-allowance-user]')?.focus({preventScroll:true});
    };
    content.querySelector('[data-allowance-new]')?.addEventListener('click',()=>void openGrant(null));
    content.querySelectorAll('[data-allowance-edit]').forEach(b=>b.onclick=()=>void openGrant(source.accounts.find(x=>x.id===b.dataset.allowanceEdit)));
    content.querySelectorAll('[data-allowance-settlement-review]').forEach(b=>b.onclick=()=>editSettlement(source.accounts.find(x=>x.id===b.dataset.allowanceSettlementReview)));
    syncListActions();
   }
   function focusGrant(account){
    const control=account?content.querySelector('[data-allowance-edit="'+CSS.escape(account.id)+'"]'):content.querySelector('[data-allowance-new]');
    (control||d.querySelector('[data-allowance-refresh]'))?.focus({preventScroll:true});
   }
   async function openGrant(account){
    if(!canEditList()||!source?.manager)return;
    if(!account&&!g.ClinicStaffEssentials?.leaveEstimate&&g.ClinicLazyModules){
     preparingGrant=true;
     syncListActions();
     state.textContent='연차 부여 화면을 불러오는 중입니다.';
     try{
      await g.ClinicLazyModules.ensure('attendance-allowance');
      if(!g.ClinicStaffEssentials?.leaveEstimate)throw Error('연차 산정 화면을 불러오지 못했습니다.');
     }catch{
      if(valid(k)&&dialog===d)state.textContent='연차 부여 화면을 불러오지 못했습니다. 같은 버튼에서 다시 시도해주세요.';
      return;
     }finally{
      preparingGrant=false;
      if(valid(k)&&dialog===d)syncListActions();
     }
     if(!valid(k)||dialog!==d||editing||!canEditList()||!source?.manager)return;
    }
    if(!allowanceDrafts.has(grantKey(account))){edit(account);return;}
    await read();
    if(!valid(k)||dialog!==d||!canEditList()||!source?.manager)return;
    const current=account&&source.accounts.find(row=>row.id===account.id&&row.userId===account.userId);
    if(account&&!current){
     state.textContent='이 연차 부여 내역을 찾지 못했습니다. 최신 목록을 확인해주세요.';focusGrant(account);return;
    }
    edit(current);
   }
   function editSettlement(account){
    if(!canEditList())return;
    listScroll=d.scrollTop;savedNotice=false;state.textContent='';old=account;editing=true;rechecking=true;latest=null;content.hidden=true;editor.hidden=false;
    editor.innerHTML='<div class="att-toolbar"><b>'+esc(memberName(account.userId))+' · 연차 정산 확인</b>'+button('목록으로','data-allowance-back')+'</div>'+
     '<div data-allowance-settlement-compare></div><div data-allowance-settlement-manual>'+input('기존 지급·이월 당시 일수','settledDays','','number','min="0" max="366" step="0.0001"')+
     '<small>당시 급여대장이나 이월 기록에서 확인한 일수를 입력하세요.</small></div><label>확인 사유<textarea name="grantReason" maxlength="500" required></textarea></label>';
    bindBack();updateSettlementEditor();d.resetDirty();
   }
   function updateSettlementEditor(){
    editor.querySelector('[data-allowance-settlement-compare]').innerHTML='<p>'+esc(settlementLabel(old.disposition)+' 처리일 '+old.disposition.date)+'</p>'+settlementDetails(old);
    const legacy=old.settlement.state==='legacy';editor.querySelector('[data-allowance-settlement-manual]').hidden=!legacy;field('settledDays').disabled=!legacy;field('settledDays').required=legacy;
   }
   function bindBack(){
    editor.querySelector('[data-allowance-back]').onclick=async()=>{
     if(!valid(k)||dialog!==d||busy)return;
     if(!rechecking){
      const account=old;
      trackGrantDraft();returnToList();draw();focusGrant(account);return;
     }
     if(d.dataset.dirty==='true'&&!await g.ClinicDialog.confirm({message:'작성한 연차 내용을 닫을까요?',confirmLabel:'입력 닫기',valid:()=>valid(k)&&dialog===d}))return;
     if(valid(k)&&dialog===d)returnToList();
    };
   }
   function edit(account){
    if(!canEditList())return;
    listScroll=d.scrollTop;savedNotice=false;state.textContent='';old=account;editing=true;rechecking=false;latest=null;content.hidden=true;editor.hidden=false;d.querySelector('[data-conflict]').replaceChildren();d.conflicted=false;
    const members=account?source.members.filter(m=>m.id===account.userId):source.members.filter(m=>m.status==='active'),initial=allowanceUser||user||source.userId;
    editor.innerHTML='<div class="att-toolbar"><b>'+(account?'부여 내역 수정':'연차 부여')+'</b>'+button('목록으로','data-allowance-back')+'</div><div class="att-form-grid">'+input('부여 연도','grantYear',account?.year||year,'number','min="2000" max="2199" required')+input('사용 시작일','grantFrom',account?.from||year+'-01-01','date','required')+input('사용 종료일','grantTo',account?.to||year+'-12-31','date','required')+'</div>'+(account?'':'<div class="att-actions">'+button('직원 전체 선택','data-allowance-all')+button('전체 해제','data-allowance-none')+'</div><div class="att-form-grid">'+input('선택 직원에 넣을 기본 일수','bulkDays','','number','min="0" max="366" step="0.5"')+button('선택 직원에 입력','data-allowance-fill')+'</div>')+'<div class="att-allowance-rows">'+members.map(m=>'<div data-allowance-row="'+esc(m.id)+'"><label class="att-check"><input type="checkbox" name="chosen-'+esc(m.id)+'" data-allowance-chosen '+(account||m.id===initial?'checked':'')+' '+(account?'disabled':'')+'>'+esc(m.name)+'</label><div class="att-form-grid">'+input('기본(일)','base-'+m.id,account?.base??'','number','data-base min="0" max="366" step="0.5"')+input('확정 이월(일)','carry-'+m.id,account?.carry??0,'number','data-carry min="0" max="366" step="0.5"')+input('추가·감액 조정(일)','adjust-'+m.id,account?.adjustment??0,'number','data-adjustment min="-366" max="366" step="0.5"')+'</div></div>').join('')+'</div>'+((account?.periodStatus==='expired'||account?.priorEmployment)?'<div class="att-form-grid"><label>미사용분 처리<select name="disposition">'+Object.entries({review:'확인 대기',carry:'이월 완료',pay:'지급 완료'}).map(([key,label])=>'<option value="'+key+'" '+(account.disposition?.choice===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+input('실제 처리일','dispositionDate',account.disposition?.date||'','date','max="'+day()+'"')+'</div><p data-allowance-settlement-preview hidden></p><details data-allowance-settlement-actual hidden><summary>실제 처리 일수가 다를 때</summary>'+input('지급·이월한 일수','actualSettlementDays','','number','min="0" max="366" step="0.0001"')+'</details>':'')+'<label>부여·조정 사유<textarea name="grantReason" maxlength="500" required></textarea></label><small>이월은 자동 계산하지 않습니다. 병원에서 확정한 이월일수를 입력하세요. 사용 기간이 겹치면 중복 부여되지 않습니다.</small>';
    bindBack();
    editor.querySelector('[data-allowance-all]')?.addEventListener('click',()=>{editor.querySelectorAll('[data-allowance-chosen]').forEach(c=>c.checked=true);d.refresh();});editor.querySelector('[data-allowance-none]')?.addEventListener('click',()=>{editor.querySelectorAll('[data-allowance-chosen]').forEach(c=>c.checked=false);d.refresh();});
    editor.querySelector('[data-allowance-fill]')?.addEventListener('click',()=>{const n=field('bulkDays');if(n.value===''||!n.checkValidity()){n.reportValidity();return;}editor.querySelectorAll('[data-allowance-row]').forEach(r=>{if(r.querySelector('[data-allowance-chosen]').checked)r.querySelector('[data-base]').value=n.value;});d.refresh();});
    for(const row of editor.querySelectorAll('[data-allowance-row]')){
     const id=row.dataset.allowanceRow,profile=source.profiles.find(p=>p.userId===id);
     if(!profile?.priorEmployments?.length)continue;
     const choices=(source.carrySources||[]).filter(x=>x.userId===id&&x.id!==account?.id);
     if(account?.carrySourceId&&!choices.some(x=>x.id===account.carrySourceId))choices.push({id:account.carrySourceId,from:'기존 선택 내역'});
     row.insertAdjacentHTML('beforeend','<div data-carry-panel hidden><label>승계할 이전 연차<select name="carry-source-'+esc(id)+'" data-carry-source><option value="">이전 부여 내역 선택</option>'+choices.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===account?.carrySourceId?'selected':'')+'>'+esc(x.from+(x.to?' ~ '+x.to+' · 잔여 '+x.remaining+'일':''))+'</option>').join('')+'</select></label><label class="att-check"><input type="checkbox" name="carry-confirm-'+esc(id)+'" data-carry-confirm> 이전 재직 잔여와 승계 일수를 확인했습니다.</label></div>');
     for(const input of [row.querySelector('[data-carry]'),row.querySelector('[data-carry-source]')])input.addEventListener('input',()=>{row.querySelector('[data-carry-confirm]').checked=false;d.refresh();});
    }
    if(!account&&g.ClinicStaffEssentials?.leaveEstimate)mountLeaveEstimate(editor,source,members,d);
    bindGrantDraft(account);
    if(!account){let previousYear=value('grantYear');field('grantYear').addEventListener('change',()=>{const y=value('grantYear');if(/^\d{4}$/.test(y)){if(value('grantFrom')===previousYear+'-01-01')field('grantFrom').value=y+'-01-01';if(value('grantTo')===previousYear+'-12-31')field('grantTo').value=y+'-12-31';previousYear=y;}d.refresh();});}
    d.resetDirty();
   }
   function bindGrantDraft(account){
    const id=grantKey(account),cached=allowanceDrafts.get(id);
    activeGrant=cached||{key:id,basis:grantBasis(source),initial:grantValues()};
    for(const input of grantFields()){
     input.setAttribute('data-dirty-ignore','');
     if(cached&&Object.hasOwn(cached.values,input.name)){
      const saved=cached.values[input.name];
      if(input.type==='checkbox')input.checked=saved;
      else{
       if(saved&&input.hasAttribute('data-carry-source')&&![...input.options].some(option=>option.value===saved)){
        const unavailable=new Option('이전 선택 · 최신 목록에서 다시 선택해주세요.',saved);
        unavailable.disabled=true;input.append(unavailable);
       }
       input.value=saved;
      }
     }
    }
    editor.insertAdjacentHTML('beforeend',button('작성 내용 버리기','data-allowance-discard hidden'));
    editor.querySelector('[data-allowance-discard]').onclick=async()=>{
     const current=()=>valid(k)&&dialog===d&&activeGrant?.key===id&&!busy;
     if(!current()||!allowanceDrafts.has(id))return;
     const confirmed=await g.ClinicDialog.confirm({message:'이 연차 부여·조정의 작성 내용을 버릴까요?',confirmLabel:'작성 내용 버리기',destructive:true,valid:current});
     if(!confirmed||!current())return;
     allowanceDrafts.delete(id);returnToList();draw();focusGrant(account);
    };
    if(!cached)return;
    field('estimateMode')?.dispatchEvent(new Event('change',{bubbles:true}));
    if(drafts().some(draft=>grantChanged(draft,cached.basis,source))){
     d.conflicted=true;
     showAllowanceComparison(source,d.querySelector('[data-conflict]'),cached.basis);
    }
   }
   function returnToList(){editing=false;rechecking=false;old=null;latest=null;activeGrant=null;editor.hidden=true;editor.replaceChildren();content.hidden=false;d.querySelector('[data-conflict]').replaceChildren();d.conflicted=false;d.querySelector('[data-error]').textContent='';d.resetDirty();d.scrollTop=listScroll;}
   d.afterSave=async()=>{
    if(activeGrant)allowanceDrafts.delete(activeGrant.key);
    if(!rechecking)year=value('grantYear');
    yearInput.value=year;savedNotice=true;returnToList();await read();
   };
   async function read(){
    if(reading||editing||busy)return;
    const requestedYear=year;
    reading=true;sourceFresh=false;
    if(sourceYear!==requestedYear){source=null;sourceYear='';content.replaceChildren();}
    d.refresh();
    state.textContent=savedNotice?'저장했습니다. 연차 목록을 확인하고 있습니다.':'연차 내역을 확인하고 있습니다.';
    try{
     const result=await a.request('/attendance?settings=allowance&year='+requestedYear);
     if(!valid(k)||dialog!==d)return;
     source=result;sourceYear=requestedYear;sourceFresh=true;draw();
     state.textContent=savedNotice?'저장했습니다. 갱신된 잔여 일수를 확인하세요.':'';
     d.resetDirty();d.scrollTop=listScroll;
    }catch(e){
     if(!valid(k)||dialog!==d)return;
     const status=Number(e?.status||e?.statusCode||0);
     const temporary=!status||status===408||status===429||status>=500;
     if(!temporary){source=null;sourceYear='';content.replaceChildren();}
     const message=e?.message||'연차 내역을 불러오지 못했습니다.';
     state.textContent=(savedNotice?'연차 저장은 완료됐습니다. ':'')+message+(source?' · 이전 조회 결과를 읽기 전용으로 표시합니다.':'')+' 다시 조회해주세요.';
    }finally{
     if(valid(k)&&dialog===d){reading=false;d.refresh();}
    }
   }
   d.querySelector('[data-allowance-refresh]').onclick=()=>void read();yearInput.onchange=()=>{if(yearInput.checkValidity()&&/^\d{4}$/.test(yearInput.value)){year=yearInput.value;savedNotice=false;listScroll=0;void read();}};
   function showAllowanceComparison(r,box,previous=activeGrant?.basis||grantBasis(source)){
    latest=r;
    if(!r.manager){
     returnToList();source=r;sourceFresh=false;content.replaceChildren();
     state.textContent='연차 관리 권한을 확인해주세요.';return;
    }
    const accept=()=>{
     source.revision=latest.revision;
     if(activeGrant)activeGrant.basis=grantBasis(latest);
     if(old)old=latest.accounts.find(row=>row.id===old.id)||old;
     d.conflicted=false;box.replaceChildren();
    };
    if(rechecking){
     const account=r.accounts.find(x=>x.id===old.id);
     if(!account?.settlement){box.textContent='지급·이월 상태가 변경되었습니다. 목록에서 최신 상태를 확인해주세요.';return;}
     box.innerHTML='<b>최신 정산 내용</b>'+settlementDetails(account)+button('최신 일수로 비교','data-allowance-rebase');
     box.querySelector('[data-allowance-rebase]').onclick=()=>{accept();d.querySelector('[data-error]').textContent='최신 일수를 표시했습니다. 작성한 사유는 유지했습니다.';updateSettlementEditor();d.refresh();};
     return;
    }
    if(old&&settling()){
     const account=r.accounts.find(x=>x.id===old.id);
     if(!account){box.textContent='최신 연차 내역을 찾지 못했습니다.';return;}
     const prior=previous.accounts.find(row=>row.id===old.id)||old;
     box.innerHTML='<b>최신 연차 잔여</b><p>이전에 표시된 잔여 '+days(prior.remaining)+' → 현재 '+days(account.remaining)+'</p>'+settlementDetails(account)+button('최신 내역 확인 · 입력 유지','data-allowance-rebase');
     box.querySelector('[data-allowance-rebase]').onclick=()=>{accept();d.querySelector('[data-error]').textContent='최신 잔여에 맞춰 보존할 일수를 다시 표시했습니다.';d.refresh();};
     return;
    }
    if(old&&!r.accounts.some(account=>account.id===old.id)){
     box.textContent='최신 연차 내역을 찾지 못했습니다. 목록으로 돌아가 확인해주세요.';return;
    }
    const describe=(result,draft)=>accountMatches(result,draft).map(account=>line(account)+' · 잔여 '+account.remaining+'일').join('\n')||'미등록';
    const claims=drafts(),changedClaims=claims.filter(draft=>grantChanged(draft,previous,r));
    const rows=changedClaims.map(draft=>[memberName(draft.userId),describe(previous,draft),describe(r,draft),line(draft)]);
    const carryChanged=changedClaims.filter(draft=>!fieldEqual(carryStamp(carryMatch(previous,draft)),carryStamp(carryMatch(r,draft))));
    const carryLabel=row=>row?row.from+' ~ '+row.to+' · 잔여 '+row.remaining+'일':'확인할 내역 없음';
    for(const draft of carryChanged)rows.push([memberName(draft.userId)+' · 이전 연차',carryLabel(carryMatch(previous,draft)),carryLabel(carryMatch(r,draft)),days(draft.carry)]);
    box.innerHTML='<b>최신 부여 내역과 비교</b><p>입력 내용은 유지했습니다. 최신 내역을 확인한 후 저장할 수 있습니다.</p>'+
     (rows.length?comparison(rows,'기존 값','최신 값','작성한 내용'):'<p>선택한 부여 내역의 값은 같습니다.</p>')+
     button('최신 내역 확인 · 입력 유지','data-allowance-rebase');
    box.querySelector('[data-allowance-rebase]').onclick=()=>{
     accept();
     for(const draft of carryChanged){
      const confirm=field('carry-confirm-'+draft.userId);
      if(confirm)confirm.checked=false;
     }
     d.querySelector('[data-error]').textContent='작성 내용을 유지했습니다. 필요한 값을 확인한 뒤 저장하세요.';
     d.refresh();
    };
   }
   d.onConflict=()=>conflictLoad(d,async()=>{
    try{return await a.request('/attendance?settings=allowance&year='+(value('grantYear')||year)+(old?'&accountId='+encodeURIComponent(old.id):''));}
    catch(error){
     if(valid(k)&&dialog===d&&[401,403].includes(Number(error.status||error.statusCode))){
      returnToList();source=null;sourceYear='';sourceFresh=false;content.replaceChildren();
      state.textContent='연차 관리 권한을 확인해주세요.';
      return null;
     }
     throw error;
    }
   },(r,box)=>{if(r)showAllowanceComparison(r,box);});
   d.refresh();void read();
  }

  function lunchBreak({start,end}){
   if(!start||!end)return null;
   const date=day(start),lunch={start:utc(date+'T13:00'),end:utc(date+'T14:00')};
   return start<=lunch.start&&lunch.end<=end&&Date.parse(end)-Date.parse(start)>3600000?lunch:null;
  }
  function breakSummary(list){return (list||[]).map(b=>local(b.start).replace('T',' ')+' ~ '+local(b.end).replace('T',' ')).join('\n')||'구간 미등록';}
  function breakEditor(d,initial=[],bounds=()=>({start:utc(d.querySelector('[name=inAt]')?.value),end:utc(d.querySelector('[name=outAt]')?.value)}),checkout=false){
   const rest=d.querySelector('[name=breakMinutes]'),section=document.createElement('details');section.className='att-break-editor';section.open=initial.length>0;section.innerHTML='<summary>휴게 시작·종료 시각 · 선택 입력</summary><p>시각을 입력하면 총 휴게시간이 계산됩니다. 마지막 구간의 시각만 지우면 총 시간은 유지됩니다.</p><input type="hidden" name="breaks"><div data-break-rows></div>'+ '<div class="att-actions">'+button('휴게 구간 추가','data-break-add')+(checkout?button('휴게 없음(0분)','data-break-none'):'')+'</div><small data-break-total></small>';
   const label=rest.closest('label'),withoutRest=section.querySelector('[data-break-none]'),actions=withoutRest?.parentElement;
   let control=label;
   if(checkout){
    control=document.createElement('div');control.className='att-break-control';
    label.before(control);control.append(label);
   }
   control.after(section);
   const hidden=section.querySelector('[name=breaks]'),rows=section.querySelector('[data-break-rows]');let proposedLunch=false;
   function read(){return [...rows.children].map(r=>({start:utc(r.querySelector('[data-break-start]').value),end:utc(r.querySelector('[data-break-end]').value)}));}
   function sync(){const list=read(),limit=bounds(),errors=list.map(b=>!b.start||!b.end?'시작·종료 시각을 입력해주세요.':b.end<=b.start?'종료 시각은 시작보다 뒤여야 합니다.':!limit.end?'퇴근 시각을 입력한 뒤 휴게 구간을 확인해주세요.':limit.start&&b.start<limit.start||limit.end&&b.end>limit.end?'실제 근무시간 안의 휴게 구간을 입력해주세요.':'');
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)if(list[i].start&&list[i].end&&list[j].start&&list[j].end&&list[i].start<list[j].end&&list[j].start<list[i].end){errors[i]='다른 휴게 구간과 시간이 겹칩니다.';errors[j]=errors[i];}
    hidden.value=JSON.stringify(list);const valid=!errors.some(Boolean);if(list.length&&valid)rest.value=String(list.reduce((n,b)=>n+(Date.parse(b.end)-Date.parse(b.start))/60000,0));
    [...rows.children].forEach((row,i)=>{row.querySelector('[data-break-error]').textContent=errors[i];row.querySelectorAll('[data-break-start],[data-break-end]').forEach(x=>{x.setAttribute('aria-invalid',String(!!errors[i]));x.setCustomValidity(errors[i]);});});
    section.querySelector('[data-break-total]').textContent=list.length?(valid?'휴게 구간 합계 '+rest.value+'분':'표시된 휴게 구간을 수정해주세요. 합계는 유효한 구간으로만 갱신됩니다.'):'총 휴게시간 입력값을 유지합니다.';rest.readOnly=list.length>0&&!proposedLunch;
    if(withoutRest){
     const target=rest.readOnly?actions:control;
     if(withoutRest.parentElement!==target)target.append(withoutRest);
    }
    return valid;
   }
   function append(b){const r=document.createElement('div'),id=++breakFieldSerial;r.className='att-break-row';r.innerHTML=input('휴게 시작','breakStart'+id,local(b.start),'datetime-local','data-break-start required')+input('휴게 종료','breakEnd'+id,local(b.end),'datetime-local','data-break-end required')+button('시각만 지우기','data-break-remove')+'<small data-break-error role="status" id="att-break-error-'+id+'"></small>';rows.append(r);r.querySelectorAll('input').forEach(x=>x.setAttribute('aria-describedby','att-break-error-'+id));r.querySelector('[data-break-remove]').onclick=()=>{proposedLunch=false;r.remove();sync();d.refresh();if(!rows.children.length)rest.focus();};}
   function restore(list,suggestLunch=false){proposedLunch=suggestLunch;rows.replaceChildren();for(const b of list)append(b);sync();}
   restore(initial);
   rest.addEventListener('input',()=>{if(proposedLunch)restore([]);});
   section.querySelector('[data-break-add]').onclick=()=>{
    if(rows.children.length>=12)return;
    const suggested=!rows.children.length&&[0,60].includes(Number(rest.value))?lunchBreak(bounds()):null;
    proposedLunch=false;append(suggested||{});sync();section.open=true;d.refresh();
   };
   if(withoutRest)withoutRest.onclick=()=>{rest.value='0';restore([]);d.refresh();rest.focus();};
   section.addEventListener('input',()=>{proposedLunch=false;sync();d.refresh();});
   const canSave=d.canSave;d.canSave=()=>sync()&&(!canSave||canSave());
   d.breaks=()=>JSON.parse(hidden.value);d.restoreBreaks=(list,suggestLunch)=>{restore(list,suggestLunch);if(list.length)section.open=true;};const update=d.updateFields;d.updateFields=()=>{update?.();const unavailable=busy||!!d.conflicted||rest.disabled;section.querySelectorAll('input,button').forEach(x=>x.disabled=unavailable);if(withoutRest)withoutRest.disabled=unavailable;section.querySelector('[data-break-add]').disabled=unavailable||rows.children.length>=12;};d.resetDirty();
  }
  function differenceDialog(id){let r=data.items.find(r=>r.id===id),p=r&&plan(r.user_id,r.work_date),revision=data.differenceRevision;const targetMonth=month;if(!r||!p)return;
   const content=()=>comparison([['출근',local(p.start_at),local(r.in_at)],['퇴근',local(p.end_at),local(r.out_at)],['휴게시간',minutes(p.break_minutes),minutes(r.break_minutes)]],'근무표','실제 기록');
   const d=show('예정 출퇴근과 차이 확인','<p>'+esc(name(r.user_id))+' · '+r.work_date+'</p><div data-difference-values>'+content()+'</div><label>확인 사유<textarea name="differenceReason" maxlength="1000" required></textarea></label><small>시간을 바꾸거나 결근으로 처리하지 않습니다. 같은 시간 차이는 다시 표시하지 않고 기록·근무시간이 바뀌면 재확인합니다.</small>',d=>send({action:'difference.review',month:targetMonth,revision,id:r.id,recordRevision:r.revision,scheduleRevision:p.revision,reason:d.querySelector('[name=differenceReason]').value}));
   if(!d)return;d.canSave=()=>!!d.querySelector('[name=differenceReason]').value.trim();
   d.onConflict=()=>conflictLoad(d,()=>a.request('/attendance?month='+targetMonth+'&userId='+encodeURIComponent(r.user_id)),(latest,box)=>{
    const record=latest.items.find(x=>x.id===id),schedule=record&&latest.plans.find(x=>x.user_id===record.user_id&&x.work_date===record.work_date);
    if(!record||!schedule||schedule.kind!=='work'||latest.monthClosed||!latest.manager){box.innerHTML='<p>기록·근무표 또는 처리 권한이 변경되어 저장할 수 없습니다. 작성한 사유는 유지했습니다.</p>';return;}
    r=record;p=schedule;revision=latest.differenceRevision;d.querySelector('[data-difference-values]').innerHTML=content();box.innerHTML='<p>최신 근무표·출퇴근 기록으로 갱신했습니다. 작성한 사유는 유지했습니다.</p>'+button('최신 내용 확인 · 사유 유지','data-difference-rebase');
    box.querySelector('[data-difference-rebase]').onclick=()=>{if(busy)return;d.conflicted=false;box.replaceChildren();d.querySelector('[data-error]').textContent='최신 내용을 확인했습니다. 사유를 확인한 뒤 저장하세요.';d.refresh();};
   });d.refresh();
  }
  function differenceNote(id){const x=data.differenceReviews?.find(x=>x.id===id);return x?'<p class="att-difference-note">'+(x.current?'근태 차이 확인 완료':'근태 차이 변경 · 재확인 필요')+' · '+esc(x.reason)+'</p>':'';}
  function weeklySchedulePreview(d,atomic=false){
   const area=document.createElement('details');area.className='att-allowance-unmatched';
   area.innerHTML='<summary>변경 후 주간 근무시간</summary><div role="status"></div>';const summary=area.firstElementChild,output=area.lastElementChild;
   d.querySelector('[type=submit]').parentElement.before(area);
   const cache=new Map();let last='',sequence=0,latest=[],checking=false,blocked=false,sequenceOrder=[];
   const keyFor=x=>x.userId+'|'+x.date;
   const overlaps=(a,b)=>a.userId===b.userId&&a.date!==b.date&&a.startAt<b.endAt&&b.startAt<a.endAt;
   function scheduleCheck(results,changes){
    const saved=new Map(results.flatMap(r=>r.conflictPlans||[]).map(x=>[keyFor(x),x]));
    const proposed=new Map(saved);
    for(const x of changes){if(x.kind==='work')proposed.set(keyFor(x),x);else proposed.delete(keyFor(x));}
    const conflicts=new Map();
    for(const x of changes.filter(x=>x.kind==='work'&&x.startAt<x.endAt)){
     for(const y of proposed.values()){
      if(!overlaps(x,y))continue;
      const pair=[x,y].sort((a,b)=>a.date.localeCompare(b.date));
      conflicts.set(pair.map(keyFor).join('/'),pair);
     }
    }
    const ordered=[],waiting=[...changes];
    if(!atomic&&!conflicts.size){
     while(waiting.length){
      const i=waiting.findIndex(x=>x.kind!=='work'||![...saved.values()].some(y=>overlaps(x,y)));
      if(i<0)break;
      const [x]=waiting.splice(i,1);ordered.push(keyFor(x));
      if(x.kind==='work')saved.set(keyFor(x),x);else saved.delete(keyFor(x));
     }
    }
    return {pairs:[...conflicts.values()],ordered,needsSeparate:!atomic&&!conflicts.size&&waiting.length>0};
   }
   const update=async(changes,force=false)=>{
    if(force)cache.clear();
    latest=changes;area.hidden=!changes.length;
    const keys=JSON.stringify(changes);if(!force&&last===keys)return;last=keys;const serial=++sequence;
    checking=changes.length>0;blocked=false;sequenceOrder=[];
    if(!changes.length){output.replaceChildren();return;}
    function readMonth(m){
     if(!cache.has(m))cache.set(m,readAttendance('/attendance?settings=weekly&schedulePreview=1&month='+m).catch(e=>{cache.delete(m);throw e;}));
     return cache.get(m);
    }
    summary.textContent='변경 후 주간 근무시간 · 확인 중';
    output.textContent='겹치는 시간과 변경 후 주간 근무시간을 확인하고 있습니다.';
    try{
     const results=await Promise.all([...new Set(changes.map(x=>x.date.slice(0,7)))].map(readMonth));
     if(!d.isConnected||sequence!==serial)return;
     const byWeek=new Map();
     for(const x of changes){
      const source=results.find(r=>r.month===x.date.slice(0,7)),week=source?.weeks?.find(w=>w.userId===x.userId&&w.start<=x.date&&w.end>=x.date);
      if(!week||!source.plans)throw Error('주간 근무표를 확인할 수 없습니다.');
      const key=week.userId+'|'+week.start,entry=byWeek.get(key)||{...week,next:week.planned,limit:source.limitMinutes};
      const old=source.plans.find(p=>p.userId===x.userId&&p.date===x.date)?.minutes||0;
      const next=x.kind==='work'?Math.max(0,(Date.parse(x.endAt)-Date.parse(x.startAt))/60000-x.breakMinutes):0;
      entry.next+=next-old;byWeek.set(key,entry);
     }
     const {pairs,ordered,needsSeparate}=scheduleCheck(results,changes);
     blocked=pairs.length>0||needsSeparate;sequenceOrder=ordered;
     const conflictMessage=pairs.length?'<div data-shift-overlaps><b>겹치는 근무표가 있어 이대로 저장할 수 없습니다.</b>'+
      pairs.map(([a,b])=>'<p>'+esc(name(a.userId)+' · '+a.date+' '+leaveRange(a.date,a.startAt,a.endAt)+' / '+b.date+' '+leaveRange(b.date,b.startAt,b.endAt))+'</p>').join('')+'</div>':
      needsSeparate?'<p data-shift-overlaps>다른 날짜의 기존 근무가 먼저 변경되어야 합니다. 해당 근무표를 개별 수정해주세요.</p>':'';
     const totals=[...byWeek.values()],warning=totals.filter(w=>w.limit!=null&&w.next>w.limit);
     summary.textContent='변경 후 주간 근무시간'+(warning.length?' · 병원 기준 확인 '+warning.length+'건':' · '+totals.length+'건');
     if(warning.length||blocked)area.open=true;
     output.innerHTML=conflictMessage+totals.map(w=>'<p><b>'+esc(w.name)+' · '+esc(w.start)+' ~ '+esc(w.end)+'</b> · '+minutes(w.planned)+' → '+minutes(w.next)+(w.limit!=null&&w.next>w.limit?' · 병원 확인 기준 '+minutes(w.limit)+' 초과':w.contract!=null&&w.next>w.contract?' · 주 계약시간 '+minutes(w.contract)+' 초과':'')+'</p>').join('')+'<small>예정 근무에서 예정 휴게를 제외한 값입니다. 병원 확인 기준은 진료시간·휴진일 설정에서 지정합니다.</small>';
    }catch(e){
     if(!d.isConnected||sequence!==serial)return;
     summary.textContent='변경 후 주간 근무시간 · 조회 실패';
     area.open=true;
     output.innerHTML='<p>주간 근무시간을 조회하지 못했습니다. '+button('다시 확인','data-weekly-plan-retry')+'</p>';
     output.querySelector('button').onclick=()=>{
      summary.focus({preventScroll:true});
      void update(latest,true);
     };
    }finally{
     if(d.isConnected&&sequence===serial){checking=false;d.refresh();}
    }
   };
   update.canSave=changes=>!changes.some(x=>x.kind==='work')||last===JSON.stringify(changes)&&!checking&&!blocked;
   update.order=rows=>{
    if(!sequenceOrder.length)return rows;
    const order=new Map(sequenceOrder.map((key,i)=>[key,i]));
    return [...rows].sort((a,b)=>(order.get(a.key)??0)-(order.get(b.key)??0));
   };
   update.reload=()=>update(latest,true);
   return update;
  }
  function weeklyReturnButton(){return button('주간 요약으로 돌아가기','data-weekly-return '+(loading||busy?'disabled':''));}
  async function returnToWeekly(){
   const origin=weeklyReturn,k=epoch;
   if(!origin||!valid(k)||loading||busy||dialog)return;
   ({month,selected,user,rosterFilter,inboxOpen,priorInboxOpen,personnelLink}=origin.calendar);
   await load('month');
   if(!valid(k)||weeklyReturn!==origin||dialog||month!==origin.calendar.month||selected!==origin.calendar.selected||user!==origin.calendar.user)return;
   if(error){
    root.querySelector('[data-weekly-return]')?.focus({preventScroll:true});
    return;
   }
   weeklyReturn=null;
   render();
   const trigger=root.querySelector('[data-weekly]');
   if(trigger&&!trigger.disabled){trigger.focus({preventScroll:true});weeklyDialog(origin);}
  }
  function weeklyDialog(origin=null){
   const k=epoch,query='/attendance?settings=weekly&month='+month+(user?'&userId='+encodeURIComponent(user):'');
   const monday=new Date(selected+'T00:00:00Z');
   monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
   const start=monday.toISOString().slice(0,10);
   monday.setUTCDate(monday.getUTCDate()+6);
   const end=monday.toISOString().slice(0,10);
   const d=show('주간 근무시간 요약',
    '<p>월요일–일요일 · 월 경계에 걸친 주도 포함합니다. 야간 근무는 출근일 기준으로 집계하며, 계약시간 차이를 법정 연장근로나 수당으로 자동 확정하지 않습니다.</p>'+
    '<div class="att-actions" role="group" aria-label="주간 요약 범위">'+button('선택한 주','data-weekly-range="selected"')+
    button('전체 주','data-weekly-range="all"')+'</div><div data-weekly-state role="status"></div><div data-weekly-body></div><section id="att-weekly-missing-detail" class="att-issue-list" hidden></section>'+
    button('다시 조회','data-weekly-retry'),async()=>{});
   if(!d)return;
   d.classList.add('att-ops-dialog');
   const status=d.querySelector('[data-weekly-state]'),body=d.querySelector('[data-weekly-body]'),retry=d.querySelector('[data-weekly-retry]');
   const controls=[...d.querySelectorAll('[data-weekly-range]')],missing=d.querySelector('#att-weekly-missing-detail');
   let reading=false,range=origin?.range||'selected',weeks=null,missingTicket=0;
   let expanded=origin?.list||null,returnDate=origin?.date||'';
   d.canSave=()=>false;d.querySelector('[type=submit]').hidden=true;
   d.updateFields=()=>{
    retry.disabled=reading;
    body.querySelectorAll('[data-weekly-missing]').forEach(control=>control.disabled=reading);
   };
   function clearMissing(){
    missingTicket++;missing.hidden=true;missing.replaceChildren();
    body.querySelector('[data-weekly-missing][aria-expanded="true"]')?.setAttribute('aria-expanded','false');
   }
   async function readMissing(week,trigger){
    if(!valid(k)||dialog!==d||trigger&&!trigger.isConnected||(!data?.manager&&week.userId!==data?.userId))return;
    clearMissing();
    expanded={userId:week.userId,start:week.start};
    const ticket=missingTicket,uid=week.userId,current=()=>valid(k)&&dialog===d&&ticket===missingTicket;
    trigger?.setAttribute('aria-expanded','true');missing.hidden=false;
    missing.innerHTML='<h4 tabindex="-1">'+esc(week.name+' · '+week.start+' ~ '+week.end+' 출근 미기록')+'</h4><p role="status">해당 날짜를 불러오는 중입니다.</p><div data-weekly-missing-days></div>';
    const feedback=missing.querySelector('[role=status]'),days=missing.querySelector('[data-weekly-missing-days]');
    missing.querySelector('h4').focus();
    const months=[...new Set([week.start.slice(0,7),week.end.slice(0,7)])];
    try{
     const results=await Promise.all(months.map(m=>readAttendance(attendancePath(m,uid))));
     if(!current())return;
     if(results.some(result=>!result.manager&&result.userId!==uid)){
      feedback.textContent='이 직원의 근태 기록을 조회할 권한이 없습니다.';return;
     }
     const dates=[...new Set(results.flatMap(result=>(result.issues||[]).filter(issue=>issue.type==='missing'&&issue.userId===uid&&week.start<=issue.date&&issue.date<=week.end).map(issue=>issue.date)))].sort();
     const pendingAt=(result,date)=>result?.requests?.find(row=>row.user_id===uid&&row.work_date===date&&row.status==='pending');
     const resultByMonth=new Map(results.map(result=>[result.month,result]));
     const previouslyOpened=returnDate;
     returnDate='';
     feedback.textContent=(dates.length?'최신 출근 미기록 '+dates.length+'건':'현재 이 주에 출근 미기록이 없습니다.')+
      (previouslyOpened&&!dates.includes(previouslyOpened)?' '+previouslyOpened+' 항목은 현재 미기록 목록에서 제외되었습니다.':'');
     days.innerHTML=dates.map(date=>{
      const result=resultByMonth.get(date.slice(0,7)),pending=pendingAt(result,date);
      const action=pending?(result.manager?(result.monthClosed?'근태 기록 열기':'정정 요청 검토'):'내 제출 내역 보기'):'근태 기록 열기';
      return '<div>'+button(esc(date+' '+action),'data-weekly-attendance="'+esc(date)+'"')+
       (pending?' <span class="att-chip att-pending">정정 요청 승인 대기</span>':'')+'</div>';
     }).join('');
     for(const control of days.querySelectorAll('[data-weekly-attendance]'))control.onclick=async()=>{
      if(!current()||busy)return;
      const date=control.dataset.weeklyAttendance,wasPending=!!pendingAt(resultByMonth.get(date.slice(0,7)),date);
      const weeklyOrigin={calendar:{month,selected,user,rosterFilter,inboxOpen,priorInboxOpen,personnelLink},range,list:expanded,date};
      const back=personnelLink?.user===uid?{personnelReturn:personnelLink.tab,attendanceMonth:date.slice(0,7)}:{};
      close();weeklyReturn=weeklyOrigin;
      await open(date,uid,{...back,weeklyOrigin});
      if(!valid(k)||error||selected!==date||user!==uid||dialog||(!data?.manager&&data?.userId!==uid))return;
      const unresolved=(data.issues||[]).some(issue=>issue.type==='missing'&&issue.userId===uid&&issue.date===date);
      const pending=pendingAt(data,date);
      if(pending&&data.manager&&!data.monthClosed)requestDialog(pending.id);
      else if(pending&&!data.manager)requestView(pending.id);
      else if(!wasPending&&unresolved&&!data.monthClosed&&canEditAttendance(uid,date))editDialog(uid,date);
      if(dialog){
       dialog.trigger=root.querySelector('[data-weekly-return]');
       dialog.triggerSelector='[data-weekly-return]';
      }else{
       root.querySelector('.att-status').textContent=data.monthClosed?'마감된 달의 기록입니다.':
        wasPending&&!pending?'정정 요청이 이미 처리됐거나 상태가 변경되었습니다. 해당 날짜의 최신 근태를 표시합니다.':
        unresolved?'해당 날짜의 근태를 조회했습니다.':'이미 처리됐거나 상태가 변경되었습니다. 해당 날짜의 최신 근태를 표시합니다.';
       root.querySelector('[data-day-heading]')?.focus();
      }
     };
    }catch(error){
     if(!current())return;
     const denied=[401,403].includes(Number(error?.status||error?.statusCode));
     feedback.textContent=denied?'이 직원의 근태 기록을 조회할 권한이 없습니다.':'출근 미기록 날짜를 불러오지 못했습니다.';
     if(!denied){
      days.innerHTML=button('날짜 다시 조회','data-weekly-missing-retry');
      days.firstElementChild.onclick=()=>void readMissing(week,trigger);
     }
    }
   }
   function draw(){
    clearMissing();
    for(const control of controls){
     const active=control.dataset.weeklyRange===range;
     control.classList.toggle('att-primary',active);control.setAttribute('aria-pressed',String(active));
    }
    if(!weeks)return;
    const rows=range==='all'?weeks:weeks.filter(w=>w.start===start);
    body.innerHTML=(range==='selected'?'<p><strong>'+start+' ~ '+end+'</strong></p>':'')+
     (rows.length?'<div class="att-table-wrap"><table><thead><tr><th>'+(range==='selected'?'직원':'주간·직원')+'</th><th>예정 근무</th><th>실제 근무</th><th>주 계약시간</th><th>계약 대비 초과</th><th>확인할 기록</th></tr></thead><tbody>'+
      rows.map((w,i)=>'<tr><th>'+(range==='all'?w.start+' ~ '+w.end+'<br>':'')+esc(w.name)+'</th><td>'+minutes(w.planned)+'</td><td>'+minutes(w.actual)+
       (w.running||w.missing?'<small>완료 기록만 집계</small>':'')+'</td><td>'+
       (w.workBasis?.length?'<small>주 중 기준 변경</small>'+w.workBasis.map(x=>'<br>'+esc(x.from.slice(5)+'~'+x.to.slice(5)+' · 주 '+x.weeklyHours+'시간')).join(''):
        w.contract===null?'미설정·해당 없음':minutes(w.contract))+'</td><td>'+minutes(w.excess)+'</td><td>근무 중 '+w.running+'건 · '+(w.missing?
         button('출근 미기록 '+w.missing+'건','data-weekly-missing="'+i+'" aria-controls="att-weekly-missing-detail" aria-expanded="false" aria-label="'+esc(w.name+' '+w.start+' ~ '+w.end+' 출근 미기록 '+w.missing+'건')+'"'):'출근 미기록 0건')+
       (w.confirmedAbsences>(w.confirmedPartialAbsences||0)?'<br>확정된 미출근 '+(w.confirmedAbsences-(w.confirmedPartialAbsences||0))+'일':'')+
       (w.confirmedPartialAbsences?'<br>남은 근무 미출근 '+w.confirmedPartialAbsences+'건':'')+
       (w.absenceRechecks?'<br>미출근 재확인 '+w.absenceRechecks+'건':'')+'</td></tr>').join('')+'</tbody></table></div>':
      '<p>'+(range==='selected'?'선택한 주에 표시할 기록이 없습니다.':'이 달에 표시할 주간 기록이 없습니다.')+'</p>');
    for(const control of body.querySelectorAll('[data-weekly-missing]'))control.onclick=()=>void readMissing(rows[Number(control.dataset.weeklyMissing)],control);
    d.updateFields();
   }
   async function read(){
    if(reading)return;
    clearMissing();reading=true;d.refresh();status.textContent='주간 기록을 확인하고 있습니다.';
    try{
     const result=await a.request(query);
     if(!valid(k)||dialog!==d)return;
     weeks=result.weeks;status.textContent='';draw();
     const rows=range==='all'?weeks:weeks.filter(w=>w.start===start);
     const index=expanded?rows.findIndex(w=>w.userId===expanded.userId&&w.start===expanded.start):-1;
     if(index>=0)void readMissing(rows[index],body.querySelector('[data-weekly-missing="'+index+'"]'));
    }catch(error){
     if(!valid(k)||dialog!==d)return;
     const responseStatus=Number(error?.status||error?.statusCode);
     if([401,403,404].includes(responseStatus)){
      weeks=null;expanded=null;returnDate='';body.replaceChildren();
      status.textContent=responseStatus===404?'주간 기록을 찾을 수 없습니다.':'주간 기록을 조회할 권한이 없습니다.';
     }else{
      status.textContent=(error?.message||'주간 기록을 불러오지 못했습니다.')+(weeks?' 이전 조회 결과입니다.':'');
     }
    }finally{
     if(valid(k)&&dialog===d){reading=false;d.refresh();}
    }
   }
   for(const control of controls)control.onclick=()=>{
    if(range===control.dataset.weeklyRange)return;
    range=control.dataset.weeklyRange;expanded=null;returnDate='';draw();
   };
   retry.onclick=()=>void read();
   draw();void read();
  }

  const staffWorkKinds={employee:'직원',owner:'원장·사업주',other:'기타'};
 const weekDayNames=['일','월','화','수','목','금','토'];
 const settlementLabels={work:'근무일',off:'일반 휴무일',weekly:'주휴일',public:'공휴일',agreed:'약정휴일'};
  const singleIssueActions={
   request:'정정 요청 검토',leave:'휴가 승인 검토',difference:'차이 사유 확인',profile:'근무 기준 확인',review:'근무시간 확인'
  };
  function issuePanel(){
   if(!data.operationsEnabled)return '';
   const list=(data.issues||[]).filter(x=>!user||x.userId===user);
   const rows=list.map((issue,index)=>{
    const action=singleIssueActions[issue.type];
    const direct=data.manager&&!!action&&!data.monthClosed;
    const label=direct&&issue.type==='request'?'출퇴근 정정 요청':issue.label;
    const open=direct?'':button(issue.type==='schedule_overlap'?'근무표 비교':'열기','data-issue="'+index+'"');
    const absence=data.manager&&issue.type==='missing'
     ?button('미출근 사유 확정','data-issue-absence="'+index+'" '+(data.monthClosed?'disabled':'')):'';
    const confirm=data.manager&&!['schedule_overlap','absence_overlap'].includes(issue.type)&&(!data.monthClosed||!action)
     ?button(action||'확인','data-issue-confirm="'+index+'" '+(data.monthClosed?'disabled title="마감된 달입니다."':''),'att-primary'):'';
    return '<div><span><b>'+esc(name(issue.userId))+'</b> · '+issue.date+' · '+esc(label)+'</span>'+
     '<span class="att-issue-actions">'+open+absence+confirm+'</span></div>';
   }).join('');
   const whole=allInbox?.month===month&&allInbox.user===user&&!allInboxOrigin;
   const scopeLabel=data.manager?(user&&!whole?' · '+esc(name(user)):' · 전체 직원'):'';
   return '<details class="att-work-inbox" '+(inboxOpen?'open':'')+'><summary data-inbox-summary>확인할 근태 업무 · '+list.length+'건'+
    scopeLabel+(data.monthClosed?' · 마감됨':'')+'</summary>'+inboxResult()+
    (data.manager&&user&&!allInboxOrigin?'<div class="att-toolbar">'+
     button('전체 직원 업무 보기','data-all-inbox-toggle aria-expanded="false" aria-controls="att-all-inbox"')+'</div>'+
     '<div id="att-all-inbox" data-all-inbox hidden></div>':'')+
    '<div class="att-issue-list" data-scoped-inbox>'+(rows||'<p>조회 월에 확인할 근태 업무가 없습니다.</p>')+'</div></details>';
  }
  function inboxResult(){
   if(!processedIssue)return '';
   const {issue}=processedIssue;
   const result=loading?'처리가 끝났습니다. 최신 업무 목록을 불러오고 있습니다.':
    error?'처리는 끝났습니다. 최신 업무 목록만 다시 불러와 주세요.':
    issueOutcome(issue)||'처리 결과를 반영했습니다.';
   return '<p role="status" data-inbox-result>'+esc(name(issue.userId)+' · '+issue.date+' · '+result)+'</p>';
  }
  function focusInbox(){root.querySelector('.att-work-inbox summary')?.focus({preventScroll:true});}
  function bindIssues(){const inbox=root.querySelector('.att-work-inbox');if(inbox)inbox.ontoggle=()=>{if(inbox.isConnected)inboxOpen=inbox.open;};const list=(data?.issues||[]).filter(x=>!user||x.userId===user);root.querySelectorAll('[data-issue-absence]').forEach(b=>b.onclick=()=>confirmIssue(list[Number(b.dataset.issueAbsence)],true));root.querySelectorAll('[data-issue-confirm]').forEach(b=>b.onclick=()=>confirmIssue(list[Number(b.dataset.issueConfirm)]));root.querySelectorAll('[data-issue]').forEach(b=>b.onclick=()=>{const x=list[Number(b.dataset.issue)];if(x.type==='schedule_overlap')return compareScheduleIssue(x);if(x.type==='absence_overlap')return reviewAbsenceOverlap(x);if(x.type==='difference'&&data.manager&&!data.monthClosed)return differenceDialog(x.id);if(x.type==='leave')return leaveReview(x.id);if(x.type==='request')return data.manager?requestDialog(x.id):requestView(x.id);if(x.type==='profile')return operationsDialog('profiles','','',x);if(x.type==='leave_period_conflict'&&x.recordDate&&!x.recordDate.startsWith(month))return void open(x.recordDate,x.userId);selected=x.recordDate||x.date;rosterFilter='';render();root.querySelector('[data-day-details]')?.scrollIntoView({block:'nearest'});});}
  function bindAllInbox(){
   const toggle=root.querySelector('[data-all-inbox-toggle]');
   if(!toggle)return;
   toggle.onclick=()=>{
    if(allInbox?.month===month&&allInbox.user===user){
     allInbox=null;paintAllInbox();return;
    }
    allInbox={month,user,rows:[],message:''};
    inboxOpen=true;void readAllInbox();
   };
   paintAllInbox();
  }
  function paintAllInbox(){
   const panel=root.querySelector('[data-all-inbox]'),toggle=root.querySelector('[data-all-inbox-toggle]');
   if(!panel||!toggle)return;
   const state=allInbox?.month===month&&allInbox.user===user?allInbox:null;
   panel.hidden=!state;
   const localList=root.querySelector('[data-scoped-inbox]');
   localList.hidden=!!state;
   const previous=root.querySelector('[data-prior-issues]');
   if(previous)previous.hidden=!!state;
   const count=state?.loaded?state.rows.length:state?null:(data.issues||[]).filter(row=>row.userId===user).length;
   root.querySelector('[data-inbox-summary]').textContent='확인할 근태 업무 · '+(state?'전체 직원':name(user))+
    (count===null?'':' · '+count+'건')+(data.monthClosed&&!state?' · 마감됨':'');
   toggle.textContent=state?name(user)+' 업무 보기':'전체 직원 업무 보기';
   toggle.setAttribute('aria-expanded',String(!!state));
   toggle.disabled=loading||busy||!!error;
   if(!state){panel.replaceChildren();return;}
   const groups=new Map();
   state.rows.forEach((row,index)=>{
    const key=row.prior?row.issue.date.slice(0,7):state.month;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({...row,index});
   });
   panel.innerHTML=
    '<p data-all-inbox-status role="status" tabindex="-1">'+esc(state.message)+'</p>'+
    button(state.failed?'전체 직원 업무 다시 불러오기':'전체 직원 업무 새로고침','data-all-inbox-retry '+(state.pending||loading||busy||error?'disabled':''))+
    (state.loaded&&!state.rows.length?'<p>확인할 근태 업무가 없습니다.</p>':'')+
    [...groups].map(([key,rows])=>'<h5>'+esc(key)+' · '+rows.length+'건</h5><div class="att-issue-list">'+
     rows.map(({issue,index,prior,label,closed})=>{
      const action=closed&&issue.type!=='leave'?'기록 보기':prior?'열기':
       issue.type==='missing'?'누락·정정 등록':issue.type==='schedule_overlap'?'근무표 비교':singleIssueActions[issue.type]||'열기';
      return '<div><span><b>'+esc(label)+'</b> · '+esc(issue.date)+' · '+esc(issue.label)+'</span><span class="att-issue-actions">'+
       button(action,'data-all-inbox-item="'+index+'"')+
       (!closed&&!prior&&issue.type==='missing'?button('미출근 사유 확정','data-all-inbox-item="'+index+'" data-all-inbox-absence'):'')+
       '</span></div>';
     }).join('')+'</div>').join('');
   panel.querySelector('[data-all-inbox-retry]').onclick=()=>void readAllInbox('',true);
   for(const control of panel.querySelectorAll('[data-all-inbox-item]')){
    control.disabled=loading||busy||!!error;
    control.onclick=()=>void openAllInboxIssue(state.rows[Number(control.dataset.allInboxItem)],control.hasAttribute('data-all-inbox-absence'));
   }
  }
  async function readAllInbox(notice='',focus=false){
   const state=allInbox,k=epoch;
   if(!state||state.pending||loading||busy||dialog||error||!data?.manager||state.month!==month||state.user!==user)return;
   const current=()=>valid(k)&&allInbox===state&&month===state.month&&user===state.user&&data?.manager;
   state.pending=true;state.loaded=state.failed=false;state.rows=[];
   state.message=[notice,'전체 직원 업무를 불러오는 중입니다.'].filter(Boolean).join(' ');
   paintAllInbox();
   try{
    const latest=await readAttendance(attendancePath(state.month,''));
    if(!current())return;
    if(!latest.manager||latest.month!==state.month)throw Object.assign(Error(),{status:403});
    const add=(issue,prior)=>({issue,prior,closed:!prior&&latest.monthClosed,label:latest.members.find(member=>member.id===issue.userId)?.name||'직원'});
    state.rows=[...(latest.issues||[]).map(issue=>add(issue,false)),
     ...(latest.priorIssues||[]).filter(issue=>!latest.issues?.some(row=>row.type===issue.type&&row.id===issue.id)).map(issue=>add(issue,true))];
    state.loaded=true;state.message=notice;
   }catch(e){
    if(!current())return;
    state.failed=true;
    state.message=[notice,[401,403].includes(Number(e.status||e.statusCode))?'전체 직원 업무 조회 권한을 확인해주세요.':'전체 직원 업무를 불러오지 못했습니다.'].filter(Boolean).join(' ');
   }finally{
    if(current()){
     state.pending=false;paintAllInbox();
     if(focus&&[document.body,document.documentElement].includes(document.activeElement)){
      root.querySelector(state.failed?'[data-all-inbox-retry]':'[data-all-inbox-status]')?.focus({preventScroll:true});
     }
    }
   }
  }
  async function openAllInboxIssue(row,absence){
   if(!row||!allInbox||allInboxOrigin||loading||busy||dialog||error||!data?.manager)return;
   const {issue,prior}=row,k=epoch,targetDate=prior||issue.date.startsWith(month)?issue.date:selected;
   allInboxOrigin={month,selected,user,rosterFilter,inboxOpen,priorInboxOpen,personnelLink,priorReturn,ownReturn,reassignReturn};
   const origin=allInboxOrigin;
   priorReturn=null;
   await open(targetDate,issue.userId,{allIssue:{issue,prior,absence,whole:true}});
   if(valid(k)&&allInboxOrigin===origin&&!dialog&&error&&user===issue.userId){
    await returnToAllInbox(false,'업무의 최신 기록을 불러오지 못했습니다. 목록에서 다시 열어주세요.');
   }
  }
  async function returnToAllInbox(saved=false,notice=''){
   if(!allInboxOrigin||dialog||busy||loading)return;
   const origin=allInboxOrigin,k=epoch;
   ({month,selected,user,rosterFilter,inboxOpen,priorInboxOpen,personnelLink,priorReturn,ownReturn,reassignReturn}=origin);
   allInboxOrigin=null;pendingIssue=processedIssue=null;
   allInbox={month,user,rows:[],message:''};
   await load('month');
   if(!valid(k)||month!==origin.month||user!==origin.user||dialog)return;
   if(error){root.querySelector('[data-month-retry],[data-own-after-denial]')?.focus();return;}
   await readAllInbox(notice||(saved?'처리 결과를 반영했습니다.':''),true);
   if(!data?.manager)root.querySelector('.att-status')?.focus();
  }
  function priorIssues(){
   return (data?.priorIssues||[]).filter(issue=>!data.issues?.some(row=>row.type===issue.type&&row.id===issue.id));
  }
  function priorIssuePanel(){
   const rows=priorIssues();
   if(!data.manager||!rows.length)return '';
   const groups=new Map();
   for(const [index,issue] of rows.entries()){
    const issueMonth=issue.date.slice(0,7);
    if(!groups.has(issueMonth))groups.set(issueMonth,[]);
    groups.get(issueMonth).push({issue,index});
   }
   const months=[...groups].sort(([a],[b])=>b.localeCompare(a));
   return '<details class="att-work-inbox" data-prior-issues '+(priorInboxOpen?'open':'')+'><summary>이전 달 미처리 근태 업무 · '+rows.length+'건</summary>'+
    '<div class="att-prior-issue-groups">'+months.map(([issueMonth,issues])=>'<section data-prior-issue-month="'+esc(issueMonth)+'"><h4>'+esc(issueMonth)+' · '+issues.length+'건</h4>'+
     '<div class="att-issue-list">'+issues.map(({issue,index})=>'<div><span><b>'+esc(name(issue.userId))+'</b> · '+esc(issue.date)+' · '+esc(issue.label)+'</span>'+
      button('열기','data-prior-issue="'+index+'" aria-label="'+esc(name(issue.userId)+' '+issue.date+' '+issue.label+' 열기')+'"')+'</div>').join('')+'</div></section>').join('')+
    '</div></details>';
  }
  function bindPriorIssues(){
   const panel=root.querySelector('[data-prior-issues]');
   if(!panel)return;
   const rows=priorIssues();
   panel.ontoggle=()=>{if(panel.isConnected)priorInboxOpen=panel.open;};
   panel.querySelectorAll('[data-prior-issue]').forEach(button=>button.onclick=()=>void openPriorIssue(rows[Number(button.dataset.priorIssue)]));
  }
  function openPriorIssue(issue){
   if(!issue||loading||busy||dialog||!data?.manager)return;
   priorReturn??={month,selected,user,rosterFilter,inboxOpen,priorInboxOpen,personnelLink};
   void open(issue.date,issue.userId,{priorIssue:issue});
  }
  function issueOutcome(issue){
   if(issue.type==='request'){
    const request=data.requests.find(row=>row.id===issue.id);
    if(request&&request.status!=='pending'&&requestStates[request.status])return '정정 요청 · '+requestStates[request.status];
   }else if(issue.type==='leave'){
    const leave=data.leaves.find(row=>row.groupId===issue.id&&row.date===issue.date);
    if(leave&&leaveStates[leave.status])return '휴가 상태 · '+leaveStates[leave.status];
   }else if(issue.type==='schedule_overlap'){
    const remaining=(data.issues||[]).some(row=>row.type===issue.type&&row.id===issue.id&&row.userId===issue.userId);
    return remaining?'근무표 저장 완료 · 겹치는 시간 확인 필요':'근무표 저장 완료 · 이 시간 겹침이 해소되었습니다.';
   }else if(issue.type==='open'||issue.type==='review'){
    const entry=record(issue.userId,issue.date);
    if(entry?.id!==issue.id)return '';
    if(issue.type==='open'&&entry.out_at)return '퇴근 기록 · '+local(entry.out_at).replace('T',' ');
    if(issue.type==='review'&&entry.calculation?.confirmed)return '근무시간 확인 완료';
   }
   return '';
  }
  function resumeIssue(){
   const {issue,prior,absence,whole}=pendingIssue;
   pendingIssue=null;
   if(data?.month!==month||dataUser!==user||busy||dialog)return;
   const status=root.querySelector('.att-status');
   if(!data.manager||!prior&&!whole&&data.monthClosed){
    const notice='권한 또는 월 마감 상태가 변경되었습니다. 최신 상태를 확인해주세요.';
    if(whole)return void returnToAllInbox(false,notice);
    status.textContent=notice;return;
   }
   const current=(data.issues||[]).find(row=>row.type===issue.type&&row.id===issue.id&&row.userId===issue.userId&&row.date===issue.date);
   if(!current){
    const result='이미 처리되었거나 상태가 변경된 항목입니다. '+(issueOutcome(issue)||(prior&&!whole?'해당 날짜의 최신 기록을 열었습니다.':'목록을 갱신했습니다.'));
    if(whole)return void returnToAllInbox(false,result);
    status.textContent=result;
    return;
   }
   if(whole&&data.monthClosed&&!prior){
    if(current.type==='leave')return leaveReview(current.id);
    root.querySelector('[data-day-heading]')?.focus();return;
   }
   if(prior){
    if(current.type==='leave')return leaveReview(current.id,true);
    if(data.monthClosed){status.textContent='마감된 달입니다. 해당 날짜의 기록을 열었습니다.';return;}
    if(current.type==='request')return requestDialog(current.id);
    if(['open','review','rest'].includes(current.type))return openTimeIssue(current);
    return;
   }
   return openCurrentIssue(current,absence);
  }
  async function returnToPriorIssues(){
   if(!priorReturn||loading||busy||dialog||!data?.manager)return;
   const key=epoch,context=priorReturn;pendingIssue=ownReturn=null;
   ({month,selected,user,rosterFilter,inboxOpen,priorInboxOpen,personnelLink}=context);
   await load();
   if(!valid(key)||priorReturn!==context||error||month!==context.month||user!==context.user)return;
   priorReturn=null;
   render();
   const summary=root.querySelector('[data-prior-issues] summary');
   if(summary){
    summary.focus();
   }else{
    const status=root.querySelector('.att-status');
    status.textContent='이전 달에 남은 미처리 근태 업무가 없습니다.';
    status.tabIndex=-1;
    status.focus();
   }
  }
  function compareScheduleIssue(issue){
   const dateText=x=>x.date+' · '+leaveRange(x.date,x.startAt,x.endAt);
   const d=show('겹친 근무표 비교','<p>'+esc(name(issue.userId))+' · 두 근무표의 저장된 시간을 비교하고 수정할 날짜를 선택하세요.</p>'+
    '<div class="att-compare"><table><thead><tr><th>등록된 날짜·시간</th><th>근무표</th></tr></thead><tbody>'+issue.shifts.map(x=>
     '<tr><td>'+esc(dateText(x))+'</td><td>'+button(x.date+' 수정','data-overlap-edit="'+esc(x.date)+'"')+'</td></tr>').join('')+'</tbody></table></div>',async()=>{});
   if(!d)return;
   d.canSave=()=>false;d.querySelector('[type=submit]').hidden=true;d.refresh();
   const k=epoch;
   d.querySelectorAll('[data-overlap-edit]').forEach(b=>b.onclick=async()=>{
    if(!valid(k)||dialog!==d)return;
    const date=b.dataset.overlapEdit,origin={month,selected,user,rosterFilter,priorInboxOpen,personnelLink,ownReturn,reassignReturn,
     inboxOpen:root.querySelector('.att-work-inbox')?.open??inboxOpen};
    const matches=row=>row.type===issue.type&&row.id===issue.id&&row.userId===issue.userId;
    async function returnToInbox(saved,notice=''){
     if(!valid(k)||dialog)return;
     if(allInboxOrigin)return returnToAllInbox(saved,notice);
     ({month,selected,user,rosterFilter,priorInboxOpen,personnelLink,ownReturn,reassignReturn,inboxOpen}=origin);
     if(saved)processedIssue={issue,month,user};
     await load('month');
     if(!valid(k)||dialog||month!==origin.month||selected!==origin.selected||user!==origin.user||rosterFilter!==origin.rosterFilter)return;
     const status=root.querySelector('.att-status');
     if(error){
      if(saved&&!root.querySelector('[data-inbox-result]'))status.textContent='근무표는 저장했습니다. '+status.textContent;
      root.querySelector('[data-month-retry],[data-own-after-denial]')?.focus();return;
     }
     if(notice)status.textContent=notice;
     const index=(data?.issues||[]).filter(row=>!user||row.userId===user).findIndex(matches);
     const focus=(saved?root.querySelector('[data-inbox-result]'):index<0?null:root.querySelector('[data-issue="'+index+'"]'))||root.querySelector('.att-work-inbox summary')||status;
     if(focus===status||focus.matches('[data-inbox-result]'))focus.tabIndex=-1;
     focus.focus();
    }
    close(true);
    await open(date,issue.userId);
    if(!valid(k)||selected!==date||user!==issue.userId||dialog)return;
    if(error){await returnToInbox(false,'수정할 근무표를 불러오지 못했습니다. 업무 목록에서 다시 열어주세요.');return;}
    if(!data?.manager||data.monthClosed){await returnToInbox(false,'조회 권한 또는 월 마감 상태가 바뀌어 근무표를 수정할 수 없습니다.');return;}
    const current=plan(issue.userId,date);
    if(current?.kind==='work'&&!current.leave)scheduleDialog(issue.userId,date,returnToInbox);
    else await returnToInbox(false,'근무표 또는 승인된 휴가 상태가 변경됐습니다. 업무 목록을 갱신했습니다.');
   });
  }
  function openTimeIssue(issue){
   if(issue.type!=='review')return editDialog(issue.userId,issue.date);
   const entry=data.items.find(x=>x.id===issue.id);
   if(entry?.out_at&&plan(issue.userId,issue.date))return reviewDialog(issue.id);
   return scheduleDialog(issue.userId,issue.date);
  }
  function confirmIssue(issue,absence=false){
   if(!issue||loading||busy||dialog||!data?.manager||data.monthClosed)return;
   inboxOpen=root.querySelector('.att-work-inbox')?.open??inboxOpen;
   processedIssue=null;
   pendingIssue={issue,absence,month,user,selected};
   void load();
  }
  function openCurrentIssue(current,absence){
   const {id,date,userId,type}=current;
   switch(type){
    case 'schedule_overlap': compareScheduleIssue(current); break;
    case 'absence_overlap': reviewAbsenceOverlap(current); break;
    case 'profile': operationsDialog('profiles','','',current); break;
    case 'difference': differenceDialog(id); break;
    case 'review': case 'open': case 'rest': openTimeIssue(current); break;
    case 'request': requestDialog(id); break;
    case 'leave': leaveReview(id); break;
    case 'leave_overlap': reviewLeaveOverlap(current); break;
    case 'leave_period_conflict':
     if(current.recordDate&&!current.recordDate.startsWith(month))return void open(current.recordDate,userId);
     selected=current.recordDate||date;rosterFilter='';render();
     root.querySelector('[data-day-details]')?.scrollIntoView({block:'nearest'});
     return;
    case 'missing':
     if(absence)absenceDialog(userId,date);
     else editDialog(userId,date);
     break;
   }
   if(dialog)dialog.inboxContext={issue:current,month,user,absence};
  }
  function neighboringWorkTable(conflicts){
   if(!conflicts.length)return '';
   const kinds={record:'실제 출퇴근',schedule:'등록된 근무표',restore:'함께 복원할 근무표'};
   return '<p role="status">시간이 겹치는 기록이 있습니다. 아래 날짜와 시각을 확인해주세요.</p>'+
    '<div class="att-table-wrap"><table><thead><tr><th>이번 처리 대상</th><th>겹치는 기록</th></tr></thead><tbody>'+
    conflicts.map(x=>'<tr><th scope="row">'+esc(x.date+' · '+leaveRange(x.date,x.targetStartAt,x.targetEndAt))+'</th><td>'+
     esc(x.recordDate+' · '+(kinds[x.kind]||'근무 기록')+' · '+(x.endAt?leaveRange(x.recordDate,x.startAt,x.endAt):local(x.startAt).replace('T',' ')+' 출근 · 퇴근 전'))+
     '</td></tr>').join('')+'</tbody></table></div>';
  }
  function absenceDialog(id,date){
   const p=plan(id,date),previous=absenceFor(id,date),leave=ownLeave(id,date);
   if(!data.manager||data.monthClosed||!p)return;
   const partial=leave?.type==='annual'&&['am','pm'].includes(leave.part);
   const opts=(items,selected)=>items.map(([v,l])=>'<option value="'+v+'" '+(selected===v?'selected':'')+'>'+l+'</option>').join('');
   const original={startAt:p.start_at,endAt:p.end_at,breakMinutes:p.break_minutes,remainingWork:partial};
   const describe=schedule=>schedule?(schedule.remainingWork?'휴가 승인 후 남은 근무 ':'예정 근무 ')+leaveRange(date,schedule.startAt,schedule.endAt)+' · 예정 휴게 '+schedule.breakMinutes+'분':'확정할 근무표 없음';
   const dialogEpoch=epoch;let checked=null,pending=false;
   const d=show('미출근 사유 확정','<p>'+esc(name(id))+' · '+date+'</p><p data-absence-scope>'+esc(describe(original))+'</p><div data-absence-comparison></div><div data-absence-collisions></div><p data-absence-check-status role="status"></p>'+button('최신 근무 다시 확인','data-absence-check')+'<label>처리 구분<select name="kind" required>'+opts([['','선택해주세요'],['absent','결근'],['excused','기타 미근무 승인'],...(previous?[['clear','확정 해제']]:[])],previous?.kind)+'</select></label><label data-absence-pay>급여 정산 구분<select name="payTreatment">'+opts(Object.entries(noWorkPay),previous?.payTreatment)+'</select></label><label>확인 사유<textarea name="reason" required maxlength="1000"></textarea></label>',form=>{const v=n=>form.querySelector('[name='+n+']').value;return send({action:'absence.save',userId:id,date,month:date.slice(0,7),revision:checked.revision,scheduleRevision:checked.scheduleRevision,kind:v('kind'),payTreatment:v('payTreatment'),reason:v('reason')});});
   if(!d)return;
   const kind=d.querySelector('[name=kind]'),reason=d.querySelector('[name=reason]');
   const status=d.querySelector('[data-absence-check-status]'),collisions=d.querySelector('[data-absence-collisions]'),retry=d.querySelector('[data-absence-check]');
   const scope=d.querySelector('[data-absence-scope]'),compare=d.querySelector('[data-absence-comparison]');
   d.canSave=()=>!pending&&!!checked&&!checked.closed&&!!kind.value&&!!reason.value.trim()&&
    (kind.value==='clear'?checked.hasAbsence:checked.schedule?.ended&&!checked.conflicts.length);
   d.updateFields=()=>{d.querySelector('[data-absence-pay]').hidden=kind.value==='clear';retry.disabled=pending||busy;};
   async function checkWork(){
    if(pending)return;
    pending=true;checked=null;status.textContent='근무표와 출퇴근 확인 중…';collisions.replaceChildren();d.refresh();
    try{
     const result=await readAttendance('/attendance?settings=absence-conflicts&userId='+encodeURIComponent(id)+'&date='+date);
     if(!valid(dialogEpoch)||dialog!==d)return;
     checked=result;d.conflicted=false;
     const latest=result.schedule,changed=result.scheduleRevision!==p.revision;
     const before=describe(original),after=describe(latest);
     scope.textContent=before!==after?'':after;
     compare.innerHTML=before!==after?comparison([['근무시간',before,after]],'창을 열었을 때','현재 근무표'):'';
     collisions.innerHTML=neighboringWorkTable(result.conflicts);
     status.textContent=result.closed?'마감된 달입니다.':!latest?'확정할 근무표가 없습니다.':!latest.ended?'예정 근무가 끝난 뒤 확정할 수 있습니다.':changed?'근무표가 변경됐습니다. 현재 근무표를 확인한 뒤 확정해주세요.':'';
     if(changed||result.closed||result.conflicts.length||!latest?.ended)d.querySelector('[data-error]').textContent='';
    }catch(e){
     if(!valid(dialogEpoch)||dialog!==d)return;
     status.textContent=e.message||'최신 근무를 확인하지 못했습니다.';
     if([401,403].includes(e.status||e.statusCode)){scope.textContent='';compare.replaceChildren();d.querySelector('[data-error]').textContent='';}
    }
    finally{if(valid(dialogEpoch)&&dialog===d){pending=false;d.refresh();}}
   }
   retry.onclick=()=>{d.conflicted=false;void checkWork();};
   d.onConflict=async()=>{await Promise.all([checkWork(),load()]);};
   void checkWork();
  }
  function absenceOverlapSummary(issues,members,employee=''){
   const rows=issues.filter(x=>x.type==='absence_overlap'&&(!employee||x.userId===employee));
   if(!rows.length)return '';
   return '<div class="att-issue-list" data-ops-absence-rechecks><strong>미출근 재확인</strong>'+rows.map(x=>'<p>'+esc([x.date,members.find(m=>m.id===x.userId)?.name,x.label].filter(Boolean).join(' · '))+'</p>').join('')+'</div>';
  }
  function reviewAbsenceOverlap(issue){
   const overlaps=issue.records.map(x=>({date:issue.date,recordDate:x.date,kind:'record',startAt:x.inAt,endAt:x.outAt,targetStartAt:issue.startAt,targetEndAt:issue.endAt}));
   const d=show('미출근 재확인','<p>'+esc(name(issue.userId)+' · '+issue.date)+'</p>'+neighboringWorkTable(overlaps)+
    '<div class="att-toolbar">'+[...new Set(issue.records.map(x=>x.date))].map(date=>button(date+' 출퇴근 보기','data-absence-record-day="'+esc(date)+'"')).join('')+
    (data.manager&&!data.monthClosed?button('미출근 처리 보기','data-open-absence'):'')+'</div>',async()=>{});
   if(!d)return;
   d.canSave=()=>false;d.querySelector('[type=submit]').hidden=true;
   d.querySelectorAll('[data-absence-record-day]').forEach(b=>b.onclick=()=>{close();void open(b.dataset.absenceRecordDay,issue.userId);});
   const current=d.querySelector('[data-open-absence]');if(current)current.onclick=()=>{close();absenceDialog(issue.userId,issue.date);};
   d.refresh();
  }
  function leaveOverlapSummary(issues,members,employee=''){
   const rows=issues.filter(x=>['leave_overlap','leave_period_conflict'].includes(x.type)&&(!employee||x.userId===employee));
   if(!rows.length)return '';
   return '<div class="att-issue-list"><strong>휴가·휴직과 근무가 겹친 기록</strong>'+rows.map(x=>'<p>'+esc([x.date,members.find(m=>m.id===x.userId)?.name,x.label].filter(Boolean).join(' · '))+'</p>').join('')+'</div>';
  }
  function reviewLeaveOverlap(issue){
   const records=issue.records||[];
   const html='<p>'+esc(name(issue.userId))+' · 휴가 '+esc(issue.date)+' · '+esc(issue.label)+'</p>'+
    (records.length?'<ul>'+records.map(row=>'<li><strong>출퇴근 기록일 '+esc(row.date)+'</strong> · '+esc(local(row.inAt).replace('T',' ')+(row.outAt?' ~ '+local(row.outAt).replace('T',' '):' · 퇴근 전')+' · 겹침 '+row.overlapMinutes+'분')+' '+
     button('출퇴근 기록 열기','data-overlap-day="'+esc(row.date)+'" aria-label="'+esc(row.date+' 출퇴근 기록 열기')+'"')+'</li>').join('')+'</ul>':'<p>겹친 출퇴근 기록을 보려면 근태 목록을 새로고침해주세요.</p>')+
    '<div class="att-toolbar">'+button('승인 휴가 보기','data-overlap-leave')+'</div>';
   const d=show('휴가와 실제 근무 확인',html,()=>{});
   if(!d)return;
   d.canSave=()=>false;d.refresh();d.querySelector('[type=submit]').hidden=true;
   d.querySelectorAll('[data-overlap-day]').forEach(control=>control.onclick=()=>{
    const date=control.dataset.overlapDay;
    const back=personnelLink?.user===issue.userId?{personnelReturn:personnelLink.tab,attendanceMonth:date.slice(0,7)}:{};
    close();void open(date,issue.userId,back);
   });
   d.querySelector('[data-overlap-leave]').onclick=()=>{close();leaveReview(issue.id);};
  }
  function periodsSummary(periods,members,employee=''){
   const rows=(periods||[]).filter(p=>!employee||p.userId===employee);
   if(!rows.length)return '';
   const name=id=>members.find(m=>m.id===id)?.name||'직원';
   return '<details><summary>장기 휴직 기간 · '+rows.length+'건</summary>'+rows.map(p=>'<p>'+esc([name(p.userId),p.from+' ~ '+p.to,periodLeaveTypes[p.category],noWorkPay[p.paid],'복귀 '+p.returnOn].join(' · '))+'</p>').join('')+'</details>';
  }
  function settlementTimes(source,record){
   const scheduled=source.plans.find(p=>p.userId===record.userId&&p.date===record.date);
   const at=value=>value?local(value).replace('T',' '):'미기록';
   const span=(start,end)=>at(start)+' ~ '+at(end);
   const planText=!scheduled?'근무표 미등록':scheduled.kind==='work'?span(scheduled.startAt,scheduled.endAt)+' · 예정 휴게 '+minutes(scheduled.rest):scheduled.kind==='holiday'?'휴무':'휴가';
   return '<p><strong>예정 근무</strong> '+esc(planText)+'</p><p><strong>실제 출퇴근</strong> '+esc(span(record.inAt,record.outAt))+'</p>'+
    (record.segments?.length?'<p><strong>기록된 근무 구간</strong></p><pre>'+esc(segmentSummary(record.segments))+'</pre>':'')+
    '<p><strong>기록된 휴게 구간</strong></p><pre>'+esc(breakSummary(record.breaks))+'</pre>';
  }
  function frozenSettlementDisclosure(index,date,employee){
   return '<details data-ops-frozen-detail="'+index+'"><summary aria-label="'+esc(date+' '+(employee||'직원')+' 마감 정산 상세')+'">상세 보기</summary><div></div></details>';
  }
  function bindFrozenSettlements(container,snapshot,rows){
   for(const disclosure of container.querySelectorAll('[data-ops-frozen-detail]')){
    disclosure.ontoggle=()=>{
     if(!disclosure.isConnected||!disclosure.open)return;
     const detail=disclosure.lastElementChild;
     if(detail.hasChildNodes())return;
     const record=rows[Number(disclosure.dataset.opsFrozenDetail)];
     detail.innerHTML='<p>마감본에 저장된 기록 · 읽기 전용</p>'+settlementTimes(snapshot,record);
    };
   }
  }
  function closingArchives(state){
   return [...state.history.filter(h=>h.action==='month.close'&&h.before?.snapshot).map(h=>h.before.snapshot),...(state.snapshot?[state.snapshot]:[])];
  }
  function closingArchivesHTML(archives,opened){
   if(!archives.length)return '';
   return '<details data-ops-archives '+(opened?'open':'')+'><summary>월 마감본 · '+archives.length+'차</summary>'+archives.map((snapshot,i)=>{
    const label='마감 '+(i+1)+'차',member=id=>snapshot.members.find(m=>m.id===id)?.name||'직원';
    return '<details data-ops-archive-version="'+i+'"><summary>'+label+' · '+esc(local(snapshot.at).replace('T',' '))+' · 기록 '+snapshot.items.length+'건</summary>'+
     '<p>근무표 '+snapshot.plans.length+'건 · 휴가 '+snapshot.leaves.length+'건 · 확인할 업무 '+snapshot.issues.length+'건</p>'+
     '<div class="att-table-wrap"><table><thead><tr><th>날짜</th><th>직원</th><th>출퇴근</th><th>실제 근무</th><th>정산 상태</th><th>상세</th></tr></thead><tbody>'+snapshot.items.map((r,index)=>'<tr><td>'+esc(r.date)+'</td><th scope="row">'+esc(member(r.userId))+'</th><td>'+esc([r.inAt,r.outAt].filter(Boolean).map(x=>local(x).replace('T',' ')).join(' ~ '))+'</td><td>'+minutes(r.net)+'</td><td>'+esc(r.review?.current?settlementLabels[r.review.dayType]:'미확정')+'</td><td>'+frozenSettlementDisclosure(index,r.date,member(r.userId))+'</td></tr>').join('')+'</tbody></table></div>'+
     leaveOverlapSummary(snapshot.issues,snapshot.members)+button(label+' CSV 내려받기','data-ops-archive="'+i+'"')+'</details>';
   }).reverse().join('')+'</details>';
  }
  function operationsDialog(initial='summary',employee='',initialEmployee='',profileAlert=null,resumeClose=null){
   const filterScope=JSON.stringify([month,employee,initialEmployee]),previousFilters=settlementFiltersByScope.get(filterScope);
   let employeeFilter=previousFilters?.employeeFilter??(employee||initialEmployee),pendingOnly=previousFilters?.pendingOnly??false,settlementItems=[];
   const rememberFilters=()=>settlementFiltersByScope.set(filterScope,{employeeFilter,pendingOnly});
   let state=null,mode='',target='',reading=false,listStale=false,listReadAt='',latest=null,listScroll=0,profilesOpen=initial==='profiles',archivesOpen=false;const d=show(employee?'직원 근태 정산':'근태 정산·마감 및 직원 기준',(employee?button(returnLabel(),'data-linked-return'):'')+'<p>'+month+' · '+(employee?esc(name(employee)):data.manager?'전체 직원':'내 기록')+'</p><div data-ops-state role="status"></div><div data-ops-summary></div><div data-ops-editor></div>'+button('최신 내용 조회','data-ops-retry'),async()=>{await send(payload());});if(!d)return;d.classList.add('att-ops-dialog');const k=epoch,el=n=>d.querySelector('[name="'+n+'"]'),value=n=>el(n)?.value||'',content=d.querySelector('[data-ops-summary]'),editor=d.querySelector('[data-ops-editor]');d.querySelector('[data-linked-return]')?.addEventListener('click',returnPersonnel);
   const operationsPath='/attendance?settings=operations&month='+month;
   const listActionsLocked=()=>reading||busy||listStale||!state;
   const closeUnavailable=()=>!state.closed&&(month>=day(state.serverNow).slice(0,7)||state.pendingOvernight?.length||closeBlockers(state).length);
   function closeBlockers(source){
    return [...source.items.filter(row=>!row.outAt).map(row=>({...row,type:'open',label:'퇴근 미기록'})),
     ...source.issues.filter(row=>row.type==='request'||row.type==='leave')].sort((a,b)=>a.date.localeCompare(b.date));
   }
   function drawCloseBlockers(box,source){
    const blockers=source.manager&&!source.closed?closeBlockers(source):[];
    box.hidden=!blockers.length;
    const member=id=>source.members.find(row=>row.id===id)?.name||'직원';
    box.innerHTML=blockers.length?'<p><strong>마감 전 처리할 근태 · '+blockers.length+'건</strong></p><ul>'+
     blockers.map((row,index)=>{
      const text=row.date+' · '+member(row.userId)+' · '+row.label;
      const action=row.type==='open'?'퇴근 기록 열기':'승인 요청 검토';
      return '<li>'+esc(text)+' '+button(action,'data-ops-blocker="'+index+'" aria-label="'+esc(text+' · '+action)+'"')+'</li>';
     }).join('')+'</ul>':'';
    for(const control of box.querySelectorAll('[data-ops-blocker]')){
     control.onclick=()=>void openCloseBlocker(blockers[Number(control.dataset.opsBlocker)]);
    }
   }
   async function openCloseBlocker(blocker){
    if(!blocker||listActionsLocked()||!valid(k)||dialog!==d||!state?.manager||state.closed)return;
    const origin={month,selected,user,rosterFilter};
    const closing=mode==='month.close'?{reason:value('opsReason'),ack:!!el('ackIssues')?.checked,token:state.token}:null;
    rememberFilters();
    close();
    const returnToClose=async(notice='')=>{
     if(!valid(k)||dialog)return;
     ({month,selected,user,rosterFilter}=origin);
     await load('month');
     if(!valid(k)||dialog||month!==origin.month||selected!==origin.selected||user!==origin.user||rosterFilter!==origin.rosterFilter)return;
     if(error||!data?.manager){(root.querySelector('[data-month-retry],[data-own-after-denial]')||root.querySelector('[data-day-heading]'))?.focus();return;}
     root.querySelector('[data-operations]')?.focus({preventScroll:true});
     operationsDialog(initial,employee,initialEmployee,null,{closing,notice});
    };
    selected=blocker.date;user=blocker.userId;rosterFilter='';
    await load('month',selected);
    if(!valid(k)||dialog||month!==origin.month||selected!==blocker.date||user!==blocker.userId)return;
    if(error){await returnToClose('근태 기록을 불러오지 못했습니다. 해당 항목을 다시 열어주세요.');return;}
    if(data.manager&&!data.monthClosed){
     if(blocker.type==='open'){
      const punch=record(user,selected);
      if(punch?.id===blocker.id&&!punch.out_at&&canEditAttendance(user,selected))editDialog(user,selected);
     }else if(blocker.type==='request'){
      if(data.requests.some(row=>row.id===blocker.id&&row.user_id===user&&row.work_date===selected&&row.status==='pending'))requestDialog(blocker.id);
     }else if(data.leaves.some(row=>row.groupId===blocker.id&&row.userId===user&&row.date===selected&&['pending','cancel_pending'].includes(row.status))){
      leaveReview(blocker.id,true);
     }
    }
    if(dialog)dialog.onReturn=saved=>returnToClose(saved?'처리 결과를 반영해 마감 자료를 갱신했습니다.':'');
    else await returnToClose('해당 업무가 이미 처리되었거나 상태가 변경되었습니다.');
   }
   const settlementFields=['dayType','overtime','holiday','night','opsReason'];
   let settlementEditor=null;
   const settlementValues=()=>Object.fromEntries(settlementFields.map(key=>[key,value(key)]));
   function settlementBasis(source,record){
    const plan=source.plans.find(p=>p.userId===record.userId&&p.date===record.date);
    const work=source.workBasis?.find(x=>x.userId===record.userId)?.periods.find(x=>x.from<=record.date&&record.date<=x.to);
    return {items:[record],plans:plan?[plan]:[],workBasis:work?[{userId:record.userId,periods:[work]}]:[]};
   }
   function trackSettlementDraft(){
    if(!settlementEditor)return;
    const values=settlementValues(),changed=!fieldEqual(values,settlementEditor.initial);
    settlementEditor.values=values;
    if(changed)settlementDrafts.set(target,settlementEditor);
    else settlementDrafts.delete(target);
    const discard=editor.querySelector('[data-ops-discard]');
    discard.hidden=!changed;discard.disabled=busy||reading;
   }
   function focusSettlement(id){
    ([...content.querySelectorAll('[data-ops-record]')].find(button=>button.dataset.opsRecord===id)||retryList).focus({preventScroll:true});
   }
   const basisControls={profileKind:'kind',weeklyHours:'weeklyHours',weeklyHoliday:'weeklyHoliday'};
   const readBasis=()=>({profileKind:value('profileKind'),weeklyHours:value('weeklyHours'),weeklyHoliday:value('weeklyHoliday')});
   let savedBasis={};
   function payload(){const common={action:mode,month,revision:mode==='profile.save'?state.profileRevision:state.revision,reason:value('opsReason')};if(mode==='profile.save')return {...common,profile:{userId:target,kind:value('profileKind'),joined:value('joined'),left:value('left'),weeklyHours:Number(value('weeklyHours')),weeklyHoliday:Number(value('weeklyHoliday')),reviewOn:value('reviewOn'),note:value('profileNote'),...(Object.keys(basisControls).some(k=>value(k)!==savedBasis[k])?{effectiveOn:value('workEffective')}: {})}};if(mode==='settlement.save'){const r=state.items.find(x=>x.id===target);return {...common,id:r.id,recordRevision:r.recordRevision,scheduleRevision:r.scheduleRevision,dayType:value('dayType'),overtime:Number(value('overtime')),holiday:Number(value('holiday')),night:Number(value('night'))};}return {...common,token:state.token,ackIssues:!!el('ackIssues')?.checked};}
   const closeNeedsAck=()=>!!state?.issues.length||!!state?.items.some(row=>!row.review?.current);
   let baseline='';const draftState=()=>{const p=payload();delete p.reason;return JSON.stringify(p);};
   d.canSave=()=>!!mode&&!!state&&!reading&&!listStale&&!!value('opsReason').trim()&&(mode==='month.close'?
    state?.manager&&!state.closed&&!state.pendingOvernight?.length&&!closeBlockers(state).length&&(!closeNeedsAck()||!!el('ackIssues')?.checked):
    mode==='month.reopen'||draftState()!==baseline);
   d.updateFields=()=>{d.querySelector('[type=submit]').hidden=!mode;d.querySelector('[data-ops-retry]').disabled=reading||busy||!!mode;
    const ack=el('ackIssues');
    if(ack){
     const needed=closeNeedsAck()&&state?.manager&&!state.closed;
     ack.closest('[data-close-ack]').hidden=!needed;
     ack.disabled=!needed||busy||!!d.conflicted;
    }
    const locked=listActionsLocked(),exportList=content.querySelector('[data-ops-list-export]');
    if(exportList)exportList.disabled=locked||!settlementItems.length;
    const closeControl=content.querySelector('[data-ops-close]');
    if(closeControl)closeControl.disabled=locked||closeUnavailable();
    for(const control of content.querySelectorAll('[data-ops-record],[data-ops-profile],[data-ops-export],[data-ops-archive],[data-ops-blocker]'))control.disabled=locked;
    trackSettlementDraft();
   };
   function settlementReference(record,expanded=false){
    return '<p>실제 근무 '+minutes(record.net)+' · 계획 초과 '+minutes(record.plannedExtra)+' · 휴무일 근무 '+minutes(record.offday)+'</p>'+
     '<p>22시–06시 구간 '+minutes(record.nightWindow)+' · 실제 휴게 '+record.rest+'분</p>'+
     '<details data-ops-time-details '+(expanded?'open':'')+'><summary>예정 근무·실제 출퇴근·휴게 시각</summary>'+
     settlementTimes(state,record)+'</details>';
   }
   function edit(action,id){if(!state||reading||listStale)return;listScroll=d.scrollTop;profilesOpen=content.querySelector('[data-ops-profiles]')?.open||false;mode=action;target=id||'';content.hidden=true;let html='';if(action==='profile.save'){const x=state.profiles.find(p=>p.userId===id)||{kind:'employee',joined:'',left:'',weeklyHours:0,weeklyHoliday:-1,reviewOn:'',note:''},today=day(state.serverNow),effective=x.left&&x.left<today?x.left:today;html='<h4>'+esc(state.members.find(m=>m.id===id)?.name)+' · 재직·근무 기준</h4><div class="att-form-grid">'+input('근무 기준 적용일','workEffective',effective,'date','required')+'<label>구분<select name="profileKind">'+[['employee','직원'],['owner','원장·사업주'],['other','기타']].map(([v,l])=>'<option value="'+v+'" '+(x.kind===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+input('입사일','joined',x.joined,'date')+input('퇴사일 · 마지막 재직일','left',x.left,'date')+input('주당 계약 근무시간','weeklyHours',x.weeklyHours,'number','min="0" max="168" step="0.5" required')+'<label>약정 주휴일<select name="weeklyHoliday">'+['미지정','일','월','화','수','목','금','토'].map((l,i)=>'<option value="'+(i-1)+'" '+(x.weeklyHoliday===i-1?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+input('다음 연차 부여 확인일','reviewOn',x.reviewOn,'date')+'</div><label>근무 기준 메모<textarea name="profileNote" maxlength="500">'+esc(x.note)+'</textarea></label>'+workTermsHTML(x)+'<small>계약시간과 주휴일은 적용일 이후의 근태·급여 준비에 표시됩니다.</small>';
    }else if(action==='settlement.save'){const r=state.items.find(x=>x.id===id),x=r.review,work=state.workBasis?.find(x=>x.userId===r.userId)?.periods.find(x=>x.from<=r.date&&r.date<=x.to);html='<h4>'+esc(state.members.find(m=>m.id===r.userId)?.name)+' · '+r.date+'</h4>'+(work?'<p>해당일 기준 · 주 '+work.weeklyHours+'시간 · 주휴일 '+(weekDayNames[work.weeklyHoliday]||'미지정')+'</p>':'')+'<div data-ops-settlement-reference>'+settlementReference(r)+'</div><label>이 날의 정산 구분<select name="dayType"><option value="">선택해주세요</option>'+Object.entries(settlementLabels).map(([v,l])=>'<option value="'+v+'" '+(x?.dayType===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><div class="att-form-grid">'+input('정산 대상 연장(분)','overtime',x?.overtime??'','number','min="0" max="'+r.net+'" required')+input('정산 대상 휴일(분)','holiday',x?.holiday??'','number','min="0" max="'+r.net+'" required')+input('휴게 제외 실제 야간(분)','night',x?.night??r.nightExact??(r.nightWindow===0?0:''),'number','min="0" max="'+r.nightWindow+'" required')+'</div><small>병원 적용 기준과 실제 근무를 확인한 시간을 입력합니다. 연장·휴일 시간은 중복 합산하지 않으며 야간은 함께 해당할 수 있습니다. 야간 휴게 위치를 확인하고 입력하세요. 수당 금액은 계산하지 않습니다.</small>';}
    else if(action==='month.close'){html='<h4>'+month+' 월 마감</h4><p>근태 '+state.items.length+'건 · 확인할 업무 '+state.issues.length+'건 · 정산 미확정 '+state.items.filter(x=>!x.review?.current).length+'건</p>'+leaveOverlapSummary(state.issues,state.members)+'<div data-close-editor-blockers hidden></div><p>마감 시 현재 근태·근무표·휴가·정산 값을 고정합니다.</p><label class="att-check" data-close-ack hidden><input type="checkbox" name="ackIssues">남은 미확인 항목을 확인했습니다. 미확정 표시를 유지한 채 마감합니다.</label>';}
    else html='<h4>'+month+' 마감 해제</h4><p>수정이 가능해지며 기존 마감 자료와 해제 이력은 보존됩니다.</p>';
    editor.innerHTML=button('목록으로','data-ops-back')+html+'<label>확인·변경 사유<textarea name="opsReason" maxlength="1000" required></textarea></label>';if(mode==='settlement.save')el('dayType').required=true;
    if(mode==='month.close')drawCloseBlockers(editor.querySelector('[data-close-editor-blockers]'),state);
    if(mode==='profile.save'){
     baseline='';savedBasis=readBasis();selectWorkBasis(false);
     el('workEffective').addEventListener('change',()=>selectWorkBasis(true));
     if(!state.profiles.some(p=>p.userId===target))el('joined').addEventListener('change',()=>{if(el('joined').value&&el('workEffective').value===day(state.serverNow))el('workEffective').value=el('joined').value;});
    }
    editor.querySelector('[data-ops-back]').onclick=async()=>{
     if(mode==='settlement.save'&&valid(k)&&dialog===d&&!busy){
      const recordId=target;
      trackSettlementDraft();returnToList();drawSettlementRows();focusSettlement(recordId);
      return;
     }
     if(d.dataset.dirty==='true'&&!await g.ClinicDialog.confirm({message:'작성한 변경을 닫고 목록으로 돌아갈까요?',confirmLabel:'목록으로',valid:()=>valid(k)&&dialog===d}))return;
     if(valid(k)&&dialog===d)returnToList();
    };
    baseline=(mode==='profile.save'&&!state.profiles.some(p=>p.userId===target)||mode==='settlement.save'&&!state.items.find(r=>r.id===target)?.review?.current)?'':draftState();
    if(mode==='settlement.save')bindSettlementDraft(id);
    d.resetDirty();d.refresh();
   }
   function bindSettlementDraft(id){
    const record=state.items.find(x=>x.id===id),stored=settlementDrafts.get(id);
    const saved=stored?.basis.items[0];
    const draft=saved?.userId===record.userId?stored:null;
    settlementEditor=draft||{basis:settlementBasis(state,record),initial:settlementValues()};
    for(const key of settlementFields){
     const field=el(key);field.setAttribute('data-dirty-ignore','');
     if(draft)field.value=draft.values[key];
    }
    editor.insertAdjacentHTML('beforeend',button('작성 내용 버리기','data-ops-discard hidden'));
    editor.querySelector('[data-ops-discard]').onclick=async()=>{
     const current=()=>valid(k)&&dialog===d&&mode==='settlement.save'&&target===id&&!busy;
     if(!current()||!settlementDrafts.has(id))return;
     const confirmed=await g.ClinicDialog.confirm({message:'이 정산 기록의 작성 내용을 버릴까요?',confirmLabel:'작성 내용 버리기',destructive:true,valid:current});
     if(!confirmed||!current())return;
     settlementDrafts.delete(id);returnToList();drawSettlementRows();focusSettlement(id);
    };
    if(draft&&(saved.recordRevision!==record.recordRevision||saved.scheduleRevision!==record.scheduleRevision||operationDifferences(state,draft.basis,true).length)){
     d.conflicted=true;
     showOperationComparison(state,draft.basis,true);
    }
   }
   function workTermsHTML(profile){
    return profile?.workTerms?.length?'<details><summary>적용일별 근무 기준</summary>'+profile.workTerms.map(t=>'<p>'+esc((t.effectiveOn||'기존 기준')+' · '+staffWorkKinds[t.kind]+' · 주 '+t.weeklyHours+'시간 · 주휴일 '+(weekDayNames[t.weeklyHoliday]||'미지정'))+'</p>').join('')+'</details>':'';
   }
   const workBasisAt=(profile,date)=>profile?.workTerms?.filter(x=>x.effectiveOn<=date).at(-1)||profile;
   function selectWorkBasis(preserve){
    const basis=workBasisAt(state.profiles.find(x=>x.userId===target),value('workEffective'));
    if(!basis)return;
    for(const [control,key] of Object.entries(basisControls)){
     if(!preserve||value(control)===savedBasis[control])el(control).value=basis[key];
     savedBasis[control]=String(basis[key]);
    }
    const before=baseline?JSON.parse(baseline):null;
    if(before?.profile){for(const [control,key] of Object.entries(basisControls))before.profile[key]=key==='kind'?savedBasis[control]:Number(savedBasis[control]);baseline=JSON.stringify(before);}
    d.refresh();
   }
   function pendingOvernightHTML(){
    return state.pendingOvernight?.length&&!state.closed?'<div data-pending-overnight role="status"><b>전월 야간 근무 종료 후 마감할 수 있습니다.</b>'+state.pendingOvernight.map(x=>'<p>'+esc(state.members.find(m=>m.id===x.userId)?.name+' · '+x.date+' 근무표 · 종료 예정 '+local(x.endAt).replace('T',' '))+'</p>').join('')+'</div>':'';
   }
   function draw(){const members=employee?state.members.filter(m=>m.id===employee):state.members,archives=state.manager&&!employee?closingArchives(state):[];content.innerHTML='<p class="att-ops-status">'+(state.closed?'마감 완료 · 고정된 자료를 내려받을 수 있습니다.':'미마감 · 현재 기록 기준')+'</p><div class="att-toolbar">'+(employee?'':button(state.closed?'마감 자료 CSV':state.manager?'월 전체 정산 CSV':'현재 정산 자료 CSV','data-ops-export'))+(state.manager&&!employee?button(state.closed?'마감 해제':'월 마감','data-ops-close '+(closeUnavailable()?'disabled':'')):'')+'</div>'+(!employee?pendingOvernightHTML():'')+(state.manager&&!employee&&!state.closed&&month<day(state.serverNow).slice(0,7)?'<div data-close-list-blockers hidden></div>':'')+closingArchivesHTML(archives,archivesOpen)+absenceOverlapSummary(state.issues,members,employee)+leaveOverlapSummary(state.issues,members,employee)+periodsSummary(state.closed?state.snapshot?.leavePeriods:state.leavePeriods,members,employee)+'<small>계획 초과·휴무일 근무는 근무표 대비 집계입니다. 정산 대상은 관리자가 별도로 확인합니다. 미확정 항목은 0으로 바꾸지 않습니다.</small>'+settlementFilters(members)+'<div class="att-table-wrap"><table><thead><tr><th>직원·날짜</th><th>실제 근무</th><th>정산 상태</th><th>정산 연장·휴일·야간</th><th></th></tr></thead><tbody data-ops-settlement-rows></tbody></table></div>'+((state.absences||[]).some(x=>!employee||x.userId===employee)?'<details><summary>미출근 처리 내역</summary>'+(state.absences||[]).filter(x=>!employee||x.userId===employee).map(x=>'<p>'+esc([x.date,state.members.find(m=>m.id===x.userId)?.name,absenceText(x)].filter(Boolean).join(' · '))+'</p>').join('')+'</details>':'')+'<details data-ops-profiles '+(profilesOpen?'open':'')+'><summary>직원 재직·근무 기준</summary>'+members.map(m=>{const p=state.profiles.find(p=>p.userId===m.id);return '<div class="att-profile-row"><div><b>'+esc(m.name)+'</b><p>'+esc(p?(p.joined||'입사일 미등록')+' ~ '+(p.left||'재직 중')+' · 주 '+p.weeklyHours+'시간':'기준 미등록')+'</p>'+(p?.reviewOn?'<small>연차 부여 확인일 '+p.reviewOn+(p.reviewOn<=day()?' · 확인 필요':'')+'</small>':'')+'</div>'+(state.manager?button('기준 설정','data-ops-profile="'+esc(m.id)+'"'):'')+'</div>';}).join('')+'</details>'+(!employee&&state.history.length?'<details><summary>정산·마감 이력</summary>'+state.history.map(h=>'<p>'+esc(local(h.at).replace('T',' ')+' · '+({'settlement.save':'정산 확인','month.close':'월 마감','month.reopen':'마감 해제'}[h.action]||h.action)+' · '+h.reason)+'</p>').join('')+'</details>':'');
    const blockers=content.querySelector('[data-close-list-blockers]');
    if(blockers)drawCloseBlockers(blockers,state);
    const archiveList=content.querySelector('[data-ops-archives]');
    if(archiveList)archiveList.ontoggle=()=>{if(archiveList.isConnected)archivesOpen=archiveList.open;};
    for(const archive of content.querySelectorAll('[data-ops-archive-version]')){
     const snapshot=archives[Number(archive.dataset.opsArchiveVersion)];
     bindFrozenSettlements(archive,snapshot,snapshot.items);
    }
    content.querySelectorAll('[data-ops-archive]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.opsArchive);exportOperations(archives[i],'마감 '+(i+1)+'차');});
    content.querySelector('[data-ops-export]')?.addEventListener('click',()=>exportOperations(state.closed?state.snapshot:state,state.closed?'마감':'현재'));content.querySelector('[data-ops-close]')?.addEventListener('click',()=>edit(state.closed?'month.reopen':'month.close'));content.querySelectorAll('[data-ops-profile]').forEach(b=>b.onclick=()=>edit('profile.save',b.dataset.opsProfile));const employeeSelect=content.querySelector('[data-ops-employee]'),pendingCheck=content.querySelector('[data-ops-pending-only]');
    if(employeeSelect)employeeSelect.onchange=()=>{employeeFilter=employeeSelect.value;rememberFilters();drawSettlementRows();};
    if(pendingCheck)pendingCheck.onchange=()=>{pendingOnly=pendingCheck.checked;rememberFilters();drawSettlementRows();};
    drawSettlementRows();
   }
   function settlementFilters(members){
    if(!state.manager){settlementFiltersByScope.clear();employeeFilter=employee||initialEmployee;pendingOnly=false;return '';}
    if(!employee&&employeeFilter&&!members.some(m=>m.id===employeeFilter)){
     employeeFilter=members.some(m=>m.id===initialEmployee)?initialEmployee:'';
     rememberFilters();
    }
    return '<div class="att-actions att-ops-filters">'+
     (!employee?'<label>정산 목록 직원<select data-ops-employee><option value="">전체 직원</option>'+
      members.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===employeeFilter?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label>':'')+
     '<label class="att-check"><input type="checkbox" data-ops-pending-only '+(pendingOnly?'checked':'')+'> 미확정·재확인만</label>'+button('현재 목록 CSV','data-ops-list-export')+'</div>';
   }
   function drawSettlementRows(){
    const filter=employee||(state.manager?employeeFilter:'');
    const snapshot=state.closed?state.snapshot:null,source=snapshot||state;
    const member=id=>source.members.find(m=>m.id===id)?.name;
    const rows=settlementItems=source.items.filter(r=>(!filter||r.userId===filter)&&(!pendingOnly||r.outAt&&!r.review?.current));
    const exportList=content.querySelector('[data-ops-list-export]');
    if(exportList)exportList.onclick=()=>{if(!listActionsLocked()&&rows.length)exportOperations(source,'정산 목록',rows);};
    const list=content.querySelector('[data-ops-settlement-rows]');
    list.innerHTML=rows.map((r,index)=>'<tr><th>'+esc(member(r.userId))+'<br>'+r.date+'</th><td>'+minutes(r.net)+'</td><td>'+
     (!r.outAt?'미퇴근':r.review?.current?settlementLabels[r.review.dayType]:r.review?'기록 변경 · 재확인':'미확정')+'</td><td>'+
     (r.review?.current?[r.review.overtime,r.review.holiday,r.review.night].map(minutes).join(' / '):'미확정')+'</td><td>'+
     (snapshot?frozenSettlementDisclosure(index,r.date,member(r.userId)):state.manager&&r.outAt&&!state.closed?
      button('정산 확인','data-ops-record="'+esc(r.id)+'"')+(settlementDrafts.has(r.id)?' <small>작성 중</small>':''):'')+'</td></tr>').join('')||
     '<tr><td colspan="5">'+(pendingOnly?'미확정·재확인할 정산 기록이 없습니다.':'이 달에 정산할 근태 기록이 없습니다.')+'</td></tr>';
    if(snapshot)bindFrozenSettlements(list,snapshot,rows);
    for(const action of list.querySelectorAll('[data-ops-record]'))action.onclick=()=>void openSettlement(action.dataset.opsRecord);
    d.refresh();
   }
   async function openSettlement(id){
    if(listActionsLocked()||mode||!state?.manager||state.closed)return;
    if(!settlementDrafts.has(id)){edit('settlement.save',id);return;}
    reading=true;status.textContent='최신 정산 기록을 확인하고 있습니다.';d.refresh();
    try{
     const fresh=await readAttendance(operationsPath);
     if(!valid(k)||dialog!==d)return;
     useList(fresh);
     if(!fresh.manager||fresh.closed||!fresh.items.some(r=>r.id===id&&r.outAt)){
      status.textContent=!fresh.manager?'정산 기록을 조회할 권한이 없습니다.':fresh.closed?'마감된 달입니다.':'이 정산 기록의 상태가 변경되었습니다.';
      return;
     }
     status.textContent='';
     edit('settlement.save',id);
    }catch(error){
     if(!valid(k)||dialog!==d)return;
     const denied=[401,403].includes(Number(error.status||error.statusCode));
     if(denied)clearList();
     status.textContent=denied?'정산 기록을 조회할 권한이 없습니다.':'최신 정산 기록을 불러오지 못했습니다. 같은 기록을 다시 열어주세요.';
    }finally{if(dialog===d){reading=false;d.refresh();if(!mode)focusSettlement(id);}}
   }
   function returnToList(){mode='';target='';settlementEditor=null;editor.replaceChildren();content.hidden=false;d.conflicted=false;d.querySelector('[data-conflict]').replaceChildren();d.querySelector('[data-error]').textContent='';d.resetDirty();d.scrollTop=listScroll;}
   const status=d.querySelector('[data-ops-state]'),retryList=d.querySelector('[data-ops-retry]');
   let settlementSaved=null;
   function focusSettlementResult(saved){
    const controls=[...content.querySelectorAll('[data-ops-record]')];
    const next=pendingOnly?controls[saved.index]||controls[0]:controls.find(control=>control.dataset.opsRecord===saved.id);
    if(next)next.focus();
    else{status.tabIndex=-1;status.focus();}
   }
   d.afterSave=async()=>{
    const settling=mode==='settlement.save';
    settlementSaved=settling?{id:target,index:settlementItems.findIndex(row=>row.id===target)}:null;
    if(settling)settlementDrafts.delete(target);
    returnToList();
    await read();
    if(!valid(k)||dialog!==d)return;
    if(settlementSaved)retryList.focus({preventScroll:true});
    else if(!settling)d.scrollTop=listScroll;
   };
   function clearList(){
    state=null;listStale=false;listReadAt='';settlementItems=[];content.replaceChildren();
   }
   function useList(result){
    reading=false;state=result;listStale=false;
    listReadAt=local(new Date().toISOString()).replace('T',' ');
    draw();
   }
   async function read(keepPrevious=false){
    if(reading)return;
    const previous=keepPrevious&&!!state&&!!listReadAt,scroll=d.scrollTop;
    const previousLabel=previous?' 같은 달의 이전 결과를 읽기 전용으로 표시합니다. 조회 시각 '+listReadAt+'.':'';
    reading=true;
    if(previous)listStale=true;
    else clearList();
    status.textContent=settlementSaved?'정산은 저장됐습니다. 목록을 다시 불러오고 있습니다.':
     '정산·재직 기준을 확인하고 있습니다.'+previousLabel;
    d.refresh();
    try{
     const r=await a.request(operationsPath);
     if(!valid(k)||dialog!==d)return;
     useList(r);
     if(previous)d.scrollTop=scroll;
     status.textContent=settlementSaved?'정산을 저장했습니다. 목록을 갱신했습니다.':'';
     if(settlementSaved){
      d.scrollTop=listScroll;
      focusSettlementResult(settlementSaved);
      settlementSaved=null;
     }
     retryList.textContent='최신 내용 조회';
     if(resumeClose){
      const resume=resumeClose;resumeClose=null;
      if(resume.closing&&state.manager){
       edit('month.close');
       el('opsReason').value=resume.closing.reason;
       el('ackIssues').checked=closeNeedsAck()&&!!resume.closing.ack&&state.token===resume.closing.token;
       d.refresh();
      }
      if(resume.notice)status.textContent=resume.notice;
      (el('opsReason')||content.querySelector('[data-ops-close]:enabled')||retryList).focus({preventScroll:true});
     }
     if(profileAlert){
      const {userId,date}=profileAlert,today=day(state.serverNow);
      profileAlert=null;
      const profile=state.profiles.find(p=>p.userId===userId);
      if(!state.manager||!state.members.some(m=>m.id===userId))status.textContent='해당 직원의 근무 기준을 열 수 없습니다.';
      else if(state.closed)status.textContent='마감된 달입니다. 목록에서 현재 기준을 확인해주세요.';
      else if(profile?.reviewOn!==date||date>today||profile.left&&profile.left<today)
       status.textContent='연차 부여 확인 일정이 변경되었습니다. 최신 근무 기준을 표시합니다.';
      else {
       edit('profile.save',userId);
       el('reviewOn').focus();
      }
     }
    }catch(e){if(valid(k)&&dialog===d){
     const code=Number(e.status||e.statusCode||0),denied=code===401||code===403;
     const canRetain=previous&&(!code||code===408||code===429||code>=500);
     if(!canRetain)clearList();
     if(denied){settlementFiltersByScope.clear();employeeFilter=employee||initialEmployee;pendingOnly=false;}
     status.textContent=settlementSaved?
      (denied?'정산은 저장됐습니다. 목록 조회 권한을 확인해주세요.':'정산은 저장됐습니다. 목록만 다시 불러와 주세요.'):
      denied?'정산 목록을 조회할 권한이 없습니다.':
      (e.message||'불러오지 못했습니다. 같은 창에서 다시 조회해주세요.')+(canRetain?previousLabel:'');
     if(settlementSaved||canRetain)retryList.textContent='목록 다시 불러오기';
    }}
    finally{if(dialog===d){reading=false;d.refresh();}}
   }
   retryList.onclick=()=>void read(true);
   function operationDifferences(fresh,previous=state,onlyChanges=false){
    const rows=[],readOnly=Symbol(),text=v=>v==null?'':String(v);
    const add=(label,before,after,draft=readOnly,format=text)=>{
     if(fieldEqual(before,after)&&(onlyChanges||draft===readOnly||fieldEqual(before,draft)))return;
     rows.push([label,format(before),format(after),draft===readOnly?'—':format(draft)]);
    };
    const mins=v=>v==null?'':v+'분',hours=v=>v==null?'':v+'시간';
    const numberInput=key=>value(key)===''?null:Number(value(key));
    if(mode==='profile.save'){
     const effective=value('workEffective');
     const values=source=>{
      const profile=source.profiles.find(p=>p.userId===target),basis=workBasisAt(profile,effective);
      return {kind:basis?.kind||'employee',joined:profile?.joined||'',left:profile?.left||'',weeklyHours:basis?.weeklyHours??0,
       weeklyHoliday:basis?.weeklyHoliday??-1,reviewOn:profile?.reviewOn||'',note:profile?.note||'',effectiveOn:basis?.effectiveOn||''};
     };
     const before=values(state),after=values(fresh),draft=payload().profile;
     draft.effectiveOn??=before.effectiveOn;
     for(const [label,key,format] of [
      ['근무 기준 적용일','effectiveOn'],['근무 구분','kind',v=>staffWorkKinds[v]],
      ['입사일','joined'],['퇴사일','left'],['주당 계약 근무시간','weeklyHours',hours],
      ['약정 주휴일','weeklyHoliday',v=>weekDayNames[v]||'미지정'],['연차 부여 확인일','reviewOn'],['근무 기준 메모','note']
     ])add(label,before[key],after[key],draft[key],format);
    }else if(mode==='settlement.save'){
     const before=previous.items.find(r=>r.id===target),after=fresh.items.find(r=>r.id===target);
     const dateTime=v=>v?local(v).replace('T',' '):'';
     const planLabel=(source,record)=>{
      const plan=source.plans.find(p=>p.userId===record?.userId&&p.date===record?.date);
      if(!plan)return '미등록';
      if(plan.kind!=='work')return plan.kind==='holiday'?'휴무':'휴가';
      return dateTime(plan.startAt)+' ~ '+dateTime(plan.endAt)+' · 휴게 '+plan.rest+'분';
     };
     const termLabel=(source,record)=>{
      if(!record)return '';
      const term=source.workBasis?.find(x=>x.userId===record.userId)?.periods.find(x=>x.from<=record.date&&record.date<=x.to);
      return term?staffWorkKinds[term.kind]+' · 주 '+term.weeklyHours+'시간 · '+(weekDayNames[term.weeklyHoliday]||'주휴일 미지정'):'미등록';
     };
     add('근무일',before?.date,after?.date);
     add('근무표',planLabel(previous,before),planLabel(fresh,after));
     add('적용 근무 기준',termLabel(previous,before),termLabel(fresh,after));
     for(const [label,key,format] of [
      ['출근 시각','inAt',dateTime],['퇴근 시각','outAt',dateTime],['실제 근무','net',mins],['실제 휴게','rest',mins],
      ['계획 초과','plannedExtra',mins],['휴무일 근무','offday',mins],['야간 구간','nightWindow',mins],['휴게 제외 야간','nightExact',mins]
     ])add(label,before?.[key],after?.[key],readOnly,format);
     add('휴게 시각',breakSummary(before?.breaks||[]),breakSummary(after?.breaks||[]));
     add('실제 근무 구간',segmentSummary(before?.segments||[]),segmentSummary(after?.segments||[]));
     for(const [label,key] of [['정산 구분','dayType'],['정산 연장','overtime'],['정산 휴일','holiday'],['정산 야간','night']]){
      const dayType=key==='dayType';
      add(label,before?.review?.[key]??null,after?.review?.[key]??null,dayType?value(key)||null:numberInput(key),dayType?v=>settlementLabels[v]:mins);
     }
    }else{
     add('월 마감 상태',state.closed,fresh.closed,readOnly,closed=>closed?'마감 완료':'미마감');
     for(const [label,key] of [['출퇴근·정산 기록','items'],['근무표','plans'],['휴가','leaves'],['미출근','absences'],
      ['장기 휴직','leavePeriods'],['확인할 근태 업무','issues'],['전월 야간 근무','pendingOvernight']]){
      const before=state[key]||[],after=fresh[key]||[];
      if(!fieldEqual(before,after))rows.push([label,before.length+'건',after.length+'건 · 내역 변경','—']);
     }
    }
    return rows;
   }
   function showOperationComparison(fresh,previous=state,onlyChanges=false){
    const box=d.querySelector('[data-conflict]');
    latest=fresh;
    if(mode==='settlement.save'&&!fresh.manager){
     returnToList();state=fresh;draw();status.textContent='정산 기록을 조회할 권한이 없습니다.';return;
    }
    const rows=operationDifferences(fresh,previous,onlyChanges);
    box.innerHTML='<b>최신 내역과 비교</b>'+
     (rows.length?comparison(rows,'기존 값','최신 값','내 입력'):'<p>이 화면에서 비교할 항목의 값은 같습니다. 최신 내역을 확인한 뒤 다시 저장할 수 있습니다.</p>')+
     (mode==='month.close'?'<div data-close-conflict-blockers hidden></div>':'')+
     button('최신 내역 확인 · 입력 유지','data-ops-rebase');
    const blockerBox=box.querySelector('[data-close-conflict-blockers]');
    if(blockerBox)drawCloseBlockers(blockerBox,fresh);
    box.querySelector('[data-ops-rebase]').onclick=()=>{
     if(mode==='settlement.save'&&!latest.items.some(x=>x.id===target&&x.outAt)||mode!=='profile.save'&&mode!=='month.reopen'&&latest.closed){
      d.querySelector('[data-error]').textContent='마감되었거나 처리할 기록이 없습니다. 입력을 보관한 뒤 창을 닫아주세요.';return;
     }
     if(mode==='month.close'&&state.token!==latest.token)el('ackIssues').checked=false;
     state=latest;d.conflicted=false;box.replaceChildren();
     if(mode==='settlement.save'){
      const record=state.items.find(r=>r.id===target);
      const reference=editor.querySelector('[data-ops-settlement-reference]');
      reference.innerHTML=settlementReference(record,reference.querySelector('details').open);
      el('overtime').max=el('holiday').max=record.net;
      el('night').max=record.nightWindow;
      settlementEditor.basis=settlementBasis(state,record);
     }
     if(mode==='month.close')drawCloseBlockers(editor.querySelector('[data-close-editor-blockers]'),state);
     d.querySelector('[data-error]').textContent=mode==='month.close'&&state.pendingOvernight?.length?
      '전월 야간 근무 종료 후 마감할 수 있습니다. '+state.pendingOvernight.map(x=>local(x.endAt).replace('T',' ')).join(', '):
      '입력 내용을 유지했습니다. 최신 기준으로 확인 후 저장하세요.';
     d.refresh();
    };
   }
   d.onConflict=()=>conflictLoad(d,async()=>{
    try{return await readAttendance(operationsPath);}
    catch(error){
     if(valid(k)&&dialog===d&&mode==='settlement.save'&&[401,403].includes(Number(error.status||error.statusCode))){
      returnToList();state=null;content.replaceChildren();settlementItems=[];
      status.textContent='정산 기록을 조회할 권한이 없습니다.';
      return null;
     }
     throw error;
    }
   },fresh=>{if(fresh)showOperationComparison(fresh);});
   d.refresh();void read();
  }
  function exportOperations(source,label,listItems=null){
   if(!source)return;
   const member=id=>source.members.find(m=>m.id===id)?.name||'직원';
   const rows=[['자료 구분','직원','날짜','출근','퇴근','휴게(분)','실제 근무(분)','계획 초과(분)','일반 휴무일 근무(분)','정산 구분','정산 연장(분)','정산 휴일(분)','실제 야간(분)','상태'],
    ...(listItems??source.items).map(r=>[
     label,member(r.userId),r.date,local(r.inAt),local(r.outAt),r.rest,r.net??'미확정',r.plannedExtra??'미확정',r.offday??'미확정',
     r.review?.current?settlementLabels[r.review.dayType]:'미확정',
     ...['overtime','holiday','night'].map(k=>r.review?.current?r.review[k]:'미확정'),r.review?.current?'정산 확인':'미확정'
    ])];
   if(listItems===null){
    for(const p of source.plans){
     if(source.items.some(r=>r.userId===p.userId&&r.date===p.date))continue;
     const absence=(source.absences||[]).find(x=>x.userId===p.userId&&x.date===p.date);
     const status=p.outsideEmployment?'퇴사 후 배정 제외':p.kind==='work'?(absence?absenceText(absence):'출퇴근 기록 없음'):p.kind==='leave'?'휴가':'휴무';
     rows.push([label,member(p.userId),p.date,'','','','','','','','','','',status]);
    }
    for(const l of source.leaves)rows.push([label,member(l.userId),l.date,'','','','','','','','','','',({annual:'연차',sick:'병가',other:'기타 휴가'}[l.type]||l.type)+' · '+({full:'종일',am:'오전 반차',pm:'오후 반차'}[l.part]||l.part)+' · '+leaveStates[l.status]]);
    for(const p of source.leavePeriods||[])rows.push([label,member(p.userId),p.from+' ~ '+p.to,'','','','','','','','','','',periodLeaveTypes[p.category]+' · '+noWorkPay[p.paid]+' · 복귀 '+p.returnOn]);
    for(const x of source.issues)rows.push([label,member(x.userId),x.date,'','','','','','','','','','',x.label]);
   }
   const cell=value=>'"'+String(value??'').replace(/^[=+@-]/,x=>"'"+x).replace(/"/g,'""')+'"';
   const blob=new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='근태-'+label+'-'+source.month+'.csv';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function leaveWorkConflict(source,date,p,q,part){
   if((part==='full'||!source.workLogs)&&source.recordedDates.includes(date))return '출퇴근 기록 있음';
   const start=part==='pm'?q.endAt:p.start_at,end=part==='am'?q.startAt:p.end_at;
   if(start>=end)return '';
   for(const log of source.workLogs||[]){
    for(const [inAt,outAt] of log.spans){
     if(inAt>=end)continue;
     if(!outAt)return '퇴근 시각 확인 필요';
     if(inAt<outAt&&outAt>start)return '실제 근무와 휴가 시간이 겹칩니다';
    }
   }
   return '';
  }
  function leaveRange(date,start,end){
   const label=instant=>local(instant).slice(0,10)===date?time(instant):local(instant).slice(5,10)+' '+time(instant);
   return label(start)+'–'+label(end);
  }
  function leaveDialog(rejected=null){
   const add=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
   const manager=data.manager&&!rejected,initialUser=manager?(user||data.userId):data.userId;
   const prior=rejected?.leaves[0],previousDays=new Set(rejected?.leaves.map(row=>row.date));
   const activeStaff=data.members.filter(m=>m.status==='active');
   const unavailable=manager&&user&&!activeStaff.some(m=>m.id===user);
   const employeeOptions=(unavailable?'<option value="" selected>직원 선택</option>':'')+
    activeStaff.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===initialUser?'selected':'')+'>'+esc(m.name)+'</option>').join('');
   const protectedLabels={maternity:'출산전후휴가',partner:'배우자 출산전후휴가',parental:'육아휴직',family:'가족돌봄휴가',reducedAm:'근로시간 단축 · 늦게 출근',reducedPm:'근로시간 단축 · 일찍 퇴근'};
   const leaveKind=()=>el('leaveKind').value,category=()=>leaveKind().startsWith('reduced')?'reduced':(Object.hasOwn(protectedLabels,leaveKind())?leaveKind():''),hourly=()=>leaveKind().startsWith('hour');
   const notice=prior?'<p data-leave-reapply-context role="status">반려된 휴가의 종류·기간·사유를 가져왔습니다. 최신 근무표에서 신청할 날짜를 직접 선택해주세요.</p>'+
    (prior.decision?'<p>이전 반려 사유 · '+esc(prior.decision)+'</p>':''):'';
   const d=show(manager?'휴가 등록':'휴가 신청',notice+(unavailable?'<p data-leave-employee-limit role="status">'+esc(name(user))+' · 비활성 직원은 휴가를 등록할 수 없습니다. 다른 직원을 직접 선택해주세요.</p>':'')+
    '<div class="att-form-grid"><label>직원<select name="employee" required>'+employeeOptions+'</select></label><label>종류<select name="leaveKind"><option value="annual">연차</option><option value="am">오전 반차</option><option value="pm">오후 반차</option><option value="sick">병가</option><option value="other">기타 휴가</option><option value="hourAm">시간 연차 · 늦게 출근</option><option value="hourPm">시간 연차 · 일찍 퇴근</option>'+Object.entries(protectedLabels).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+input('시작 날짜','from',selected,'date','required')+input('종료 날짜','to',selected,'date','required')+'</div><div data-leave-half hidden class="att-form-grid">'+input('실제 근무 시작','remainStart','','time')+input('실제 근무 종료','remainEnd','','time')+input('실제 근무할 구간의 예정 휴게(분)','remainRest',0,'number','min="0" max="2160"')+'<label data-leave-day-offset hidden>입력 시각의 날짜<select name="remainDay"><option value="auto">기존 근무시간 기준</option><option value="0">근무 시작일</option><option value="1">다음 날</option><option value="2">이틀 뒤</option></select></label></div><p data-leave-half-help hidden>남은 근무시간을 입력하세요. 실제 근무와 겹치는 시간에는 휴가를 등록할 수 없습니다.</p><label data-leave-paid hidden>급여 구분<select name="leavePaid"><option value="review">급여 정산에서 확인</option><option value="paid">유급</option><option value="unpaid">무급</option></select></label><label data-leave-return hidden>복귀 예정일 · 선택<input name="leaveReturnOn" type="date"></label><label data-hourly-confirm hidden><input type="checkbox" name="hourlyConfirmed"> 병원에서 적용하는 시간 단위 연차 기준을 확인했습니다</label><label>휴가 사유 · 선택 입력<textarea name="leaveReason" maxlength="1000"></textarea></label><small>사유는 본인과 관리자만 확인합니다. '+(manager?'저장하면 선택한 날짜에 바로 반영됩니다.':'관리자 승인 후 근무표에 반영됩니다.')+'</small><div data-leave-balance role="status"></div><div data-leave-preview></div><p data-leave-load-error role="status"></p>'+button('다시 조회','data-leave-refresh'),async()=>{const days=selectedDates().sort().map(proposed);await send({action:'leave.submit',userId:el('employee').value,type:category()?'other':part()==='full'?leaveKind():'annual',category:category(),paid:category()?el('leavePaid').value:'',returnOn:category()?el('leaveReturnOn').value:'',hourly:hourly(),hoursConfirmed:el('hourlyConfirmed').checked,part:part(),days,reason:el('leaveReason').value,...(rejected?{reapplyGroup:prior.groupId}:{})});});
   if(!d)return;d.classList.add('att-leave-dialog');const el=n=>d.querySelector('[name="'+n+'"]'),k=epoch;
   if(prior){
    el('leaveKind').value=prior.category==='reduced'?(prior.part==='am'?'reducedAm':'reducedPm'):
     prior.category||(prior.part==='full'?prior.type:prior.hourly?(prior.part==='am'?'hourAm':'hourPm'):prior.part);
    el('from').value=rejected.from;el('to').value=rejected.to;
    el('leaveReason').value=prior.reason||'';
    el('leaveReturnOn').value=prior.returnOn||'';
    d.resetDirty();
   }
   const previews=new Map();let source=null,preview=null,pending=false,serial=0,loadedKey='';
   d.hasDraft=()=>[...previews.values()].some(({days})=>[...days.values()].some(entry=>entry.chosen!==entry.defaultChosen));
   const part=()=>({am:'am',pm:'pm',hourAm:'am',hourPm:'pm',reducedAm:'am',reducedPm:'pm'}[leaveKind()]||'full'),key=()=>[el('employee').value,el('from').value,el('to').value].join('|');
   function boundary(date,plan,clock){
    const offset=local(plan.end_at).slice(0,10)===date?'auto':el('remainDay').value;
    const choices=clock?[0,1,2].filter(n=>offset==='auto'||n===Number(offset)).map(n=>utc(add(date,n)+'T'+clock))
      .filter(instant=>instant>plan.start_at&&instant<plan.end_at):[];
    return {instant:choices.length===1?choices[0]:'',ambiguous:choices.length>1};
   }
   function proposed(date){
    const p=source?.plans.find(x=>x.work_date===date);if(!p)return null;
    const half=part(),base={date,scheduleRevision:p.revision};
    if(half==='full')return base;
    const {instant}=boundary(date,p,el(half==='am'?'remainStart':'remainEnd').value);
    return {...base,startAt:half==='am'?instant:p.start_at,endAt:half==='pm'?instant:p.end_at,breakMinutes:Number(el('remainRest').value)};
   }
   function scheduleProblem(date,p){
    if(source?.leavePeriods?.some(period=>period.from<=date&&date<=period.to))return '장기 휴직 기간';
    if(source?.closedMonths?.includes(date.slice(0,7)))return '마감된 달';
    const employment=source?.employment;
    if(employment&&!employmentAt(employment,date))return '재직 기간 밖';
    if(source?.active.some(item=>item.date===date))return '휴가 등록·신청됨';
    if(!p)return '근무표 미등록';
    return p.kind==='work'?'':'근무일 아님';
   }
   function problem(date){
    const p=source?.plans.find(plan=>plan.work_date===date),unavailable=scheduleProblem(date,p);
    if(unavailable)return unavailable;
    const half=part(),q=proposed(date);
    if(half!=='full'){
     if(boundary(date,p,el(half==='am'?'remainStart':'remainEnd').value).ambiguous)return '입력 시각이 어느 날짜인지 선택해주세요';
     const original=(Date.parse(p.end_at)-Date.parse(p.start_at))/60000-p.break_minutes;
     const net=(Date.parse(q.endAt)-Date.parse(q.startAt))/60000-q.breakMinutes;
     if(!q.startAt||!q.endAt||q.startAt<p.start_at||q.endAt>p.end_at||(half==='am'?q.startAt===p.start_at:q.endAt===p.end_at)||net<=0||net>=original||!Number.isInteger(q.breakMinutes)||q.breakMinutes<0)return '반차 근무시간 확인';
    }
    return leaveWorkConflict(source,date,p,q,half);
   }
   const selectedDates=()=>[...(preview?.dates||[])].filter(date=>preview.days.get(date).chosen&&!problem(date));
   const planVersion=p=>p?JSON.stringify([p.id,p.revision,p.kind,p.start_at,p.end_at,p.break_minutes]):'';
   function draw(){
    if(!preview)return;
    const {dates,days}=preview,box=d.querySelector('[data-leave-preview]');
    box.innerHTML='<div class="att-toolbar"><b>반영할 날짜 선택</b><div>'+button('가능한 날짜 전체 선택','data-leave-all')+button('전체 해제','data-leave-none')+'</div></div><div class="att-leave-dates">'+[...dates].map(date=>{
     const p=source.plans.find(x=>x.work_date===date),bad=problem(date),q=proposed(date),entry=days.get(date);
     const notice=entry.notice?'<small data-leave-date-change="'+entry.notice+'"><strong>'+(entry.notice==='changed'?'근무표 변경':'기간에 추가')+'</strong></small>':'';
     return '<label class="att-leave-date"><input type="checkbox" name="leaveDate" data-dirty-ignore data-leave-day="'+date+'" '+(!bad&&entry.chosen?'checked ':'')+(bad?'disabled':'')+'><span><b>'+date+'</b>'+(previousDays.has(date)?'<small>이전 신청 날짜</small>':'')+notice+'<small>'+esc(bad||(part()==='full'?'종일 휴가':leaveRange(date,q.startAt,q.endAt)+' 근무 · 예정 휴게 '+q.breakMinutes+'분'))+'</small><small>기존 '+(p?.kind==='work'?leaveRange(date,p.start_at,p.end_at):p?'휴무':'미등록')+'</small>'+(!bad&&source.recordedDates.includes(date)?'<small>저장된 출퇴근 기록 유지</small>':'')+'</span></label>';
    }).join('')+'</div><small>등록된 근무일 중 선택한 날짜만 반영합니다. 한 번에 최대 31일입니다.</small>';
    box.querySelector('[data-leave-all]').onclick=()=>{for(const date of dates)if(!problem(date))days.get(date).chosen=true;draw();d.refresh();};
    box.querySelector('[data-leave-none]').onclick=()=>{for(const date of dates)days.get(date).chosen=false;draw();d.refresh();};
    box.querySelectorAll('[data-leave-day]').forEach(c=>c.onchange=()=>{days.get(c.dataset.leaveDay).chosen=c.checked;d.refresh();});
   }
   d.canSave=()=>{
    if(!el('employee').value||pending||loadedKey!==key()||hourly()&&!el('hourlyConfirmed').checked)return false;
    const count=selectedDates().length;
    return count>0&&count<=31;
   };
   d.updateFields=()=>{const dates=selectedDates();d.querySelector('[data-leave-paid]').hidden=!category()||!manager;d.querySelector('[data-leave-return]').hidden=!category();d.querySelector('[data-hourly-confirm]').hidden=!hourly();d.querySelector('[data-leave-balance]').innerHTML=source&&(hourly()||['annual','am','pm'].includes(leaveKind()))?leaveBalance(source.allowance||[],dates,part(),hourly()?Object.fromEntries(dates.map(date=>{const p=source.plans.find(p=>p.work_date===date),q=proposed(date),net=(Date.parse(p.end_at)-Date.parse(p.start_at))/60000-p.break_minutes,work=(Date.parse(q.endAt)-Date.parse(q.startAt))/60000-q.breakMinutes;return [date,Number.isFinite(net)&&net>0?Math.max(0,(net-work)/net)||0:0];})):null,source.allowanceScopes||{}):'';const half=part();d.querySelector('[data-leave-half]').hidden=half==='full';d.querySelector('[data-leave-half-help]').hidden=half==='full';el('remainStart').closest('label').hidden=half!=='am';el('remainEnd').closest('label').hidden=half!=='pm';el('remainStart').required=half==='am';el('remainEnd').required=half==='pm';
    const plans=source?.plans.filter(p=>p.kind==='work')||[];
    d.querySelector('[data-leave-day-offset]').hidden=half==='full'||!plans.some(p=>local(p.end_at).slice(0,10)!==p.work_date);
    el('remainDay').querySelector('[value="2"]').hidden=!plans.some(p=>local(p.end_at).slice(0,10)>add(p.work_date,1));
    d.querySelector('[data-leave-refresh]').disabled=!el('employee').value||pending||busy;};
   async function loadPreview(){
    const q=key(),seq=++serial,employee=el('employee').value,from=el('from').value,to=el('to').value,previous=previews.get(employee);
    pending=!!employee;source=preview=null;loadedKey='';
    d.querySelector('[data-leave-preview]').textContent=pending?'근무표를 확인하고 있습니다.':'';
    d.querySelector('[data-leave-load-error]').textContent='';d.refresh();
    if(!employee)return;
    try{
     if(!from||!to||to<from||(Date.parse(to)-Date.parse(from))/86400000>92)throw Error('시작·종료 날짜를 확인해주세요. 최대 93일 범위에서 선택할 수 있습니다.');
     const result=await readAttendance('/attendance?leavePreview=1&userId='+encodeURIComponent(employee)+'&from='+from+'&to='+to);
     if(!valid(k)||dialog!==d||seq!==serial||q!==key())return;
     source=result;loadedKey=q;
     const dates=new Set(),days=previous?.days||new Map(),plans=new Map(source.plans.map(p=>[p.work_date,p]));
     let needsReselection=false;
     for(let date=from;date<=to;date=add(date,1)){
      dates.add(date);
      const plan=plans.get(date),version=planVersion(plan),old=days.get(date);
      const changed=!!old&&old.version!==version;
      const canKeep=old&&!changed&&!scheduleProblem(date,plan);
      const chosen=old?!!canKeep&&old.chosen:!prior&&!problem(date);
      const defaultChosen=canKeep?old.defaultChosen:chosen;
      const notice=changed?'changed':previous&&!previous.dates.has(date)?'added':old?.notice;
      if(changed||old?.chosen&&!chosen)needsReselection=true;
      days.set(date,{version,chosen,defaultChosen,notice});
     }
     preview={days,dates};previews.set(employee,preview);
     draw();
     if(previous)d.querySelector('[data-leave-load-error]').textContent=needsReselection?'최신 상태를 불러왔습니다. 변경된 날짜는 다시 선택해주세요.':'최신 상태를 불러왔습니다.';
    }
    catch(e){if(valid(k)&&dialog===d&&seq===serial){source=null;d.querySelector('[data-leave-preview]').textContent='';d.querySelector('[data-leave-load-error]').textContent=e.message||'근무표를 불러오지 못했습니다.';}}
    finally{if(valid(k)&&dialog===d&&seq===serial){pending=false;d.refresh();}}
   }
   let previousFrom=el('from').value;el('from').addEventListener('change',()=>{const next=el('from').value;if(next&&el('from').checkValidity()){if(el('to').value===previousFrom)el('to').value=next;previousFrom=next;}void loadPreview();});for(const n of ['employee','to'])el(n).addEventListener('change',()=>void loadPreview());for(const n of ['leaveKind','remainStart','remainEnd','remainRest','remainDay'])el(n).addEventListener('input',()=>{draw();d.refresh();});el('leaveKind').addEventListener('change',()=>{draw();d.refresh();});d.querySelector('[data-leave-refresh]').onclick=()=>void loadPreview();d.onConflict=async()=>{d.conflicted=false;await loadPreview();};d.refresh();void loadPreview();
  }
  function leaveBalance(accounts,dates,part,units=null,scopes={}){if(!dates.length)return '<p>날짜를 선택하면 사용 예정 일수와 잔여를 표시합니다.</p>';const unit=part==='full'?1:.5,countDays=ds=>Number(ds.reduce((n,date)=>n+(units?.[date]??unit),0).toFixed(4)),fits=(x,d)=>x.from<=d&&x.to>=d&&(x.employmentScope||'')===(Object.hasOwn(scopes,d)?scopes[d]:''),unallocated=dates.filter(d=>!accounts.some(x=>fits(x,d))).length;return '<div class="att-leave-balance"><b>선택 '+countDays(dates)+'일</b>'+accounts.filter(a=>dates.some(d=>fits(a,d))).map(a=>{const count=countDays(dates.filter(d=>fits(a,d))),left=Number((a.remaining-count).toFixed(4));return '<p>'+a.from+' ~ '+a.to+' · 현재 잔여 '+a.remaining+'일 · 승인 대기 '+a.pending+'일 · 선택분 승인 후 '+left+'일'+(left<0?' · 잔여 부족':'')+'</p>';}).join('')+(unallocated?'<p>부여 내역 없는 날짜 '+unallocated+'일 · 관리자 확인 필요</p>':'')+'<small>승인 대기는 잔여에서 차감하지 않습니다. 부족·미부여는 관리자에게 확인하며 기존 휴가를 삭제하지 않습니다.</small></div>';}
  const periodLeaveTypes={parental:'육아휴직',maternity:'출산전후휴가',family:'가족돌봄휴직',other:'기타 휴직'};
  const longLeaveFor=(id,date,source=data)=>(source?.staffLeavePeriods||[]).find(p=>p.userId===id&&p.from<=date&&date<=p.to);
  function longLeaveDialog(){
   const initialFrom=selected;
   const d=show('장기 휴직·복귀','<label>직원<select name="periodUser">'+data.members.filter(m=>m.status==='active'||m.id===user).map(m=>'<option value="'+esc(m.id)+'" '+(m.id===(user||data.userId)?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label><div data-period-list></div><p role="status" data-period-status></p><div data-period-editor></div>',async()=>{
    const previous=selectedPeriod(),mode=field('periodMode')?.value;
    await send({action:'leave.period.save',revision:state.profileRevision,period:{id:previous?.id||'',userId:field('periodUser').value,from:mode==='cancel'?previous.from:field('periodFrom').value,returnOn:mode==='cancel'?previous.returnOn:field('periodReturn').value,category:mode==='cancel'?previous.category:field('periodCategory').value,paid:mode==='cancel'?previous.paid:field('periodPay').value,cancel:mode==='cancel'},reason:field('periodReason').value.trim()});
    d.afterSave=drafts.size?async()=>{
     closeEditor();drawList();
     await read(null,'장기 휴직을 저장했습니다. 다른 휴직 입력은 보관 중입니다.');
    }:null;
   });
   if(!d)return;
   const field=n=>d.querySelector('[name="'+n+'"]'),list=d.querySelector('[data-period-list]'),editor=d.querySelector('[data-period-editor]'),status=d.querySelector('[data-period-status]'),key=epoch;
   let state=null,periodId='',loadingPeriods=false,editingUser='',editorPeriod=null,editorBaseline=null;
   const drafts=new Map(),employee=field('periodUser'),employeeLabels=new Map([...employee.options].map(option=>[option.value,option.textContent]));
   const selectedPeriod=()=>state?.staffLeavePeriods?.find(p=>p.id===periodId&&p.userId===editingUser);
   d.hasDraft=()=>drafts.size>0;
   const periodFields=[
    ['periodFrom','from','휴직 시작일'],['periodReturn','returnOn','복귀 예정일'],
    ['periodCategory','category','휴직 유형',periodLeaveTypes],['periodPay','paid','급여 구분',noWorkPay]
   ];
   const conflictBox=d.querySelector('[data-conflict]');
   const editorNames=[...periodFields.map(([name])=>name),'periodReason','periodMode'];
   const editorValues=()=>Object.fromEntries(editorNames.filter(name=>field(name)).map(name=>[name,field(name).value]));
   const editorDirty=()=>editorBaseline!==null&&!fieldEqual(editorValues(),editorBaseline);
   function parkEditor(){
    if(!editorDirty())return;
    const periods=drafts.get(editingUser)||new Map();
    periods.set(periodId,{prior:editorPeriod,values:editorValues()});
    drafts.set(editingUser,periods);
   }
   function selectPeriod(id){
    if(!state?.manager||loadingPeriods||busy)return;
    if(editingUser===employee.value&&editorBaseline&&periodId===id)return;
    const fromList=list.contains(document.activeElement);
    parkEditor();
    closeEditor();
    const periods=drafts.get(employee.value),saved=periods?.get(id);
    if(saved){
     periods.delete(id);
     if(!periods.size)drafts.delete(employee.value);
    }
    const resumed=saved?'이 휴직 기간의 작성 내용을 이어서 작성합니다.':'';
    status.textContent=resumed;
    if(id!==undefined)begin(id,saved);
    drawList();d.refresh();
    if(fromList)field('periodReason')?.focus();
    if(saved&&id){d.conflicted=true;void read(null,resumed);}
   }
   const choices=(options,selected)=>Object.entries(options).map(([v,l])=>'<option value="'+v+'" '+(v===selected?'selected':'')+'>'+l+'</option>').join('');
   function drawList(){
    for(const option of employee.options)option.textContent=employeeLabels.get(option.value)+(drafts.has(option.value)?' · 작성 중':'');
    const periods=(state?.staffLeavePeriods||[]).filter(p=>p.userId===employee.value).sort((a,b)=>b.from.localeCompare(a.from));
    const staffDrafts=state?.manager?drafts.get(employee.value):null;
    const rows=periods.map(p=>'<p>'+esc(periodLeaveTypes[p.category]+' · '+p.from+' ~ '+p.to+' · 복귀 '+p.returnOn+' · '+noWorkPay[p.paid])+' '+
     button(staffDrafts?.has(p.id)?'작성 이어서':'수정','data-period-edit="'+esc(p.id)+'"')+'</p>');
    for(const [id,draft] of staffDrafts||[]){
     if(id&&!periods.some(p=>p.id===id))rows.push('<p>'+esc(draft.prior?.from||'')+' · 최신 휴직 기록을 찾을 수 없음 '+button('작성 내용 보기','data-period-edit="'+esc(id)+'"')+'</p>');
    }
    list.innerHTML=rows.join('')||'<p>등록한 장기 휴직이 없습니다.</p>';
    list.insertAdjacentHTML('beforeend',button(staffDrafts?.has('')?'새 휴직 작성 이어서':'장기 휴직 등록','data-period-new')+' '+button('최신 목록 조회','data-period-retry'));
    list.querySelectorAll('[data-period-edit]').forEach(b=>b.onclick=()=>selectPeriod(b.dataset.periodEdit));
    list.querySelector('[data-period-new]').onclick=()=>selectPeriod('');
    list.querySelector('[data-period-retry]').onclick=()=>void read();
   }
   function closeEditor(){
    editor.replaceChildren();periodId=editingUser='';editorPeriod=editorBaseline=null;
    conflictBox.replaceChildren();d.conflicted=false;d.querySelector('[data-error]').textContent='';d.resetDirty();
   }
   function returnToPeriodList(keep){
    if(busy||loadingPeriods||!editorBaseline)return;
    const id=periodId,needsRefresh=d.conflicted,hasChanges=editorDirty();
    if(keep)parkEditor();
    closeEditor();drawList();d.refresh();
    const note=hasChanges?(keep?'이 휴직 기간의 작성 내용을 보관했습니다.':'이 휴직 기간의 작성 내용을 버렸습니다.'):'';
    status.textContent=note;
    const target=id?[...list.querySelectorAll('[data-period-edit]')].find(button=>button.dataset.periodEdit===id):list.querySelector('[data-period-new]');
    target?.focus();
    if(needsRefresh)void read(null,note);
   }
   function begin(id,saved=null){
    periodId=id;editingUser=employee.value;editorPeriod=saved?saved.prior:selectedPeriod();
    editor.hidden=false;
    const p=editorPeriod,canCancel=!!p;
    editor.innerHTML='<div class="att-form-grid">'+input('휴직 시작일','periodFrom',p?.from||initialFrom,'date','required')+input('복귀 예정일','periodReturn',p?.returnOn||'','date','required')+
     '<label>휴직 유형<select name="periodCategory">'+choices(periodLeaveTypes,p?.category)+'</select></label><label>급여 구분<select name="periodPay">'+choices(noWorkPay,p?.paid)+'</select></label></div>'+
     (canCancel?'<label>처리<select name="periodMode"><option value="update">기간·구분 수정</option><option value="cancel">이 휴직 기간 취소</option></select></label>':'')+
     '<p>기간과 겹치는 기존 근무표와 출퇴근 기록은 확인할 근태 업무에 표시됩니다.</p><label>등록·변경 사유<textarea name="periodReason" maxlength="1000" required></textarea></label>'+button('목록으로 돌아가기','data-period-back')+' '+button('작성 내용 버리기','data-period-discard hidden');
    editor.querySelector('[data-period-back]').onclick=()=>returnToPeriodList(true);
    const discard=editor.querySelector('[data-period-discard]');
    discard.onclick=async()=>{
     if(discard.disabled||!editorDirty())return;
     const current=()=>valid(key)&&dialog===d&&discard.isConnected;
     const ok=await g.ClinicDialog.confirm({message:'이 휴직 기간의 작성 내용을 버릴까요?',confirmLabel:'작성 내용 버리기',valid:current});
     if(ok&&current())returnToPeriodList(false);
    };
    editorBaseline=editorValues();d.resetDirty();
    if(saved){
     for(const [name,value] of Object.entries(saved.values))if(field(name))field(name).value=value;
     d.refresh();
    }
   }
   function adopt(next,message='',error=''){
    state=next;editor.hidden=false;d.conflicted=false;conflictBox.replaceChildren();
    status.textContent=message;d.querySelector('[data-error]').textContent=error;drawList();
   }
   function comparePeriod(next,prior,latest){
    d.conflicted=true;
    const cancel=field('periodMode')?.value==='cancel';
    const values=periodFields.map(([input,key,label,labels])=>{
     const mine=cancel?prior[key]:field(input).value;
     return {input,key,label,labels,mine,was:prior[key],latest:latest[key]};
    });
    const display=(x,v)=>x.labels?.[v]||v;
    const rows=values.filter(x=>x.latest!==x.was||x.mine!==x.latest).map(x=>[x.label,display(x,x.latest),display(x,x.mine)]);
    const conflicts=cancel?[]:values.filter(x=>x.mine!==x.was&&x.latest!==x.was&&x.mine!==x.latest);
    status.textContent='다른 곳에서 이 휴직을 변경했습니다.';
    conflictBox.innerHTML='<p>'+ (cancel?'취소 대상의 최신 날짜와 급여 구분을 확인해주세요.':'최신 기록과 작성한 값을 비교한 후 반영할 값을 선택해주세요.')+'</p>'+
     comparison(rows,'최신 저장 값',cancel?'이전에 확인한 값':'작성한 값')+
     conflicts.map(x=>'<label>'+esc(x.label)+'<select data-period-choice="'+x.key+'"><option value="">반영할 값 선택</option>'+
      '<option value="latest">'+esc('최신 값 · '+display(x,x.latest))+'</option>'+
      '<option value="mine">'+esc('작성한 값 · '+display(x,x.mine))+'</option></select></label>').join('')+
     button(conflicts.length?'선택 반영':cancel?'최신 취소 대상 확인':'최신 변경 반영','data-period-rebase');
    const controls=[...conflictBox.querySelectorAll('[data-period-choice]')],apply=conflictBox.querySelector('[data-period-rebase]');
    const incomplete=()=>controls.some(c=>!c.value);
    apply.disabled=incomplete();
    controls.forEach(c=>c.onchange=()=>d.refresh());
    apply.onclick=()=>{
     if(busy||loadingPeriods||incomplete())return;
     const choices=new Map(controls.map(c=>[c.dataset.periodChoice,c.value]));
     for(const x of values)field(x.input).value=cancel||x.mine===x.was||choices.get(x.key)==='latest'?x.latest:x.mine;
     editorPeriod=latest;
     adopt(next,'최신 기록을 반영했습니다. 입력한 사유를 확인한 뒤 저장해주세요.');
     d.refresh();
    };
   }
   async function read(conflictError=null,successMessage=''){
    if(loadingPeriods)return;
    const prior=editorPeriod,oldRevision=state?.profileRevision;
    loadingPeriods=true;status.textContent='휴직 내역을 불러오고 있습니다.';d.refresh();
    try{
     const next=await a.request('/attendance?settings=operations&month='+month);
     if(!valid(key)||dialog!==d)return;
     const latest=next.staffLeavePeriods?.find(p=>p.id===periodId&&p.userId===editingUser);
     if(!next.manager||periodId&&!latest){
      state=next;editor.hidden=!next.manager;d.conflicted=true;conflictBox.replaceChildren();drawList();
      status.textContent=next.manager?'이 휴직은 이미 취소되어 수정할 수 없습니다. 작성한 사유를 확인할 수 있습니다.':'휴직을 수정할 권한이 변경되었습니다.';return;
     }
     if(prior&&latest&&periodFields.some(([,key])=>prior[key]!==latest[key])){comparePeriod(next,prior,latest);return;}
     editorPeriod=latest||null;
     adopt(next,successMessage||(conflictError&&oldRevision!==next.profileRevision?'최신 관리 내역을 확인했습니다. 작성 내용은 유지됩니다.':''),conflictError&&oldRevision===next.profileRevision?conflictError.message:'');
    }catch(e){
     if(!valid(key)||dialog!==d)return;
     if([401,403].includes(e.status||e.statusCode)){state=null;editor.hidden=true;d.conflicted=true;conflictBox.replaceChildren();}
     status.textContent=e.message||'휴직 내역을 불러오지 못했습니다.';
     if(!state){list.innerHTML=button('다시 불러오기','data-period-retry');list.firstElementChild.onclick=()=>void read();}
    }finally{if(dialog===d){loadingPeriods=false;d.refresh();}}
   }
   d.canSave=()=>!!state?.manager&&!loadingPeriods&&!!field('periodReason')?.value.trim()&&(!periodId||!!selectedPeriod())&&(field('periodMode')?.value==='cancel'||!!field('periodFrom')?.value&&field('periodReturn')?.value>field('periodFrom').value);
   d.updateFields=()=>{
    const editing=!!editor.childElementCount,waiting=busy||loadingPeriods;
    d.querySelector('[type=submit]').hidden=!editing;
    employee.disabled=waiting||!state?.manager;
    if(editing){
     const cancel=field('periodMode')?.value==='cancel',discard=editor.querySelector('[data-period-discard]');
     for(const [name] of periodFields)field(name).disabled=busy||cancel||d.conflicted;
     if(field('periodMode'))field('periodMode').disabled=busy||d.conflicted;
     editor.querySelector('[data-period-back]').disabled=waiting;
     discard.hidden=!editorDirty();discard.disabled=waiting;
    }
    list.querySelectorAll('[data-period-edit],[data-period-new]').forEach(b=>b.disabled=waiting||!state?.manager||editing&&editingUser===employee.value&&periodId===(b.dataset.periodEdit||''));
    list.querySelectorAll('[data-period-retry]').forEach(b=>b.disabled=waiting);
    const apply=conflictBox.querySelector('[data-period-rebase]');
    if(apply)apply.disabled=waiting||[...conflictBox.querySelectorAll('[data-period-choice]')].some(c=>!c.value);
   };
   employee.onchange=()=>selectPeriod([...drafts.get(employee.value)?.keys()||[]].at(-1));
   d.onConflict=read;void read();
  }
  function leaveReview(group,pendingOnly=false,fromDay=''){
   const closedMonth=!!data.monthClosed;
   const d=show('휴가 상세·처리','<div data-leave-detail></div><label data-leave-action-label hidden>처리<select name="leaveAction"></select></label><p data-leave-scope role="status" hidden></p><div data-adjust-changes role="status" hidden></div><label data-leave-approval-pay hidden>급여 구분<select name="approvalPay"><option value="review">급여 정산에서 확인</option><option value="paid">유급</option><option value="unpaid">무급</option></select></label><label data-leave-decision-label hidden><span data-leave-decision-title>반려 사유</span><textarea name="decisionReason" maxlength="1000"></textarea></label><fieldset data-adjust-leave hidden><legend>선택한 날짜 정정</legend><div class="att-actions" data-adjust-selection hidden>'+button('정정 가능한 날짜 모두 선택','data-adjust-all')+button('선택 해제','data-adjust-none')+'<small data-adjust-count role="status"></small></div><div data-adjust-dates></div><label>정정 항목<select name="leaveDisposition"><option value="">선택</option><option value="cancel">선택한 휴가 취소·근무표 복원</option><option value="pay">급여 구분 정정</option></select></label><label data-adjust-pay hidden>정정 급여 구분<select name="leavePay"><option value="">선택</option><option value="paid">유급</option><option value="unpaid">무급</option><option value="review">급여 정산에서 확인</option></select></label></fieldset><div data-leave-collisions></div><p data-leave-review-error role="status"></p>'+button('최신 내용 다시 조회','data-leave-review-retry'),async()=>{const selected=adjusts()?detail.leaves.filter(l=>adjustable(l)&&adjustedDates.get(l.id)?.revision===l.revision):detail.leaves;const result=await send({action:el('leaveAction').value,groupId:group,versions:selected.map(l=>({id:l.id,revision:l.revision})),...(adjusts()?{disposition:el('leaveDisposition').value,paid:el('leavePay').value}:{}),schedules:detail.plans.map(p=>({date:p.work_date,revision:p.revision})),reason:rejects()||adjusts()?el('decisionReason').value.trim():'',...(el('leaveAction').value==='leave.approve'&&detail.leaves[0].category?{paid:el('approvalPay').value}:{})});
    rememberLeavePanel(true);
    if(!fromDay)processedLeave={key:leavePanelKey(),group:result?.groupId||group};
   });
   if(!d)return;d.classList.add('att-leave-dialog');const el=n=>d.querySelector('[name="'+n+'"]'),k=epoch,submit=d.querySelector('[type=submit]');
   let detail=null,pending=false,reviewed=false,readOnly=closedMonth;
   const reapply=document.createElement('button');
   reapply.type='button';reapply.textContent='반려된 휴가 다시 작성';reapply.dataset.leaveReapply='';reapply.hidden=true;
   d.querySelector('[data-leave-detail]').after(reapply);
   const canReapply=()=>!pending&&!busy&&!!data&&!data.manager&&!closedMonth&&!!detail&&detail.userId===data.userId&&
    detail.leaves.length>0&&detail.leaves.every(row=>row.status==='rejected')&&
    detail.leaves.some(row=>!detail.closedMonths?.includes(row.date.slice(0,7)));
   reapply.onclick=()=>{
    if(!valid(k)||dialog!==d||!canReapply())return;
    const prior=detail;
    if(close())leaveDialog(prior);
   };
   const dateClosed=x=>detail?.closedMonths?.includes(x.date.slice(0,7));
   const adjustable=x=>x.status==='approved'&&!dateClosed(x);
   submit.hidden=true;
   const adjustedDates=new Map(),adjustmentChanges=new Map(),adjusts=()=>el('leaveAction').value==='leave.adjust';
   const changesBox=d.querySelector('[data-adjust-changes]');
   const targets=d.querySelector('[data-adjust-dates]');
   const selection=d.querySelector('[data-adjust-selection]');
   const selectAll=selection.querySelector('[data-adjust-all]'),clearSelection=selection.querySelector('[data-adjust-none]');
   const selectedCount=selection.querySelector('[data-adjust-count]');
   function selectDates(checked){
    if(!detail||pending||busy||readOnly||!adjusts())return;
    adjustedDates.clear();
    if(checked)for(const row of detail.leaves.filter(adjustable)){
     adjustedDates.set(row.id,{date:row.date,revision:row.revision});
     adjustmentChanges.delete(row.id);
    }
    showAdjustmentChanges();
    for(const box of targets.querySelectorAll('[data-adjust-date]'))box.checked=checked;
    d.refresh();
   }
   selectAll.onclick=()=>selectDates(true);
   clearSelection.onclick=()=>selectDates(false);
   const rejects=()=>['leave.reject','leave.cancelReject'].includes(el('leaveAction').value);
   const restoring=()=>['leave.cancel','leave.cancelApprove'].includes(el('leaveAction').value)||adjusts()&&el('leaveDisposition').value==='cancel';
   const restoreConflicts=()=>{
    if(!restoring()||!detail)return [];
    if(!adjusts())return detail.restoreConflicts||[];
    const dates=new Set(detail.leaves.filter(x=>adjustable(x)&&adjustedDates.get(x.id)?.revision===x.revision).map(x=>x.date));
    return (detail.restoreConflicts||[]).filter(x=>dates.has(x.date)&&(x.kind!=='restore'||dates.has(x.recordDate)));
   };
   d.canSave=()=>!readOnly&&!pending&&!!detail&&!!el('leaveAction').value&&(!(rejects()||adjusts())||!!el('decisionReason').value.trim())&&(!adjusts()||adjustedDates.size>0&&!!el('leaveDisposition').value&&(el('leaveDisposition').value!=='pay'||!!el('leavePay').value))&&(el('leaveAction').value!=='leave.approve'||!detail.approvalConflicts?.length)&&!restoreConflicts().length;
   d.updateFields=()=>{const reject=rejects()||adjusts(),reason=el('decisionReason');d.querySelector('[data-leave-collisions]').innerHTML=neighboringWorkTable(restoreConflicts());d.querySelector('[data-adjust-leave]').hidden=!adjusts();d.querySelector('[data-adjust-pay]').hidden=el('leaveDisposition').value!=='pay';d.querySelector('[data-leave-decision-label]').hidden=!reject&&!reason.value;d.querySelector('[data-leave-decision-title]').textContent=adjusts()?'정정 사유':reject?'반려 사유':'작성한 사유 · 보관';reason.required=reject;reason.readOnly=!reject;d.querySelector('[data-leave-approval-pay]').hidden=el('leaveAction').value!=='leave.approve'||!detail?.leaves[0]?.category;el('approvalPay').disabled=pending||busy;el('leaveAction').disabled=pending||busy;d.querySelector('[data-leave-review-retry]').disabled=pending||busy;
    const inputs=targets.querySelectorAll('[data-adjust-date]'),count=adjustedDates.size;
    const locked=!detail||pending||busy||readOnly;
    selection.hidden=inputs.length<2;
    selectAll.disabled=locked||count===inputs.length;
    clearSelection.disabled=locked||count===0;
    const label=count+'일 선택';
    if(selectedCount.textContent!==label)selectedCount.textContent=label;
    const scopeNote=d.querySelector('[data-leave-scope]');
    const action=el('leaveAction').value;
    const affected=detail?.leaves.length||0;
    const scopeText=fromDay&&action&&!locked
     ?adjusts()?(count?'선택한 '+count+'일만 정정합니다.':'정정할 날짜를 선택해주세요.')
      :affected>1?'이 처리는 휴가 신청 전체 '+affected+'일에 적용됩니다.':''
     :'';
    scopeNote.hidden=!scopeText;
    if(scopeNote.textContent!==scopeText)scopeNote.textContent=scopeText;
    for(const input of inputs)input.disabled=locked;
    reapply.hidden=!canReapply();
   };
   function showAdjustmentChanges(){
    const changes=[...adjustmentChanges.values()].sort((a,b)=>a.date.localeCompare(b.date));
    changesBox.hidden=!changes.length;
    changesBox.innerHTML=changes.length?'<p><strong>재조회 후 정정 선택에서 빠진 날짜</strong></p><ul>'+
     changes.map(row=>'<li>'+esc(row.date+' · '+row.reason)+'</li>').join('')+'</ul>':'';
   }
   function refreshAdjustmentChoices(result,canAdjust){
    const rows=new Map(result.leaves.map(row=>[row.id,row]));
    function reasonFor(date,row){
     if(result.closedMonths?.includes(date.slice(0,7)))return '월 마감으로 정정할 수 없습니다.';
     if(!row)return '이 신청에서 해당 날짜를 찾을 수 없습니다.';
     if(row.status!=='approved')return '휴가 상태 변경 · '+(leaveStates[row.status]||'정정할 수 없습니다.');
     if(!canAdjust)return '최신 신청 상태에서 날짜별 정정을 할 수 없습니다.';
     return '저장된 내용이 변경됐습니다. 반영하려면 이 날짜를 다시 선택해주세요.';
    }
    for(const [id,old] of adjustmentChanges)adjustmentChanges.set(id,{date:old.date,reason:reasonFor(old.date,rows.get(id))});
    for(const [id,old] of adjustedDates){
     const row=rows.get(id);
     if(canAdjust&&row&&adjustable(row)&&row.revision===old.revision)continue;
     adjustmentChanges.set(id,{date:old.date,reason:reasonFor(old.date,row)});
     adjustedDates.delete(id);
    }
    showAdjustmentChanges();
   }
   async function loadReview(){if(pending)return;pending=true;d.querySelector('[data-leave-review-error]').textContent='확인 중…';d.refresh();try{const r=await readAttendance('/attendance?leaveGroup='+encodeURIComponent(group));if(!valid(k)||dialog!==d)return;
     const wasDirty=d.dataset.dirty==='true';detail=r;
     const hasClosedDates=r.leaves.some(dateClosed);
     const completed=pendingOnly&&!['pending','cancel_pending'].includes(r.leaves[0].status);
     readOnly=completed||closedMonth||hasClosedDates&&!(data.manager&&r.leaves[0].status==='approved'&&r.leaves.some(adjustable));
     d.querySelector('h3').textContent=readOnly?'휴가 상세':'휴가 상세·처리';
     const l=r.leaves[0],labels={'leave.approve':'승인·근무표 반영','leave.reject':'반려','leave.withdraw':'신청 취소','leave.cancel':'휴가 취소·원래 근무표 복원','leave.cancelRequest':'휴가 취소 신청','leave.cancelApprove':'취소 승인·원래 근무표 복원','leave.cancelReject':'취소 반려','leave.adjust':'선택한 날짜 정정'},options=readOnly?[]:hasClosedDates?['leave.adjust']:l.status==='pending'?(data.manager?['leave.approve','leave.reject']:['leave.withdraw']):l.status==='approved'?(data.manager?['leave.cancel','leave.adjust']:['leave.cancelRequest']):l.status==='cancel_pending'&&data.manager?['leave.cancelApprove','leave.cancelReject']:[];
     const previous=el('leaveAction').value,needsChoice=reviewed&&!options.includes(previous);reviewed=true;el('leaveAction').innerHTML=(needsChoice&&options.length?'<option value="">처리를 선택해주세요</option>':'')+options.map(a=>'<option value="'+a+'">'+labels[a]+'</option>').join('');if(options.includes(previous))el('leaveAction').value=previous;else if(needsChoice)el('leaveAction').value='';d.querySelector('[data-leave-action-label]').hidden=!options.length;submit.hidden=!options.length;
     refreshAdjustmentChoices(r,options.includes('leave.adjust'));
     targets.innerHTML=readOnly?'':r.leaves.filter(adjustable).map(x=>'<label class="att-check"><input type="checkbox" name="adjust-'+esc(x.id)+'" data-adjust-date="'+esc(x.id)+'" '+(adjustedDates.has(x.id)?'checked':'')+'> '+esc(x.date+(x.paid?' · '+noWorkPay[x.paid]:''))+'</label>').join('');
     targets.querySelectorAll('[data-adjust-date]').forEach(b=>b.onchange=()=>{
      const row=r.leaves.find(x=>x.id===b.dataset.adjustDate);
      if(b.checked){
       adjustedDates.set(row.id,{date:row.date,revision:row.revision});
       if(adjustmentChanges.delete(row.id))showAdjustmentChanges();
      }else adjustedDates.delete(row.id);
      d.refresh();
     });
     const calendarDate=fromDay&&r.leaves.some(x=>x.date===fromDay)?fromDay:'';
     const dayLabel=calendarDate?'<p><strong>달력에서 선택한 날짜 · '+esc(calendarDate)+'</strong></p>':'';
     d.querySelector('[data-leave-detail]').innerHTML=dayLabel+(l.type==='annual'&&l.status==='pending'?leaveBalance(r.allowance||[],r.leaves.map(x=>x.date),l.part,l.hourly?Object.fromEntries(r.leaves.map(x=>[x.date,x.days])):null,r.allowanceScopes||{}):'')+((r.approvalConflicts||[]).length?'<p role="status">'+r.approvalConflicts.map(x=>esc(x.date+' · '+x.message)).join('<br>')+'</p>':'')+'<p><b>'+esc(name(l.userId))+' · '+esc(l.label)+'</b> · '+leaveStates[l.status]+(l.paid?' · '+({paid:'유급',unpaid:'무급',review:'급여 정산에서 확인'}[l.paid]||''):'')+(l.returnOn?' · 복귀 '+esc(l.returnOn):'')+'</p>'+(l.reason?'<p class="att-leave-reason">신청 사유: '+esc(l.reason)+'</p>':'')+(l.decision?'<p class="att-leave-reason">처리 안내: '+esc(l.decision)+'</p>':'')+'<div class="att-table-wrap"><table><thead><tr><th>날짜</th><th>현재 근무표</th><th>급여 구분</th><th>'+(['approved','cancel_pending','cancelled'].includes(l.status)?'복원할 근무표':'휴가 적용 시')+'</th></tr></thead><tbody>'+r.leaves.map(x=>{const p=r.plans.find(p=>p.work_date===x.date);const chosen=x.date===calendarDate;return '<tr'+(chosen?' aria-current="date"':'')+'><th scope="row">'+esc(x.date)+(chosen?' <span class="att-chip confirmed">선택한 날짜</span>':'')+(dateClosed(x)?' · 마감':'')+'</th><td>'+(p?.kind==='work'?leaveRange(x.date,p.start_at,p.end_at)+' · 휴게 '+p.break_minutes+'분':p?.kind==='leave'?'휴가':p?'휴무':'미등록')+'</td><td>'+esc(noWorkPay[x.paid]||'미지정')+'</td><td>'+(x.restorePlan?leaveRange(x.date,x.restorePlan.startAt,x.restorePlan.endAt)+' · 휴게 '+x.restorePlan.breakMinutes+'분':x.part==='full'?'종일 휴가':leaveRange(x.date,x.plan.startAt,x.plan.endAt)+' 근무 · 휴게 '+x.plan.breakMinutes+'분')+'</td></tr>';}).join('')+'</tbody></table></div>'+(!readOnly&&!hasClosedDates&&['approved','cancel_pending'].includes(l.status)?'<p>취소 승인 시 보관한 원래 근무표로 복원됩니다. 실제 출퇴근 기록은 유지됩니다.</p>':'');d.querySelector('[data-error]').textContent='';d.querySelector('[data-leave-review-error]').textContent=completed?'이미 처리된 휴가입니다. 최신 결과를 표시했습니다.':readOnly?'마감된 기간의 휴가 · 읽기 전용':hasClosedDates?'마감된 날짜는 읽기 전용입니다. 열린 날짜의 휴가만 정정할 수 있습니다.':needsChoice?(options.length?'휴가 처리 상태가 변경되었습니다. 최신 내용을 확인하고 필요한 처리를 직접 선택해주세요.':'이미 처리된 휴가입니다. 최신 결과를 표시했습니다.'):'';if(!wasDirty)d.resetDirty();
    }catch(e){if(valid(k)&&dialog===d){detail=null;
     const wasDirty=d.dataset.dirty==='true';
     if([401,403,404].includes(e.status||e.statusCode)){
      d.querySelector('[data-leave-detail]').replaceChildren();
      d.querySelector('[data-leave-action-label]').hidden=true;submit.hidden=true;
      el('leaveAction').replaceChildren();d.querySelector('[data-adjust-dates]').replaceChildren();
      changesBox.hidden=true;changesBox.replaceChildren();
      if(!wasDirty)d.resetDirty();
     }
     d.querySelector('[data-leave-review-error]').textContent=e.message||'휴가를 불러오지 못했습니다.';}}finally{if(valid(k)&&dialog===d){pending=false;d.refresh();}}}
   d.querySelector('[data-leave-review-retry]').onclick=()=>void loadReview();d.onConflict=async()=>{d.conflicted=false;detail=null;await loadReview();};d.refresh();void loadReview();
  }

  function show(title,html,onSubmit){
   if(dialog||busy)return;const d=document.createElement('dialog');dialog=d;
   const active=document.activeElement,trigger=root.contains(active)&&active.closest('button');
   if(trigger){
    d.trigger=trigger;
    const keys=trigger.getAttributeNames().filter(name=>name.startsWith('data-'));
    const selector='button'+keys.map(name=>'['+CSS.escape(name)+'="'+CSS.escape(trigger.getAttribute(name))+'"]').join('');
    if(keys.length&&root.querySelectorAll(selector).length===1)d.triggerSelector=selector;
   }
   d.className='att-dialog';d.style.fontFamily=getComputedStyle(root).fontFamily;d.innerHTML='<form><h3>'+esc(title)+'</h3>'+html+'<div data-conflict></div><p role="status" data-error></p><div class="att-actions"><button type="button" data-close>닫기</button><button class="att-primary" type="submit">저장</button></div></form>';document.body.append(d);d.showModal();const k=epoch;
   const snapshot=()=>JSON.stringify([...d.querySelectorAll('[name]:not([data-dirty-ignore])')].filter(x=>!x.closest('[data-conflict]')).map(x=>[x.name,x.type==='checkbox'?x.checked:x.value]));
   let initial=snapshot();d.resetDirty=()=>{initial=snapshot();d.refresh();};
   d.refresh=()=>{d.dataset.dirty=String(snapshot()!==initial||!!d.hasDraft?.());d.querySelector('[type=submit]').disabled=busy||!!d.conflicted||(d.canSave?!d.canSave():false);d.updateFields?.();};
   function dismiss(){
    if(!valid(k)||dialog!==d||!close())return;
    if(d.onReturn)void d.onReturn(false);
    else if(allInboxOrigin)void returnToAllInbox();
    else restoreDialogFocus(d);
   }
   d.querySelector('[data-close]').onclick=()=>{if(d.dataset.dirty==='true'){void g.ClinicDialog.confirm({message:'작성한 내용을 닫을까요?',confirmLabel:'입력 닫기',valid:()=>valid(k)}).then(ok=>{if(ok)dismiss();});}else dismiss();};d.oncancel=e=>{e.preventDefault();d.querySelector('[data-close]').click();};
   d.addEventListener('input',()=>d.refresh());d.addEventListener('change',()=>d.refresh());
   d.querySelector('form').onsubmit=async e=>{
    e.preventDefault();if(busy||!valid(k)||d.conflicted||(d.canSave&&!d.canSave())||d.beforeSubmit&&d.beforeSubmit()===false)return;busy=true;d.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=true);d.querySelector('[data-error]').textContent='저장 중…';
    try{
     await onSubmit(d);if(!valid(k))return;busy=false;
     if(d.inboxContext)processedIssue=d.inboxContext;
     if(d.afterSave){await load();if(valid(k)&&dialog===d)await d.afterSave();}
     else if(d.onReturn){close(true);await d.onReturn(true);}
     else if(allInboxOrigin){close(true);await returnToAllInbox(true);}
     else{close(true);await load();if(valid(k)&&!dialog){if(d.inboxContext&&d.inboxContext===processedIssue)focusInbox();else restoreDialogFocus(d);}}
    }
    catch(err){if(valid(k)&&d.isConnected){d.querySelector('[data-error]').textContent=err.message||'저장하지 못했습니다. 입력을 유지했습니다.';const status=Number(err.status||err.statusCode);if(d.onConflict&&(status===409||status===404&&d.refreshOnMissing)){d.conflicted=true;await d.onConflict(err);}}}
    finally{busy=false;if(d.isConnected){d.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=false);d.refresh();}}
   };d.refresh();return d;
  }
  const recordFields=[['inAt','출근 일시'],['outAt','퇴근 일시'],['breakMinutes','실제 휴게(분)'],['note','메모'],['breaks','휴게 구간']];
  const recordValues=r=>({inAt:local(r?.in_at),outAt:local(r?.out_at),breakMinutes:String(r?.break_minutes??0),note:r?.note||'',breaks:JSON.stringify(r?.breaks||[])});
  const preserveClock=(value,stored)=>value===local(stored)?stored||'':utc(value);
  const preserveBreaks=(draft,stored=[])=>draft.map((entry,index)=>Object.fromEntries(['start','end'].map(key=>{
   const value=entry[key],old=stored?.[index]?.[key];
   return [key,old&&local(old)===local(value)?old:value];
  })));
  const attendanceRow=r=>({inAt:r?.in_at||'',outAt:r?.out_at||'',breakMinutes:r?.break_minutes??0,breaks:r?.breaks||[]});
  const fieldEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function comparison(rows,...headings){
   const display=v=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)?v.replace('T',' '):v;
   return '<div class="att-compare"><table><thead><tr><th>항목</th>'+headings.map(label=>'<th>'+esc(label)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(([label,...values])=>'<tr class="'+(values.some(v=>v!==values[0])?'att-changed':'')+'"><th>'+esc(label)+'</th>'+
     values.map(v=>'<td>'+esc(display(v)||'미입력')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function comparePreviousRequest(d,request,rows,apply){
   const changed=[...rows,['reason','등록·정정 사유','',request.reason||'']].filter(([, ,current,previous])=>current!==previous);
   if(!changed.length)return;
   const panel=document.createElement('details');panel.open=true;panel.dataset.withdrawnComparison='';
   const label=request.status==='rejected'?'반려된 요청':'철회한 요청';
   panel.innerHTML='<summary>'+label+'과 최신 기록 비교</summary>'+
    (request.status==='rejected'&&request.decision?'<p><strong>반려 사유</strong> · '+esc(request.decision)+'</p>':'')+
    '<p>가져올 항목만 선택하세요. 다시 작성한 요청은 관리자 승인 후 반영됩니다.</p>'+
    comparison(changed.map(([,label,current,previous])=>[label,current,previous]),'최신 기록',label)+
    button('선택 항목 가져오기','data-withdrawn-apply disabled')+'<p role="status" data-withdrawn-status></p>';
   d.querySelector('form > p').after(panel);
   const options=[...panel.querySelectorAll('tbody th')].map((cell,index)=>{
    const label=document.createElement('label'),checkbox=document.createElement('input');
    label.className='att-check';checkbox.type='checkbox';checkbox.dataset.withdrawnPart=changed[index][0];
    label.append(checkbox,cell.textContent);cell.replaceChildren(label);
    return checkbox;
   });
   const submit=panel.querySelector('[data-withdrawn-apply]'),update=d.updateFields;
   d.updateFields=()=>{
    update?.();
    const locked=busy||!!d.conflicted;
    options.forEach(x=>x.disabled=locked);
    submit.disabled=locked||!options.some(x=>x.checked);
   };
   submit.onclick=()=>{
    if(submit.disabled)return;
    const keys=options.filter(x=>x.checked).map(x=>x.dataset.withdrawnPart);
    apply(keys.filter(key=>key!=='reason'));
    if(keys.includes('reason'))d.querySelector('[name=reason]').value=request.reason;
    options.forEach(x=>x.checked=false);
    panel.querySelector('[data-withdrawn-status]').textContent=keys.length+'개 항목을 작성란에 가져왔습니다.';
    d.refresh();
   };
  }
  async function conflictLoad(d,fetcher,renderLatest){
   const k=epoch,box=d.querySelector('[data-conflict]');box.innerHTML='<p>최신 기록을 확인하고 있습니다.</p>';
   try{const latest=await fetcher();if(!valid(k)||dialog!==d)return;renderLatest(latest,box);}
   catch(e){if(!valid(k)||dialog!==d)return;box.innerHTML='<p>'+esc(e.message||'최신 기록을 불러오지 못했습니다.')+'</p>'+button('최신 기록 다시 불러오기','data-reload');box.querySelector('[data-reload]').onclick=async()=>{if(busy)return;busy=true;d.refresh();await conflictLoad(d,fetcher,renderLatest);busy=false;if(dialog===d)d.refresh();};}
  }
  function recordWriter(d,{id,date,manager,basis,snapshot,stored,adopt,payload,label,describe,segmented=false}){
   const k=epoch,form=d.querySelector('form'),box=d.querySelector('[data-conflict]'),update=d.updateFields;
   let readLatest=false;
   const saveChoice=()=>box.querySelector('[data-record-choice-submit]');
   const choices=()=>[...box.querySelectorAll('[data-choice]')];
   d.updateFields=()=>{
    update?.();
    const apply=saveChoice();if(apply)apply.disabled=busy||choices().some(select=>!select.value);
   };
   function useLatest(latest,merged){
    d.conflicted=false;box.replaceChildren();readLatest=false;
    d.querySelector('[data-withdrawn-comparison]')?.remove();
    adopt(latest,merged);
    d.refresh();
   }
   function compare(latest,merged,conflicts){
    d.conflicted=true;
    box.innerHTML='<h4>최신 기록과 작성 내용 비교</h4><p>다른 항목의 변경은 함께 반영됩니다.</p>'+
     comparison(conflicts.map(({key,current,draft})=>[label(key),describe(key,current),describe(key,draft)]),'최신 저장 내용','현재 작성 내용')+
     conflicts.map(({key},index)=>'<label>'+esc(label(key))+'<select data-choice="'+esc(key)+'" data-record-part="'+index+'"><option value="">반영할 값 선택</option><option value="draft">작성한 내용</option><option value="latest">최신 저장 내용</option></select></label>').join('')+
     button('선택 내용으로 저장','data-record-choice-submit '+(segmented?'data-segment-rebase':'data-rebase'));
    saveChoice().onclick=()=>{
     if(busy||choices().some(select=>!select.value))return;
     for(const select of choices()){
      const {key,current,draft}=conflicts[Number(select.dataset.recordPart)];
      merged.set(key,select.value==='latest'?current:draft);
     }
     useLatest(latest,merged);
     const saved=stored(latest);
     if([...merged].every(([key,value])=>fieldEqual(value,saved.get(key))))d.querySelector('[data-error]').textContent='최신 기록과 같습니다. 저장할 변경이 없습니다.';
     else if(d.canSave())form.requestSubmit();
     else d.querySelector('[data-error]').textContent='합친 기록의 출퇴근 시각과 휴게 구간을 확인해주세요.';
    };
   }
   return async function save(){
    for(let attempt=0;attempt<3;attempt++){
     if(readLatest){
      let result;
      try{result=await readAttendance('/attendance?month='+date.slice(0,7)+'&userId='+encodeURIComponent(id));}
      catch(error){
       if(!valid(k)||dialog!==d)return;
       box.innerHTML=button('최신 기록 다시 불러오기','data-reload');
       box.querySelector('button').onclick=()=>{if(!busy)form.requestSubmit();};
       throw error;
      }
      if(!valid(k)||dialog!==d)return;
      const pending=!manager&&result.requests.find(x=>x.user_id===id&&x.work_date===date&&x.status==='pending');
      const base=basis(),latest=result.items.find(x=>x.user_id===id&&x.work_date===date);
      const blocked=result.monthClosed||manager&&!result.manager||base&&!latest||!segmented&&latest?.segments?.length;
      if(pending||blocked){
       d.conflicted=true;
       if(pending)box.innerHTML='<h4>이미 승인 대기 중인 요청이 있습니다.</h4><p>현재 작성 내용은 입력칸에 유지했습니다.</p>'+requestSummary(pending);
       else box.innerHTML='<p>최신 기록의 상태가 변경되었습니다. 작성 내용을 유지했습니다.</p>'+
        (latest?.segments?.length&&!segmented?'<p>최신 기록은 근무 구간 보완에서 확인해주세요.</p>':'');
       throw Error('현재 기록을 다시 확인한 뒤 처리해주세요.');
      }
      const original=stored(base),mine=snapshot(),current=stored(latest),merged=new Map(),conflicts=[];
      const replaced=base?.id!==latest?.id;
      for(const key of new Set([...original.keys(),...mine.keys(),...current.keys()])){
       const before=original.get(key),draft=mine.get(key),saved=current.get(key);
       const changed=!fieldEqual(before,draft);
       if(!fieldEqual(saved,draft)&&(replaced||changed&&!fieldEqual(before,saved)))conflicts.push({key,current:saved,draft});
       merged.set(key,changed||replaced?draft:saved);
      }
      if(conflicts.length){compare(latest,merged,conflicts);throw Error('충돌한 항목에 반영할 값을 선택해주세요.');}
      useLatest(latest,merged);
      if([...merged].every(([key,value])=>fieldEqual(value,current.get(key))))return;
      if(!d.canSave())throw Error('합친 기록의 출퇴근 시각과 휴게 구간을 확인해주세요.');
     }
     try{await send(payload());return;}
     catch(error){if((error.status||error.statusCode)!==409)throw error;readLatest=true;}
    }
    throw Error('다른 수정이 이어지고 있습니다. 작성 내용을 유지했습니다. 다시 확인해주세요.');
   };
  }
  const input=(label,name,value,type='text',extra='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  function employeeOptions(id){return data.members.filter(m=>m.status==='active'&&(!user||m.id===user)).map(m=>'<option value="'+esc(m.id)+'" '+(m.id===id?'selected':'')+'>'+esc(m.name)+'</option>').join('');}
  function restRequest(row,withdraw){
   const notice=withdraw?'기록한 요청을 철회합니다.':'실제 하루 근로가 정확히 4시간인 경우에 휴게를 이용하지 않을 것을 직원 본인이 요청합니다. 실제 근로가 4시간을 넘으면 휴게 확인이 필요합니다.';
   const d=show(withdraw?'휴게 미사용 요청 철회':'4시간 근무일 휴게 미사용 요청','<p>'+esc(notice)+'</p>',()=>send({action:withdraw?'break.withdraw':'break.request',id:row.id,revision:row.revision}));
   if(d)d.querySelector('[type=submit]').textContent=withdraw?'요청 철회':'직원 본인 요청 저장';
  }
  async function clockIn(base=null){
   if(clockBlocked())return;
   const key=epoch;
   busy=true;clockStatus='';checkoutConfirmed=false;render();
   try{
    const workDate=selfClock&&(selfClock.choices.length>1||selfDate!==selfClock.today)?selfDate:undefined;
    await send(base?{action:'clock.resume',id:base.id,revision:base.revision,workDate}:{action:'clock.in',workDate});
    await load('both','',{waitForClock:true});
    if(valid(key)&&clockError){clockRecovery=true;clockStatus='출근은 저장됐습니다. 현재 상태를 다시 확인해주세요.';}
   }catch(e){
    if(!valid(key))return;
    const status=Number(e.status||e.statusCode||0);
    if(!status||status>=500||status===409){
     clockRecovery=true;clockStatus='출근 저장 상태를 확인하고 있습니다.';
     clearPendingReads();
     await load('both','',{waitForClock:true});
    }else clockStatus=e.message||'출근을 기록하지 못했습니다.';
   }finally{busy=false;if(valid(epoch))render();}
  }
  async function ownRecord(){
   if(clockBlocked()||dialog||!selfDate)return;
   const k=epoch,date=selfDate,targetMonth=date.slice(0,7),self=selfClock.userId;
   if(month!==targetMonth||selected!==date||(data?.manager&&user!==self)||rosterFilter){
    ownReturn??={month,selected,user,rosterFilter,inboxOpen,priorInboxOpen};
   }
   month=targetMonth;selected=date;user=self;rosterFilter='';
   await load();
   if(valid(k)&&month===targetMonth&&selected===date&&user===self)root.querySelector('[data-day-details]')?.scrollIntoView({block:'nearest'});
  }
  async function returnToCalendarOrigin(reassigned=false){
   const context=reassigned?reassignReturn:ownReturn;
   if(!context||loading||busy||dialog||reassigned&&!data?.manager)return;
   const k=epoch;
   const retryMonth=error&&month===context.month&&user===context.user&&selected===context.selected;
   ({month,selected,user,rosterFilter,inboxOpen,priorInboxOpen}=context);
   await load(reassigned||retryMonth?'month':'both');
   if(!valid(k)||(reassigned?reassignReturn:ownReturn)!==context||month!==context.month||user!==context.user||selected!==context.selected||rosterFilter!==context.rosterFilter)return;
   if(error){
    if(reassigned)root.querySelector('[data-reassign-return]')?.focus({preventScroll:true});
    return;
   }
   if(reassigned)reassignReturn=null;
   else ownReturn=null;
   render();
   if(context.afterReturn){context.afterReturn();return;}
   (root.querySelector('[data-day="'+context.selected+'"]')||root.querySelector('[data-month]'))?.focus();
  }
  function checkout(r){
   if(clockBlocked())return;
   let current=r,ready=false,fetching=false,touched=false,recovering=false,serverTime=selfClock.serverNow,observedAt=performance.now();const k=epoch,segment=activeSegment(r);
   const checkoutBounds=()=>({start:activeSegment(current)?.inAt||current.in_at,end:new Date(Date.parse(serverTime)+performance.now()-observedAt).toISOString()});
   const elapsedMinutes=()=>{const {start,end}=checkoutBounds();return Math.max(0,Math.floor((Date.parse(end)-Date.parse(start))/60000));};
   const d=show('퇴근 기록','<p data-clock-context>'+esc(r.work_date)+' 근무표 · '+local(segment?.inAt||r.in_at).replace('T',' ')+' 출근</p>'+input('실제 휴게시간(분)','breakMinutes','','number','min="0" max="2160" required aria-describedby="att-checkout-break-guide att-checkout-break-limit"')+'<small data-rest-guide id="att-checkout-break-guide">본인의 근무표를 확인하고 있습니다.</small><div id="att-checkout-break-limit" role="status"></div><div data-clock-retry></div>',async d=>{
    try{
     await send({action:'clock.out',id:current.id,revision:current.revision,breakMinutes:Number(field.value),breaks:d.breaks?.()});
    }catch(e){
     const status=Number(e.status||e.statusCode||0);
     if(!valid(k)||dialog!==d||status&&status<500&&status!==409)throw e;
     recovering=true;touched=true;errorText.textContent='퇴근 저장 상태를 확인하고 있습니다.';
     if(await read()==='saved'){d.onReturn=finishRecovered;return;}
     throw Error(errorText.textContent||'퇴근 상태를 확인할 수 없습니다.');
    }
   });
   if(!d)return;
   const field=d.querySelector('[name=breakMinutes]'),errorText=d.querySelector('[data-error]'),retryArea=d.querySelector('[data-clock-retry]'),limit=d.querySelector('#att-checkout-break-limit');
   field.addEventListener('input',()=>touched=true);
   d.canSave=()=>ready&&!fetching&&!recovering&&field.value!==''&&field.validity.valid&&Number(field.value)<=elapsedMinutes();
   d.updateFields=()=>{field.disabled=busy||fetching||!ready;const again=retryArea.querySelector('button');if(again)again.disabled=busy||fetching;showRestLimit();};
   function showRestLimit(){
    const max=ready?elapsedMinutes():0,tooLong=ready&&Number(field.value)>max;
    const notice=tooLong?'휴게시간은 실제 근무시간('+max+'분) 이내로 입력해주세요.':'';
    if(limit.textContent!==notice)limit.textContent=notice;
    field.setAttribute('aria-invalid',String(tooLong));
   }
   async function finishRecovered(){
    if(!valid(k))return;
    clearPendingReads();
    checkoutConfirmed=true;
    await load('both','',{waitForClock:true});
    if(valid(k)&&!dialog&&!busy)restoreDialogFocus(d);
   }
   async function read(){
    if(fetching)return;const checking=recovering;fetching=true;ready=false;d.refresh();retryArea.replaceChildren();
    try{
     const query=new URLSearchParams({settings:'checkout',date:r.work_date,recordId:r.id,userId:r.user_id});
     const latest=await a.request('/attendance?'+query);if(!valid(k)||dialog!==d)return;
     const saved=latest.record;
     const ended=segment?saved?.segments?.some(x=>x.id===segment.id&&x.outAt):
      !!saved?.out_at||saved?.segments?.some(x=>x.inAt===r.in_at&&x.outAt);
     if(checking&&ended){retry=null;return 'saved';}
     if(saved?.out_at!==''||activeSegment(saved)?.id!==segment?.id){d.querySelector('[data-rest-guide]').textContent='출퇴근 상태가 변경되었습니다. 창을 닫으면 최신 기록을 표시합니다.';d.querySelector('[data-clock-context]').textContent=ended?'이미 퇴근 처리된 기록입니다.':'현재 출근 기록을 다시 확인해주세요.';errorText.textContent=checking?'출퇴근 상태가 변경되었습니다. 최신 기록을 확인해주세요.':'';void load();return;}
     current=saved;serverTime=latest.serverNow;observedAt=performance.now();const p=latest.plan;
     const active=activeSegment(current),savedBreaks=(active?active.breaks:current.breaks)||[];
     const savedMinutes=active?active.breakMinutes:current.break_minutes;
     const plannedMinutes=p?.kind==='work'?p.break_minutes:null;
     const restDefault=savedMinutes>0?savedMinutes:active?null:plannedMinutes;
     const max=elapsedMinutes(),outsideShift=restDefault!==null&&restDefault>max;
     const suggested=!touched&&!active&&!savedBreaks.length&&!savedMinutes&&(!p||p.kind==='work'&&plannedMinutes===60)&&current.breakRequest?.state!=='requested'
      ?lunchBreak(checkoutBounds()):null;
     if(!touched){
      field.value=outsideShift?'':restDefault??'';
      d.restoreBreaks(suggested?[suggested]:savedBreaks,!!suggested);
     }
     d.querySelector('[data-clock-context]').textContent=current.work_date+' 근무표 · '+local(activeSegment(current)?.inAt||current.in_at).replace('T',' ')+(segment?' 다시 출근':' 출근');
     d.querySelector('[data-rest-guide]').textContent=touched?'직접 입력한 휴게시간을 유지했습니다. 실제 쉰 시간을 확인해주세요.':segment?'이번 근무 구간에서 쉰 시간만 입력해주세요. 쉬지 않았다면 0분을 입력해주세요.':current.break_minutes>0?'기록에 입력된 휴게시간입니다. 실제 쉰 시간을 확인해주세요.':p?.kind==='work'?'근무표의 휴게시간을 제안합니다. 실제 쉰 시간으로 수정해주세요.':'등록된 휴게시간이 없습니다. 실제 쉰 시간을 입력해주세요. 쉬지 않았다면 0분을 입력해주세요.';
     if(outsideShift&&!touched)d.querySelector('[data-rest-guide]').textContent=(savedMinutes>0?'기록된':'근무표의')+' 휴게시간 '+restDefault+'분이 현재 근무시간('+max+'분)보다 깁니다. 실제 쉰 시간을 입력해주세요. 쉬지 않았다면 0분을 입력해주세요.';
     if(suggested)d.querySelector('[data-rest-guide]').textContent='기본 점심시간은 오후 1시~2시입니다. 실제 쉰 시간에 맞게 수정하고, 쉬지 않았다면 ‘휴게 없음(0분)’을 선택하세요.';
     if(current.breakRequest?.state==='requested')d.querySelector('[data-rest-guide]').textContent+=' · 본인이 남긴 휴게 미사용 요청은 실제 근로가 4시간인 경우에만 적용됩니다.';
     ready=true;recovering=false;d.conflicted=false;errorText.textContent=checking?'아직 퇴근 기록이 없습니다. 입력한 휴게시간을 유지했습니다.':'';if(!touched)d.resetDirty();
    }catch(e){
     if(valid(k)&&dialog===d){
      errorText.textContent=checking?'퇴근 저장 여부를 확인하지 못했습니다. 입력한 휴게시간을 유지했습니다.':e.message||'본인의 근무표를 불러오지 못했습니다.';
      retryArea.innerHTML=button(checking?'퇴근 상태 다시 확인':'근무표 다시 확인','data-read-clock');
      retryArea.querySelector('button').onclick=async()=>{
       if(busy||fetching)return;
       if(await read()==='saved'&&valid(k)&&dialog===d){close(true);await finishRecovered();}
      };
     }
    }
    finally{fetching=false;if(valid(k)&&dialog===d)d.refresh();}
   }
   d.onConflict=async()=>{d.conflicted=false;await read();};breakEditor(d,segment?.breaks||(!segment?r.breaks:[])||[],checkoutBounds,true);d.addEventListener('input',()=>touched=true);d.addEventListener('click',e=>{if(e.target.closest('[data-break-add],[data-break-remove],[data-break-none]'))touched=true;});void read();
  }
  function scheduledAttendanceReference(scheduled,date){
   if(scheduled?.kind!=='work'||!scheduled.start_at||!scheduled.end_at)return '';
   return '<p data-attendance-schedule-reference><small>예정 출퇴근 시각 · 참고 '+esc(leaveRange(date,scheduled.start_at,scheduled.end_at))+'</small></p>';
  }
  function segmentDialog(id,date,base,previous,defaultIn){
   const manager=data.manager&&!previous;let basis=base,save;
   const segmentsOf=(segments,record)=>segments?.length?segments:record.inAt?[{id:'first',...record}]:[];
   const current=segmentsOf(base?.segments,attendanceRow(base));
   const initial=current.length?current:[{id:'first',inAt:utc(defaultIn)}];
   const d=show(manager?'근무 구간 보완':'누락·정정 요청','<p>'+esc(name(id))+' · '+date+'</p>'+scheduledAttendanceReference(plan(id,date),date)+'<div data-segment-rows></div>'+button('근무 구간 추가','data-segment-add')+'<label>메모<textarea name="note" maxlength="1000">'+esc(base?.note||'')+'</textarea></label><label>등록·정정 사유<textarea name="reason" maxlength="1000" required></textarea></label>',()=>save());
   if(!d)return;
   const rows=d.querySelector('[data-segment-rows]'),addRow=d.querySelector('[data-segment-add]'),originals=new Map();
   const readTimes=row=>{const old=originals.get(row.dataset.workSegment),get=n=>row.querySelector('[name='+n+']').value;return {start:preserveClock(get('inAt'),old.inAt),end:preserveClock(get('outAt'),old.outAt)};};
   function collect(){
    return [...rows.children].map(row=>{
     const {start,end}=readTimes(row);
     return {id:row.dataset.workSegment,inAt:start,outAt:end,breakMinutes:Number(row.querySelector('[name=breakMinutes]').value),breaks:preserveBreaks(row.breaks(),originals.get(row.dataset.workSegment).breaks)};
    });
   }
   function append(x){
    const row=document.createElement('fieldset');row.dataset.workSegment=x.id;originals.set(x.id,x);
    row.innerHTML='<legend></legend><div class="att-form-grid">'+input('출근 일시','inAt',local(x.inAt),'datetime-local','required')+input('퇴근 일시','outAt',local(x.outAt),'datetime-local')+input('실제 휴게시간(분)','breakMinutes',x.breakMinutes??0,'number','min="0" max="2160" required')+'</div>'+button('이 구간 삭제','data-segment-remove');
    rows.append(row);
    row.refresh=()=>d.refresh();
    row.resetDirty=()=>{};
    breakEditor(row,x.breaks||[],()=>readTimes(row));
    row.querySelector('[data-segment-remove]').onclick=()=>{if(rows.children.length>1){row.remove();d.refresh();}};
    return row;
   }
   initial.forEach(append);
   addRow.onclick=()=>{if(rows.children.length<12){append({id:crypto.randomUUID()}).querySelector('[name=inAt]').focus();d.refresh();}};
   d.canSave=()=>!!d.querySelector('[name=reason]').value.trim()&&rows.children.length>0&&[...rows.children].every((row,i)=>row.canSave()&&row.querySelector('[name=inAt]').value&&(i===rows.children.length-1||row.querySelector('[name=outAt]').value));
   d.updateFields=()=>{
    addRow.disabled=busy||!!d.conflicted||rows.children.length>=12;
    [...rows.children].forEach((row,i)=>{row.querySelector('legend').textContent=(i+1)+'회 근무';row.querySelector('[data-segment-remove]').disabled=busy||!!d.conflicted||rows.children.length===1;row.conflicted=d.conflicted;row.updateFields();});
   };
   const note=d.querySelector('[name=note]'),reason=d.querySelector('[name=reason]');
   const parts=(segments,comment)=>new Map([['note',comment],...segments.map(x=>['segment:'+x.id,{id:x.id,inAt:x.inAt,outAt:x.outAt||'',breakMinutes:x.breakMinutes??0,breaks:x.breaks||[]}])]);
   const stored=r=>parts(segmentsOf(r?.segments,attendanceRow(r)),r?.note||'');
   const writeSegments=shifts=>{rows.replaceChildren();originals.clear();shifts.forEach(append);};
   save=recordWriter(d,{
    id,date,manager,segmented:true,basis:()=>basis,snapshot:()=>parts(collect(),note.value),stored,
    adopt(latest,merged){
     basis=latest;note.value=merged.get('note');
     const shifts=[...merged.values()].filter(x=>x?.id).sort((a,b)=>a.inAt.localeCompare(b.inAt));
     writeSegments(shifts);
    },
    payload:()=>({action:manager?'record.save':'request.submit',userId:id,date,recordId:basis?.id??null,revision:basis?.revision||0,segments:collect(),note:note.value,reason:reason.value}),
    label:key=>key==='note'?'메모':'근무 구간',
    describe:(key,value)=>key==='note'?value:value?segmentSummary([value]):'구간 없음'
   });
   if(previous){
    const {segments,inAt,outAt,breakMinutes,breaks,note:previousNote=''}=previous.proposal;
    const proposed=segmentsOf(segments,{inAt,outAt,breakMinutes,breaks});
    comparePreviousRequest(d,previous,[
     ['segments','근무 구간 전체',segmentSummary(current),segmentSummary(proposed)],
     ['note','메모',base?.note||'',previousNote]
    ],keys=>{
     if(keys.includes('segments'))writeSegments(proposed);
     if(keys.includes('note'))note.value=previousNote;
    });
   }
   d.resetDirty();
  }
  function voidOrRestoreDialog(id,restore,resumedReason='',previousRow=null){
   let row=restore?(data.voided||[]).find(item=>item.id===id):previousRow||data.items.find(item=>item.id===id);
   if(!row||!data.manager||data.monthClosed)return;
   const employee=row.userId||row.user_id,date=row.date||row.work_date;
   const times=r=>archivedRecordTimes(restore?r:{inAt:r.in_at,outAt:r.out_at,originalIn:r.original_in,originalOut:r.original_out});
   const label=restore?'기록 복원':'기록 무효 처리';
   const guide=restore?'복원한 기록을 근태 집계에 다시 포함합니다. 근무시간은 다시 확인할 수 있습니다.':'출퇴근 시각은 이력에 보관하고, 이 기록은 근태 집계에서 제외합니다.';
   const d=show(label,'<p><strong>'+esc(name(employee))+' · '+esc(date)+'</strong></p><p data-void-times>'+(restore?esc(times(row)):'')+'</p><p>'+esc(guide)+'</p><label data-void-reason>'+label+' 사유<textarea name="attendanceReason" maxlength="1000" required></textarea></label>',form=>send({
    action:restore?'record.restore':'record.void',id,...(restore?{}:{revision:row.revision}),reason:form.querySelector('[name=attendanceReason]').value.trim()
   }));
   if(!d)return;
   const submit=d.querySelector('[type=submit]'),summary=d.querySelector('[data-void-times]'),reason=d.querySelector('[name=attendanceReason]');
   reason.value=resumedReason;
   d.canSave=()=>!!reason.value.trim();
   submit.textContent=label;
   if(restore){
    const k=epoch,box=d.querySelector('[data-conflict]'),status=d.querySelector('[data-error]');
    let checking=false;
    const label=d.querySelector('[data-void-reason]');
    const origin={month,selected,user,rosterFilter,inboxOpen,priorInboxOpen};
    d.conflicted=true;
    d.refreshOnMissing=true;
    d.updateFields=()=>{
     reason.readOnly=checking||d.conflicted;
     label.hidden=d.conflicted&&!reason.value;
     submit.hidden=!!d.conflicted;
    };
    function resumeRestore(draft){
     if(!valid(k)||dialog||!data?.manager||data.monthClosed||!(data.voided||[]).some(x=>x.id===id))return;
     root.querySelector('[data-att-restore="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
     voidOrRestoreDialog(id,true,draft);
    }
    async function openExisting(overlap){
     if(busy||checking||!valid(k)||dialog!==d)return;
     const draft=reason.value;
     close();
     ownReturn={...origin,afterReturn:()=>resumeRestore(draft)};
     month=overlap.date.slice(0,7);selected=overlap.date;user=employee;rosterFilter='';
     await load('month',selected);
     if(!valid(k)||error||selected!==overlap.date||user!==employee)return;
     root.querySelector('[data-day-heading]')?.focus();
    }
    async function openRequest(requestId){
     if(busy||checking||!valid(k)||dialog!==d)return;
     checking=true;d.refresh();
     let latest;
     try{latest=await readAttendance(attendancePath(date.slice(0,7),employee));}
     catch(error){if(valid(k)&&dialog===d)status.textContent=error.message||'정정 요청을 불러오지 못했습니다.';}
     finally{checking=false;if(dialog===d)d.refresh();}
     if(!valid(k)||dialog!==d||!latest)return;
     if(!latest.manager||!latest.requests?.some(x=>x.id===requestId&&x.status==='pending')){await read();return;}
     const draft=reason.value;
     close();
     requestDialog(requestId,true,latest);
     const resume=async()=>{
      if(!valid(k)||dialog||month!==origin.month||selected!==origin.selected||user!==origin.user)return;
      await load('month');
      if(!error)resumeRestore(draft);
     };
     if(dialog)dialog.onReturn=resume;
     else await resume();
    }
    async function read(){
     if(checking)return;
     checking=true;d.conflicted=true;d.refresh();
     box.innerHTML='<p role="status">복원할 수 있는지 최신 기록을 확인하고 있습니다.</p>';
     try{
      const result=await readAttendance('/attendance?settings=record-restore&id='+encodeURIComponent(id));
      if(!valid(k)||dialog!==d)return;
      if(result.ok!==true||typeof result.closed!=='boolean')throw Error('복원 가능 여부를 확인하지 못했습니다. 잠시 후 다시 조회해주세요.');
      summary.textContent=times(row);
      status.textContent='';
      const {overlap,pendingId,closed,restored}=result;
      d.conflicted=closed||restored||!!overlap||!!pendingId;
      box.innerHTML=(closed?'<p>마감된 달입니다. 마감 해제 후 복원할 수 있습니다.</p>':'')+
       (restored?'<p>이미 복원된 기록입니다.</p>':'')+
       (overlap?'<p><strong>'+esc(overlap.date)+' · 현재 출퇴근 기록</strong><br>'+esc(archivedRecordTimes(overlap))+'</p>'+button('현재 출퇴근 기록 열기','data-restore-existing'):'')+
       (pendingId&&!closed&&!restored?'<p>승인 대기 중인 정정 요청을 먼저 처리해주세요.</p>'+button('정정 요청 검토 열기','data-restore-request'):'')+
       (d.conflicted?button('복원 가능 여부 다시 확인','data-restore-retry'):'');
      box.querySelector('[data-restore-existing]')?.addEventListener('click',()=>void openExisting(overlap));
      box.querySelector('[data-restore-request]')?.addEventListener('click',()=>void openRequest(pendingId));
     }catch(error){
      if(!valid(k)||dialog!==d)return;
      const code=Number(error.status||error.statusCode);
      if([401,403,404].includes(code))summary.textContent='';
      box.innerHTML='<p role="status">'+esc(error.message||'복원 가능 여부를 확인하지 못했습니다.')+'</p>'+button('복원 가능 여부 다시 확인','data-restore-retry');
     }finally{
      checking=false;
      if(valid(k)&&dialog===d){
       box.querySelector('[data-restore-retry]')?.addEventListener('click',()=>void read());
       d.refresh();
      }
     }
    }
    d.onConflict=read;
    void read();
   }else{
    const k=epoch;
    let opening=true;
    d.conflicted=true;
    d.refreshOnMissing=true;
    d.updateFields=()=>{
     reason.readOnly=!!d.conflicted;
     d.querySelector('[data-void-reason]').hidden=!!d.conflicted&&!reason.value;
     submit.hidden=!!d.conflicted;
    };
    function reviewPending(pending,latest){
     if(busy||!valid(k)||dialog!==d)return;
     const draft=reason.value,origin={month,selected,user};
     close();
     const resume=async()=>{
      if(!valid(k)||dialog||month!==origin.month||selected!==origin.selected||user!==origin.user)return;
      await load('month');
      if(!valid(k)||dialog||month!==origin.month||selected!==origin.selected||user!==origin.user||error||!data?.manager)return;
      root.querySelector('[data-att-void="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
      voidOrRestoreDialog(id,false,draft,row);
     };
     requestDialog(pending.id,true,latest);
     if(dialog)dialog.onReturn=resume;
     else void resume();
    }
    d.onConflict=()=>conflictLoad(d,async()=>{
     try{return await readAttendance('/attendance?month='+date.slice(0,7)+'&userId='+encodeURIComponent(employee));}
     catch(error){
      if(dialog===d&&[401,403].includes(Number(error.status||error.statusCode)))summary.textContent='';
      throw error;
     }
    },(latest,box)=>{
     const current=latest.manager?latest.items.find(item=>item.id===id&&item.user_id===employee&&item.work_date===date):null;
     const pending=latest.manager&&!latest.monthClosed&&latest.requests?.find(item=>item.user_id===employee&&item.work_date===date&&item.status==='pending');
     const blocked=!latest.manager?'근태 관리 권한을 확인해주세요.':latest.monthClosed?'마감된 달입니다.':!current?'이 출퇴근 기록은 이미 처리되었거나 다른 기록으로 바뀌었습니다.':pending?'승인 대기 중인 정정 요청을 먼저 처리해주세요.':'';
     d.querySelector('[data-error]').textContent='';
     summary.textContent=current?times(current):'';
     if(blocked){
      box.innerHTML='<p role="status">'+esc(blocked+(reason.value?' 작성한 사유는 유지했습니다.':''))+'</p>'+
       (pending&&current?button('정정 요청 검토 열기','data-void-review-request'):'');
      box.querySelector('[data-void-review-request]')?.addEventListener('click',()=>reviewPending(pending,latest));
      d.refresh();return;
     }
     const changes=[
      ['출퇴근 시각',times(row),times(current)],
      ['실제 휴게(분)',String(row.break_minutes),String(current.break_minutes)],
      ['휴게 구간',breakSummary(row.breaks||[]),breakSummary(current.breaks||[])],
      ['근무 구간',segmentSummary(row.segments||[]),segmentSummary(current.segments||[])],
      ['메모',row.note||'',current.note||'']
     ].filter(([,before,after])=>before!==after);
     if(opening&&!changes.length)box.replaceChildren();
     else{
      box.innerHTML='<p role="status">'+esc('최신 출퇴근 기록을 확인한 뒤 무효 처리할 수 있습니다.'+(reason.value?' 작성한 사유는 유지했습니다.':''))+'</p>'+
       (changes.length?comparison(changes,'이전 출퇴근 기록','최신 출퇴근 기록'):'');
      submit.textContent='최신 기록 무효 처리';
     }
     opening=false;row=current;d.conflicted=false;d.refresh();
    });
    void d.onConflict();
   }
   d.refresh();
  }
  function reassignDialog(id){
   const k=epoch;
   let state=null,pending=false,selectedDate='';
   const d=show('출퇴근 근무일 정정','<p data-reassign-status role="status"></p><div data-reassign-summary></div><label data-reassign-target hidden>연결할 근무일<select name="reassignDate"></select></label><div data-reassign-comparison></div><label>정정 사유<textarea name="reassignReason" maxlength="1000" required></textarea></label>'+button('최신 기록 다시 비교','data-reassign-retry'),async()=>{
    const target=choice();
    return send({action:'record.reassign',id,sourceDate:state.source.date,targetDate:target.date,revision:state.record.revision,
     sourceScheduleRevision:state.source.plan?.revision||0,targetScheduleRevision:target.plan?.revision||0,reason:reason.value.trim()});
   });
   if(!d)return;
   const targetField=d.querySelector('[name=reassignDate]'),reason=d.querySelector('[name=reassignReason]'),status=d.querySelector('[data-reassign-status]'),retry=d.querySelector('[data-reassign-retry]'),summary=d.querySelector('[data-reassign-summary]'),preview=d.querySelector('[data-reassign-comparison]');
   const choice=()=>state?.targets.find(x=>x.date===targetField.value);
   const planText=x=>!x.plan?'근무표 미등록':x.plan.kind==='leave'?'휴가':x.plan.kind==='holiday'?'휴무':leaveRange(x.date,x.plan.startAt,x.plan.endAt)+' · 휴게 '+x.plan.breakMinutes+'분';
   d.canSave=()=>!pending&&!!state&&!!choice()&&!choice().blocked&&!!reason.value.trim();
   d.updateFields=()=>{retry.disabled=pending||busy;targetField.disabled=pending||busy||!state;};
   function renderComparison(){
    const target=choice();
    if(!state||!target){preview.replaceChildren();return;}
    const current=state.source;
    const rows=[['근무일',current.date,target.date],['근무표',planText(current),planText(target)],['월 마감',current.closed?'마감':'미마감',target.closed?'마감':'미마감']];
    if(target.record)rows.push(['기존 출퇴근','',local(target.record.inAt).replace('T',' ')+' ~ '+(target.record.outAt?local(target.record.outAt).replace('T',' '):'퇴근 전')]);
    preview.innerHTML=comparison(rows,'현재 연결','정정 후')+(target.blocked?'<p role="status">'+esc(target.blocked)+'</p>':'');
   }
   async function read(){
    if(pending)return;
    pending=true;state=null;status.textContent='근무표와 출퇴근 기록 확인 중…';renderComparison();d.refresh();
    try{
     const result=await readAttendance('/attendance?settings=record-reassign&id='+encodeURIComponent(id));
     if(!valid(k)||dialog!==d)return;
     state=result;d.conflicted=false;d.querySelector('[data-error]').textContent='';
     const current=result.record;
     summary.innerHTML='<p>'+esc(name(current.userId)+' · 출근 '+local(current.inAt).replace('T',' ')+' · 퇴근 '+local(current.outAt).replace('T',' ')+' · 실제 휴게 '+current.breakMinutes+'분')+'</p>'+
      (current.blocks.length?'<details><summary>실제 근무 구간</summary><pre>'+esc(segmentSummary(current.blocks))+'</pre></details>':'');
     targetField.innerHTML='<option value="">선택해주세요</option>'+result.targets.map(x=>'<option value="'+esc(x.date)+'">'+esc(x.date+(x.blocked?' · 확인 필요':''))+'</option>').join('');
     const replacement=result.targets.length===1?result.targets[0].date:'';
     targetField.value=result.targets.some(x=>x.date===selectedDate)?selectedDate:replacement;
     selectedDate=targetField.value;d.querySelector('[data-reassign-target]').hidden=!result.targets.length;
     status.textContent=result.targets.length?'':'실제 출퇴근 시각에 맞는 다른 근무일이 없습니다.';
     renderComparison();
     if(!reason.value)d.resetDirty();
    }catch(e){if(valid(k)&&dialog===d)status.textContent=e.message||'최신 근무일을 확인하지 못했습니다.';}
    finally{if(valid(k)&&dialog===d){pending=false;d.refresh();}}
   }
   targetField.onchange=()=>{selectedDate=targetField.value;renderComparison();d.refresh();};
   d.onConflict=()=>read();retry.onclick=()=>void read();
   d.afterSave=async()=>{
    const target=selectedDate,uid=state.record.userId;
    close(true);
    if(!data?.manager)return;
    ownReturn=null;
    reassignReturn={month,selected,user,rosterFilter,inboxOpen,priorInboxOpen};
    month=target.slice(0,7);selected=target;user=uid;rosterFilter='';
    await load('month',target);
   };
   d.querySelector('[type=submit]').textContent='근무일 정정 저장';
   void read();
  }
  function openManualAttendance(){
   if(!data?.manager||data.monthClosed||loading||error||busy||dialog)return;
   const date=selected;
   if(user)return editDialog(user,date);
   const eligible=data.members.filter(member=>canEditAttendance(member.id,date));
   const chooser=eligible.length?'<label>대상 직원<select data-manual-employee><option value="">직원 선택</option>'+
    eligible.map(member=>'<option value="'+esc(member.id)+'">'+esc(member.name)+'</option>').join('')+'</select></label>':
    '<p>이 날짜에 기록을 보완할 수 있는 직원이 없습니다.</p>';
   const k=epoch,d=show('누락·정정 등록','<p>'+esc(date)+'</p>'+chooser,async()=>{});
   if(!d)return;
   d.canSave=()=>false;d.querySelector('[type=submit]').hidden=true;d.refresh();
   const select=d.querySelector('[data-manual-employee]');
   if(!select)return;
   select.onchange=()=>{
    const id=select.value;
    if(!valid(k)||dialog!==d||!eligible.some(member=>member.id===id))return;
    close();restoreDialogFocus(d);editDialog(id,date);
   };
   select.focus();
  }
  function editDialog(id,date,previous=null){
   if(!canEditAttendance(id,date)){root.querySelector('.att-status').textContent='직원의 퇴직일과 재직 기간을 확인해주세요.';return;}
   let base=record(id,date),reference=attendanceRow(base),save;
   const scheduled=plan(id,date),startsAfterMidnight=scheduled?.kind==='work'&&day(scheduled.start_at)!==date;
   const manager=data.manager&&!previous,pending=data.requests.find(x=>x.user_id===id&&x.work_date===date&&x.status==='pending');
   if(!manager&&pending){requestView(pending.id);return;}
   const defaultIn=startsAfterMidnight?local(scheduled.start_at):date+'T09:00';
   if(base?.segments?.length||previous?.proposal?.segments?.length)return segmentDialog(id,date,base,previous,defaultIn);
   const d=show(manager?'출퇴근 기록 보완':'누락·정정 요청','<p>'+esc(name(id))+' · '+date+'</p>'+scheduledAttendanceReference(scheduled,date)+'<div class="att-form-grid">'+input('출근 일시','inAt',base?local(base.in_at):defaultIn,'datetime-local','required')+input('퇴근 일시','outAt',base?local(base.out_at):'','datetime-local')+input('실제 휴게시간(분)','breakMinutes',base?.break_minutes||0,'number','min="0" max="2160" required')+'</div><label>메모<textarea name="note" maxlength="1000">'+esc(base?.note||'')+'</textarea></label><label>등록·정정 사유<textarea name="reason" maxlength="1000" required></textarea></label><small>원래 출퇴근 시각과 변경 이력은 보존됩니다.</small>',()=>save());
   if(!d)return;
   const field=name=>d.querySelector('[name='+name+']'),value=name=>field(name).value;
   const fields={inAt:'출근 일시',outAt:'퇴근 일시',rest:'휴게시간·구간',note:'메모'};
   function parts(record,note){
    const {inAt='',outAt='',breakMinutes=0,breaks=[]}=record;
    return new Map([['inAt',inAt],['outAt',outAt],['rest',{breakMinutes,breaks}],['note',note]]);
   }
   const stored=r=>parts(attendanceRow(r),r?.note||'');
   const draft=()=>({
    inAt:preserveClock(value('inAt'),reference.inAt),
    outAt:preserveClock(value('outAt'),reference.outAt),
    breakMinutes:Number(value('breakMinutes')),
    breaks:preserveBreaks(d.breaks(),reference.breaks)
   });
   const snapshot=()=>parts(draft(),value('note'));
   d.canSave=()=>!base||[...snapshot()].some(([key,item])=>!fieldEqual(item,stored(base).get(key)));
   d.updateFields=()=>d.querySelectorAll('[name]').forEach(x=>x.disabled=busy||!!d.conflicted);
   breakEditor(d,base?.breaks||[]);
   const describe=(key,item)=>key==='rest'?[item.breakMinutes+'분',breakSummary(item.breaks)].join(' · '):key==='note'?item:local(item).replace('T',' ');
   function writeFields(values){
    for(const [key,item] of values){
     if(key==='rest'){
      Object.assign(reference,item);
      field('breakMinutes').value=String(item.breakMinutes);d.restoreBreaks(item.breaks);
     }else if(key==='note')field('note').value=item;
     else{reference[key]=item;field(key).value=local(item);}
    }
   }
   save=recordWriter(d,{
    id,date,manager,basis:()=>base,snapshot,stored,
    adopt(latest,merged){
     base=latest;writeFields(merged);
    },
    payload:()=>({action:manager?'record.save':'request.submit',userId:id,date,recordId:base?.id??null,revision:base?.revision||0,...draft(),note:value('note'),reason:value('reason')}),
    label:key=>fields[key],describe
   });
   if(previous){
    const current=stored(base),proposed=parts(previous.proposal,previous.proposal.note||'');
    comparePreviousRequest(d,previous,[...proposed].map(([key,item])=>[key,fields[key],describe(key,current.get(key)),describe(key,item)]),
     keys=>writeFields(keys.map(key=>[key,proposed.get(key)])));
   }
   d.refresh();
  }
  function reviewDialog(id){
   let r=data.items.find(x=>x.id===id),p=r&&plan(r.user_id,r.work_date);
   if(!p||!r.out_at)return;
   const uid=r.user_id,date=r.work_date,k=epoch;
   const timestamp=value=>value?local(value).replace('T',' '):'미기록';
   const planned=(schedule,key,format=timestamp)=>schedule.kind==='holiday'?'휴무':
    schedule.kind==='leave'&&!schedule[key]?'휴가':format(schedule[key]);
   const rest=value=>Number.isInteger(value)?value+'분':'미기록';
   const summary=()=>{
    const hasOtherDate=[p.start_at,p.end_at,r.in_at,r.out_at].some(value=>value&&day(value)!==date);
    const format=hasOtherDate?timestamp:time;
    const rows=[
     ['출근',planned(p,'start_at',format),format(r.in_at)],
     ['퇴근',planned(p,'end_at',format),format(r.out_at)],
     ['휴게',p.kind==='holiday'?'—':rest(p.break_minutes),rest(r.break_minutes)]
    ];
    return comparison(rows,'예정 근무표','실제 기록')+
     '<p>실제 근무 '+minutes(r.calculation.net)+'</p><p>계획 초과 '+minutes(r.calculation.overtime)+' · 휴무일 근무 '+minutes(r.calculation.holiday)+'</p>';
   };
   const d=show('근무시간 확인','<p>'+esc(name(uid))+' · '+date+'</p><div data-review-values>'+summary()+'</div><small>현재 근무표와 기록을 확인합니다. 시간이나 휴게가 변경되면 다시 확인해야 합니다.</small>',async()=>{
    try{
     await send({action:'record.review',userId:uid,date,recordId:id,revision:r.revision,scheduleRevision:p.revision});
    }catch(e){
     if(current()){
      const status=e.status||e.statusCode;
      if([401,403].includes(status)){d.conflicted=true;values.replaceChildren();box.replaceChildren();}
      if(status===404){d.conflicted=true;await reload();}
     }
     throw e;
    }
   });
   if(!d)return;
   const current=()=>valid(k)&&dialog===d;
   const values=d.querySelector('[data-review-values]'),box=d.querySelector('[data-conflict]'),error=d.querySelector('[data-error]');
   const submit=d.querySelector('[type=submit]');
   function reload(){
    return conflictLoad(d,async()=>{
     try{return await a.request(attendancePath(date.slice(0,7),uid));}
     catch(e){if([401,403].includes(e.status||e.statusCode))return {manager:false};throw e;}
    },latest=>{
     error.textContent='';
     if(!latest.manager){
      values.replaceChildren();
      box.innerHTML='<p role="status">근무 기록을 조회할 권한을 확인해주세요.</p>';
      return;
     }
     const record=latest.items.find(x=>x.id===id&&x.user_id===uid&&x.work_date===date);
     const schedule=latest.plans.find(x=>x.user_id===uid&&x.work_date===date);
     if(!record?.out_at||!schedule){
      values.replaceChildren();
      box.innerHTML='<p role="status">이 날짜의 완료된 출퇴근 기록이나 근무표를 확인할 수 없습니다.</p>';
      return;
     }
     const changes=[
      ['예정 출근',planned(p,'start_at'),planned(schedule,'start_at')],
      ['예정 퇴근',planned(p,'end_at'),planned(schedule,'end_at')],
      ['예정 휴게',minutes(p.break_minutes),minutes(schedule.break_minutes)],
      ['실제 출근',timestamp(r.in_at),timestamp(record.in_at)],
      ['실제 퇴근',timestamp(r.out_at),timestamp(record.out_at)],
      ['실제 휴게',minutes(r.break_minutes),minutes(record.break_minutes)],
      ['휴게 구간',breakSummary(r.breaks||[])||'미기록',breakSummary(record.breaks||[])||'미기록'],
      ['근무 구간',segmentSummary(r.segments||[])||'미기록',segmentSummary(record.segments||[])||'미기록'],
      ...[['실제 근무','net'],['계획 초과','overtime'],['휴무일 근무','holiday']].map(([label,key])=>[label,minutes(r.calculation[key]),minutes(record.calculation[key])])
     ].filter(([,before,after])=>before!==after);
     r=record;p=schedule;
     values.innerHTML=summary();
     const closed=latest.monthClosed,confirmed=r.calculation.confirmed;
     box.innerHTML='<p role="status">'+(closed?'마감된 달입니다. 최신 기록을 표시했습니다.':confirmed?'이미 근무시간을 확인한 기록입니다.':'최신 기록을 확인한 뒤 다시 승인해주세요.')+'</p>'+
      (changes.length?comparison(changes,'이전 기록','최신 기록'):'<p>시간에 변경이 없습니다.</p>');
     d.conflicted=!!(closed||confirmed);
     submit.textContent='최신 근무시간 확인';
    });
   }
   d.onConflict=reload;
  }
  const requestStates={pending:'승인 대기',approved:'반영 완료',rejected:'반려',withdrawn:'철회'};
  function requestSummary(r){
   const times=[r.created_at?'최초 제출 '+local(r.created_at).replace('T',' '):'',r.status==='withdrawn'&&r.updated_at?'철회 '+local(r.updated_at).replace('T',' '):''].filter(Boolean);
   return '<p>'+esc(name(r.user_id))+' · '+esc(r.work_date)+' · '+esc(requestStates[r.status]||r.status)+'</p>'+
    (times.length?'<small>'+esc(times.join(' · '))+'</small>':'')+'<pre>'+esc(historyText(r.proposal))+'</pre><p>사유: '+esc(r.reason)+'</p>'+
    (r.decision?'<p>처리 안내: '+esc(r.decision)+'</p>':'');
  }
  function requestView(id,{fromHistory=false}={}){
   let r=data.requests.find(x=>x.id===id),closed=data.monthClosed,starting=false;if(!r)return;
   const canReuse=request=>request?.proposal&&['withdrawn','rejected'].includes(request.status);
   const uid=r.user_id,date=r.work_date,k=epoch;
   const d=show('제출한 정정 요청','<div data-own-request-summary></div><p role="status" data-own-request-status></p>'+
    button('최신 기록으로 다시 작성','data-request-start hidden'),()=>send({action:'request.withdraw',id,revision:r.revision}));
   if(!d)return;
   const save=d.querySelector('[type=submit]'),summary=d.querySelector('[data-own-request-summary]'),status=d.querySelector('[data-own-request-status]'),start=d.querySelector('[data-request-start]');
   save.textContent='요청 철회';
   d.canSave=()=>!fromHistory&&!closed&&!!r&&r.user_id===data?.userId&&r.status==='pending';
   function draw(){
    summary.innerHTML=r?requestSummary(r):'';
    save.hidden=!d.canSave();
    start.hidden=closed||!canReuse(r)||uid!==data?.userId||fromHistory&&data.manager;
    start.disabled=starting;
    d.refresh();
   }
   start.onclick=async()=>{
    if(starting||busy||start.hidden)return;
    starting=true;start.disabled=true;status.textContent='최신 출퇴근 기록 확인 중…';
    await load('month');
    if(!valid(k)||dialog!==d)return;
    starting=false;
    if(error||!data){
     if(!data)r=null;
     status.textContent=error||'최신 기록을 불러오지 못했습니다. 다시 시도해주세요.';
     draw();return;
    }
    r=data.requests.find(x=>x.id===id&&x.user_id===data.userId);
    closed=data.monthClosed;
    if(closed||!canReuse(r)){
     status.textContent=closed?'마감된 달입니다.':'다시 작성할 수 있는 요청 상태를 확인하지 못했습니다.';
     draw();return;
    }
    close();editDialog(uid,date,r);
   };
   d.afterSave=()=>{
    r=!error&&data.requests.find(x=>x.id===id)||{...r,status:'withdrawn'};closed=!error&&data.monthClosed;
    d.querySelector('[data-error]').textContent='';status.textContent=error?'요청을 철회했습니다. 다시 작성할 때 최신 기록을 불러옵니다.':'요청을 철회했습니다.';
    draw();
   };
   d.onConflict=()=>conflictLoad(d,()=>readAttendance('/attendance?month='+date.slice(0,7)+'&userId='+encodeURIComponent(uid)),(latest,box)=>{
    r=latest.requests.find(x=>x.id===id);closed=latest.monthClosed;d.conflicted=false;box.replaceChildren();
    d.querySelector('[data-error]').textContent='';status.textContent=r?'최신 요청 상태를 불러왔습니다.':'요청을 찾지 못했습니다.';
    draw();void load();
   });
   if(fromHistory)d.onReturn=returnToHistory;
   draw();
  }
  function requestDialog(id,checkLatest=false,source=data){
   let r=source.requests.find(x=>x.id===id);if(!r)return;const uid=r.user_id,date=r.work_date;
   let current=source.items.find(x=>x.user_id===uid&&x.work_date===date),opening=checkLatest,allowed=!checkLatest,canApprove=allowed&&(r.recordMatches??((current?.revision||0)===r.record_revision));
   const preview=(expanded=false)=>{
    const p=r.proposal,old=recordValues(current),proposed={inAt:local(p.inAt),outAt:local(p.outAt),breakMinutes:String(p.breakMinutes),note:p.note||'',breaks:JSON.stringify(p.breaks||[])};
    const fields=recordFields.map(([n,l])=>[l,n==='breaks'?breakSummary(JSON.parse(old[n])):old[n],n==='breaks'?breakSummary(JSON.parse(proposed[n])):proposed[n]]);
    if(current?.segments?.length||p.segments?.length)fields.push(['실제 근무 구간',segmentSummary(current?.segments),segmentSummary(p.segments)]);
    const changed=fields.filter(([,before,after])=>before!==after);
    const unchanged=fields.filter(([,before,after])=>before===after);
    return (changed.length?comparison(changed,'현재 기록','정정 요청'):'<p>변경된 항목이 없습니다.</p>')+
     (unchanged.length?'<details data-request-full-comparison '+(expanded?'open':'')+'><summary>전체 비교 보기 · 변경 없는 항목 '+unchanged.length+'개</summary>'+
      comparison(unchanged,'현재 기록','정정 요청')+'</details>':'');
   };
   const d=show('정정 요청 검토','<p>'+esc(name(uid))+' · '+date+'</p><div data-request-comparison>'+(opening?'':preview())+'</div>'+
    (opening||canApprove?'':'<p data-request-changed role="status">출퇴근 기록이 변경되었습니다. 최신 기록과 정정 요청을 비교해주세요.</p>')+
    '<p data-request-reason '+(opening?'hidden':'')+'>'+(opening?'':'사유: '+esc(r.reason))+'</p>'+
    '<label data-request-decision '+(opening?'hidden':'')+'>처리<select name="decision"><option value="approve">반영</option><option value="reject">반려</option></select></label>'+
    '<label data-rejection-reason hidden>반려 사유<textarea name="reason" maxlength="1000"></textarea></label>',d=>{
    const decision=d.querySelector('[name=decision]').value;
    return send({action:'request.'+decision,id:r.id,revision:r.revision,
     ...(decision==='approve'?{recordId:current?.id??null,recordRevision:current?.revision||0}:{reason:d.querySelector('[name=reason]').value})});
   });
   if(!d)return;const decision=d.querySelector('[name=decision]'),reason=d.querySelector('[name=reason]'),submit=d.querySelector('[type=submit]');
   d.canSave=()=>allowed&&(decision.value==='approve'?canApprove:decision.value==='reject'&&!!reason.value.trim());
   d.updateFields=()=>{
    const reject=decision.value==='reject';
    submit.textContent=reject?'반려 확정':'정정 반영';
    submit.hidden=d.querySelector('[data-request-decision]').hidden=!allowed;
    d.querySelector('[data-rejection-reason]').hidden=!reject||!allowed&&!reason.value;
    reason.required=allowed&&reject;reason.readOnly=!allowed;decision.disabled=busy||!!d.conflicted||!allowed;
    decision.querySelector('[value=approve]').disabled=!canApprove;
   };
   const fetchReview=()=>readAttendance(attendancePath(date.slice(0,7),uid)).catch(error=>{
    if([401,403].includes(Number(error.status||error.statusCode)))return null;
    throw error;
   });
   d.onConflict=()=>conflictLoad(d,fetchReview,(latest,box)=>{
    const wasOpening=opening;opening=false;
    const next=latest?.manager?latest.requests.find(x=>x.id===id&&x.user_id===uid&&x.work_date===date):null;
    current=next?latest.items.find(x=>x.user_id===uid&&x.work_date===date):null;
    allowed=next?.status==='pending'&&!latest.monthClosed;
    canApprove=allowed&&(next.recordMatches??((current?.revision||0)===next.record_revision));
    const comparisonEl=d.querySelector('[data-request-comparison]'),reasonEl=d.querySelector('[data-request-reason]');
    d.querySelector('[data-request-changed]')?.remove();
    if(next){
     r=next;comparisonEl.innerHTML=preview(!!comparisonEl.querySelector('[data-request-full-comparison]')?.open);
     reasonEl.textContent='사유: '+r.reason;reasonEl.hidden=false;
    }else{comparisonEl.replaceChildren();reasonEl.textContent='';reasonEl.hidden=true;}
    const outcome={approved:'이미 반영 완료된 요청입니다.',rejected:'이미 반려된 요청입니다.',withdrawn:'직원이 철회한 요청입니다.'};
    const message=!latest?.manager?'처리 권한을 확인해주세요.':!next?'요청을 더 이상 확인할 수 없습니다.':
     next.status!=='pending'?outcome[next.status]||'이미 처리된 요청입니다.':
     latest.monthClosed?'마감된 달입니다. 마감을 해제한 뒤 다시 확인해주세요.':
     !canApprove?'출퇴근 기록이 변경되어 이 요청을 반영할 수 없습니다. 최신 기록과 요청을 비교한 뒤 필요하면 반려하고 새 정정 요청을 받아주세요.':
     wasOpening?'':'최신 상태를 불러왔습니다. 선택한 처리와 작성한 사유는 유지했습니다.';
    box.innerHTML=(message?'<p role="status">'+esc(message)+'</p>':'')+(next?.decision?'<p>처리 안내: '+esc(next.decision)+'</p>':'')+
     (reason.value?'<small>작성한 반려 사유는 입력칸에 유지했습니다.</small>':'');
    d.querySelector('[data-error]').textContent='';d.conflicted=!allowed;d.refresh();
    if(!wasOpening||!allowed)void load();
   });
   d.conflicted=opening;d.refresh();
   if(opening)void d.onConflict();
  }
  function hoursSummary(hours){const names=['일','월','화','수','목','금','토'],describe=x=>x.kind==='unset'?'미설정':x.kind==='holiday'?'휴진':x.start+'–'+x.end+(x.overnight?' (다음 날)':'')+' · 예정 휴게 '+x.rest+'분';return [...hours.week.map((x,i)=>names[i]+'요일: '+describe(x)),...hours.exceptions.map(x=>x.date+' '+x.label+': '+describe(x))].join('\n');}
  function hoursDialog(){
   const k=epoch;let base=null,fetching=false,nextException=0,holidayYear=month.slice(0,4);const appliedHolidayPlans=new Map();
   const d=show('병원 진료시간·휴진일','<p>새 근무표는 날짜별 설정을 우선 사용합니다. 기존 근무표·출퇴근 기록은 유지됩니다.</p><div data-hours-body>불러오는 중…</div>',save);if(!d)return;d.classList.add('att-hours-dialog');d.querySelector('[data-error]').setAttribute('aria-live','polite');
   const body=d.querySelector('[data-hours-body]'),box=d.querySelector('[data-conflict]'),names=['일','월','화','수','목','금','토'];
   function row(x,i,exception=false,expanded=true){const prefix=exception?'ex'+i:'day'+i;return (exception?'<details data-exception-wrap '+(expanded?'open':'')+'><summary><span data-exception-summary>'+esc((x.date||'새 날짜')+' · '+(x.label||'날짜별 설정')+' · '+describeHours(x))+'</span></summary>':'')+'<fieldset data-hours-row '+(exception?'data-exception':'data-week="'+i+'"')+'><legend>'+(exception?'날짜별 설정':names[i]+'요일')+'</legend>'+(exception?input('날짜',prefix+'date',x.date||'','date','required')+input('이름 · 선택',prefix+'label',x.label||'','text','maxlength="80"'):'')+'<label>구분<select name="'+prefix+'kind" data-kind>'+(!exception?'<option value="unset" '+(x.kind==='unset'?'selected':'')+'>미설정</option>':'')+'<option value="work" '+(x.kind==='work'?'selected':'')+'>진료</option><option value="holiday" '+(x.kind==='holiday'?'selected':'')+'>휴진</option></select></label><div data-hours-times class="att-form-grid">'+input('진료 시작',prefix+'start',x.start||'','time','required')+input('진료 종료',prefix+'end',x.end||'','time','required')+input('예정 휴게(분)',prefix+'rest',x.rest??0,'number','required min="0" max="2160"')+'</div><label class="att-check" data-hours-night><input name="'+prefix+'overnight" type="checkbox" '+(x.overnight?'checked':'')+'>종료는 다음 날</label>'+(exception?button('이 날짜 삭제','data-remove-hours'):'')+'</fieldset>'+(exception?'</details>':'');}
   function collect(){const one=r=>{const value=suffix=>r.querySelector('[name$="'+suffix+'"]').value,kind=value('kind');return {kind,start:kind==='work'?value('start'):'',end:kind==='work'?value('end'):'',rest:kind==='work'?Number(value('rest')):0,overnight:kind==='work'&&r.querySelector('[name$=overnight]').checked,...(r.hasAttribute('data-exception')?{date:value('date'),label:value('label').trim()}: {})};};const threshold=body.querySelector('[name=weeklyAlertHours]').value;return {kind:'attendance-hours',week:[...body.querySelectorAll('[data-week]')].map(one),exceptions:[...body.querySelectorAll('[data-exception]')].map(one).sort((a,b)=>a.date.localeCompare(b.date)),...(threshold||base.hours.weeklyAlertHours!==undefined?{weeklyAlertHours:threshold?Number(threshold):null}:{})};}
   function bindRemove(){body.querySelectorAll('[data-remove-hours]').forEach(b=>b.onclick=()=>{if(busy||d.conflicted)return;const wrap=b.closest('[data-exception-wrap]');(wrap||b.closest('fieldset')).remove();d.refresh();});}

   const holidayGroups=[['general','일반 공휴일'],['seollal','설날 연휴'],['chuseok','추석 연휴'],['substitute','대체공휴일']];
   const holidayGroup=label=>label.startsWith('대체공휴일')?'substitute':label.startsWith('설날')?'seollal':label.startsWith('추석')?'chuseok':'general';
   const describeHours=x=>!x?'요일 설정 사용':x.kind==='holiday'?'휴진':x.kind==='unset'?'미설정':x.start+'–'+x.end+(x.overnight?' (다음 날)':'')+' · 휴게 '+x.rest+'분';
   function holidayEditor(){const years=[...new Set([...Object.keys(publicHolidays),month.slice(0,4)])].sort();return '<details data-holiday-hours open><summary>공휴일 선택으로 진료·휴진 등록</summary><p>날짜를 체크하고 휴진·진료시간을 정하면 아래 저장에 함께 반영됩니다. 서로 다른 시간을 설정하려면 날짜별 적용을 이용하세요.</p><label>대상 연도<select data-holiday-year>'+years.map(y=>'<option value="'+y+'" '+(y===month.slice(0,4)?'selected':'')+'>'+y+'년</option>').join('')+'</select></label><div class="att-holiday-groups"><label class="att-check"><input type="checkbox" data-holiday-group="all">전체</label>'+holidayGroups.map(([v,l])=>'<label class="att-check"><input type="checkbox" data-holiday-group="'+v+'">'+l+'</label>').join('')+'</div><div data-holiday-dates></div><div class="att-form-grid"><label>선택한 날짜의 운영<select data-holiday-kind><option value="holiday">휴진</option><option value="work">진료 · 별도 시간</option></select></label><label data-holiday-time>진료 시작<input type="time" data-holiday-start></label><label data-holiday-time>진료 종료<input type="time" data-holiday-end></label><label data-holiday-time>예정 휴게(분)<input type="text" inputmode="numeric" data-holiday-rest value="0"></label></div><label class="att-check" data-holiday-time><input type="checkbox" data-holiday-night>종료는 다음 날</label><p data-holiday-status role="status"></p>'+button('선택한 날짜에 적용','data-holiday-apply')+'<p data-holiday-result role="status"></p><small>공휴일 목록: 2026–2027년 · 이후 지정되는 임시공휴일은 예외 날짜로 추가할 수 있습니다.</small></details>';}
   function holidayDates(){const year=body.querySelector('[data-holiday-year]').value;body.querySelector('[data-holiday-dates]').innerHTML=publicHolidays[year]?Object.entries(publicHolidays[year]).map(([date,label])=>'<label class="att-holiday-date"><input type="checkbox" data-holiday-date="'+year+'-'+date+'" data-group="'+holidayGroup(label)+'"><span><b>'+date.replace('-','/')+' ('+names[new Date(year+'-'+date+'T00:00:00Z').getUTCDay()]+') · '+esc(label)+'</b><small data-holiday-current></small></span></label>').join(''):'<p>이 연도의 공휴일 자료는 아직 제공되지 않습니다. 아래에서 예외 날짜를 직접 추가해주세요.</p>';body.querySelector('[data-holiday-result]').textContent='';}
   function holidayState(){const value=key=>body.querySelector('[data-holiday-'+key+']').value,kind=value('kind'),start=value('start'),end=value('end'),rest=value('rest'),overnight=body.querySelector('[data-holiday-night]').checked,minute=v=>Number(v.slice(0,2))*60+Number(v.slice(3)),duration=minute(end)+(overnight?1440:0)-minute(start),valid=kind==='holiday'||(/^([01]\d|2[0-3]):[0-5]\d$/.test(start)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(end)&&/^\d+$/.test(rest)&&Number(rest)<duration&&duration>0&&duration<=2160),plan=kind==='holiday'?{kind,start:'',end:'',rest:0,overnight:false}:{kind,start,end,rest:Number(rest),overnight},dates=[...body.querySelectorAll('[data-holiday-date]:checked')].map(x=>x.dataset.holidayDate),current=collect().exceptions,changed=dates.filter(date=>{const old=current.find(x=>x.date===date);return !old||['kind','start','end','rest','overnight'].some(key=>old[key]!==plan[key]);}),duplicate=dates.some(date=>current.filter(x=>x.date===date).length>1),total=current.length+dates.filter(date=>!current.some(x=>x.date===date)).length;const signature=JSON.stringify(plan),pending=dates.filter(date=>appliedHolidayPlans.get(date)!==signature),pendingChanged=changed.filter(date=>pending.includes(date));return {plan,valid,dates,current,changed,duplicate,total,pending,pendingChanged,signature};}
   function refreshHolidays(){if(!body.querySelector('[data-holiday-hours]'))return;const h=holidayState(),locked=busy||!!d.conflicted,week=collect().week;body.querySelectorAll('[data-holiday-time]').forEach(x=>{x.hidden=h.plan.kind!=='work';x.querySelector('input').disabled=locked||h.plan.kind!=='work';});body.querySelector('[data-holiday-year]').disabled=locked;body.querySelector('[data-holiday-kind]').disabled=locked;body.querySelectorAll('[data-holiday-date]').forEach(x=>{x.disabled=locked;const old=h.current.find(r=>r.date===x.dataset.holidayDate),fallback=week[new Date(x.dataset.holidayDate+'T00:00:00Z').getUTCDay()];x.parentElement.querySelector('[data-holiday-current]').textContent=(old?'현재 날짜별 설정: ':'요일 기본값: ')+describeHours(old||fallback)+(x.checked&&h.valid&&h.pendingChanged.includes(x.dataset.holidayDate)?' → '+describeHours(h.plan):'');});body.querySelectorAll('[data-holiday-group]').forEach(x=>{const rows=[...body.querySelectorAll('[data-holiday-date]')].filter(r=>x.dataset.holidayGroup==='all'||r.dataset.group===x.dataset.holidayGroup),checked=rows.filter(r=>r.checked).length;x.checked=rows.length>0&&checked===rows.length;x.indeterminate=checked>0&&checked<rows.length;x.disabled=locked||!rows.length;});body.querySelector('[data-holiday-status]').textContent=h.duplicate?'선택한 날짜가 날짜별 설정에 중복되어 있습니다. 중복 날짜를 정리해주세요.':h.total>120?'날짜별 설정은 최대 120개입니다. 선택 날짜를 줄이거나 이전 설정을 정리해주세요.':!h.dates.length?'적용할 공휴일을 선택해주세요.':!h.valid?'진료 시작·종료 시간과 예정 휴게시간을 확인해주세요.':h.dates.length+'일 선택 · '+h.pendingChanged.length+'일 저장에 포함'+(!h.pendingChanged.length?' · 현재 설정 유지':'');body.querySelector('[data-holiday-apply]').disabled=locked||!h.valid||!h.changed.length||h.duplicate||h.total>120;}

   function holidayIssue(h){return h.pending.length&&(!h.valid||h.duplicate||h.total>120);}
   function saveHours(){const value=collect(),h=holidayState();if(holidayIssue(h))return value;for(const date of h.pendingChanged){const old=value.exceptions.find(x=>x.date===date),next={...h.plan,date,label:old?.label??holidayName(date)};if(old)Object.assign(old,next);else value.exceptions.push(next);}value.exceptions.sort((a,b)=>a.date.localeCompare(b.date));return value;}
   function validateHoliday(){const h=holidayState();if(!holidayIssue(h))return true;body.querySelector('[data-holiday-hours]').open=true;d.querySelector('[data-error]').textContent=body.querySelector('[data-holiday-status]').textContent;const field=!h.valid?body.querySelector(!body.querySelector('[data-holiday-start]').value?'[data-holiday-start]':!body.querySelector('[data-holiday-end]').value?'[data-holiday-end]':'[data-holiday-rest]'):body.querySelector('[data-holiday-status]');field.setAttribute('tabindex','-1');field.focus();field.scrollIntoView({block:'center'});return false;}
   function applyHolidays(pendingOnly=false){const h=holidayState(),dates=pendingOnly?h.pendingChanged:h.changed;if(busy||d.conflicted||!h.valid||h.duplicate||h.total>120)return false;for(const date of dates){const existing=[...body.querySelectorAll('[data-exception]')].find(r=>r.querySelector('[name$=date]').value===date);if(existing){for(const key of ['kind','start','end','rest'])existing.querySelector('[name$='+key+']').value=h.plan[key];existing.querySelector('[name$=overnight]').checked=h.plan.overnight;existing.closest('details').open=true;}else body.querySelector('[data-exceptions]').insertAdjacentHTML('beforeend',row({...h.plan,date,label:holidayName(date)},nextException++,true));}h.dates.forEach(date=>appliedHolidayPlans.set(date,h.signature));bindRemove();if(dates.length)body.querySelector('[data-holiday-result]').textContent=dates.length+'일을 날짜별 설정에 반영했습니다. 아래 저장을 누르면 완료됩니다.';d.refresh();return true;}
   function bindHolidays(){holidayDates();body.querySelector('[data-holiday-year]').onchange=()=>{if(!validateHoliday()){body.querySelector('[data-holiday-year]').value=holidayYear;return;}applyHolidays(true);holidayYear=body.querySelector('[data-holiday-year]').value;holidayDates();d.refresh();};body.querySelectorAll('[data-holiday-group]').forEach(x=>x.oninput=()=>{body.querySelectorAll('[data-holiday-date]').forEach(r=>{if(x.dataset.holidayGroup==='all'||r.dataset.group===x.dataset.holidayGroup){if(r.checked!==x.checked)appliedHolidayPlans.delete(r.dataset.holidayDate);r.checked=x.checked;}});d.refresh();});body.querySelector('[data-holiday-dates]').oninput=e=>{if(e.target.matches('[data-holiday-date]'))appliedHolidayPlans.delete(e.target.dataset.holidayDate);};body.querySelector('[data-holiday-apply]').onclick=()=>applyHolidays();}
   function bindNavigation(){body.querySelectorAll('[data-hours-jump]').forEach(b=>b.onclick=()=>{const target=body.querySelector('[data-hours-section="'+b.dataset.hoursJump+'"]');if(!target)return;const nav=body.querySelector('.att-hours-nav');body.scrollTop+=target.getBoundingClientRect().top-body.getBoundingClientRect().top-nav.getBoundingClientRect().height-8;target.focus({preventScroll:true});});}
   body.addEventListener('invalid',e=>{const wrap=e.target.closest('[data-exception-wrap]');if(wrap)wrap.open=true;},true);


   function paint(r,draft=r.hours){
    const scrollTop=body.scrollTop,expanded=new Set([...body.querySelectorAll('[data-exception-wrap][open] [name$=date]')].map(input=>input.value));
    box.replaceChildren();
    d.querySelector('form').insertBefore(box,d.querySelector('[data-error]'));
    base=r;appliedHolidayPlans.clear();holidayYear=month.slice(0,4);body.innerHTML='<nav class="att-hours-nav" aria-label="진료시간 설정 구역">'+[['week','요일별 시간'],['holiday','공휴일'],['exceptions','등록된 예외 날짜']].map(([key,label])=>button(label,'data-hours-jump="'+key+'"')).join('')+'</nav>'+input('주간 근무 확인 기준(시간) · 선택','weeklyAlertHours',draft.weeklyAlertHours??'','number','min="1" max="168" step="0.5"')+'<h4 data-hours-section="week" tabindex="-1">요일별 시간</h4><details data-hours-copy><summary>같은 진료시간을 다른 요일에 복사</summary><label>불러올 요일<select data-copy-source>'+names.map((n,i)=>'<option value="'+i+'" '+(i===1?'selected':'')+'>'+n+'요일</option>').join('')+'</select></label><fieldset><legend>적용할 요일</legend>'+names.map((n,i)=>'<label class="att-check"><input type="checkbox" data-copy-target="'+i+'">'+n+'</label>').join('')+'</fieldset><div data-copy-preview></div>'+button('선택한 요일에 복사','data-copy-hours')+'<p data-copy-result role="status"></p></details><div class="att-hours-week">'+draft.week.map((x,i)=>row(x,i)).join('')+'</div><h4 data-hours-section="holiday" tabindex="-1">공휴일</h4>'+holidayEditor()+'<h4 data-hours-section="exceptions" tabindex="-1">등록된 예외 날짜</h4><div data-exceptions>'+draft.exceptions.map((x,i)=>row(x,i,true,expanded.has(x.date))).join('')+'</div>'+button('공휴일·휴진일 또는 예외 날짜 추가','data-add-hours')+'<small>등록하지 않은 날짜는 해당 요일 설정을 사용합니다. 추가 휴진·단축 진료일은 직접 등록할 수 있습니다.</small>';nextException=draft.exceptions.length;bindHolidays();bindNavigation();body.querySelector('[data-add-hours]').onclick=()=>{if(busy||d.conflicted||body.querySelectorAll('[data-exception]').length>=120)return;body.querySelector('[data-exceptions]').insertAdjacentHTML('beforeend',row({kind:'holiday'},nextException++,true));bindRemove();d.refresh();body.querySelector('[data-exception-wrap]:last-child input').focus();};bindRemove();body.querySelector('[data-copy-source]').onchange=()=>d.refresh();body.querySelectorAll('[data-copy-target]').forEach(x=>x.onchange=()=>d.refresh());body.querySelector('[data-copy-hours]').onclick=()=>{if(busy||d.conflicted)return;const {source,targets}=copyState();if(!source)return;for(const i of targets){const r=body.querySelector('[data-week="'+i+'"]');for(const key of ['kind','start','end','rest'])r.querySelector('[name="day'+i+key+'"]').value=source[key];r.querySelector('[name="day'+i+'overnight"]').checked=source.overnight;}body.querySelector('[data-copy-result]').textContent=targets.map(i=>names[i]+'요일').join(', ')+'에 복사했습니다. 저장하면 병원 설정에 반영됩니다.';d.refresh();};d.conflicted=false;d.querySelector('[data-error]').textContent='';d.resetDirty();body.scrollTop=scrollTop;}
   function copyState(){if(!base)return {source:null,targets:[]};const index=Number(body.querySelector('[data-copy-source]').value),week=collect().week,source=week[index],r=body.querySelector('[data-week="'+index+'"]'),targets=[...body.querySelectorAll('[data-copy-target]:checked')].map(x=>Number(x.dataset.copyTarget)).filter(i=>i!==index&&JSON.stringify(week[i])!==JSON.stringify(source));const minute=x=>Number(x.slice(0,2))*60+Number(x.slice(3)),duration=minute(source.end)+(source.overnight?1440:0)-minute(source.start);return {source:source.kind==='work'&&[...r.querySelectorAll('input')].every(x=>x.checkValidity())&&duration>0&&duration<=2160&&source.rest<duration?source:null,targets};}
   d.beforeSubmit=validateHoliday;
   d.canSave=()=>!!base&&(holidayIssue(holidayState())||JSON.stringify(saveHours())!==JSON.stringify(base.hours));
   d.updateFields=()=>{d.dataset.dirty=String(d.canSave());const apply=box.querySelector('[data-retry-hours-save]');if(apply)apply.disabled=busy||[...box.querySelectorAll('[data-hours-choice]')].some(choice=>!choice.value);body.querySelectorAll('[data-hours-row]').forEach(r=>{const work=r.querySelector('[data-kind]').value==='work';r.querySelector('[data-hours-times]').hidden=!work;r.querySelector('[data-hours-night]').hidden=!work;r.querySelectorAll('input,select,button').forEach(x=>x.disabled=busy||!!d.conflicted||(!work&&(x.closest('[data-hours-times]')||x.closest('[data-hours-night]'))));});if(base){const index=Number(body.querySelector('[data-copy-source]').value),{source,targets}=copyState();body.querySelector('[data-copy-source]').disabled=busy||!!d.conflicted;body.querySelectorAll('[data-copy-target]').forEach(x=>x.disabled=busy||!!d.conflicted||Number(x.dataset.copyTarget)===index);body.querySelector('[data-copy-hours]').disabled=busy||!!d.conflicted||!source||!targets.length;const label=x=>x.kind==='holiday'?'휴진':x.kind==='unset'?'미설정':x.start+'–'+x.end+(x.overnight?' (다음 날)':'')+' · 휴게 '+x.rest+'분',week=collect().week;body.querySelector('[data-copy-preview]').innerHTML=!source?'<small>시간이 입력된 진료 요일을 선택해주세요.</small>':targets.length?targets.map(i=>'<p>'+names[i]+'요일: '+esc(label(week[i]))+' → '+esc(label(source))+'</p>').join(''):'<small>다른 시간을 적용할 요일을 선택해주세요.</small>';refreshHolidays();body.querySelectorAll('[data-exception]').forEach(r=>{const value=suffix=>r.querySelector('[name$='+suffix+']'),x={kind:value('kind').value,start:value('start').value,end:value('end').value,rest:value('rest').value,overnight:value('overnight').checked};r.closest('details').querySelector('[data-exception-summary]').textContent=(value('date').value||'새 날짜')+' · '+(value('label').value||'날짜별 설정')+' · '+describeHours(x);});}};
   async function read(){
    if(fetching||base||!valid(k)||dialog!==d)return;fetching=true;body.setAttribute('aria-busy','true');body.innerHTML='<p role="status">병원 진료시간을 불러오는 중입니다.</p>';
    try{const r=await a.request('/attendance?settings=hours');if(valid(k)&&dialog===d&&!base)paint(r);}
    catch(e){if(valid(k)&&dialog===d&&!base){body.innerHTML='<p role="status">'+esc(e.message||'병원 진료시간을 불러오지 못했습니다.')+'</p>'+button('다시 불러오기','data-retry-hours');body.querySelector('[data-retry-hours]').onclick=()=>void read();}}
    finally{fetching=false;if(valid(k)&&dialog===d)body.setAttribute('aria-busy','false');}
   }
   function items(hours){
    return new Map([
     ...hours.week.map((value,index)=>['day'+index,value]),
     ...hours.exceptions.map(value=>[value.date,value]),
     ['weeklyAlertHours',hours.weeklyAlertHours??null]
    ]);
   }
   function mergedHours(values,latest){
    const week=names.map((_,index)=>values.get('day'+index));
    const exceptions=[...values.values()].filter(value=>value?.date).sort((a,b)=>a.date.localeCompare(b.date));
    const limit=values.get('weeklyAlertHours');
    return {kind:'attendance-hours',week,exceptions,...(limit!==null||latest.weeklyAlertHours!==undefined?{weeklyAlertHours:limit}:{})};
   }
   const itemKey=value=>value&&typeof value==='object'?JSON.stringify([value.kind,value.start,value.end,value.rest,value.overnight,value.label]):value;
   function mergeHours(previous,local,latest){
    const before=items(previous),mine=items(local),current=items(latest),merged=new Map(),conflicts=[];
    for(const key of new Set([...before.keys(),...mine.keys(),...current.keys()])){
     const draft=mine.get(key),saved=current.get(key),original=itemKey(before.get(key));
     const changed=itemKey(draft)!==original;
     if(changed&&itemKey(saved)!==original&&itemKey(saved)!==itemKey(draft))conflicts.push({key,saved,draft});
     merged.set(key,changed?draft:saved);
    }
    return {merged,conflicts};
   }
   function compareHours(latest,merged,conflicts){
    const label=key=>key==='weeklyAlertHours'?'주간 근무 확인 기준':key.startsWith('day')?names[Number(key.slice(3))]+'요일':key;
    const text=(key,value)=>key==='weeklyAlertHours'?(value===null?'미설정':value+'시간'):value?[value.label,describeHours(value)].filter(Boolean).join(' · '):'요일 설정 사용';
    d.conflicted=true;
    box.innerHTML='<h4>같은 항목의 변경 사항 비교</h4><p>다른 항목의 변경은 함께 반영됩니다.</p>'+
     comparison(conflicts.map(({key,saved,draft})=>[label(key),text(key,saved),text(key,draft)]),'최신 설정','작성한 설정')+
     conflicts.map(({key})=>'<label>'+esc(label(key))+'<select data-hours-choice="'+esc(key)+'"><option value="">반영할 설정 선택</option><option value="saved">최신 설정</option><option value="draft">작성한 설정</option></select></label>').join('')+
     button('선택한 내용 저장','data-retry-hours-save disabled');
    body.prepend(box);body.scrollTop=0;
    const choices=[...box.querySelectorAll('[data-hours-choice]')],apply=box.querySelector('[data-retry-hours-save]');
    apply.onclick=()=>{
     if(busy||choices.some(choice=>!choice.value))return;
     for(const [index,choice] of choices.entries()){
      const {key,saved,draft}=conflicts[index];
      merged.set(key,choice.value==='saved'?saved:draft);
     }
     paint(latest,mergedHours(merged,latest.hours));
     if(d.canSave())d.querySelector('form').requestSubmit();
     else d.querySelector('[data-error]').textContent='최신 설정을 유지했습니다.';
    };
   }
   async function save(){
    for(let attempt=0;attempt<3;attempt++){
     const hours=saveHours();
     if(hours.exceptions.length>120)throw Error('날짜별 설정은 최대 120개입니다. 저장할 날짜를 정리해주세요.');
     if(new Set(hours.exceptions.map(row=>row.date)).size!==hours.exceptions.length)throw Error('날짜별 설정에 같은 날짜가 있습니다. 중복 날짜를 정리해주세요.');
     if(JSON.stringify(hours)===JSON.stringify(base.hours))return;
     try{await send({action:'hours.save',revision:base.revision,hours});return;}
     catch(error){
      if((error.status||error.statusCode)!==409)throw error;
      const latest=await a.request('/attendance?settings=hours');
      if(!valid(k)||dialog!==d)return;
      if(latest.revision===base.revision)throw error;
      const {merged,conflicts}=mergeHours(base.hours,hours,latest.hours);
      if(conflicts.length){
       compareHours(latest,merged,conflicts);
       throw Error('충돌한 항목의 설정을 선택해주세요.');
      }
      paint(latest,mergedHours(merged,latest.hours));
     }
    }
    throw Error('다른 변경이 이어지고 있습니다. 현재 입력을 유지했습니다. 다시 저장해주세요.');
   }
   d.refresh();void read();
  }

  function hoursForDate(hours,date){
   const weekday=new Date(date+'T00:00:00Z').getUTCDay();
   return hours?.exceptions?.find(entry=>entry.date===date)||hours?.week?.[weekday];
  }
  function bulkScheduleDialog(fillOnly=false){
   const k=epoch,initial=fillOnly?month+'-01':selected,basePlans=new Map(data.plans.map(p=>[p.user_id+'|'+p.work_date,p])),loaded=new Set(fillOnly||user?[]:[month]),records=new Map(data.items.map(r=>[r.user_id+'|'+r.work_date,r])),choices=new Map(),selectionBase=new Map(),finished=new Set(),picked=new Set([initial]);
   let ready=false,reading=false,ticket=0,timer=null,prepared='',rows=[],skippedRows=[],excludedOpen=false,conflict=null,shiftOptions=[],preset='',previousFrom=initial,previousWeeks=1,hours=null,hoursReading=false,registeredMonths=null,targetMonths=[],hoursInitialized=false,hoursEdited=false,reusedPattern='',reusedKey='';
   const add=(date,n)=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);},num=date=>Date.parse(date+'T00:00:00Z')/86400000;
   const dateOK=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(num(x))&&add(x,0)===x;
   const members=data.members.filter(m=>m.status==='active'),initialUser=user||data.userId;
   const d=show(fillOnly?'빈 날짜 휴무로 채우기':'직원 근무표 등록','<label>직원<select name="employee">'+members.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===initialUser?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label><details data-more-staff><summary>다른 직원도 함께 선택</summary><div class="att-staff-choices">'+members.map(m=>'<label class="att-check"><input type="checkbox" name="extraEmployee" value="'+esc(m.id)+'">'+esc(m.name)+'</label>').join('')+'</div></details><label>등록 방법<select name="method"><option value="repeat">요일 반복 · 매주/격주</option><option value="dates">달력에서 날짜 직접 선택</option><option value="copy">기존 1주·2주 근무표 복사</option><option value="fill">기존 근무표의 빈 날짜를 휴무로 채우기</option></select></label><label data-fill-scope hidden>채울 기간<select name="fillScope"><option value="range">기간 직접 선택</option><option value="registered">기존 근무표가 있는 모든 달</option></select></label><p data-fill-only-help hidden>선택한 직원의 빈 날짜만 휴무로 채웁니다. 기존 근무표·출퇴근 기록은 유지하며, 아래에서 채울 날짜를 제외할 수 있습니다.</p><div data-range class="att-form-grid">'+input('시작 날짜','from',initial,'date','required')+input('종료 날짜','to',initial,'date','required')+'</div><div data-repeat><fieldset><legend>적용 요일</legend>'+['일','월','화','수','목','금','토'].map((l,i)=>'<label class="att-check"><input type="checkbox" name="weekday" value="'+i+'" checked>'+l+'</label>').join('')+'</fieldset><div class="att-form-grid"><label>반복 간격<select name="interval"><option value="1">매주</option><option value="2">격주 · 2주마다</option></select></label>'+input('격주 기준 날짜 · 해당 주','anchor',initial,'date')+'</div><small data-fortnight-help>격주는 기준 날짜가 속한 주(월–일)부터 계산하며, 월이 바뀌어도 이어집니다.</small></div><div data-pick-panel hidden><div class="att-actions">'+button('범위 전체 선택','data-pick-all')+button('전체 해제','data-pick-none')+'</div><div data-pick-calendar></div></div><div data-copy hidden><div class="att-form-grid">'+input('복사할 원본 시작 날짜','sourceFrom',add(initial,-7),'date')+'<label>원본 기간<select name="sourceWeeks"><option value="1">1주</option><option value="2">2주</option></select></label></div><label>복사할 직원<select name="sourceEmployee"><option value="each">각 직원의 기존 근무표</option>'+members.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+'</option>').join('')+'</select></label><small>원본의 1주·2주 패턴을 시작 날짜부터 반복합니다. 원본의 휴가 날짜는 복사하지 않습니다. 원본에 없는 날짜는 제외합니다. 나머지 날짜 휴무 채우기를 선택하면 휴무로 추가합니다.</small></div><label class="att-check"><input type="checkbox" name="fillRest" checked>기간 안의 나머지 날짜는 휴무로 채우기</label><small data-fill-help>기존 근무표와 출퇴근 기록이 있는 날짜는 유지합니다. 변경할 날짜만 아래에서 선택하세요.</small><div data-hours-source><label>근무시간 기준<select name="timeSource"><option value="manual">직접 입력·저장된 근무시간</option><option value="hospital" disabled>병원 요일별 진료시간</option></select></label><p data-hours-state></p></div><div data-hours><label>저장된 근무시간 불러오기<select name="savedShift"><option value="">직접 입력</option></select></label><label>구분<select name="kind"><option value="work">근무일</option><option value="holiday">휴무</option></select></label><div class="att-form-grid">'+input('예정 출근','start','09:00','time','required')+input('예정 퇴근','end','18:00','time','required')+input('예정 휴게(분)','rest',60,'number','min="0" max="2160" required')+'</div><label class="att-check"><input type="checkbox" name="overnight">퇴근은 다음 날</label></div><p data-prefill></p><label class="att-check"><input type="checkbox" name="replace">겹치는 기존 근무표도 변경</label><p data-fill-summary hidden></p><p data-targets role="status"></p><div data-fill-selection hidden></div><div data-plan-preview></div><small>기간 직접 선택은 최대 93일, 저장은 한 번에 500건까지 가능합니다. 기존 출퇴근 기록은 그대로 유지합니다.</small>',async()=>{
    if(!ready||prepared!==signature())return;const targets=updateWeekly.order(selectedRows());let done=0;
    for(const row of targets){const b=body(row);try{await send(b);basePlans.set(row.key,{user_id:b.userId,work_date:b.date,kind:b.kind,start_at:b.startAt,end_at:b.endAt,break_minutes:b.breakMinutes,revision:b.revision+1});finished.add(row.fingerprint);done++;d.querySelector('[data-error]').textContent=done+' / '+targets.length+'건 저장 중…';}
     catch(e){conflict=row;paintPreview();const err=Error(done+'건 저장 완료. '+name(row.uid)+' · '+row.date+': '+e.message+' 작성 내용은 유지했습니다. 남은 항목만 다시 시도할 수 있습니다.');err.status=e.status||e.statusCode;throw err;}}
   });if(!d)return;d.classList.add('att-schedule-dialog');
   const el=n=>d.querySelector('[name="'+n+'"]'),v=n=>el(n).value;
   const awaitingHours=()=>hoursReading&&!['copy','fill'].includes(v('method'))&&(v('timeSource')==='hospital'||!hoursInitialized&&!hoursEdited);
   const ids=()=>[...new Set([v('employee'),...[...d.querySelectorAll('[name=extraEmployee]:checked')].map(x=>x.value)])].filter(id=>members.some(m=>m.id===id));
   const pattern=()=>JSON.stringify(['kind','start','end','rest'].map(v).concat(el('overnight').checked));
   function configuration(){return {users:ids(),method:v('method'),fillScope:v('fillScope'),from:v('from'),to:v('to'),week:[...d.querySelectorAll('[name=weekday]:checked')].map(x=>Number(x.value)),interval:v('interval'),anchor:v('anchor'),picked:[...picked].sort(),kind:v('kind'),start:v('start'),end:v('end'),rest:v('rest'),overnight:el('overnight').checked,fillRest:el('fillRest').checked&&(v('method')==='copy'||v('timeSource')==='hospital'||v('kind')==='work'),timeSource:v('timeSource'),sourceFrom:v('sourceFrom'),sourceWeeks:v('sourceWeeks'),sourceEmployee:v('sourceEmployee')};}
   const signature=()=>JSON.stringify(configuration());
   function dates(c){if(c.method==='fill'&&c.fillScope==='registered'){if(!registeredMonths)throw Error('등록된 근무표의 월을 확인해주세요.');return registeredMonths.flatMap(m=>Array.from({length:new Date(Number(m.slice(0,4)),Number(m.slice(5)),0).getDate()},(_,i)=>m+'-'+String(i+1).padStart(2,'0')));}if(!dateOK(c.from)||!dateOK(c.to)||c.to<c.from)throw Error('시작·종료 날짜를 확인해주세요.');const count=num(c.to)-num(c.from)+1;if(count>93)throw Error('한 번에 최대 93일까지 선택해주세요.');return Array.from({length:count},(_,i)=>add(c.from,i));}
   function shift(date,p){if(p.kind==='holiday')return {kind:'holiday',startAt:'',endAt:'',breakMinutes:0};const start=p.start??time(p.start_at),end=p.end??time(p.end_at),overnight=p.overnight??(local(p.end_at).slice(0,10)!==p.work_date);return {kind:'work',startAt:utc(date+'T'+start),endAt:utc(add(date,overnight?1:0)+'T'+end),breakMinutes:Number(p.rest??p.break_minutes)};}
   function same(p,b){return p&&p.kind===b.kind&&(p.start_at||'')===b.startAt&&(p.end_at||'')===b.endAt&&Number(p.break_minutes)===b.breakMinutes;}
   const periodByMonth=new Map([[month,data.staffLeaveCheckPeriods||data.staffLeavePeriods||[]]]);
   const closedMonths=new Set(data.monthClosed?[month]:[]);
   const isClosedDate=date=>closedMonths.has(date.slice(0,7));
   const protectedByPeriod=r=>(periodByMonth.get(r.date.slice(0,7))||[]).some(p=>r.next.kind==='work'?periodIntersects(p,r.uid,r.next.startAt,r.next.endAt):v('method')==='fill'&&p.userId===r.uid&&p.from<=r.date&&r.date<=p.to);
   const outsideEmployment=(uid,date)=>!employmentAt(data.employmentProfiles?.find(x=>x.userId===uid),date);
   const fillProtected=r=>protectedByPeriod(r)||(r.next.kind==='work'&&r.old?.outsideEmployment||!r.old&&outsideEmployment(r.uid,r.date))||!!r.old?.leave||v('method')==='fill'&&(basePlans.has(r.key)||records.has(r.key));
   function excludedReason(r){
    if(r.excluded)return r.excluded;
    if(isClosedDate(r.date))return '마감 · 변경 불가';
    if(r.same)return '변경 없음';
    if(finished.has(r.fingerprint))return '저장됨';
    if(!fillProtected(r))return '';
    if(protectedByPeriod(r))return '장기 휴직 기간';
    return r.old?.outsideEmployment||!r.old&&outsideEmployment(r.uid,r.date)?'재직 기간 제외':'기존 유지';
   }
   const selectableRows=()=>rows.filter(r=>!excludedReason(r));
   function selectedRows(){return selectableRows().filter(r=>choices.get(r.fingerprint)===true);}
   function selectRow(r,checked){if(!selectionBase.has(r.fingerprint))selectionBase.set(r.fingerprint,choices.get(r.fingerprint));choices.set(r.fingerprint,checked);}
   const monthLabel=m=>m.slice(0,4)+'년 '+Number(m.slice(5))+'월';
   function paintSelection(){
    const box=d.querySelector('[data-fill-selection]');box.replaceChildren();if(v('method')!=='fill')return;
    const available=selectableRows();if(!available.length)return;
    box.innerHTML=['',...[...new Set(available.map(r=>r.date.slice(0,7)))]].map(m=>'<div class="att-fill-selection-row"><span><b>'+esc(m?monthLabel(m):'전체')+'</b> <small data-fill-count="'+m+'"></small></span><span>'+button(m?'선택':'전체 선택','data-fill-select="'+m+'" aria-label="'+(m?monthLabel(m)+' 선택':'전체 선택')+'"')+button(m?'해제':'전체 해제','data-fill-clear="'+m+'" aria-label="'+(m?monthLabel(m)+' 해제':'전체 해제')+'"')+'</span></div>').join('');
    for(const attr of ['select','clear'])box.querySelectorAll('[data-fill-'+attr+']').forEach(b=>b.onclick=()=>{
     if(busy||reading||awaitingHours()||d.conflicted||!ready||prepared!==signature())return;
     const m=b.getAttribute('data-fill-'+attr);for(const r of selectableRows())if(!m||r.date.startsWith(m))selectRow(r,attr==='select');
     d.querySelectorAll('[data-row]').forEach(x=>x.checked=!!choices.get(rows[Number(x.dataset.row)].fingerprint));d.refresh();
    });
   }
   function body(row){return {action:'schedule.save',userId:row.uid,date:row.date,revision:basePlans.get(row.key)?.revision||0,...(data.recordGuardEnabled?{recordRevision:records.get(row.key)?.revision||0}:{}),...row.next};}
   function label(p){return p?(p.kind==='leave'?'휴가':p.kind==='holiday'?'휴무':time(p.start_at||p.startAt)+'–'+time(p.end_at||p.endAt)+(local(p.end_at||p.endAt).slice(0,10)!==local(p.start_at||p.startAt).slice(0,10)?' (다음 날)':'')+' · 휴게 '+(p.break_minutes??p.breakMinutes)+'분'):'미등록';}
   function paintPreview(){
    const preview=d.querySelector('[data-plan-preview]'),previous=preview.querySelector('[data-plan-excluded]');
    if(previous)excludedOpen=previous.open;
    const available=[],excluded=[],counts=new Map();
    function rowHTML(r,control){
     return '<tr><td>'+control+'</td><th>'+esc(r.date)+holidayBadge(r.date)+'<br>'+esc(name(r.uid))+'</th>'+
      '<td>'+esc(label(r.old))+'</td><td>'+(r.next&&!isClosedDate(r.date)?esc(label(r.next))+
       (r.reason?'<small>'+esc(r.reason)+'</small>':''):'—')+'</td></tr>';
    }
    [...rows,...skippedRows].forEach((r,i)=>{
     const reason=excludedReason(r);
     if(reason){
      counts.set(reason,(counts.get(reason)||0)+1);
      excluded.push([r,reason]);
     }else{
      available.push(rowHTML(r,'<input type="checkbox" data-row="'+i+'" aria-label="'+esc(r.date+' '+name(r.uid)+' 적용')+'" '+
       (choices.get(r.fingerprint)?'checked':'')+'>'));
     }
    });
    const table=(entries,first)=>'<div class="att-compare"><table><thead><tr><th>'+first+'</th><th>날짜·직원</th>'+
     '<th>현재 근무표</th><th>적용할 근무표</th></tr></thead><tbody>'+entries.join('')+'</tbody></table></div>';
    preview.innerHTML=(available.length?table(available,'적용'):excluded.length?'<p>적용할 수 있는 항목이 없습니다.</p>':'')+
     (excluded.length?'<details data-plan-excluded '+(excludedOpen?'open':'')+'><summary>적용 제외 '+excluded.length+'건 · '+
      esc([...counts].map(([reason,count])=>reason+' '+count+'건').join(' · '))+'</summary><div data-plan-excluded-list></div></details>':'');
    preview.querySelectorAll('[data-row]').forEach(x=>x.onchange=()=>{selectRow(rows[Number(x.dataset.row)],x.checked);d.refresh();});
    const details=preview.querySelector('[data-plan-excluded]');
    if(details){
     const list=details.querySelector('[data-plan-excluded-list]');
     const renderExcluded=()=>{
      if(!details.isConnected)return;
      excludedOpen=details.open;
      if(excludedOpen&&!list.firstElementChild)list.innerHTML=table(excluded.map(([r,reason])=>rowHTML(r,esc(reason))),'제외 사유');
     };
     details.ontoggle=renderExcluded;
     renderExcluded();
    }
    paintSelection();
   }
   function paintCalendar(c,all){let html='';for(const m of [...new Set(all.map(x=>x.slice(0,7)))]){const ds=all.filter(x=>x.startsWith(m));html+='<section><b>'+m+'</b><div class="att-pick-grid">'+['일','월','화','수','목','금','토'].map(x=>'<small>'+x+'</small>').join('')+'<span></span>'.repeat(new Date(ds[0]+'T00:00:00Z').getUTCDay())+ds.map(date=>button(date.slice(-2)+holidayBadge(date),'data-pick="'+date+'" aria-label="'+date+(holidayName(date)?' '+holidayName(date):'')+' 선택" aria-pressed="'+picked.has(date)+'"')).join('')+'</div></section>';}d.querySelector('[data-pick-calendar]').innerHTML=html;d.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{if(picked.has(b.dataset.pick))picked.delete(b.dataset.pick);else picked.add(b.dataset.pick);d.dataset.selectionDirty='true';queue();});}
   function fill(p){if(p?.leave)p=null;el('kind').value=p?.kind||'work';el('start').value=p?.start_at?time(p.start_at):'09:00';el('end').value=p?.end_at?time(p.end_at):'18:00';el('rest').value=p?.break_minutes??60;el('overnight').checked=!!p?.end_at&&local(p.end_at).slice(0,10)!==p.work_date;preset=pattern();}
   function shiftKey(p){return JSON.stringify([p.kind,time(p.start_at),time(p.end_at),p.break_minutes,p.end_at?local(p.end_at).slice(0,10)!==p.work_date:false]);}
   function presets(){const map=new Map();for(const p of basePlans.values()){if(p.leave||p.kind==='leave')continue;const key=shiftKey(p);if(!map.has(key))map.set(key,p);}shiftOptions=[...map.values()];el('savedShift').innerHTML='<option value="">직접 입력</option>'+shiftOptions.map((p,i)=>'<option value="'+i+'">'+esc(label(p))+'</option>').join('');const index=shiftOptions.findIndex(p=>shiftKey(p)===reusedKey);if(reusedPattern&&pattern()===reusedPattern&&index>=0)el('savedShift').value=String(index);else if(reusedPattern){el('savedShift').options[0].textContent='직접 수정';el('savedShift').value='';}}
   function prefill(){const p=basePlans.get(v('employee')+'|'+v('from'));if(ids().length===1&&v('from')===v('to')&&v('method')==='repeat'){if(pattern()===preset){fill(p);d.querySelector('[data-prefill]').textContent=p?'선택일의 기존 근무표를 불러왔습니다.':'';}else d.querySelector('[data-prefill]').textContent='직접 입력한 근무시간을 유지했습니다.';el('replace').checked=!!p;}}
   async function prepare(){
    if(awaitingHours()){d.refresh();return;}
    timer=null;
    const n=++ticket,sig=signature(),c=configuration();ready=false;reading=true;d.refresh();
    try{
     if(c.method==='fill'&&c.fillScope==='registered'&&!registeredMonths){const r=await a.request('/attendance?settings=schedule-months');if(!valid(k)||dialog!==d||n!==ticket)return;if(!Array.isArray(r.months))throw Error('등록된 근무표의 월을 불러오지 못했습니다. 다시 확인해주세요.');registeredMonths=r.months.filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m));}
     const all=dates(c);if(!c.users.length)throw Error('직원을 선택해주세요.');if(c.method==='repeat'&&c.interval==='2'&&!dateOK(c.anchor))throw Error('격주 기준 날짜를 선택해주세요.');
     if(c.method==='copy'&&!dateOK(c.sourceFrom))throw Error('원본 시작 날짜를 선택해주세요.');
     if(!['copy','fill'].includes(c.method)&&c.timeSource==='manual'&&c.kind==='work'){if(!c.start||!c.end||!Number.isInteger(Number(c.rest))||Number(c.rest)<0)throw Error('근무시간과 휴게시간을 확인해주세요.');const b=shift(c.from,c);if(b.endAt<=b.startAt||Number(c.rest)>=(Date.parse(b.endAt)-Date.parse(b.startAt))/60000)throw Error('예정 퇴근과 휴게시간을 확인해주세요. 야간 근무는 다음 날 퇴근을 선택해주세요.');}
     const sourceDays=c.method==='copy'?Array.from({length:Number(c.sourceWeeks)*7},(_,i)=>add(c.sourceFrom,i)):[],months=[...new Set([...all,...sourceDays].map(x=>x.slice(0,7)))];
     const missingMonths=months.filter(m=>!loaded.has(m));
     for(let i=0;i<missingMonths.length;i+=3){const batch=missingMonths.slice(i,i+3),results=await Promise.all(batch.map(m=>readAttendance('/attendance?month='+m)));if(!valid(k)||dialog!==d||n!==ticket)return;
      for(let j=0;j<batch.length;j++){const m=batch[j],result=results[j];if(result.monthClosed)closedMonths.add(m);else closedMonths.delete(m);periodByMonth.set(m,result.staffLeaveCheckPeriods||result.staffLeavePeriods||[]);for(const [key,p] of basePlans)if(p.work_date.startsWith(m))basePlans.delete(key);for(const p of result.plans)basePlans.set(p.user_id+'|'+p.work_date,p);for(const [key,r] of records)if(r.work_date.startsWith(m))records.delete(key);for(const r of result.items)records.set(r.user_id+'|'+r.work_date,r);loaded.add(m);}}

     if(!valid(k)||dialog!==d||n!==ticket||sig!==signature())return;
     const monday=c.method==='repeat'&&c.interval==='2'?num(c.anchor)-(new Date(c.anchor+'T00:00:00Z').getUTCDay()+6)%7:0;
     rows=[];skippedRows=[];let missing=0,kept=0;
     for(const date of all){const dow=new Date(date+'T00:00:00Z').getUTCDay(),chosen=c.method==='fill'||c.method==='copy'||(c.method==='dates'?picked.has(date):c.week.includes(dow)&&(c.interval!=='2'||((Math.floor((num(date)-monday)/7)%2)+2)%2===0));
      if(!chosen&&!c.fillRest)continue;
      for(const uid of c.users){
       const key=uid+'|'+date,old=basePlans.get(key),record=records.get(key);
       if(isClosedDate(date)){rows.push({uid,date,key,old});continue;}
       if(c.method==='fill'&&(old||record)){kept++;skippedRows.push({uid,date,old,excluded:old?'기존 근무표 유지':'출퇴근 기록 유지'});continue;}
       let p=c,reason='';if(c.method==='fill'){p={kind:'holiday'};reason='미등록 날짜 · 휴무 채우기';}else if(!chosen){p={kind:'holiday'};reason='선택한 근무일 외 휴무';}else if(c.method==='copy'){const sourceDate=add(c.sourceFrom,(num(date)-num(c.from))%(Number(c.sourceWeeks)*7)),sourceUid=c.sourceEmployee==='each'?uid:c.sourceEmployee;p=basePlans.get(sourceUid+'|'+sourceDate);if(p?.leave||p?.kind==='leave'){missing++;skippedRows.push({uid,date,old,excluded:'원본 휴가'});continue;}if(!p){if(!c.fillRest){missing++;skippedRows.push({uid,date,old,excluded:'원본 근무표 미등록'});continue;}p={kind:'holiday'};reason='원본 미등록 날짜 · 휴무 채우기';}}
       else if(c.timeSource==='hospital'){p=hoursForDate(hours,date);if(!p||p.kind==='unset')throw Error(date+' 병원 진료시간이 미설정입니다. 병원 진료시간을 등록하거나 직접 입력을 선택해주세요.');reason=p.date?(p.label||'날짜별 설정'):'병원 '+['일','월','화','수','목','금','토'][dow]+'요일 설정';}
       const next=shift(date,p),fingerprint=JSON.stringify([key,next,old?.revision||0,record?.revision||0]);const row={uid,date,key,next,old,fingerprint,same:same(old,next),reason:reason+(!old&&outsideEmployment(uid,date)?' · 재직 기간 밖 · 생성 제외':'')+(record?' · 출퇴근 기록 있음':'')};rows.push(row);if(!choices.has(fingerprint))choices.set(fingerprint,(!old&&!record)||(!record&&el('replace').checked));
      }
     }
     targetMonths=[...new Set(all.map(x=>x.slice(0,7)))];prepared=sig;ready=true;d.dataset.missing=String(missing);d.dataset.kept=String(kept);presets();paintCalendar(c,all);paintPreview();d.querySelector('[data-error]').textContent='';
    }catch(e){if(valid(k)&&dialog===d&&n===ticket){rows=[];skippedRows=[];d.querySelector('[data-plan-preview]').replaceChildren();d.querySelector('[data-fill-selection]').replaceChildren();d.querySelector('[data-error]').textContent=e.message||'근무표를 불러오지 못했습니다.';}}
    finally{if(valid(k)&&dialog===d&&n===ticket){reading=false;d.refresh();}}
   }
   function queue(){if(awaitingHours()||busy||ready&&prepared===signature())return;ready=false;ticket++;clearTimeout(timer);d.refresh();timer=setTimeout(()=>{if(valid(k)&&dialog===d)void prepare();},150);}
   const updateWeekly=weeklySchedulePreview(d);
   const changes=()=>v('method')==='fill'||selectedRows().length>500?[]:selectedRows().map(r=>({userId:r.uid,date:r.date,...r.next}));
   d.canSave=()=>!awaitingHours()&&ready&&!reading&&prepared===signature()&&selectedRows().length>0&&selectedRows().length<=500&&updateWeekly.canSave(changes());
   d.updateFields=()=>{
    d.dataset.planReady=String(ready&&!reading&&prepared===signature());
    d.querySelectorAll('[name]').forEach(x=>x.disabled=busy||!!d.conflicted);const copy=v('method')==='copy',fillOnly=v('method')==='fill';d.querySelector('[data-fill-scope]').hidden=!fillOnly;d.querySelector('[data-fill-only-help]').hidden=!fillOnly;d.querySelector('[data-range]').hidden=fillOnly&&v('fillScope')==='registered';for(const n of ['from','to'])el(n).disabled=busy||!!d.conflicted||fillOnly&&v('fillScope')==='registered';d.querySelector('[data-fill-help]').hidden=fillOnly;el('replace').closest('label').hidden=fillOnly;d.querySelector('[data-repeat]').hidden=v('method')!=='repeat';d.querySelector('[data-pick-panel]').hidden=v('method')!=='dates';d.querySelector('[data-copy]').hidden=!copy;d.querySelector('[data-hours]').hidden=fillOnly||copy||v('timeSource')==='hospital';d.querySelector('[data-hours-source]').hidden=fillOnly||copy;el('timeSource').disabled=busy||!!d.conflicted;el('timeSource').querySelector('[value=hospital]').disabled=hoursReading||!hours||!hours.week.some(x=>x.kind!=='unset')&&!hours.exceptions.length;
    d.querySelectorAll('[name=extraEmployee]').forEach(x=>{x.closest('label').hidden=x.value===v('employee');x.disabled=busy||!!d.conflicted||x.value===v('employee');});
    ['start','end','rest','overnight'].forEach(n=>{el(n).disabled=busy||!!d.conflicted||fillOnly||copy||v('timeSource')==='hospital'||v('kind')==='holiday';el(n).closest('label').hidden=v('kind')==='holiday';});el('anchor').disabled=busy||!!d.conflicted||v('interval')!=='2';el('anchor').closest('label').hidden=v('interval')!=='2';d.querySelector('[data-fortnight-help]').hidden=v('interval')!=='2';d.querySelector('[data-hours-state]').hidden=v('timeSource')!=='hospital'&&!d.querySelector('[data-hours-retry]');
    d.querySelectorAll('[data-row],[data-pick],[data-pick-all],[data-pick-none]').forEach(x=>x.disabled=busy||!!d.conflicted||reading||!ready);const count=selectedRows().length,held=Number(d.dataset.kept||0)+rows.filter(r=>!isClosedDate(r.date)&&(r.old||records.has(r.key))&&!r.same&&!choices.get(r.fingerprint)&&!finished.has(r.fingerprint)).length;
    d.querySelector('[data-targets]').textContent=awaitingHours()?'병원 진료시간을 불러오는 중입니다. 직접 입력을 먼저 시작할 수 있습니다.':reading||(!ready&&timer)?'적용할 날짜와 기존 근무표를 확인하고 있습니다.':!ready?'입력 내용을 확인한 뒤 '+(d.querySelector('[data-error]').textContent?'다시 조회해주세요.':'날짜를 선택해주세요.'):count>500?'선택한 항목이 500건을 넘습니다. 기간이나 직원을 줄여주세요.':count+'건 적용 예정 · 근무 '+selectedRows().filter(r=>r.next.kind==='work').length+' · 휴무 '+selectedRows().filter(r=>r.next.kind==='holiday').length+(held?' · 기존 '+held+'건 유지':'')+(Number(d.dataset.missing)?' · 원본 미등록·휴가 '+d.dataset.missing+'건 제외':'');
    const current=ready&&!reading&&prepared===signature(),summary=d.querySelector('[data-fill-summary]'),selection=d.querySelector('[data-fill-selection]');
    d.querySelector('[data-prefill]').hidden=fillOnly;summary.hidden=!fillOnly;selection.hidden=!fillOnly||!current||!selectableRows().length;
    summary.textContent=!fillOnly?'':!current?'대상 기간·직원을 확인하고 있습니다.':(targetMonths.length?(v('fillScope')==='registered'?targetMonths.map(monthLabel).join(', ')+' · '+targetMonths.length+'개월':v('from')+' ~ '+v('to')):'등록된 근무표가 있는 달 없음')+' · 직원 '+ids().length+'명';
    if(fillOnly&&current){const available=selectableRows().length;d.querySelector('[data-targets]').textContent=!targetMonths.length?'등록된 근무표가 없습니다. 기간을 직접 선택해 휴무를 채울 수 있습니다.':!available?'채울 빈 날짜가 없습니다.'+(held?' 기존 '+held+'건을 유지합니다.':''):!count?'선택한 날짜가 없습니다. 채울 수 있는 빈 날짜 '+available+'건 중 선택해주세요.':count>500?'선택한 항목이 500건을 넘습니다. 월별 선택 또는 기간·직원을 줄여주세요.':'휴무 '+count+'건 적용 예정 · 빈 날짜 '+available+'건'+(held?' · 기존 '+held+'건 유지':'');}
    if(current){
     const closedDays=new Set(rows.filter(r=>isClosedDate(r.date)).map(r=>r.date)).size;
     if(closedDays)d.querySelector('[data-targets]').textContent+=' · 마감 '+closedDays+'일 제외';
    }
    selection.querySelectorAll('[data-fill-count]').forEach(x=>{const m=x.getAttribute('data-fill-count'),available=selectableRows().filter(r=>!m||r.date.startsWith(m)),chosen=available.filter(r=>choices.get(r.fingerprint)).length;x.textContent=chosen+' / '+available.length+'건 선택';for(const [attr,disabled] of [['select',chosen===available.length],['clear',chosen===0]])selection.querySelector('[data-fill-'+attr+'="'+m+'"]').disabled=busy||!!d.conflicted||!current||disabled;});
    el('fillRest').closest('label').hidden=fillOnly||v('method')!=='copy'&&v('timeSource')==='manual'&&v('kind')==='holiday';
    void updateWeekly(current?changes():[]);
    if(picked.size!==1||!picked.has(initial)||prepared===signature()&&rows.some(r=>selectionBase.has(r.fingerprint)&&selectionBase.get(r.fingerprint)!==choices.get(r.fingerprint)))d.dataset.dirty='true';
   };
   d.querySelector('[data-targets]').insertAdjacentHTML('afterend',button('근무표 다시 확인','data-plan-reload'));d.querySelector('[data-plan-reload]').onclick=()=>{if(busy||reading)return;loaded.clear();registeredMonths=null;el('replace').checked=false;void prepare();};
   function fieldChanged(e){const n=e.target.name;if(n)hoursEdited=true;if(!n||ready&&prepared===signature()&&!['replace','savedShift'].includes(n))return;if(n==='replace'){for(const r of rows)if(!isClosedDate(r.date)&&r.old&&!records.has(r.key)&&!r.same&&!finished.has(r.fingerprint)){choices.set(r.fingerprint,e.target.checked);selectionBase.delete(r.fingerprint);}paintPreview();d.refresh();queue();return;}
    if(n==='sourceWeeks'){if(dateOK(v('from'))&&v('sourceFrom')===add(v('from'),-previousWeeks*7))el('sourceFrom').value=add(v('from'),-Number(v('sourceWeeks'))*7);previousWeeks=Number(v('sourceWeeks'));}
    if(n==='from'&&dateOK(v('from'))){if(v('sourceFrom')===add(previousFrom,-Number(v('sourceWeeks'))*7))el('sourceFrom').value=add(v('from'),-Number(v('sourceWeeks'))*7);if(v('to')===previousFrom)el('to').value=v('from');if(v('anchor')===previousFrom)el('anchor').value=v('from');previousFrom=v('from');}
    if(n==='savedShift'&&v('savedShift')!==''){const p=shiftOptions[Number(v('savedShift'))];if(p){fill(p);preset='';reusedPattern=pattern();reusedKey=shiftKey(p);d.querySelector('[data-prefill]').textContent='저장된 근무시간을 불러왔습니다.';}}
    if(n==='method'){el('fillRest').checked=v('method')!=='copy';if(v('method')==='fill')loaded.clear();}
    if(['from','employee'].includes(n))prefill();
    else if(n==='to'){
     el('replace').checked=false;
     for(const fingerprint of choices.keys())if(!selectionBase.has(fingerprint))choices.delete(fingerprint);
    }else if(['method','extraEmployee'].includes(n)){el('replace').checked=false;choices.clear();selectionBase.clear();}
    queue();
   }d.addEventListener('input',fieldChanged);d.addEventListener('change',fieldChanged);
   d.querySelector('[data-pick-all]').onclick=()=>{try{for(const date of dates(configuration()))picked.add(date);d.dataset.selectionDirty='true';queue();}catch{}};d.querySelector('[data-pick-none]').onclick=()=>{picked.clear();d.dataset.selectionDirty='true';queue();};
   fill(basePlans.get(initialUser+'|'+initial));prefill();if(fillOnly){el('method').value='fill';el('fillScope').value='registered';el('to').value=month+'-'+String(new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate()).padStart(2,'0');el('replace').checked=false;if(!user){d.querySelectorAll('[name=extraEmployee]').forEach(x=>x.checked=x.value!==initialUser);d.querySelector('[data-more-staff]').open=true;}}presets();d.resetDirty();
   async function readHours(){
    if(hoursReading||busy||d.conflicted)return;hoursReading=true;d.refresh();
    try{
     const result=await a.request('/attendance?settings=hours');if(!valid(k)||dialog!==d)return;hours=result.hours;
     d.querySelector('[data-hours-state]').textContent=hours.week.some(x=>x.kind!=='unset')||hours.exceptions.length?'날짜별 설정을 우선 적용합니다. 직원별 시간은 직접 입력으로 바꿀 수 있습니다.':'근태 관리 상단의 병원 진료시간·휴진일에서 먼저 설정할 수 있습니다.';
     if(!hoursInitialized&&!hoursEdited&&!basePlans.has(initialUser+'|'+initial)&&(hours.week.some(x=>x.kind!=='unset')||hours.exceptions.length))el('timeSource').value='hospital';
    }catch(e){if(valid(k)&&dialog===d){d.querySelector('[data-hours-state]').innerHTML=esc(e.message)+' · 직접 입력은 사용할 수 있습니다. '+button('진료시간 다시 조회','data-hours-retry');d.querySelector('[data-hours-retry]').onclick=()=>void readHours();}}
    finally{if(valid(k)&&dialog===d){hoursReading=false;if(!hoursInitialized){hoursInitialized=true;if(!hoursEdited)d.resetDirty();}d.refresh();queue();}}
   }
   if(!fillOnly&&data.hoursEnabled)void readHours();else {hoursReading=false;void prepare();}
   d.onConflict=()=>{void updateWeekly.reload();const row=conflict;return conflictLoad(d,()=>a.request('/attendance?month='+row.date.slice(0,7)+'&userId='+encodeURIComponent(row.uid)),(result,box)=>{
    if(result.monthClosed){
     closedMonths.add(row.date.slice(0,7));
     d.conflicted=false;box.replaceChildren();paintPreview();
     d.querySelector('[data-error]').textContent='조회 후 마감된 날짜를 제외했습니다. 나머지 선택한 날짜는 계속 저장할 수 있습니다.';
     d.refresh();return;
    }
    const latest=result.plans.find(p=>p.user_id===row.uid&&p.work_date===row.date),latestRecord=result.items.find(r=>r.user_id===row.uid&&r.work_date===row.date);box.innerHTML='<h4>'+esc(name(row.uid))+' · '+row.date+' 근무표 변경 확인</h4>'+comparison([['근무표',label(latest),label(row.next)]],'최신 저장 내용','저장하려던 내용')+button('최신 근무표 유지','data-keep-plan')+(v('method')==='fill'?'':button('선택 내용으로 다시 저장','data-retry-plan'));
    const resolve=keep=>{if(busy)return;if(latest)basePlans.set(row.key,latest);else basePlans.delete(row.key);if(latestRecord)records.set(row.key,latestRecord);else records.delete(row.key);row.old=latest;row.same=same(latest,row.next);if(keep)choices.set(row.fingerprint,false);d.conflicted=false;box.replaceChildren();paintPreview();d.refresh();if(!keep&&d.canSave())d.querySelector('form').requestSubmit();};box.querySelector('[data-keep-plan]').onclick=()=>resolve(true);const retryButton=box.querySelector('[data-retry-plan]');if(retryButton)retryButton.onclick=()=>resolve(false);
   });};
  }

  function swapDialog(){
   const members=data.members.filter(m=>m.status==='active');
   if(members.length<2)return;
   const first=members.find(m=>m.id===(user||data.userId))?.id||members[0].id;
   const options=id=>members.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===id?'selected':'')+'>'+esc(m.name)+'</option>').join('');
   const d=show('직원 근무일 교환','<div class="att-form-grid"><label>첫 번째 직원<select name="swapA">'+options(first)+'</select></label>'+input('교환 날짜','swapDateA',selected,'date','required')+'</div><label>교환 상대<select name="swapB"><option value="">직원 선택</option>'+options('')+'</select></label><label class="att-check"><input type="checkbox" name="swapExtra" data-dirty-ignore> 다른 날짜도 교환</label><div data-swap-extra-date hidden>'+input('두 번째 교환 날짜','swapDateB','','date','required disabled data-dirty-ignore')+'</div><div data-swap-state role="status"></div><div data-swap-preview></div><label>교환 메모 · 선택 입력<textarea name="swapReason" maxlength="500"></textarea></label>'+button('최신 근무표 다시 조회','data-swap-retry')+'<small>출퇴근 기록·휴가 신청·정정 대기·마감된 날짜는 교환하지 않습니다. 두 직원의 변경은 함께 저장되며 변경 이력과 개인 알림에 남습니다.</small>',()=>send({action:'schedule.swap',users:source.users,dates:source.dates,versions:source.versions,reason:el('swapReason').value}));
   if(!d)return;
   d.classList.add('att-ops-dialog');
   const k=epoch,el=n=>d.querySelector('[name='+n+']'),partner=el('swapB');
   const state=d.querySelector('[data-swap-state]'),preview=d.querySelector('[data-swap-preview]');
   const users=()=>[el('swapA').value,partner.value];
   const dates=()=>['swapDateA',...(el('swapExtra').checked?['swapDateB']:[])].map(n=>el(n).value);
   const sig=()=>JSON.stringify([users(),dates()]);
   let source=null,months=null,reading=false,ticket=0;
   d.querySelector('[type=submit]').textContent='근무표 교환';
   const updateWeekly=weeklySchedulePreview(d,true);
   d.canSave=()=>!reading&&!!source&&source.signature===sig()&&updateWeekly.canSave(source.changes);
   d.hasDraft=()=>el('swapExtra').checked&&!!el('swapDateB').value;
   d.updateFields=()=>{
    const extra=el('swapExtra').checked;
    d.querySelector('[data-swap-extra-date]').hidden=!extra;
    el('swapDateB').disabled=busy||!extra;
    d.querySelector('[data-swap-retry]').disabled=reading||busy;
   };
   const label=p=>p.kind==='holiday'?'휴무':p.kind==='leave'?'휴가':time(p.start_at)+'–'+time(p.end_at)+(local(p.end_at).slice(0,10)!==p.work_date?' (다음 날)':'')+' · 휴게 '+p.break_minutes+'분';
   const kindLabel=p=>({work:'근무',holiday:'휴무',leave:'휴가'})[p?.kind]||'근무표 미등록';
   const differs=(a,b)=>a&&b&&(a.kind!==b.kind||a.start_at!==b.start_at||a.end_at!==b.end_at||a.break_minutes!==b.break_minutes);
   const overlaps=(start,end,shift)=>start<shift.end_at&&(!end||end>shift.start_at);
   function paint(){
    source=null;
    preview.replaceChildren();
    const [firstId,secondId]=users();
    const selectedDates=dates(),pairs=new Map();
    if(months){
     const results=[...months.values()];
     const plans=results.flatMap(x=>x.plans),records=results.flatMap(x=>x.items);
     for(const employee of members.filter(m=>m.id!==firstId)){
      const pair=selectedDates.map(date=>{
       const month=months.get(date.slice(0,7));
       const planFor=id=>month.plans.find(p=>p.user_id===id&&p.work_date===date);
       return {date,month,firstPlan:planFor(firstId),secondPlan:planFor(employee.id)};
      });
      for(const row of pair){
       const {date,month,firstPlan,secondPlan}=row;
       function blocked(id,own,incoming,proposedShift){
        if(month.monthClosed)return '마감된 달';
        if(own?.outsideEmployment||!employmentAt(month.employmentProfiles?.find(p=>p.userId===id),date))return '재직 기간 밖';
        if(incoming?.kind==='work'&&(month.staffLeaveCheckPeriods||month.staffLeavePeriods)?.some(p=>periodIntersects(p,id,incoming.start_at,incoming.end_at)))return '장기 휴직 기간';
        if(month.items.some(x=>x.user_id===id&&x.work_date===date))return '출퇴근 기록 있음';
        if(month.leaves?.some(x=>x.userId===id&&x.date===date&&['pending','approved','cancel_pending'].includes(x.status)))return '휴가 등록·신청 있음';
        if(month.requests?.some(x=>x.user_id===id&&x.work_date===date&&x.status==='pending'))return '정정 승인 대기';
        if(!own)return '근무표 미등록';
        if(own.kind==='leave')return '휴가 포함';
        if(incoming?.kind!=='work'||!differs(own,incoming))return '';
        const otherPlans=plans.filter(p=>p.user_id===id&&p.work_date!==date&&p.kind==='work'&&!selectedDates.includes(p.work_date));
        const swappedPlans=pair.filter(p=>p.date!==date).map(proposedShift).filter(p=>p?.kind==='work');
        if([...otherPlans,...swappedPlans].some(p=>overlaps(p.start_at,p.end_at,incoming)))return '근무시간 겹침';
        if(records.some(x=>x.user_id===id&&overlaps(x.in_at,x.out_at,incoming)))return '출퇴근 기록과 겹침';
        return '';
       }
       row.firstReason=blocked(firstId,firstPlan,secondPlan,p=>p.secondPlan);
       row.secondReason=blocked(employee.id,secondPlan,firstPlan,p=>p.firstPlan);
      }
      pairs.set(employee.id,pair);
     }
    }
    for(const option of partner.options){
     const employee=members.find(m=>m.id===option.value);
     if(!employee)continue;
     const pair=pairs.get(employee.id);
     option.textContent=employee.name+(employee.id===firstId?' · 첫 번째 직원':pair?' · '+pair.map(row=>{
      const status=kindLabel(row.secondPlan);
      const reason=row.secondReason||(row.firstReason?'첫 직원 '+row.firstReason:'');
      const prefix=pair.length>1?row.date.slice(5).replace('-','/')+' ':'';
      return prefix+status+(reason&&reason!==status?' ('+reason+')':'');
     }).join(' · ')+(!pair.some(row=>row.firstReason||row.secondReason||differs(row.firstPlan,row.secondPlan))?' · 같은 근무표':''):'');
    }
    if(!months)return;
    if(!secondId||firstId===secondId){
     state.textContent=secondId?'서로 다른 직원 두 명을 선택해주세요.':'근무·휴무와 교환 불가 사유를 보고 상대를 선택해주세요.';
     void updateWeekly([]);
     return;
    }
    const rows=[],versions=[],changes=[];
    let blocked=false,changed=false;
    for(const row of pairs.get(secondId)){
     for(const [uid,own,incoming,reason] of [[firstId,row.firstPlan,row.secondPlan,row.firstReason],[secondId,row.secondPlan,row.firstPlan,row.secondReason]]){
      const issue=reason||(!incoming?'상대 근무표 미등록':incoming.kind==='leave'?'상대 휴가 포함':'');
      blocked||=!!issue;
      changed||=!!differs(own,incoming);
      rows.push([name(uid)+' · '+row.date,own?label(own):'미등록',issue||label(incoming)]);
      if(own)versions.push({userId:uid,date:row.date,revision:own.revision});
      if(incoming)changes.push({userId:uid,date:row.date,kind:incoming.kind,startAt:incoming.start_at,endAt:incoming.end_at,breakMinutes:incoming.break_minutes});
     }
    }
    preview.innerHTML=comparison(rows,'현재 근무표','교환 후');
    state.textContent=blocked?'교환할 수 없는 날짜가 있습니다. 기존 기록은 유지됩니다.':!changed?'같은 근무표여서 변경할 내용이 없습니다.':'';
    if(!blocked&&changed)source={signature:sig(),users:[firstId,secondId],dates:selectedDates,versions,changes};
    void updateWeekly(source?.changes||[]);
   }
   async function read(){
    const turn=++ticket,selectedDates=dates();
    months=null;paint();void updateWeekly([],true);
    let issue='';
    if(selectedDates.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(x)))issue=selectedDates.length===2?'교환할 날짜 두 개를 입력해주세요.':'교환 날짜를 입력해주세요.';
    else if(selectedDates.length===2&&selectedDates[0]===selectedDates[1])issue='두 번째 교환 날짜는 첫 날짜와 다르게 선택해주세요.';
    reading=!issue;
    state.textContent=issue||'교환할 근무표를 확인하고 있습니다.';
    d.refresh();
    if(issue)return;
    try{
     const results=await Promise.all([...new Set(selectedDates.map(x=>x.slice(0,7)))].map(m=>readAttendance('/attendance?month='+m)));
     if(!valid(k)||dialog!==d||turn!==ticket)return;
     if(results.some(x=>!x.manager))throw Error('직원 관리 권한을 확인해주세요.');
     months=new Map(results.map(x=>[x.month,x]));
     paint();
    }catch(e){
     if(valid(k)&&dialog===d&&turn===ticket){
      months=null;paint();
      state.textContent=e.message||'불러오지 못했습니다. 같은 창에서 다시 조회해주세요.';
     }
    }finally{
     if(valid(k)&&dialog===d&&turn===ticket){reading=false;d.refresh();}
    }
   }
   for(const n of ['swapDateA','swapDateB','swapExtra'])el(n).addEventListener('change',()=>void read());
   for(const n of ['swapA','swapB'])el(n).addEventListener('change',()=>{paint();d.refresh();});
   d.querySelector('[data-swap-retry]').onclick=()=>void read();
   d.onConflict=async()=>{d.conflicted=false;await read();};
   void read();
  }

  function scheduleDialog(targetId,targetDate,onReturn,rosterAction=''){
   if(typeof targetId!=='string')return bulkScheduleDialog();
   const single=typeof targetId==='string',initialDate=single?targetDate:selected,initialUser=single?targetId:(user||data.userId);
   const bases=new Map(data.plans.map(p=>[p.user_id+'|'+p.work_date,p])),excluded=new Set();let conflict=null;
   const d=show(single&&plan(initialUser,initialDate)?'직원 근무표 수정':'직원 근무표 등록',(single?'<p>'+esc(name(initialUser))+' · '+esc(initialDate)+'</p>':'')+'<label>직원<select name="employee">'+employeeOptions(initialUser)+'</select></label><div class="att-form-grid">'+input('시작 날짜','from',initialDate,'date','required')+input('종료 날짜','to',initialDate,'date','required')+'</div><fieldset><legend>적용 요일</legend>'+['일','월','화','수','목','금','토'].map((l,i)=>'<label class="att-check"><input type="checkbox" name="weekday" value="'+i+'" checked>'+l+'</label>').join('')+'</fieldset><label>구분<select name="kind"><option value="work">근무일</option><option value="holiday">휴무</option></select></label><div class="att-form-grid">'+input('예정 출근','start','09:00','time','required')+input('예정 퇴근','end','18:00','time','required')+input('예정 휴게(분)','rest',60,'number','min="0" max="2160" required')+'</div><label class="att-check"><input type="checkbox" name="overnight">퇴근은 다음 날</label><label class="att-check"><input type="checkbox" name="replace">기존 근무표도 변경</label><p data-prefill></p><p data-targets role="status"></p><small>'+(single?'실제 출퇴근 기록은 유지됩니다.':'한 번에 조회 월의 최대 31일까지 등록합니다. 같은 내용은 다시 저장하지 않습니다.')+'</small>',async()=>{
    const targets=collect();if(!targets.length)return;let done=0;
    for(const b of targets){try{await send(b);bases.set(b.userId+'|'+b.date,{user_id:b.userId,work_date:b.date,kind:b.kind,start_at:b.startAt,end_at:b.endAt,break_minutes:b.breakMinutes,revision:b.revision+1});done++;if(rosterAction)rosterReceipt={...b,action:rosterAction};}
     catch(e){conflict=b;const error=Error(done+'일 저장 완료. '+b.date+': '+e.message+' 작성 내용은 유지했습니다.');error.status=e.status||e.statusCode;throw error;}}
   });if(!d)return;
   d.onReturn=onReturn;
   if(rosterAction)d.afterSave=()=>{
    close(true);render();
    root.querySelector('[data-roster-receipt]')?.focus({preventScroll:true});
   };
   const el=n=>d.querySelector('[name='+n+']'),value=n=>el(n).value;
   const pattern=()=>JSON.stringify(['kind','start','end','rest'].map(value).concat(el('overnight').checked));let preset=pattern(),previousFrom=initialDate;
   function fill(p){el('kind').value=p?.kind||'work';el('start').value=p?.start_at?time(p.start_at):'09:00';el('end').value=p?.end_at?time(p.end_at):'18:00';el('rest').value=p?.break_minutes??60;el('overnight').checked=!!p?.end_at&&local(p.end_at).slice(0,10)!==p.work_date;preset=pattern();el('replace').checked=!!p;}
   function prefill(){const p=bases.get(value('employee')+'|'+value('from')),box=d.querySelector('[data-prefill]');if(pattern()===preset){fill(p);box.textContent=p?'선택일의 기존 근무표를 불러왔습니다.':'';}else{if(p&&value('from')===value('to'))el('replace').checked=true;box.textContent='직접 입력한 근무시간을 유지했습니다.';if(p){box.insertAdjacentHTML('beforeend',button('선택일 근무표 불러오기','data-use-plan'));box.querySelector('button').onclick=async()=>{const k=epoch;const ok=await g.ClinicDialog.confirm({message:'입력한 근무시간을 선택일의 기존 근무표로 바꿀까요?',confirmLabel:'근무표 불러오기',valid:()=>valid(k)&&dialog===d});if(ok&&dialog===d){fill(p);box.textContent='선택일의 기존 근무표를 불러왔습니다.';d.refresh();}};}}d.refresh();}
   function body(date){const next=new Date(date+'T00:00:00Z');if(el('overnight').checked)next.setUTCDate(next.getUTCDate()+1);const uid=value('employee'),kind=value('kind');return {action:'schedule.save',userId:uid,date,revision:bases.get(uid+'|'+date)?.revision||0,kind,startAt:kind==='work'?utc(date+'T'+value('start')):'',endAt:kind==='work'?utc(next.toISOString().slice(0,10)+'T'+value('end')):'',breakMinutes:kind==='work'?Number(value('rest')):0};}
   function same(p,b){return p&&p.kind===b.kind&&(p.start_at||'')===b.startAt&&(p.end_at||'')===b.endAt&&Number(p.break_minutes)===b.breakMinutes;}
   function collect(includeExisting=false){const from=value('from'),to=value('to');if(!value('employee')||from.slice(0,7)!==month||to.slice(0,7)!==month||to<from||!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to))return [];if(value('kind')==='work'&&(!value('start')||!value('end')))return [];const week=[...d.querySelectorAll('[name=weekday]:checked')].map(x=>Number(x.value)),targets=[];for(let at=new Date(from+'T00:00:00Z'),i=0;at.toISOString().slice(0,10)<=to&&i<31;at.setUTCDate(at.getUTCDate()+1),i++){const date=at.toISOString().slice(0,10),p=bases.get(value('employee')+'|'+date);if(!excluded.has(value('employee')+'|'+date)&&week.includes(at.getUTCDay())&&(!p||single||includeExisting||el('replace').checked)){const b=body(date);if(!same(p,b))targets.push(b);}}return targets;}
   prefill();d.resetDirty();
   const updateWeekly=weeklySchedulePreview(d);
   const existingDay=bases.has(initialUser+'|'+initialDate);
   let hoursReading=false,hoursEdited=false,syncHoursActions=()=>{};
   const awaitingDefault=()=>hoursReading&&!hoursEdited&&!existingDay;
   d.canSave=()=>{const changes=collect();return !awaitingDefault()&&changes.length>0&&updateWeekly.canSave(changes);};
   d.updateFields=()=>{
    const changes=awaitingDefault()?[]:collect();
    void updateWeekly(changes);
    d.querySelectorAll('[name]').forEach(x=>x.disabled=busy||!!d.conflicted||['employee','from','to','weekday','replace'].includes(x.name));
    for(const field of ['start','end','rest','overnight']){
     el(field).disabled=busy||!!d.conflicted||value('kind')==='holiday';
     el(field).closest('label').hidden=value('kind')==='holiday';
    }
    syncHoursActions();
    d.querySelector('[data-targets]').textContent=awaitingDefault()?'':changes.length
     ?(bases.get(initialUser+'|'+initialDate)?'선택한 하루의 근무표를 수정합니다.':'선택한 하루의 근무표를 등록합니다.')
     :value('kind')==='work'&&(!value('start')||!value('end'))?'예정 출근·퇴근 시간을 입력해주세요.':'변경한 내용이 없습니다.';
   };
   ['employee','from','to','replace'].forEach(n=>el(n).closest('label').hidden=true);
   d.querySelector('fieldset').hidden=true;
   el('employee').onchange=prefill;el('from').onchange=()=>{if(value('to')===previousFrom)el('to').value=value('from');previousFrom=value('from');prefill();};
   if(data.hoursEnabled){
    const k=epoch,notice=d.querySelector('[data-prefill]'),shiftFields=['kind','start','end','rest','overnight'];
    const actions=document.createElement('div');actions.className='att-actions';
    actions.innerHTML=button('병원 기준 조회','data-day-hours-read hidden')+
     button('진료시간 다시 조회','data-day-hours-retry hidden')+
     button('병원 기준 적용','data-day-hours-apply hidden')+
     button('직전 입력으로 되돌리기','data-day-hours-undo hidden');
    notice.setAttribute('role','status');notice.after(actions);
    const initialRead=actions.querySelector('[data-day-hours-read]'),retry=actions.querySelector('[data-day-hours-retry]');
    const apply=actions.querySelector('[data-day-hours-apply]'),undo=actions.querySelector('[data-day-hours-undo]');
    let clinicHours=null,previous=null,source='';
    const snapshot=()=>Object.fromEntries(shiftFields.map(field=>[field,field==='overnight'?el(field).checked:value(field)]));
    const useFields=fields=>{for(const [field,v] of Object.entries(fields))if(field==='overnight')el(field).checked=v;else el(field).value=v;};
    const fromClinic=()=>clinicHours?.kind==='work'?{kind:'work',start:clinicHours.start,end:clinicHours.end,
     rest:String(clinicHours.rest),overnight:clinicHours.overnight}:{kind:'holiday'};
    const reference=()=>source+' · '+(clinicHours.kind==='holiday'?'휴진':clinicHours.start+'–'+clinicHours.end+
     (clinicHours.overnight?' (다음 날)':'')+' · 휴게 '+clinicHours.rest+'분');
    syncHoursActions=()=>{
     const current=snapshot(),locked=busy||hoursReading||!!d.conflicted;
     const changed=clinicHours&&Object.entries(fromClinic()).some(([field,v])=>v!==current[field]);
     apply.hidden=!changed;undo.hidden=!previous;
     actions.querySelectorAll('button').forEach(control=>control.disabled=locked);
    };
    const noteEdit=e=>{if(shiftFields.includes(e.target.name))hoursEdited=true;};
    d.addEventListener('input',noteEdit,true);
    d.addEventListener('change',noteEdit,true);
    apply.onclick=()=>{
     if(apply.disabled||apply.hidden||!clinicHours||!valid(k)||dialog!==d)return;
     const before=snapshot(),applied=fromClinic();
     useFields(applied);previous={before,applied};hoursEdited=true;
     notice.textContent='병원 기준을 작성란에 적용했습니다. '+reference();
     d.refresh();undo.focus();
    };
    undo.onclick=()=>{
     if(undo.disabled||!previous||!valid(k)||dialog!==d)return;
     const current=snapshot(),{before,applied}=previous;
     useFields(Object.fromEntries(Object.entries(applied).filter(([field,v])=>current[field]===v).map(([field])=>[field,before[field]])));
     previous=null;notice.textContent='직전 입력을 복원했습니다. 이후 직접 수정한 값은 유지했습니다. 병원 기준 · '+reference();
     d.refresh();if(!apply.hidden)apply.focus();else el('kind').focus();
    };
    async function readHours(){
     if(hoursReading||busy||d.conflicted||!valid(k)||dialog!==d)return;
     hoursReading=true;initialRead.hidden=true;retry.hidden=true;
     notice.textContent='병원 진료시간을 불러오는 중입니다.';
     d.refresh();
     try{
      const result=await a.request('/attendance?settings=hours');
      if(!valid(k)||dialog!==d)return;
      const hours=hoursForDate(result.hours,initialDate);
      if(!hours||hours.kind==='unset'){
       notice.textContent=(hoursEdited?'직접 입력한 근무시간을 유지했습니다. ':'')+'이 날짜의 병원 진료시간이 설정되지 않았습니다.';
       return;
      }
      clinicHours=hours;
      source=hours.date?(hours.label||'날짜별 설정'):'병원 요일별 설정';
      if(hoursEdited||existingDay){
       notice.textContent=(hoursEdited?'직접 입력한 근무시간을 유지했습니다. ':'')+'병원 기준 · '+reference();
      }else{
       useFields(fromClinic());
       notice.textContent=source+' · '+(hours.kind==='holiday'?'휴진일을 휴무로 불러왔습니다.':'진료시간을 불러왔습니다.');
       d.resetDirty();
      }
     }catch{
      if(!valid(k)||dialog!==d)return;
      notice.textContent='병원 진료시간을 불러오지 못했습니다. 직접 입력할 수 있습니다.';
      retry.hidden=false;
     }finally{
      if(valid(k)&&dialog===d){hoursReading=false;d.refresh();}
     }
    }
    initialRead.onclick=retry.onclick=()=>void readHours();
    if(existingDay){initialRead.hidden=false;d.refresh();}
    else void readHours();
   }else d.refresh();
   d.onConflict=()=>{void updateWeekly.reload();const b=conflict;return conflictLoad(d,()=>a.request('/attendance?month='+b.date.slice(0,7)+'&userId='+encodeURIComponent(b.userId)),(result,box)=>{
    const latest=result.plans.find(p=>p.user_id===b.userId&&p.work_date===b.date),proposed={kind:b.kind,start_at:b.startAt,end_at:b.endAt,break_minutes:b.breakMinutes};box.innerHTML='<h4>'+esc(name(b.userId))+' · '+b.date+' 근무표 변경 확인</h4>'+comparison([['근무표',historyText(latest),historyText(proposed)]],'최신 저장 내용','저장하려던 내용')+button('최신 근무표 유지','data-keep-plan')+button('작성 내용으로 다시 저장','data-retry-plan');
    const resolve=keep=>{if(busy)return;bases.set(b.userId+'|'+b.date,latest);if(keep){if(value('employee')===b.userId&&value('from')===b.date&&value('to')===b.date)fill(latest);else {excluded.add(b.userId+'|'+b.date);}}d.conflicted=false;box.replaceChildren();d.querySelector('[data-error]').textContent=keep?'최신 근무표를 유지했습니다.':'최신 근무표를 확인했습니다.';d.refresh();if(!keep&&d.canSave())d.querySelector('form').requestSubmit();};box.querySelector('[data-keep-plan]').onclick=()=>resolve(true);box.querySelector('[data-retry-plan]').onclick=()=>resolve(false);
   });};
  }
  function historyText(x){if(!x)return '';if(x.kind==='attendance-void')return [archivedRecordTimes(x),x.reason?'사유: '+x.reason:''].filter(Boolean).join('\n');if(x.kind==='attendance-reassignment')return ['연결 근무일 '+x.date,'출근 '+local(x.inAt).replace('T',' '),'퇴근 '+local(x.outAt).replace('T',' '),x.reason?'사유: '+x.reason:''].filter(Boolean).join('\n');if(x.absence)return absenceText(x.absence);if(x.difference)return '근태 차이 확인 · '+x.difference.reason;if(x.profile){const p=x.profile;return [(p.joined||'입사일 미등록')+' ~ '+(p.left||'재직 중'),'주당 계약 '+p.weeklyHours+'시간','주휴일 '+(['일','월','화','수','목','금','토'][p.weeklyHoliday]||'미지정'),p.reviewOn?'연차 확인일 '+p.reviewOn:'',p.note||''].filter(Boolean).join('\n');}if(x.review){const p=x.review;return [settlementLabels[p.dayType]||'미확정','정산 연장 '+minutes(p.overtime)+' · 휴일 '+minutes(p.holiday)+' · 야간 '+minutes(p.night),p.reason||''].join('\n');}if(typeof x.closed==='boolean'&&(!x.kind||x.kind==='attendance-ops'))return x.closed?'월 마감':'미마감';if(x.kind==='attendance-hours')return hoursSummary(x);if(x.kind==='attendance-allowance')return '연차 부여 내역 '+(x.count?x.count+'명 변경':'')+' · 변경 상세는 연차 부여·잔여에서 확인';if(x.kind==='attendance-leave')return [x.label,leaveStates[x.status]||'',x.dates,x.reason?'사유: '+x.reason:''].filter(Boolean).join('\n');const raw=x.proposal||x,p={...raw,inAt:raw.inAt??raw.in_at,outAt:raw.outAt??raw.out_at,startAt:raw.startAt??raw.start_at,endAt:raw.endAt??raw.end_at,breakMinutes:raw.breakMinutes??raw.break_minutes};return [p.inAt?'출근 '+local(p.inAt).replace('T',' '):'',p.outAt?'퇴근 '+local(p.outAt).replace('T',' '):'',p.kind?'근무표 '+(p.kind==='holiday'?'휴무':time(p.startAt)+'–'+time(p.endAt)):'',p.breakMinutes!==undefined?'휴게 '+p.breakMinutes+'분':'',p.note||'',p.segments?.length?segmentSummary(p.segments):'',p.breaks?.length?'휴게 구간\n'+breakSummary(p.breaks):'',x.reason?'사유: '+x.reason:'',x.reviewed?'확인된 계획 초과 '+minutes(x.overtime)+' · 확인된 휴무일 근무 '+minutes(x.holiday):''].filter(Boolean).join('\n');}
  const historyRecordActions=new Set(['clock.in','clock.out','record.save','record.reassign','record.void','record.restore','record.review','request.approve']);
  const terminalRequestStatus=new Set(['rejected','withdrawn']);
  const historyReturnButton=()=>button('변경 이력으로 돌아가기','data-history-return '+(loading||busy?'disabled':''));
  async function returnToHistory(){
   const origin=historyReturn,k=epoch;
   if(!origin||loading||busy||dialog)return;
   ({month,selected,user,rosterFilter,inboxOpen,priorInboxOpen}=origin);
   await load('month');
   if(!valid(k)||historyReturn!==origin||dialog||month!==origin.month||selected!==origin.selected||user!==origin.user)return;
   if(error){root.querySelector('[data-history-return]')?.focus();return;}
   historyReturn=null;
   render();
   root.querySelector('[data-history]')?.focus({preventScroll:true});
   historyDialog();
  }
  function historyDialog(){
   const k=epoch,selfId=data.userId,filterKey=JSON.stringify([selected,user]);
   const saved=historyFilters.get(filterKey),filters=saved?.manager===data.manager?saved:null;
   const initialDate=filters?.date||selected;
   const initialUser=filters&&(!filters.target||data.members.some(m=>m.id===filters.target))?filters.target:user;
   const ownScope='<p>대상 직원 · '+esc(name(selfId))+'</p>';
   const scope=data.manager?'<label>대상 직원<select data-history-user><option value="">전체 직원</option>'+data.members.map(m=>'<option value="'+esc(m.id)+'" '+(initialUser===m.id?'selected':'')+'>'+esc(m.name)+(m.status!=='active'?' · 비활성':'')+'</option>').join('')+'</select></label>':ownScope;
   const d=show('출퇴근 변경 이력','<div class="att-history-controls"><div><label for="att-history-date">조회 날짜</label>'+
    '<div class="att-history-date-controls">'+button('‹','data-history-prev aria-label="전날"')+
    '<input id="att-history-date" data-history-date type="date" min="0001-01-01" max="9999-12-31" value="'+esc(initialDate)+'">'+
    button('›','data-history-next aria-label="다음 날"')+'</div></div><div data-history-scope>'+scope+'</div></div><div data-history-body></div>',async()=>{});
   if(!d)return;
   d.canSave=()=>false;d.querySelector('[type=submit]').hidden=true;d.refresh();
   const body=d.querySelector('[data-history-body]'),dateInput=d.querySelector('[data-history-date]');
   let filter=d.querySelector('[data-history-user]'),pendingQuery='',ticket=0;
   function recordLink(row,result,date,members){
    if(!row.user_id||(!result.manager&&row.user_id!==selfId))return '';
    const requestId=['request.reject','request.withdraw'].includes(row.action)?row.after?.requestId:'';
    const request=requestId&&result.requests?.find(item=>item.id===requestId&&item.work_date===date&&
     item.user_id===row.user_id&&terminalRequestStatus.has(item.status));
    if(!request&&!historyRecordActions.has(row.action))return '';
    const linkedDate=row.action==='record.reassign'&&/^\d{4}-\d{2}-\d{2}$/.test(row.after?.date)?row.after.date:date;
    const label=request?'정정 요청 상세':'근태 기록 열기';
    const title=linkedDate+' '+(members.get(row.user_id)||name(row.user_id))+' '+label;
    return button(label,'data-history-record-date="'+esc(linkedDate)+'" data-history-record-user="'+esc(row.user_id)+'" '+
     (request?'data-history-request="'+esc(request.id)+'" ':'')+'aria-label="'+esc(title)+'"');
   }
   body.addEventListener('click',async event=>{
    const link=event.target.closest('[data-history-record-date]');
    if(!link||!valid(k)||dialog!==d||pendingQuery||busy)return;
    const date=link.dataset.historyRecordDate,uid=link.dataset.historyRecordUser,requestId=link.dataset.historyRequest;
    historyReturn={month,selected,user,rosterFilter,inboxOpen,priorInboxOpen};
    close();
    month=date.slice(0,7);selected=date;user=uid;rosterFilter='';
    await load('month',date);
    if(!valid(k)||dialog||month!==date.slice(0,7)||selected!==date||user!==uid)return;
    if(error){root.querySelector('[data-month-retry],[data-own-after-denial]')?.focus();return;}
    if(requestId){
     const request=data?.month===month&&dataUser===uid&&(data.manager||data.userId===uid)&&data.requests.find(item=>item.id===requestId&&
      item.user_id===uid&&item.work_date===date&&terminalRequestStatus.has(item.status));
     if(request){requestView(request.id,{fromHistory:true});return;}
     root.querySelector('.att-status').textContent='해당 정정 요청의 최신 상세를 확인할 수 없습니다.';
    }
    root.querySelector('[data-day-heading]')?.focus({preventScroll:true});
   });
   async function read(){
    if(!valid(k)||dialog!==d)return;
    const date=dateInput.value,target=filter?.value??selfId;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!dateInput.validity.valid){
     ticket++;pendingQuery='';body.setAttribute('aria-busy','false');
     body.innerHTML='<p role="status">조회 날짜를 선택해주세요.</p>';return;
    }
    const query='/attendance?month='+date.slice(0,7)+'&date='+date+(target?'&userId='+encodeURIComponent(target):'');
    if(query===pendingQuery)return;
    historyFilters.set(filterKey,{date,target,manager:!!filter});
    pendingQuery=query;
    const n=++ticket,current=()=>valid(k)&&dialog===d&&n===ticket;
    body.setAttribute('aria-busy','true');body.innerHTML='<p role="status">변경 이력을 불러오는 중입니다.</p>';
    try{const r=await readAttendance(query);if(!current())return;if(filter&&r.manager===false){historyFilters.clear();d.querySelector('[data-history-scope]').innerHTML=ownScope;filter=null;}const members=new Map(r.members.map(member=>[member.id,member.name]));body.innerHTML=r.history.length?r.history.map(h=>'<article><b>'+esc(local(h.created_at).replace('T',' '))+'</b><p>'+(r.manager&&h.user_id?'<span data-history-employee>대상 직원 '+esc(members.get(h.user_id)||'직원 정보 없음')+'</span> · ':'')+'<span data-history-actor>처리자 '+esc(members.get(h.actor_id)||name(h.actor_id))+'</span></p><p>'+esc({'difference.review':'근태 차이 확인','notice.read':'근태 알림 확인','profile.save':'직원 재직·근무 기준','settlement.save':'정산 확인','month.close':'월 마감','month.reopen':'마감 해제','clock.in':'출근','clock.out':'퇴근','record.save':'기록 보완','record.reassign':'근무일 정정','record.void':'기록 무효 처리','record.restore':'기록 복원','record.review':'근무시간 확인','schedule.save':'근무표 변경','schedule.swap':'근무일 교환','hours.save':'병원 진료시간 설정','request.submit':'정정 요청','request.withdraw':'정정 요청 철회','request.approve':'정정 반영','request.reject':'정정 반려','allowance.save':'연차 부여·조정','leave.submit':'휴가 등록·신청','leave.approve':'휴가 승인','leave.reject':'휴가 반려','leave.withdraw':'휴가 신청 취소','leave.cancel':'휴가 취소·근무표 복원','leave.cancelRequest':'휴가 취소 신청','leave.cancelApprove':'휴가 취소 승인','leave.cancelReject':'휴가 취소 반려'}[h.action]||h.action)+'</p>'+(historyText(h.before)?'<small>변경 전</small><pre>'+esc(historyText(h.before))+'</pre>':'')+'<small>변경 후</small><pre>'+esc(historyText(h.after))+'</pre>'+recordLink(h,r,date,members)+'</article>').join(''):'변경 이력이 없습니다.';}
    catch(e){if(current()){if([401,403].includes(e.status||e.statusCode))historyFilters.clear();body.innerHTML='<p role="status">'+esc(e.message||'변경 이력을 불러오지 못했습니다.')+'</p>'+button('다시 불러오기','data-retry-history');body.querySelector('[data-retry-history]').onclick=()=>void read();}}
    finally{if(current()){pendingQuery='';body.setAttribute('aria-busy','false');}}
   }
   dateInput.onchange=()=>void read();
   for(const [control,days] of [['prev',-1],['next',1]])d.querySelector('[data-history-'+control+']').onclick=()=>{
    if(!dateInput.value||!dateInput.validity.valid)dateInput.value=initialDate;
    dateInput.stepUp(days);
    void read();
   };
   if(filter)filter.onchange=()=>void read();
   void read();
  }
  function exportCsv(){
   if(loading||error||!data||data.month!==month||dataUser!==user)return;
   const employee=data.manager?user:data.userId;
   const target=employee?name(employee).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim()||'직원':'전체직원';
   const cell=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"',lines=[['직원','출근일','출근','퇴근','휴게(분)','실제 근무(분)','계획 초과(분)','휴무일 근무(분)','확인 상태'],...data.items.map(r=>[name(r.user_id),r.work_date,local(r.in_at),local(r.out_at),r.break_minutes,r.calculation.net,r.calculation.overtime,r.calculation.holiday,labels[r.calculation.state]])],blob=new Blob(['\ufeff'+lines.map(x=>x.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),href=URL.createObjectURL(blob),link=document.createElement('a');link.href=href;link.download='직원근태-'+data.month+'-'+target+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(href),1000);}
  return {open,leave,dispose};
 }
 g.ClinicAttendance={mount};
})(window);
