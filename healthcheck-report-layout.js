/* Locally hosted pagination: patient content and images never leave this window. */
(()=>{
 'use strict';
 const settings=JSON.parse(document.getElementById('report-settings').textContent),template=document.getElementById('report-source'),pages=document.getElementById('report-pages');
 const printButton=document.querySelector('[data-print]'),retry=document.querySelector('[data-rebuild]'),status=document.querySelector('.print-state'),include=document.querySelector('[data-include-guides]');
 const pdfButton=document.querySelector('[data-report-pdf]'),pdfStatus=document.querySelector('[data-report-pdf-status]'),monochrome=document.querySelector('[data-report-mono]');
 const guideOptions=document.querySelector('[data-guide-options]'),photoOptions=document.querySelector('[data-photo-options]'),mode=document.querySelector('[data-report-mode]');
 const toolbar=document.querySelector('.print-tools'),viewport=pages.closest('.report-viewport');
 const zoomButtons=[...document.querySelectorAll('[data-report-view]')],panHint=document.querySelector('[data-report-pan-hint]');
 const sheetWidth=210*96/25.4;
 let previewMode='fit';
 let engine=null,cssPromise=null,busy=false,queued=false,revision=0,comparisonTimer=null;
 const guideChoices=[],photoChoices=new Map();
 const pdfScripts=new Map();
 let downloading=false;
 const isReady=()=>document.body.dataset.reportReady==='true';
 const syncPdfButton=()=>{if(pdfButton)pdfButton.disabled=downloading||!isReady();};
 const setStatus=(text,error=false)=>{status.textContent=text;status.classList.toggle('print-error',error);syncPdfButton();};
 function setPdfStatus(text,error=false){
  pdfStatus.hidden=false;
  pdfStatus.textContent=text;
  pdfStatus.classList.toggle('print-error',error);
 }
 function loadPdfScript(url,globalName){
  if(window[globalName])return Promise.resolve(window[globalName]);
  if(!pdfScripts.has(url)){
   pdfScripts.set(url,new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const finish=()=>{
     clearTimeout(timer);
     script.remove();
     if(window[globalName])resolve(window[globalName]);
     else reject(Error('PDF 다운로드 기능을 불러오지 못했습니다. 다시 시도해주세요.'));
    };
    const timer=setTimeout(finish,20000);
    script.onload=script.onerror=finish;
    script.src=url;
    document.head.append(script);
   }).catch(error=>{pdfScripts.delete(url);throw error;}));
  }
  return pdfScripts.get(url);
 }
 async function downloadReport(){
  if(downloading||!isReady())return;
  const report=window.reportLayout,gray=!!monochrome?.checked;
  const current=()=>isReady()&&window.reportLayout===report&&!!monochrome?.checked===gray;
  const changed='보고서 구성이 바뀌었습니다. 최신 미리보기를 확인하고 다시 다운로드해주세요.';
  downloading=true;syncPdfButton();
  setPdfStatus('PDF를 준비하고 있습니다.');
  try{
   const [renderer,P]=await Promise.all([
    loadPdfScript(settings.pdfScript,'CarestepHealthcheckPDF'),
    loadPdfScript(new URL('pdf-lib-1.17.1.min.js',settings.assetBase).href,'PDFLib')
   ]);
   if(!current())throw Error(changed);
   const bytes=await renderer.create(P,{
    pages,fontUrl:new URL('pretendard-variable-1.3.9.woff2',settings.assetBase).href,
    title:document.title,monochrome:gray,current,
    progress:(page,total)=>{pdfStatus.textContent='PDF 준비 중 · '+page+'/'+total+'쪽';}
   });
   if(!current())throw Error(changed);
   const link=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
   link.href=url;link.download=settings.pdfFileName;link.hidden=true;
   document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   setPdfStatus('PDF 다운로드를 시작했습니다 · '+report.pages+'쪽');
  }catch(error){
   const message=error instanceof Error&&/[가-힣]/.test(error.message)?error.message:'PDF를 다운로드하지 못했습니다. 다시 시도해주세요.';
   setPdfStatus(message,true);
  }finally{downloading=false;syncPdfButton();}
 }
 function checkbox(label,key){const wrapper=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=true;input.dataset.guideChoice=key;wrapper.append(input,document.createTextNode(' '+label));guideOptions.append(wrapper);input.addEventListener('change',()=>{mode.value='custom';schedule();});return input;}
 for(const [partIndex,part] of [...template.content.querySelectorAll('[data-report-appendix=true]')].entries()){
  const cards=part.querySelector('.bcs-grid')?[]:[...part.querySelectorAll('.lab-guide,.exam-guide')];
  for(const [i,card] of (cards.length?cards:[part]).entries()){
   const key='guide-'+partIndex+'-'+i;card.dataset.guideKey=key;
   const label=card.querySelector('h3,h2')?.textContent||'일반 안내';guideChoices.push({key,input:checkbox(label,key)});
  }
 }
 if(!guideChoices.length){include.checked=false;include.disabled=true;guideOptions.textContent='추가할 일반 검사 안내가 없습니다.';}
 for(const gallery of template.content.querySelectorAll('[data-gallery]')){
  const figures=[...gallery.querySelectorAll('figure')];if(!figures.length)continue;
  const wrapper=document.createElement('label'),select=document.createElement('select');select.dataset.featuredKind=gallery.dataset.gallery;
  wrapper.append(document.createTextNode((figures[0].querySelector('img')?.alt||'사진').replace(/\s+\d+$/,'')+' 대표 '),select);
  for(const figure of figures){const option=document.createElement('option');option.value=figure.dataset.photoId;option.textContent=(figure.querySelector('figcaption')?.textContent||'사진').slice(0,90);select.append(option);}
  select.addEventListener('change',schedule);photoOptions.append(wrapper);photoChoices.set(gallery.dataset.gallery,select);
 }
 if(!photoChoices.size)photoOptions.hidden=true;
 include.addEventListener('change',()=>{mode.value=include.checked?'custom':'concise';guideOptions.querySelectorAll('input').forEach(x=>x.disabled=!include.checked);schedule();});
 mode.addEventListener('change',()=>{include.checked=!['concise','summary'].includes(mode.value)&&guideChoices.length>0;guideOptions.querySelectorAll('input').forEach(x=>{x.disabled=!include.checked;if(mode.value==='detailed')x.checked=true;});schedule();});
 guideOptions.querySelectorAll('input').forEach(x=>x.disabled=!include.checked);
 document.querySelector('[data-photo-layout]').addEventListener('change',schedule);
 monochrome?.addEventListener('change',e=>{pages.style.filter=e.target.checked?'grayscale(1)':'';});
 retry.addEventListener('click',()=>{cssPromise=null;schedule();});
 printButton.addEventListener('click',()=>{if(document.body.dataset.reportReady==='true')window.print();});
 pdfButton?.addEventListener('click',downloadReport);
 for(const button of zoomButtons)button.addEventListener('click',()=>setPreviewMode(button.dataset.reportView));
 window.addEventListener('resize',fitScreen);
 const updateToolbarHeight=()=>document.documentElement.style.setProperty('--report-toolbar-height',toolbar.offsetHeight+'px');
 new ResizeObserver(updateToolbarHeight).observe(toolbar);
 updateToolbarHeight();
 function setPreviewMode(next,keepPosition=true){
  if(next===previewMode)return;
  const readingTop=Math.max(0,toolbar.getBoundingClientRect().bottom)+10;
  const sheet=keepPosition&&!busy&&window.scrollY>0
   ?[...pages.querySelectorAll('.pagedjs_page')].find(page=>page.getBoundingClientRect().bottom>readingTop)
   :null;
  const previous=sheet?.getBoundingClientRect();
  previewMode=next;
  for(const button of zoomButtons)button.setAttribute('aria-pressed',String(button.dataset.reportView===next));
  fitScreen();
  if(next==='fit'&&viewport)viewport.scrollLeft=0;
  if(previous?.height){
   const current=sheet.getBoundingClientRect();
   const offset=readingTop-previous.top;
   const newOffset=offset<0?offset:offset*current.height/previous.height;
   const nextTop=Math.max(0,toolbar.getBoundingClientRect().bottom)+10;
   window.scrollBy({top:current.top+newOffset-nextTop,behavior:'instant'});
  }
 }
 function fitScreen(){
 const width=viewport?.clientWidth||document.documentElement.clientWidth;
 const scale=previewMode==='enlarged'?1.25:Math.min(1,width/sheetWidth);
 document.documentElement.style.setProperty('--report-zoom',String(scale));
 if(panHint)panHint.hidden=previewMode!=='enlarged'||scale*sheetWidth<=width;
 if(viewport){
  if(panHint&&!panHint.hidden)viewport.tabIndex=0;
  else viewport.removeAttribute('tabindex');
 }
 // Transform the finished dental pages instead of reflowing rounded table rows with CSS zoom.
 const dental=!!pages.querySelector('.dental-diagram'),sheet=pages.querySelector('.pagedjs_pages');
 pages.classList.toggle('dental-scaled',dental);
 if(dental&&sheet&&pages.getAttribute('aria-busy')!=='true'){
  pages.style.setProperty('--dental-scale',String(scale));
  pages.style.width=(sheet.offsetWidth*scale)+'px';pages.style.height=(sheet.offsetHeight*scale)+'px';
 }else{pages.style.width='';pages.style.height='';}
}
 // Review-only overrides stay in this window; no chart data is sent or overwritten.
 const summaryEdits=new Map(),comparisonChoices=[],comparisonGroups=new Map();
 let summaryEditing=false,originalView=null,comparisonChangesPending=false;
 const summaryBox=document.querySelector('[data-summary-options]'),comparisonBox=document.querySelector('[data-comparison-options]');
 const search=document.querySelector('[data-comparison-search]'),searchStatus=document.querySelector('[data-comparison-search-status]');
 const comparisonFilter=document.querySelector('[data-comparison-filter]');
 const review=document.querySelector('.report-review-options'),returnButton=document.querySelector('[data-comparison-return]');
 const reportNavigation=document.querySelector('[data-report-navigation]');
 const reportReturn=document.querySelector('[data-report-navigation-return]');
 const reportTocReturn=document.querySelector('[data-report-navigation-toc]');
 const reportSteps=document.querySelector('[data-report-navigation-steps]');
 const reportPrev=document.querySelector('[data-report-previous]'),reportNext=document.querySelector('[data-report-next]');
 const reportVisits=new Map();
 let reportVisit=null,reportVisitNumber=0,reportHeading=null,returningToReport=false;
 const reviewOptions=review.querySelector('.report-options'),comparisonTools=search.closest('[data-comparison-tools]');
 const selectedToggle=document.querySelector('[data-selected-comparisons]'), selectedPanel=document.querySelector('[data-selected-comparison-panel]');
 const selectedList=selectedPanel.querySelector('ul'),selectedEmpty=selectedPanel.querySelector('p');
 const missing=document.querySelector('[data-report-missing]');if(missing&&settings.missing?.length)missing.textContent='출력 전 정보 확인: '+settings.missing.join(' · ');
 const reviewToggle=review.querySelector(':scope>summary');
 const normalized=value=>String(value||'').trim().replace(/\s+/g,' ');
 const planFields={
  summary:[['finding'],['meaning','소견의 의미']],
  management:[['action']],
  followup:[['timing'],['tests','예정 검사·진료']]
 };
 const comparisonTypes={only:'관리 항목에만 있음',condition:'적용 조건 다름',different:'내용 다름'};
 const planLine=/^(목표|실천 방법|관찰 항목|적용 조건|시행 조건|목적|권고 시점|조기 상담 기준|예정 검사·진료)\s*[:：]\s*(\S.*)$/;
 const scopeLabels=['관찰 항목','적용 조건','시행 조건'];
 const conditionLabels=[...scopeLabels,'권고 시점','조기 상담 기준'];
 const summaryChoices=new Map(),printedChoices=new Map();

 function contentToCompare(current,proposed,field){
  if(normalized(current)===normalized(proposed))return null;
  if(!current)return {type:'only',addition:proposed};
  const separator=field==='summary'?/\r?\n\s*\r?\n/:/\r?\n/;
  const original=current.split(separator).map(value=>value.trim()).filter(Boolean);
  const additions=proposed.split(separator).map(value=>value.trim()).filter(Boolean);
  if(field==='summary'){
   let shared=0;
   while(shared<original.length&&shared<additions.length&&normalized(original[shared])===normalized(additions[shared]))shared++;
   if(shared===additions.length)return null;
   return {type:shared===original.length?'only':'different',addition:additions.slice(shared).join('\n\n')};
  }
  const previousLines=original.map(line=>line.match(planLine));
  const nextLines=additions.map(line=>line.match(planLine));
  const values=lines=>lines.filter(Boolean).map(([,label,value])=>[label,normalized(value)]);
  const previous=new Map(values(previousLines)),next=new Map(values(nextLines));
  const scoped=scopeLabels.some(label=>previous.has(label)!==next.has(label));
  const changedCondition=conditionLabels.some(label=>previous.has(label)&&next.has(label)&&previous.get(label)!==next.get(label));
  // Preserve each instruction's scope when conditions change or the lines cannot be paired safely.
  if(scoped||changedCondition)return {type:'condition',addition:proposed};
  if(previous.size!==original.length||next.size!==additions.length)return {type:'different',addition:proposed};
  const changed=nextLines.filter(([,label,value])=>previous.get(label)!==normalized(value));
  if(!changed.length)return null;
  const type=changed.some(([,label])=>previous.has(label))?'different':'only';
  return {type,addition:changed.map(([line])=>line).join('\n')};
 }

 for(const heading of template.content.querySelectorAll('[data-management-issue]')){
  const part=heading.closest('.report-part'),title=part.dataset.reportTitle;
  const details=new Map([...part.querySelectorAll('[data-management-detail]')].map(node=>[node.dataset.managementDetail,node.querySelector('p').textContent.trim()]));
  for(const block of part.querySelectorAll('[data-report-plan-field]')){
   const field=block.dataset.reportPlanField;
   const labels=planFields[field];
   const main=details.get(labels[0][0]);
   const proposed=labels.flatMap(([key,label])=>{
    const value=details.get(key);
    if(!value||label&&normalized(value)===normalized(main))return [];
    return [label?label+': '+value:value];
   }).join(field==='summary'?'\n\n':'\n');
   if(!proposed)continue;
   const current=[...block.querySelectorAll('[data-report-prose-source]')].map(node=>node.dataset.reportProseSource).join('\n\n');
   const comparison=contentToCompare(current,proposed,field);
   if(!comparison)continue;
   const {type,addition}=comparison;
   const issueId=heading.dataset.managementIssue,key='comparison-'+comparisonChoices.length;
   const option=document.createElement('fieldset'),legend=document.createElement('legend');
   const currentLabel=document.createElement('strong'),currentText=document.createElement('pre');
   const proposedLabel=document.createElement('strong'),proposedText=document.createElement('pre');
   const row=document.createElement('label'),input=document.createElement('input'),location=document.createElement('a');
   const category=block.querySelector('h3').textContent;
   legend.textContent=category+' · '+comparisonTypes[type];
   currentLabel.textContent='현재 보고서';
   currentText.textContent=current||'이 관리 항목에 연결된 문단이 없습니다.';
   location.className='report-comparison-location';location.hidden=true;
   proposedLabel.textContent=addition===proposed?'관리 항목 내용':'아직 반영되지 않은 내용';
   proposedText.textContent=addition;
   input.type='checkbox';input.dataset.comparisonChoice=key;
   row.append(input,document.createTextNode(' 이번 보고서에 반영'));
   option.append(legend,currentLabel,currentText,location,proposedLabel,proposedText,row);
   let group=comparisonGroups.get(issueId);
   if(!group){
    const section=document.createElement('section'),name=document.createElement('h3');
    section.className='report-comparison-group';name.textContent=title;
    name.id='report-comparison-topic-'+comparisonGroups.size;
    section.setAttribute('aria-labelledby',name.id);
    section.append(name);comparisonBox.append(section);
    group={section,choices:[]};comparisonGroups.set(issueId,group);
   }
   group.section.append(option);
   const choice={
    key,field:option,legend,input,location,category,type,addition,target:block.id,current,
    topic:title,firstLine:addition.trim().split(/\r?\n/,1)[0],
    searchText:normalized([title,legend.textContent,category.replace(/\s/g,''),field==='summary'?'종합소견':'',current,addition].join(' ')).toLowerCase()
   };
   const summaryField={summary:'finding',management:'action',followup:'timing'}[field];
   summaryChoices.set(issueId+'|'+summaryField,choice);
   printedChoices.set(key,choice);
   group.choices.push(choice);comparisonChoices.push(choice);
   location.addEventListener('click',event=>{
    event.preventDefault();
    const target=pages.querySelector('#'+CSS.escape(choice.target));
    if(target)showComparisonTarget(choice,target,false);
   });
   input.addEventListener('change',scheduleComparisonBuild);
  }
 }
 if(comparisonChoices.length){
  comparisonTools.hidden=false;
  selectedToggle.hidden=false;
  for(const option of comparisonFilter.options){
   if(!option.value)continue;
   const count=comparisonChoices.filter(choice=>choice.type===option.value).length;
   option.textContent=comparisonTypes[option.value]+' · '+count+'건';
   option.hidden=count===0;
  }
  comparisonFilter.addEventListener('change',filterComparisons);
  search.addEventListener('input',filterComparisons);filterComparisons();
 }else comparisonBox.textContent='비교할 관리 항목 내용이 없습니다.';
 reviewToggle.textContent='출력 전 확인'+(comparisonChoices.length?' · 내용 비교 '+comparisonChoices.length+'건':'')+(settings.missing?.length?' · 정보 확인 '+settings.missing.length+'개':'');

 function cardExcerpt(value){
  const text=value.trim().replace(/\s*\n\s*/g,' · ');
  return text.length<=140?text:'상세 내용 참조';
 }
 for(const cell of template.content.querySelectorAll('[data-management-summary]')){
  const key=cell.dataset.managementSummary,choice=summaryChoices.get(key);
  const baseline=choice?cardExcerpt(choice.current):cell.textContent;
  const label=document.createElement('label'),input=document.createElement('textarea');
  label.textContent=cell.dataset.summaryLabel;input.value=baseline;input.maxLength=8000;input.dataset.summaryEdit=key;input.rows=2;
  label.append(input);summaryBox.append(label);summaryEdits.set(key,input);
  const original=document.createElement('details'),title=document.createElement('summary'),text=document.createElement('pre');
  title.textContent='원문 확인';text.textContent=choice?choice.current||'연결된 문단이 없습니다.':cell.dataset.summaryOriginal;
  original.append(title,text);summaryBox.append(original);
  input.addEventListener('input',()=>{summaryEditing=true;document.body.dataset.reportReady='false';printButton.disabled=true;setStatus('요약 문구를 편집하고 있습니다. 입력을 마치고 다른 곳을 누르면 반영됩니다.');});
  input.addEventListener('blur',()=>{if(summaryEditing){summaryEditing=false;schedule();}});
  const reset=document.createElement('button');reset.type='button';reset.textContent='원래 요약 복원';reset.dataset.summaryReset=key;
  reset.addEventListener('click',()=>{input.value=baseline;summaryEditing=false;schedule();});summaryBox.append(reset);
 }
 if(!summaryEdits.size)summaryBox.textContent='의료진이 확인한 관리 항목이 있으면 요약 문구를 다듬을 수 있습니다.';

 function checkedComparisons(){return comparisonChoices.filter(choice=>choice.input.checked);}
 function renderSelectedComparisons(selected){
  selectedToggle.textContent='반영 선택 '+selected.length+'개 '+(selectedPanel.hidden?'보기':'접기');
  if(selectedPanel.hidden)return;
  selectedEmpty.hidden=selected.length>0;
  selectedList.replaceChildren(...selected.map((choice,index)=>{
   const item=document.createElement('li'), heading=document.createElement('strong');
   const firstLine=document.createElement('p'),link=document.createElement('a'),remove=document.createElement('button');
   heading.textContent=choice.topic+' · '+choice.category+' · '+comparisonTypes[choice.type];
   firstLine.textContent=choice.firstLine;firstLine.id='report-selected-'+choice.key;
   link.dataset.viewComparison=choice.key;
   link.addEventListener('click',event=>{
    event.preventDefault();
    if(choice.printed)showComparisonTarget(choice,choice.printed.target,true);
   });
   remove.type='button';remove.dataset.removeComparison=choice.key;remove.textContent='반영 취소';
   remove.setAttribute('aria-label','반영 취소 · '+heading.textContent);
   remove.setAttribute('aria-describedby',firstLine.id);
   remove.addEventListener('click',()=>{
    choice.input.checked=false;
    scheduleComparisonBuild();
    const controls=selectedList.querySelectorAll('[data-remove-comparison]');
    (controls[index]||controls[index-1]||selectedToggle).focus();
   });
   item.append(heading,firstLine,link,remove);
   return item;
  }));
  updateSelectedLinks();
 }

 function updateSelectedLinks(){
  for(const choice of checkedComparisons()){
   const link=selectedList.querySelector('[data-view-comparison="'+choice.key+'"]');
   if(!link)continue;
   const printed=document.body.dataset.reportReady==='true'?choice.printed:null;
   link.textContent=printed?'본문에서 보기 · '+printed.page+'쪽':'쪽수 확인 중';
   if(printed){
    link.href='#'+printed.target.id;
    link.setAttribute('aria-label',link.textContent+' · '+choice.topic+' · '+choice.category);
   }else{
    link.removeAttribute('href');link.removeAttribute('aria-label');
   }
  }
 }
 function toggleSelectedPanel(open){
  selectedPanel.hidden=!open;
  selectedToggle.setAttribute('aria-expanded',String(open));
  renderSelectedComparisons(checkedComparisons());
 }
 selectedToggle.addEventListener('click',()=>toggleSelectedPanel(selectedPanel.hidden));
 selectedPanel.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();toggleSelectedPanel(false);selectedToggle.focus();}
 });

 function filterComparisons(){
  const query=normalized(search.value).toLowerCase().split(' ').filter(Boolean);
  const filter=comparisonFilter.value;
  let count=0;
  for(const {section,choices} of comparisonGroups.values()){
   for(const choice of choices){
    choice.field.hidden=(!!filter&&choice.type!==filter)||!query.every(word=>choice.searchText.includes(word));
   }
   const visible=choices.filter(choice=>!choice.field.hidden).length;
   section.hidden=!visible;count+=visible;
  }
  searchStatus.textContent=count?'비교 대상 '+count+'개'+(query.length||filter?' · 전체 '+comparisonChoices.length+'개':''):'검색 조건에 맞는 비교 항목이 없습니다.';
 }

 function clearComparisonTarget(){
  if(!originalView)return;
  originalView.target.removeAttribute('data-original-view');
  originalView.target.removeAttribute('tabindex');
  originalView=null;returnButton.hidden=true;
 }

 function showComparisonTarget(choice,target,selected){
  if(document.body.dataset.reportReady!=='true')return;
  clearComparisonTarget();
  originalView={choice,target,query:search.value,filter:comparisonFilter.value,selected};
  updateReportNavigation();
  if(!selectedPanel.hidden)toggleSelectedPanel(false);
  review.open=false;returnButton.hidden=false;
  returnButton.textContent=(selected?'선택 목록':'비교 목록')+'으로 돌아가기 · Esc';
  target.setAttribute('data-original-view','');
  target.tabIndex=-1;target.focus({preventScroll:true});
  if(viewport)viewport.scrollLeft=0;
  window.scrollBy({top:target.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom-12,behavior:'instant'});
 }

 function returnToComparison(){
  if(!originalView)return;
  const {choice,query,filter,selected}=originalView;
  clearComparisonTarget();
  updateReportNavigation();
  if(selected){
   toggleSelectedPanel(true);
   const link=selectedList.querySelector('[data-view-comparison="'+choice.key+'"][href]');
   (link||selectedToggle).focus();
   return;
  }
  review.open=true;
  if(choice.field.hidden){search.value=query;comparisonFilter.value=filter;filterComparisons();}
  const control=choice.location.hasAttribute('href')?choice.location:choice.input;
  // The search stays pinned inside this pane. Restore the start of the candidate below it.
  choice.field.querySelectorAll('pre').forEach(text=>{text.scrollTop=0;});
  const visibleTop=reviewOptions.getBoundingClientRect().top+reviewOptions.clientTop+comparisonTools.offsetHeight+8;
  reviewOptions.scrollTop+=choice.legend.getBoundingClientRect().top-visibleTop;
  control.focus({preventScroll:true});
 }
 returnButton.addEventListener('click',returnToComparison);

 const reportLinkSelector='.toc-link[href],.management-page-link[href],[data-report-card-title]';
 const reportHref=control=>control.dataset.reportCardTitle||control.getAttribute('href');
 const matchingReportLinks=(selector,href)=>[...pages.querySelectorAll(selector)].filter(control=>reportHref(control)===href);

 function detailHeading(href){
  const target=pages.querySelector('#'+CSS.escape(href.slice(1)));
  return target?.matches('.part-title')?target:target?.closest('.report-part')?.querySelector('.part-title');
 }

 function neighboringSections(){
  if(!reportVisit||document.body.dataset.reportReady!=='true')return [];
  const currentHeading=detailHeading(reportVisit.href);
  const section=currentHeading?.closest('.report-part');
  if(!section)return [];
  const group=section.dataset.reportGroup;
  const fromCard=reportVisit.origin.selector!=='.toc-link';
  const byTopic=section.hasAttribute('data-report-topic');
  // The summary is a list. Step through linked cards, topics, or items in the same exam or guide group.
  if(!fromCard&&!byTopic&&group==='plan')return [];
  const selector=fromCard?'.management-page-link[href]':byTopic?'.toc-topic .toc-link[href]':'.toc-link[href]';
  const hrefs=[...new Set([...pages.querySelectorAll(selector)].map(reportHref))];
  const entries=hrefs.map(href=>({href,heading:detailHeading(href)}))
   .filter(({heading})=>heading?.closest('.report-part')?.dataset.reportGroup===group);
  const current=entries.findIndex(({heading})=>heading===currentHeading);
  return current<0?[]:[entries[current-1],entries[current+1]];
 }

 function stepsBackToToc(){
  let steps=1;
  for(let visit=reportVisit;visit;visit=visit.parent,steps++)if(visit.origin.selector==='.toc-link')return steps;
  return 0;
 }

 function updateReportNavigation(){
  if(!reportReturn)return;
  const show=!!reportVisit&&!originalView;
  if(reportNavigation)reportNavigation.hidden=!show;
  reportReturn.hidden=!show;
  reportReturn.disabled=returningToReport;
  if(show)reportReturn.textContent=reportVisit.origin.selector==='.toc-link'?'보던 목차로 돌아가기':'보던 카드로 돌아가기';
  if(reportTocReturn){
   reportTocReturn.hidden=!show||stepsBackToToc()<=1;
   reportTocReturn.disabled=returningToReport;
  }
  if(reportSteps){
   const [previous,next]=show?neighboringSections():[];
   reportSteps.hidden=!previous&&!next;
   for(const [button,entry] of [[reportPrev,previous],[reportNext,next]]){
    button.disabled=!entry||returningToReport;
    button.title=entry?.heading.textContent||'';
   }
  }
 }

 function focusReportHeading(heading){
  reportHeading?.removeAttribute('tabindex');
  reportHeading=heading;
  updateReportNavigation();
  heading.tabIndex=-1;heading.focus({preventScroll:true});
  viewport.scrollLeft=0;
  window.scrollBy({top:heading.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom-12,behavior:'instant'});
 }

 function openReportDetail(event){
  if(!reportReturn||returningToReport||event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  const control=event.target.closest(reportLinkSelector);
  if(!control||document.body.dataset.reportReady!=='true')return;
  const href=reportHref(control),heading=detailHeading(href);
  if(!heading)return;
  event.preventDefault();
  const selector=control.matches('.toc-link')?'.toc-link':control.matches('.management-page-link')?'.management-page-link':'[data-report-card-title]';
  const origin={control,selector,href,index:matchingReportLinks(selector,href).indexOf(control),mode:previewMode,
   left:viewport.scrollLeft,gap:control.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom};
  // A new link after going back replaces any discarded forward entries.
  for(const id of reportVisits.keys())if(id>(reportVisit?.id||0))reportVisits.delete(id);
  const id=++reportVisitNumber;
  history.pushState({reportVisit:id},'',href);
  reportVisit={id,href,parent:reportVisit,origin};
  reportVisits.set(id,reportVisit);
  clearComparisonTarget();
  focusReportHeading(heading);
 }

 function stepToReportSection(index){
  const entry=neighboringSections()[index];
  if(!entry||returningToReport)return;
  history.replaceState(history.state,'',entry.href);
  reportVisit.href=entry.href;
  focusReportHeading(entry.heading);
 }

 function restoreReportOrigin({control,selector,href,index,mode,left,gap}){
  setPreviewMode(mode,false);
  const links=control.isConnected?[]:matchingReportLinks(selector,href);
  const source=control.isConnected?control:links[index]||links[0];
  if(!source){pages.querySelector('.toc-link')?.focus();return;}
  viewport.scrollLeft=left;
  const bounds=viewport.getBoundingClientRect(),rect=source.getBoundingClientRect();
  if(rect.right<=bounds.left||rect.left>=bounds.right)viewport.scrollLeft+=rect.left-bounds.left-12;
  source.focus({preventScroll:true});
  const visibleTop=toolbar.getBoundingClientRect().bottom;
  const visibleGap=Math.max(10,Math.min(gap,innerHeight-visibleTop-source.getBoundingClientRect().height-10));
  window.scrollBy({top:source.getBoundingClientRect().top-visibleTop-visibleGap,behavior:'instant'});
 }

 function returnToReportOrigin(steps=1){
  if(!reportVisit||returningToReport||steps<1)return;
  returningToReport=true;updateReportNavigation();
  history.go(-steps);
 }
 reportReturn?.addEventListener('click',()=>returnToReportOrigin());
 reportTocReturn?.addEventListener('click',()=>returnToReportOrigin(stepsBackToToc()));
 reportPrev?.addEventListener('click',()=>stepToReportSection(0));
 reportNext?.addEventListener('click',()=>stepToReportSection(1));
 pages.addEventListener('click',openReportDetail);
 window.addEventListener('popstate',event=>{
  const destination=reportVisits.get(event.state?.reportVisit)||null;
  if(destination===reportVisit)return;
  // Returning past a card visit restores the earlier list that was actually requested.
  let departed=reportVisit;
  while(departed&&departed.parent!==destination)departed=departed.parent;
  reportVisit=destination;returningToReport=false;
  reportHeading?.removeAttribute('tabindex');reportHeading=null;
  clearComparisonTarget();updateReportNavigation();
  requestAnimationFrame(()=>{
   if(reportVisit!==destination)return;
   if(departed){restoreReportOrigin(departed.origin);return;}
   const heading=destination&&detailHeading(destination.href);
   if(heading)focusReportHeading(heading);
  });
 });
 pages.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  if(originalView){event.preventDefault();returnToComparison();}
  else if(reportVisit){event.preventDefault();returnToReportOrigin();}
 });


 function updateComparisonLocations(rendered){
  for(const choice of comparisonChoices)choice.printed=null;
  for(const node of pages.querySelectorAll('[data-comparison-included]')){
   if(!node.textContent.trim())continue;
   const choice=printedChoices.get(node.dataset.comparisonIncluded);
   if(!choice||choice.printed)continue;
   node.id='report-added-'+choice.key;
   choice.printed={target:node,page:rendered.indexOf(node.closest('.pagedjs_page'))+1};
  }
  for(const choice of comparisonChoices){
   const target=choice.current?pages.querySelector('#'+CSS.escape(choice.target)):null;
   const number=target?rendered.indexOf(target.closest('.pagedjs_page'))+1:0;
   if(!number){
    choice.location.hidden=true;choice.location.removeAttribute('href');continue;
   }
   choice.location.hidden=false;choice.location.href='#'+choice.target;
   choice.location.textContent='현재 보고서의 '+choice.category+' · '+number+'쪽';
  }
 }

 function source(balanceStarts,headingStarts,additions){
  const root=document.createElement('div');root.append(template.content.cloneNode(true));
  const selected=new Set(additions);
  for(const cell of root.querySelectorAll('[data-management-summary]')){
   const key=cell.dataset.managementSummary,choice=summaryChoices.get(key);
   const baseline=summaryEdits.get(key).value.trim();
   const addition=selected.has(choice)?'추가 반영: '+cardExcerpt(choice.addition):'';
   cell.textContent=[baseline,addition].filter(Boolean).join(' · ')||(choice&&!choice.current?'반영된 내용 없음':'상세 페이지에서 확인');
  }

  for(const choice of additions){
   const target=root.querySelector('#'+CSS.escape(choice.target));
   const article=document.createElement('article'),text=document.createElement('p');
   article.className='report-problem';
   article.dataset.comparisonIncluded=choice.key;
   text.className='report-added-plan';
   text.textContent=choice.addition;
   article.append(text);target?.append(article);
  }
  for(const data of root.querySelectorAll('[data-management-detail]'))data.remove();
  for(const field of root.querySelectorAll('[data-report-plan-field]')){
   if(!field.querySelector('.report-problem p:not(.plan-topic)'))field.remove();
  }
  for(const anchor of root.querySelectorAll('[data-management-issue]')){
   const part=anchor.closest('.report-part');
   if(part.querySelector('[data-report-plan-field]'))continue;
   for(const link of root.querySelectorAll('a[href="#'+CSS.escape(anchor.id)+'"]')){
    if(link.matches('[data-management-ref]'))link.remove();
    else{link.removeAttribute('href');link.textContent='—';link.setAttribute('aria-label','반영한 상세 문단 없음');}
   }
   part.remove();
  }

  for(const article of root.querySelectorAll('.report-problem'))if(!article.querySelector('p:not(.plan-topic)'))article.remove();
  for(const block of root.querySelectorAll('.report-legacy-block,.report-linked-prose,[data-report-legacy=true]')){
   if(!block.querySelector('.report-problem'))block.remove();
  }
  if(mode.value==='summary'){root.querySelectorAll('.report-part:not([data-report-summary=true])').forEach(x=>x.remove());root.querySelectorAll('.report-part').forEach(x=>x.dataset.compact='true');}
  if(!include.checked)root.querySelectorAll('[data-report-appendix=true]').forEach(x=>x.remove());
  else{
   for(const choice of guideChoices)if(!choice.input.checked)root.querySelector('[data-guide-key="'+choice.key+'"]')?.remove();
   for(const part of root.querySelectorAll('[data-report-appendix=true]'))if(!part.matches('[data-guide-key]')&&!part.querySelector('[data-guide-key]'))part.remove();
  }
  // Preserve image identity, caption and inclusion. Only the printed order/size changes.
  for(const gallery of root.querySelectorAll('[data-gallery]')){
   const figures=[...gallery.querySelectorAll('figure')],featured=photoChoices.get(gallery.dataset.gallery)?.value;
   gallery.replaceChildren();
   let photoNumber=0;
   const addRow=(list,isFeatured=false)=>{const row=document.createElement('div');row.className='photo-row'+(isFeatured?' featured':'');for(const figure of list){const label=(figure.dataset.photoKind||'사진')+(isFeatured?' · 대표 영상':' '+(++photoNumber));figure.querySelector('figcaption b').textContent=label;figure.querySelector('img').alt=label;}row.append(...list);gallery.append(row);};
   if(document.querySelector('[data-photo-layout]').value==='featured'){
    const i=figures.findIndex(x=>x.dataset.photoId===featured);if(i>=0)addRow(figures.splice(i,1),true);
   }
   for(let i=0;i<figures.length;i+=2)addRow(figures.slice(i,i+2));
  }

  root.querySelectorAll('table').forEach((table,i)=>{table.dataset.printTable=String(i);table.querySelectorAll('tbody tr').forEach((row,j)=>{row.dataset.printRow=i+'-'+j;if(balanceStarts.has(row.dataset.printRow))row.classList.add('report-balance-start');});});
  for(const part of root.querySelectorAll('.report-part:not(.report-cover-page):not(.report-contents-page)')){
   const bodies=[...part.querySelectorAll('p:not(.plan-topic)')];bodies.forEach((body,i)=>body.dataset.flowBody=part.dataset.reportPart+'-body-'+i);
    part.querySelectorAll('.report-problem h3,.report-problem h4,.report-problem .plan-topic,.plan-section-title,.report-note h3').forEach((heading,i)=>{
    const target=bodies.find(body=>!!(heading.compareDocumentPosition(body)&Node.DOCUMENT_POSITION_FOLLOWING));if(!target)return;
    heading.dataset.flowHeading=part.dataset.reportPart+'-heading-'+i;heading.dataset.flowTarget=target.dataset.flowBody;
    if(headingStarts.has(heading.dataset.flowHeading))heading.classList.add('report-heading-start');
   });
  }
  const rows=root.querySelector('[data-toc-rows]'),headings=[...root.querySelectorAll('.part-title')];
  headings.forEach((heading,i)=>{heading.dataset.sectionNumber=String(i+1).padStart(2,'0');});
  const groupLabels={plan:'검진 소견 및 관리 계획',exam:'상세 검사 결과',guide:'참고 안내'};
  let previousGroup='',previousTopic=false;
  const addGroup=(className,title)=>{
   const row=document.createElement('tr'),cell=document.createElement('td');
   row.className=className;cell.textContent=title;row.append(cell);rows.append(row);
  };
  if(rows)for(const heading of headings){
   const part=heading.closest('.report-part'),group=part.dataset.reportGroup,topic=part.hasAttribute('data-report-topic');
   if(group!==previousGroup)addGroup('toc-group',groupLabels[group]||'보고서');
   if(topic&&!previousTopic)addGroup('toc-subgroup','항목별 소견 및 관리 계획');
   previousGroup=group;previousTopic=topic;
   const row=document.createElement('tr'),cell=document.createElement('td'),link=document.createElement('a');
   const label=document.createElement('span'),number=document.createElement('span');
   if(topic)row.className='toc-topic';
   link.className='toc-link';link.setAttribute('href','#'+heading.id);
   label.className='toc-label';label.textContent=heading.textContent;
   number.className='toc-page';number.textContent='—';
   link.append(label,number);cell.append(link);row.append(cell);rows.append(row);
  }
  if(!headings.length)root.querySelector('.report-toc')?.remove();
  return root;
 }
 // Every management item uses the same card. Measure only to paginate long text.
 function prepareManagementCards(root,css){
  const tables=[...root.querySelectorAll('.management-table')];if(!tables.length)return;
  const host=document.createElement('div'),shadow=host.attachShadow({mode:'closed'}),style=document.createElement('style');
  host.setAttribute('aria-hidden','true');
  host.style.cssText='position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  const box=settings.contentBox||{widthMm:180,heightMm:263};
  style.textContent=css+'\n*{box-sizing:border-box}.report-part{width:'+box.widthMm+'mm;margin:0}';
  shadow.append(style);document.body.append(host);
  const boundaries=(text,max)=>{
   const sentences=[...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(text)].map(s=>s.index+s.segment.length).filter(end=>end<=max);
   const words=[...text.matchAll(/\s+/g)].map(m=>m.index+m[0].length).filter(end=>end<=max);
   const candidates=sentences.length?sentences:words,target=text.length-max<max*.35?Math.floor(text.length/2):max;
   return candidates.length?candidates.reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a):max;
  };
  try{
   const ruler=document.createElement('div');ruler.style.height=box.heightMm+'mm';shadow.append(ruler);
   const pageHeight=ruler.getBoundingClientRect().height;ruler.remove();
   for(const table of tables){
    const part=document.createElement('section');part.className='report-part';shadow.append(part);
    const range=document.createRange();range.selectNodeContents(table.closest('.report-part'));range.setEndBefore(table);part.append(range.cloneContents());
    // The leading overview can occupy its own pages before the cards.
    part.querySelectorAll('.cover-summary,.cover-actions,.report-coverage,.report-prior').forEach(node=>node.remove());
    const output=document.createDocumentFragment();
    for(const row of table.querySelectorAll('tbody tr')){
     const wide=table.cloneNode(false);wide.classList.add('management-wide-table');
     const head=document.createElement('thead'),headRow=document.createElement('tr'),heading=document.createElement('th');
     heading.scope='col';const headingBox=document.createElement('div');headingBox.className='management-wide-heading';
     for(const node of row.cells[0].children)headingBox.append(node.cloneNode(true));
     headingBox.append(row.querySelector('.management-page-link').cloneNode(true));heading.append(headingBox);headRow.append(heading);head.append(headRow);
     const wideBody=document.createElement('tbody'),full=document.createElement('tr'),content=document.createElement('td');full.append(content);wideBody.append(full);wide.append(head,wideBody);
     const originals=[...row.querySelectorAll('[data-management-summary]')].map((cell,index)=>{
      const field=document.createElement('div');field.className='management-summary-field';
      const label=document.createElement('strong');label.className='management-summary-label';label.textContent=['핵심 소견','실천할 일','재검·예정 검사'][index];
      const value=document.createElement('p');for(const attr of cell.attributes)if(attr.name.startsWith('data-'))value.setAttribute(attr.name,attr.value);
      value.textContent=cell.textContent;field.append(label,value);content.append(field);return value.textContent;
     });
     part.append(wide);
     const leadHeight=wide.getBoundingClientRect().top-host.getBoundingClientRect().top;
     const limit=pageHeight-leadHeight-head.getBoundingClientRect().height-8;
     const fullHeight=full.getBoundingClientRect().height;
     if(fullHeight>limit){
      wide.dataset.managementOverflow='true';
      // Balance fragments so a short final instruction does not get a page alone.
      const fragmentLimit=Math.min(limit,fullHeight/Math.ceil(fullHeight/limit)+40);
      const blank=full.cloneNode(true);
      for(const value of blank.querySelectorAll('[data-management-summary]')){value.textContent='';value.parentElement.hidden=true;}
      let chunk=blank.cloneNode(true);wideBody.replaceChildren(chunk);
      const fragments=[],set=(index,text)=>{const value=chunk.querySelectorAll('[data-management-summary]')[index];value.textContent=text;value.parentElement.hidden=!text.trim();};
      const finish=()=>{fragments.push(chunk.cloneNode(true));chunk=blank.cloneNode(true);wideBody.replaceChildren(chunk);};
      for(const [index,original] of originals.entries()){
       let text=original;
       while(text){
        set(index,text);if(chunk.getBoundingClientRect().height<=fragmentLimit){text='';break;}
        const chars=Array.from(text);let low=0,high=chars.length;
        while(low<high){const mid=Math.ceil((low+high)/2);set(index,chars.slice(0,mid).join(''));if(chunk.getBoundingClientRect().height<=fragmentLimit)low=mid;else high=mid-1;}
        if(!low){
         set(index,'');
         if(![...chunk.querySelectorAll('[data-management-summary]')].some(x=>x.textContent.trim()))throw Error('관리 요약의 한 줄을 배치하지 못했습니다. 출력 문구를 확인해 주세요.');
         finish();continue;
        }
        const end=boundaries(text,chars.slice(0,low).join('').length);
        set(index,text.slice(0,end));text=text.slice(end);finish();
       }
      }
      if([...chunk.querySelectorAll('[data-management-summary]')].some(x=>x.textContent))fragments.push(chunk.cloneNode(true));
      wideBody.replaceChildren(...fragments);
      for(const [i,fragment] of fragments.entries())if(i)fragment.classList.add('management-summary-continuation');
     }
     // Remove unused fields so continued pages cannot show misleading empty labels.
     for(const field of wide.querySelectorAll('.management-summary-field[hidden]'))field.remove();
     output.append(wide);
    }
    [...output.children].forEach((item,i)=>{item.dataset.printTable=table.dataset.printTable+'-summary-'+i;item.querySelectorAll('tbody tr').forEach((row,j)=>row.dataset.printRow=item.dataset.printTable+'-'+j);});
    table.replaceWith(output);part.remove();
   }
  }finally{host.remove();}
 }
 async function assets(root){
  if(!window.PagedModule?.Previewer)throw Error('페이지 구성 파일을 불러오지 못했습니다. 보고서를 다시 열어주세요.');
  await Promise.all([400,600,700].map(weight=>document.fonts.load(weight+' 11pt CarestepReport')));await document.fonts.ready;
  if(!document.fonts.check('400 11pt CarestepReport'))throw Error('출력 글꼴을 불러오지 못했습니다. 다시 준비를 눌러주세요.');
  await Promise.all([...root.querySelectorAll('img')].map(async img=>{try{await img.decode();}catch{if(img.alt==='병원 로고'){img.remove();return;}throw Error('출력 사진을 불러오지 못했습니다. 보고서를 다시 열어주세요.');}}));
  cssPromise??=fetch(settings.css,{credentials:'same-origin'}).then(async r=>{if(!r.ok)throw Error('출력 서식을 불러오지 못했습니다.');const text=await r.text();if(!text.includes('.report-part'))throw Error('출력 서식이 올바르지 않습니다.');return text;});
  return await cssPromise;
 }
 function clean(){if(engine){engine.chunker.removePages();engine.chunker.pagesArea?.remove();engine.chunker.pageTemplate?.remove();engine.polisher.styleEl?.remove();engine.polisher.inserted?.forEach(s=>s.remove());engine=null;}pages.replaceChildren();}
 async function build(){
  if(busy){queued=true;return;}busy=true;queued=false;const token=++revision;
  const additions=checkedComparisons();
  document.body.dataset.reportReady='false';pages.setAttribute('aria-busy','true');printButton.disabled=true;retry.hidden=true;
  setStatus(comparisonChangesPending?comparisonProgress(additions.length):'글꼴·사진·목차를 준비하고 있습니다.');
  try{
   let flow,rendered,expected;const balanceStarts=new Set(),headingStarts=new Set();
   for(let pass=0;pass<3;pass++){
   const root=source(balanceStarts,headingStarts,additions),css=await assets(root);
   if(queued||comparisonTimer!==null)return;
   prepareManagementCards(root,css);clean();// Measure complete containers so incremental layout cannot skip later rows.
   engine=new window.PagedModule.Previewer({maxChars:Number.MAX_SAFE_INTEGER});
   expected=new Map();root.querySelectorAll('h1,h2,h3,h4,p,li,th,td,dt,dd,figcaption,.patient-block>strong,.report-meta>span').forEach((node,i)=>{if(node.closest('.report-toc')||node.querySelector('[data-management-page]'))return;node.dataset.printCheck=String(i);expected.set(String(i),node.textContent.replace(/\s+/g,''));});
   // Restore a continuation table's header before measuring the next overflow.
   engine.chunker.hooks.layout.register(rendered=>{
    for(const table of rendered.querySelectorAll('table[data-split-from][data-print-table]')){
     const original=engine.chunker.source.querySelector('table[data-print-table="'+table.dataset.printTable+'"]');
     if(!table.querySelector('thead')){const head=original?.querySelector('thead');if(head)table.insertBefore(head.cloneNode(true),table.firstChild);}
     if(table.classList.contains('dental-result-table')&&!table.querySelector('colgroup')){const columns=original?.querySelector('colgroup');if(columns)table.insertBefore(columns.cloneNode(true),table.firstChild);}
    }
   });
   const styles={};styles[settings.css]=css+'\n'+document.getElementById('report-page-style').textContent;
   flow=await engine.preview(root,[styles],pages);
   for(const page of flow.pages)page.removeListeners();
   if(queued||comparisonTimer!==null)return;
   rendered=[...pages.querySelectorAll('.pagedjs_page')];if(!rendered.length||flow.total!==rendered.length)throw Error('페이지 수를 확인하지 못했습니다.');
   let relayout=false;
   // A sparse final table fragment borrows rows only from the same table.
   // Pick a balanced height from the preceding fragment; keep row values and order intact.
   const tables=new Map();for(const table of pages.querySelectorAll('.lab-table')){const key=table.dataset.printTable;if(!tables.has(key))tables.set(key,[]);tables.get(key).push(table);}
   for(const fragments of tables.values()){
    if(fragments.length<2)continue;const last=fragments.at(-1),previous=fragments.at(-2),tail=[...last.querySelectorAll('.lab-result')],before=[...previous.querySelectorAll('.lab-result')];
    if(!tail.length||tail.length>2||before.length<6)continue;
    const rows=[...before,...tail],height=rows.reduce((n,row)=>n+row.getBoundingClientRect().height,0);let accumulated=0,start=rows.length-1;
    while(start>1&&accumulated<height/2){accumulated+=rows[start].getBoundingClientRect().height;start--;}
    start++;let row=rows[start];if(!before.includes(row))continue;
    if(row.previousElementSibling?.classList.contains('lab-group-row'))row=row.previousElementSibling;
    if(!balanceStarts.has(row.dataset.printRow)){balanceStarts.add(row.dataset.printRow);relayout=true;}
   }
   const targets=new Set();for(const heading of pages.querySelectorAll('[data-flow-heading]')){
    const target=heading.dataset.flowTarget;if(targets.has(target))continue;targets.add(target);
    const body=pages.querySelector('[data-flow-body="'+target+'"]');
    if(body&&heading.closest('.pagedjs_page')!==body.closest('.pagedjs_page')&&!headingStarts.has(heading.dataset.flowHeading)){headingStarts.add(heading.dataset.flowHeading);relayout=true;}
   }
   if(!relayout||pass===2)break;
   }
   if(pages.querySelectorAll('.report-cover-page').length!==1)throw Error('표지 정보를 한 장에 배치하지 못했습니다. 병원·환자 정보를 확인해 주세요.');
   // A new section must never share the preceding section's final sheet.
   const started=new Set();for(const part of pages.querySelectorAll('.report-part')){const key=part.dataset.reportPart;if(started.has(key))continue;started.add(key);if(part.dataset.newPage==='true'&&part.closest('.pagedjs_page').querySelector('.report-part')!==part)throw Error('목차·항목의 새 페이지 구분을 확인하지 못해 출력을 중단했습니다.');}
   // Put the section name in the reserved margin, never over the report content.
   for(const page of rendered){const part=page.querySelector('.report-part'),title=part?.dataset.reportTitle;if(part&&part.dataset.reportPart!=='0'&&!part.querySelector('.part-title,.report-toc')&&title){const margin=page.querySelector('.pagedjs_margin-top-left .pagedjs_margin-content');if(margin){margin.dataset.continuation=title+' · 계속';page.dataset.continuation=title;}}}
   const toc=[];
   for(const link of pages.querySelectorAll('.toc-link')){
    const id=link.getAttribute('href').slice(1),heading=pages.querySelector('[id="'+id+'"]'),page=heading?.closest('.pagedjs_page'),n=rendered.indexOf(page)+1;
    if(!n)throw Error('목차의 페이지를 확인하지 못했습니다.');link.querySelector('.toc-page').textContent=String(n);toc.push({title:heading.textContent,page:n,id});
   }
   for(const link of pages.querySelectorAll('.management-page-link[href],[data-management-ref][href]')){const id=link.getAttribute('href').slice(1),target=pages.querySelector('[id="'+CSS.escape(id)+'"]');const n=rendered.indexOf(target?.closest('.pagedjs_page'))+1;if(!n)throw Error('관리 항목의 상세 페이지를 확인하지 못했습니다.');link.querySelector('[data-management-page]').textContent=String(n);}
    updateComparisonLocations(rendered);
    const actual=new Map();for(const node of pages.querySelectorAll('[data-print-check]'))actual.set(node.dataset.printCheck,(actual.get(node.dataset.printCheck)||'')+node.textContent.replace(/\s+/g,''));
   for(const [key,value] of expected)if(value&&!(actual.get(key)||'').includes(value)){throw Error('내용 누락이 확인되어 출력을 중단했습니다. 다시 준비를 눌러주세요.');}
   for(const area of pages.querySelectorAll('.pagedjs_page_content')){
    const box=area.getBoundingClientRect(),walker=document.createTreeWalker(area,NodeFilter.SHOW_TEXT),range=document.createRange();let node;
    while((node=walker.nextNode()))for(const token of node.textContent.matchAll(/\S+/g)){
     range.setStart(node,token.index);range.setEnd(node,token.index+token[0].length);
     for(const rect of range.getClientRects())if(rect.width&&rect.height&&(rect.left<box.left-3||rect.right>box.right+3||rect.top<box.top-3||rect.bottom>box.bottom+3)){throw Error('페이지 밖으로 벗어나는 내용이 있어 출력을 중단했습니다. 다시 준비를 눌러주세요.');}
    }
   }
   if(summaryEditing){pages.setAttribute('aria-busy','false');fitScreen();setStatus('요약 문구를 편집하고 있습니다. 입력을 마치고 다른 곳을 누르면 반영됩니다.');return;}
   comparisonChangesPending=false;
   if(reportReturn)for(const card of pages.querySelectorAll('.management-wide-heading')){
    const title=card.querySelector(':scope>strong'),link=card.querySelector('.management-page-link[href]');
    if(!title||!link)continue;
    // Overlay the existing title in preview without changing the printed card.
    const button=document.createElement('button');button.type='button';
    button.dataset.reportCardTitle=link.getAttribute('href');
    button.setAttribute('aria-label',title.textContent+' 상세 보기');
    title.append(button);
   }
   window.reportLayout={revision:token,pages:rendered.length,toc};document.body.dataset.reportReady='true';pages.setAttribute('aria-busy','false');printButton.disabled=false;fitScreen();
   updateReportNavigation();
   updateSelectedLinks();
   setStatus('출력 준비 완료 · '+rendered.length+'쪽'+(comparisonChoices.length?' · 추가 반영 '+additions.length+'건 · 미반영 '+(comparisonChoices.length-additions.length)+'건':''));
  }catch(e){if(!queued&&comparisonTimer===null){clean();setStatus(e.message||'출력 준비에 실패했습니다. 다시 준비를 눌러주세요.',true);retry.hidden=false;pages.setAttribute('aria-busy','false');}}
  finally{busy=false;if(queued&&comparisonTimer===null)void build();}
 }
 function schedule(){clearTimeout(comparisonTimer);comparisonTimer=null;document.body.dataset.reportReady='false';printButton.disabled=true;updateSelectedLinks();void build();}
 function comparisonProgress(count){return '추가 반영 '+count+'건 · 미리보기에 반영 중';}
 function scheduleComparisonBuild(){
  clearTimeout(comparisonTimer);document.body.dataset.reportReady='false';printButton.disabled=true;
  comparisonChangesPending=true;
  const selected=checkedComparisons();
  renderSelectedComparisons(selected);setStatus(comparisonProgress(selected.length));
  comparisonTimer=setTimeout(schedule,300);
 }
 fitScreen();void build();
})();
