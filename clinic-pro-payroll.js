(function(g){
 'use strict';
 const key=value=>String(value??'').normalize('NFKC').replace(/[\s·]/g,'').trim();
 const aliases=new Map(Object.entries({
  근로소득세:'소득세',지방세:'지방소득세',주민세:'지방소득세',건강보험료:'건강보험',
  국민연금보험료:'국민연금',고용보험료:'고용보험',장기요양보험:'장기요양보험료',
  노인장기요양보험료:'장기요양보험료',지급액계:'지급합계',공제액계:'공제합계',
  세전총액:'지급합계',실지급액:'차인지급액',실수령액:'차인지급액'
 }));
 const canonical=value=>aliases.get(key(value))||key(value);
 const periodColumns=['귀속','귀속연월','귀속년월','귀속월','급여대상월','급여대상연월','급여월','대상월'];
 const numberColumns=['사원번호','직원번호','사번'];
 const systemColumns=new Set(['성명','이름','직원명',...numberColumns,'입사일','퇴사일','직급','부서','지급일','지급합계','공제합계','차인지급액','',...periodColumns]);
 const periodPattern=String.raw`(?:(\d{4})\s*(?:년\s*|[./-]\s*|(?=\d{2}(?!\d)))(1[0-2]|0?[1-9])(?!\d)(?:\s*월(?:\s*분)?)?|(?<!\d)(1[0-2]|0?[1-9])\s*월(?:\s*분)?)`;
 const labeledPeriod=new RegExp(String.raw`(?:귀\s*속\s*(?:(?:연|년)\s*월|월)?|급\s*여\s*(?:대\s*상\s*)?(?:연\s*)?월|대\s*상\s*(?:연\s*)?월)\s*[:：]?\s*`+periodPattern,'g');
 const titledPeriod=new RegExp(periodPattern+String.raw`\s*(?:근로\s*소득\s*)?급\s*여\s*대\s*장`,'g');
 const periodValue=new RegExp('^'+periodPattern+'$');
 const periodFromMatch=([,year,month,monthOnly])=>(year||'-')+'-'+(month||monthOnly).padStart(2,'0');
 function headingPeriods(lines){
  return lines.flatMap(line=>{
   const heading=line.normalize('NFKC').trim();
   return [...heading.matchAll(labeledPeriod),...heading.matchAll(titledPeriod)].map(periodFromMatch);
  });
 }
 function uniquePeriods(periods){
  const unique=[...new Set(periods)].sort();
  return unique.filter(period=>!period.startsWith('--')||!unique.some(other=>!other.startsWith('--')&&other.endsWith(period.slice(1))));
 }
 function amount(value){
  const str=String(value??'').trim();
  if(!str||str==='-')return null;
  const normalized=str.replace(/^\(([0-9,]+)\)$/,'-$1').replace(/[,\s원₩]/g,'').replace(/−/g,'-');
  if(!/^-?\d+$/.test(normalized)||!Number.isSafeInteger(Number(normalized))||Math.abs(Number(normalized))>10000000000)
   throw Error('숫자로 읽을 수 없는 급여 금액이 있습니다.');
  return Number(normalized);
 }
 function summedTotals(source){
  const sum=kind=>source[kind].reduce((total,line)=>total+line.amount,0);
  const gross=sum('earnings'),deducted=sum('deductions');
  return {'지급합계':gross,'공제합계':deducted,'차인지급액':gross-deducted};
 }
 function importTotals(row){
  return Object.entries(summedTotals(row)).flatMap(([label,read])=>{
   const source=row.totals[label]??null;
   return source===read?[]:[{label,source,read,gap:source===null?null:source-read}];
  });
 }
 function fieldKind(label){
  const labelKey=canonical(label);
  if(systemColumns.has(labelKey))return '';
  return /공제|연금|보험|요양|세액|소득세|지방세|연말정산|주민세|원천징수/.test(labelKey)?'deductions':'earnings';
 }
 function entry(name,raw){
  const fields={earnings:[],deductions:[]},totals={};
  for(const {label,value} of raw){
   const field=canonical(label),kind=fieldKind(field),n=amount(value);
   if(n===null)continue;
   if(kind)fields[kind].push({name:field,amount:n});
   else if(['지급합계','공제합계','차인지급액'].includes(field))totals[field]=n;
  }
  if(!fields.earnings.length&&!fields.deductions.length)throw Error('직원별 지급·공제 금액을 찾을 수 없습니다.');
  const sums=summedTotals(fields);
  return {name:name.trim(),...fields,totals,needsReview:Object.keys(totals).some(k=>sums[k]!==totals[k])};
 }
 function cells(text,separator){
  const out=[];let row=[],cell='',inQuote=false;
  const close=()=>{row.push(cell.trim());cell='';};
  for(let i=0;i<text.length;i++){
   const ch=text[i];
   if(ch==='"'){
    if(inQuote&&text[i+1]==='"'){cell+='"';i++;}
    else inQuote=!inQuote;
   }else if(ch===separator&&!inQuote)close();
   else if(ch==='\n'&&!inQuote){close();if(row.some(Boolean))out.push(row);row=[];}
   else if(ch!=='\r')cell+=ch;
  }
  if(inQuote)throw Error('파일의 따옴표와 구분 기호를 확인해주세요.');
  close();if(row.some(Boolean))out.push(row);return out;
 }
 function parseTable(text){
  if(typeof text!=='string'||text.length>140000)throw Error('급여대장 표의 크기를 확인해주세요.');
  const separator=text.includes('\t')?'\t':',',rows=cells(text.replace(/^\uFEFF/,''),separator);
  const header=rows.findIndex(v=>v.some(h=>['성명','이름','직원명'].includes(key(h))));
  if(header<0)throw Error('성명과 지급·공제 항목이 있는 머리글을 포함해주세요.');
  const names=rows[header],index=names.findIndex(h=>['성명','이름','직원명'].includes(key(h)));
  const extract=rows.slice(header+1).filter(r=>r[index]&&!/^(합계|총계|소계)$/.test(key(r[index])));
  if(!extract.length||extract.length>300)throw Error('급여대장의 직원 행을 확인해주세요.');
  const periods=headingPeriods(rows.slice(0,header).map(row=>row.join(' ')));
  const periodIndexes=names.flatMap((label,i)=>periodColumns.includes(key(label))?[i]:[]);
  const numberIndex=names.findIndex(label=>numberColumns.includes(key(label)));
  const entries=extract.map((row,i)=>{
   if(row.length>names.length)throw Error('열 수가 일치하지 않습니다. 쉼표가 있는 금액은 따옴표로 묶거나 탭으로 구분해주세요.');
   let periodIssue=false;
   for(const i of periodIndexes){
    const value=key(row[i]),match=periodValue.exec(value);
    if(match)periods.push(periodFromMatch(match));
    else if(value)periodIssue=true;
   }
   const values=names.flatMap((label,i)=>fieldKind(label)||['지급합계','공제합계','차인지급액'].includes(canonical(label))?[{label,value:row[i]}]:[]);
   return {...entry(row[index],values),rowNumber:i+1,employeeNumber:row[numberIndex]||'',periodIssue};
  });
  return {rows:entries,periods:uniquePeriods(periods)};
 }
 function groupPdfItems(items){
  const rows=[];
  for(const item of items){
   if(!item.str?.trim()||!item.transform)continue;
   const [,,,,x,y]=item.transform;
   let row=rows.find(r=>Math.abs(r.y-y)<1.0);
   if(!row){row={y,parts:[]};rows.push(row);}
   row.parts.push({x,text:item.str.trim()});
  }
  return rows.sort((a,b)=>b.y-a.y).map(row=>row.parts.sort((a,b)=>a.x-b.x));
 }
 // Text PDF layout with employee number and name on the first line, allowance and
 // deduction headings above two reconciliation lines. Reconcile printed totals.
 function parsePdfPage(items){
  const rows=groupPdfItems(items),header=rows.findIndex(r=>r.some(x=>key(x.text)==='사원번호')&&r.some(x=>key(x.text)==='성명'));
  if(header<0)return {rows:[],periods:[]};
  const head=rows[header],nameAt=head.find(x=>key(x.text)==='성명').x;
  const start=head.find(x=>canonical(x.text)==='기본급')?.x;
  const deduction=head.find(x=>canonical(x.text)==='국민연금' || canonical(x.text)==='건강보험')?.x;
  if(!start||!deduction)throw Error('PDF의 기본급·보험료 머리글을 확인해주세요.');
  const endHeader=rows.findIndex((r,i)=>i>header&&r.some(x=>canonical(x.text)==='지급합계')&&r.some(x=>canonical(x.text)==='차인지급액'));
  if(endHeader<0||endHeader-header>4)throw Error('지원되는 급여대장 형식인지 확인하거나 표를 복사해서 붙여넣어주세요.');
  const source=rows.slice(endHeader+1);
  const nameOf=r=>r.filter(x=>x.x>=nameAt-2&&x.x<start-4).map(x=>x.text).join(' ').trim();
  const rowStart=r=>r.some(x=>x.x<nameAt-8&&/^[\d-]+$/.test(key(x.text)))&&!!nameOf(r);
  const starts=source.map((r,i)=>rowStart(r)?i:-1).filter(i=>i>=0);
  const read=(r,from,to)=>r.filter(x=>x.x>=from-2 && x.x<to-2).map(x=>x.text).join('');
  function rawValues(headers,line,{allowEmpty=false}={}){
   return headers.flatMap((h,i)=>{
    const field=canonical(h.text),value=read(line,h.x,headers[i+1]?.x??Infinity);
    if(!value&&allowEmpty)return [];
    if(!fieldKind(field)&&!['지급합계','공제합계','차인지급액'].includes(field))return [];
    if(/[\s]+/.test(h.text)&&field.startsWith('연말정산')&&value)
     throw Error('여러 열을 합친 연말정산 항목이 있습니다. 표를 복사하거나 CSV로 대조해주세요.');
    return [{label:field,value}];
   });
  }
  const numberAt=head.find(x=>key(x.text)==='사원번호').x;
  const entries=starts.map((index,i)=>{
   const first=source[index],next=source[index+1]??[],last=source[index+2]??[];
   const base=rawValues(head.filter(x=>x.x>=start),first,{allowEmpty:true});
   const second=rawValues(rows[endHeader-1].filter(x=>x.x>=deduction-15),next,{allowEmpty:true});
   const third=rawValues(rows[endHeader].filter(x=>canonical(x.text)==='지급합계'||x.x>=deduction-15),last,{allowEmpty:true});
   const row={...entry(nameOf(first),[...base,...second,...third]),rowNumber:i+1,employeeNumber:read(first,numberAt,nameAt)};
   if(!['지급합계','공제합계','차인지급액'].every(k=>Object.hasOwn(row.totals,k)))row.needsReview=true;
   return row;
  });
  return {rows:entries,periods:headingPeriods(rows.slice(0,header).map(row=>row.map(part=>part.text).join(' ')))};
 }
 function compare(imported,local,manual={},confirmed=[],paused=[]){
  const people=new Map(local.map(person=>[person.id,person]));
  const byNumber=new Map();
  for(const row of imported){
   const number=employeeNumber(row);
   if(number)byNumber.set(number,(byNumber.get(number)||0)+1);
  }
  const matches=imported.map((row,i)=>{
   const name=key(row.name),number=employeeNumber(row),rememberable=!!number&&number.length<=60&&byNumber.get(number)===1;
   const matchesIdentity=item=>item.number===number&&item.sourceName===name;
   const sourceLink=confirmed.find(matchesIdentity);
   const link=rememberable?sourceLink:null;
   const pausedFrom=number?paused.find(matchesIdentity)?.pausedMonth:null;
   const person=people.get(sourceLink?.personId);
   const nameCorrection=person&&person.name!==sourceLink.personName?{link:sourceLink,person}:null;
   const remembered=link&&person&&person.stored!==false&&!nameCorrection?person:null;
   const candidates=local.filter(item=>key(item.name)===name);
   const suggestion=candidates.length===1&&imported.filter(item=>key(item.name)===name).length===1?candidates[0]:null;
   const explicitlySelected=Object.hasOwn(manual,i);
   const selected=explicitlySelected?people.get(manual[i])??null:remembered??(nameCorrection?null:suggestion);
   const reusing=!!selected&&selected.id===remembered?.id;
   const accountantSource={number:number.length<=60?number:'',sourceName:name.length<=100?name:'',
    expectedPersonId:sourceLink?.personId||'',expectedPersonName:sourceLink?.personName||''};
   return {index:i,row,selected,mismatch:[],rememberable,savedLink:link,pausedFrom,accountantSource,nameCorrection,remembered:reusing,rememberedFrom:reusing?link.confirmedMonth:null,
    verified:!pausedFrom&&!nameCorrection&&!!selected&&(explicitlySelected||reusing)};
  });
  const linked=new Map();
  for(const {selected} of matches)if(selected)linked.set(selected.id,(linked.get(selected.id)||0)+1);
  for(const match of matches){
   const {row,selected,mismatch}=match;
   match.duplicate=!!selected&&linked.get(selected.id)>1;
   if(!selected||match.duplicate||selected.stage==='미작성')continue;
   for(const kind of ['earnings','deductions']){
    const group=lines=>{const map=new Map();for(const {name,amount} of lines){const k=canonical(name);map.set(k,(map.get(k)||0)+amount);}return map;};
    const a=group(row[kind]),b=group(selected[kind]);
    for(const label of new Set([...a.keys(),...b.keys()])){
     const accountant=a.get(label)??null,clinic=b.get(label)??null;
     if(accountant!==clinic)mismatch.push({kind,label,accountant,clinic});
    }
   }
   const a={...summedTotals(row),...row.totals},b=summedTotals(selected);
   for(const label of Object.keys(a))if(a[label]!==b[label])mismatch.push({kind:'total',label,accountant:a[label],clinic:b[label]});
  }
  const unlinked=local.filter(person=>person.stage!=='미작성'&&!linked.has(person.id));
  return {matches,unlinked};
 }
 const kinds=['earnings','deductions'];
 function importProblem(row){
  if(row.periodIssue)return '원본 직원 행의 급여 대상 월을 확인해주세요.';
  if(!row.earnings.length||row.needsReview||importTotals(row).length)return '원본의 지급·공제·실지급 합계를 확인해주세요.';
  if(row.earnings.some(line=>line.amount<0)||row.totals['차인지급액']<0)return '지급액 또는 실지급액이 음수인 항목은 직접 확인해주세요.';
  for(const kind of kinds){
   const lines=row[kind],names=lines.map(line=>canonical(line.name));
   if(lines.length>30||names.some(name=>!name||name.length>80)||new Set(names).size!==names.length)return '이름이 겹치거나 입력 한도를 넘는 항목을 확인해주세요.';
  }
  return '';
 }
 function draftImport(row,prior,employer=''){
  const draft={employer:prior?.employer??employer,payDate:prior?.payDate||'',note:prior?.note||'',
   pendingDeductions:prior?.pendingDeductions||[],earnings:prior?.earnings||[],deductions:prior?.deductions||[],estimateActive:false};
  const differences=[];
  let requiresChoice=false;
  for(const kind of kinds){
   const before=draft[kind]??[],source=row[kind],byName=new Map(before.map(line=>[canonical(line.name),line]));
   if(byName.size!==before.length)return {problem:'기존 초안에 이름이 같은 항목이 있습니다. 초안에서 항목을 구분해주세요.'};
   const originalKeys=new Set(source.map(line=>canonical(line.name)));
   for(const line of source){
    const name=canonical(line.name),stored=byName.get(name);
    if(stored?.amount===line.amount)continue;
    if(prior)requiresChoice=true;
    differences.push({key:kind+'|'+name,kind,name:stored?.name||line.name,current:stored?.amount??null,incoming:line.amount});
   }
   for(const [name,line] of byName){
    if(!originalKeys.has(name)&&line.amount!==0){
     requiresChoice=true;
     differences.push({key:kind+'|'+name,kind,name:line.name,current:line.amount,incoming:null});
    }
   }
  }
  return {differences,requiresChoice,makeDraft(selected){
   if(!selected.size)return null;
   const updated={...draft};
   for(const kind of kinds){
    const rows=new Map((draft[kind]||[]).map(line=>[canonical(line.name),line]));
    for(const change of differences){
     if(change.kind!==kind||!selected.has(change.key))continue;
     const key=canonical(change.name);
     if(change.incoming===null)rows.delete(key);
     else rows.set(key,{name:change.name,amount:change.incoming,calculation:'세무사 급여대장'});
    }
    if(rows.size>30)throw Error('지급·공제는 각각 30개까지 저장할 수 있습니다.');
    updated[kind]=[...rows.values()];
   }
   if(!updated.earnings.length||updated.earnings.reduce((n,x)=>n+x.amount,0)<updated.deductions.reduce((n,x)=>n+x.amount,0))throw Error('선택한 항목의 지급·공제 합계를 확인해주세요.');
   return updated;
  }};
 }
 const employeeNumber=row=>String(row.employeeNumber||'').normalize('NFKC').trim();
 function samePayrollRow(first,second){
  if(!first||!second)return first===second;
  const values=row=>[
   key(row.name),employeeNumber(row),!!row.needsReview,!!row.periodIssue,
   row.earnings.map(({name,amount})=>JSON.stringify([canonical(name),amount])).sort(),
   row.deductions.map(({name,amount})=>JSON.stringify([canonical(name),amount])).sort(),
   Object.entries(row.totals).sort()
  ];
  return JSON.stringify(values(first))===JSON.stringify(values(second));
 }
 function reuseSelections(previous,next,selected){
  const sameName=(a,b)=>key(a.name)===key(b.name);
  const explicit=previous.map((row,i)=>({row,i})).filter(({i})=>Object.hasOwn(selected,i));
  const choices={};
  let retained=0;
  for(const [index,row] of next.entries()){
   const candidates=explicit.filter(x=>sameName(x.row,row));
   if(!candidates.length)continue;
   // Uncertain rows stay unlinked until the manager makes a new choice.
   choices[index]=null;
   const number=employeeNumber(row);
   const match=number?candidates.find(x=>employeeNumber(x.row)===number):
    candidates.find(x=>!employeeNumber(x.row));
   if(!match)continue;
   const clear=number?previous.filter(x=>employeeNumber(x)===number).length===1&&next.filter(x=>employeeNumber(x)===number).length===1:
    previous.filter(x=>sameName(x,row)).length===1&&next.filter(x=>sameName(x,row)).length===1&&samePayrollRow(match.row,row);
   const id=selected[match.i];
   if(clear&&id&&Object.values(selected).filter(value=>value===id).length===1){
    choices[index]=id;retained++;
   }
  }
  return {choices,retained};
 }
 async function readFile(input){
  if(!input||input.size>8*1024*1024)throw Error('8MB 이하의 PDF 또는 CSV 파일을 선택해주세요.');
  const data=new Uint8Array(await input.arrayBuffer());
  if(!/^%PDF-/.test(new TextDecoder().decode(data.subarray(0,5)))){
   let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(data);}catch{text=new TextDecoder('euc-kr').decode(data);}
   return parseTable(text);
  }
  const {getDocument,GlobalWorkerOptions}=await import('./vendor/pdfjs-5.6.205/pdf.min.mjs');
  const dir=new URL('./vendor/pdfjs-5.6.205/',g.location.href);
  GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',dir).href;
  const task=getDocument({data,cMapUrl:new URL('cmaps/',dir).href,cMapPacked:true,useSystemFonts:false,disableFontFace:true,
   isEvalSupported:false,enableXfa:false,useWasm:false,stopAtErrors:true,verbosity:0});
  try{
   const pdf=await task.promise;
   if(pdf.numPages>30)throw Error('급여대장은 30쪽 이내로 나누어 불러와 주세요.');
   const lines=[],periods=[];
   for(let i=1;i<=pdf.numPages;i++){
    const page=parsePdfPage((await (await pdf.getPage(i)).getTextContent()).items);
    lines.push(...page.rows.map(row=>({...row,pageNumber:i})));
    periods.push(...page.periods);
   }
   if(!lines.length)throw Error('급여 표를 읽을 수 없는 PDF입니다. 이미지형 PDF는 표를 복사하거나 CSV로 불러와 주세요.');
   if(lines.length>300)throw Error('직원 300명 이하로 나누어 불러와 주세요.');
   return {rows:lines,periods:uniquePeriods(periods)};
  }finally{await task.destroy();}
 }
 const api={importProblem,importTotals,draftImport,parseTable,parsePdfPage,readFile,compare,reuseSelections,samePayrollRow};
 if(typeof module==='object')module.exports=api;else g.ClinicProPayroll=api;
})(typeof window==='object'?window:globalThis);
