/* Locally hosted pagination: patient content and images never leave this window. */
(()=>{
 'use strict';
 const settings=JSON.parse(document.getElementById('report-settings').textContent),template=document.getElementById('report-source'),pages=document.getElementById('report-pages');
 const printButton=document.querySelector('[data-print]'),retry=document.querySelector('[data-rebuild]'),status=document.querySelector('.print-state'),include=document.querySelector('[data-include-guides]');
 const guideOptions=document.querySelector('[data-guide-options]'),photoOptions=document.querySelector('[data-photo-options]'),mode=document.querySelector('[data-report-mode]');
 const toolbar=document.querySelector('.print-tools'),viewport=pages.closest('.report-viewport');
 const zoomButtons=[...document.querySelectorAll('[data-report-view]')],panHint=document.querySelector('[data-report-pan-hint]');
 const sheetWidth=210*96/25.4;
 let previewMode='fit';
 let engine=null,cssPromise=null,busy=false,queued=false,revision=0,duplicateTimer=null;
 const guideChoices=[],photoChoices=new Map();
 const setStatus=(text,error=false)=>{status.textContent=text;status.classList.toggle('print-error',error);};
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
 document.querySelector('[data-report-mono]')?.addEventListener('change',e=>{pages.style.filter=e.target.checked?'grayscale(1)':'';});
 retry.addEventListener('click',()=>{cssPromise=null;schedule();});
 printButton.addEventListener('click',()=>{if(document.body.dataset.reportReady==='true')window.print();});
 for(const button of zoomButtons)button.addEventListener('click',()=>setPreviewMode(button.dataset.reportView));
 window.addEventListener('resize',fitScreen);
 const updateToolbarHeight=()=>document.documentElement.style.setProperty('--report-toolbar-height',toolbar.offsetHeight+'px');
 new ResizeObserver(updateToolbarHeight).observe(toolbar);
 updateToolbarHeight();
 function setPreviewMode(next){
  if(next===previewMode)return;
  const readingTop=Math.max(0,toolbar.getBoundingClientRect().bottom)+10;
  const sheet=!busy&&window.scrollY>0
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
 const summaryEdits=new Map(),duplicateChoices=[],duplicateGroups=new Map();
 let summaryEditing=false,originalView=null,duplicateChangesPending=false;
 const summaryBox=document.querySelector('[data-summary-options]'),duplicateBox=document.querySelector('[data-duplicate-options]');
 const search=document.querySelector('[data-duplicate-search]'),searchStatus=document.querySelector('[data-duplicate-search-status]');
 const review=document.querySelector('.report-review-options'),returnButton=document.querySelector('[data-duplicate-return]');
 const reviewOptions=review.querySelector('.report-options'),duplicateTools=search.closest('[data-duplicate-tools]');
 const selectedToggle=document.querySelector('[data-selected-duplicates]'), selectedPanel=document.querySelector('[data-selected-duplicate-panel]');
 const selectedList=selectedPanel.querySelector('ul'),selectedEmpty=selectedPanel.querySelector('p');
 const missing=document.querySelector('[data-report-missing]');if(missing&&settings.missing?.length)missing.textContent='출력 전 정보 확인: '+settings.missing.join(' · ');
 const reviewToggle=review.querySelector(':scope>summary');
 for(const cell of template.content.querySelectorAll('[data-management-summary]')){
  const label=document.createElement('label'),input=document.createElement('textarea');label.textContent=cell.dataset.summaryLabel;input.value=cell.textContent;input.maxLength=8000;input.dataset.summaryEdit=cell.dataset.managementSummary;input.rows=2;label.append(input);summaryBox?.append(label);summaryEdits.set(cell.dataset.managementSummary,input);
  const original=document.createElement('details'),title=document.createElement('summary'),text=document.createElement('pre');title.textContent='원문 확인';text.textContent=cell.dataset.summaryOriginal;original.append(title,text);summaryBox?.append(original);
  input.addEventListener('input',()=>{summaryEditing=true;document.body.dataset.reportReady='false';printButton.disabled=true;setStatus('요약 문구를 편집하고 있습니다. 입력을 마치고 다른 곳을 누르면 반영됩니다.');});input.addEventListener('blur',()=>{if(summaryEditing){summaryEditing=false;schedule();}});const reset=document.createElement('button');reset.type='button';reset.textContent='원래 요약 복원';reset.dataset.summaryReset=cell.dataset.managementSummary;summaryBox?.append(reset);reset.addEventListener('click',()=>{input.value=cell.textContent;summaryEditing=false;schedule();});
 }
 if(!summaryEdits.size&&summaryBox)summaryBox.textContent='의료진이 확인한 관리 항목이 있으면 요약 문구를 다듬을 수 있습니다.';
 const normalized=value=>String(value||'').trim().replace(/\s+/g,' ');
 const compactText=value=>value.replace(/\s+/g,'');
 const detailFields={summary:['finding','meaning'],management:['action'],followup:['timing','tests']};
 const primaryLabels={action:'실천 방법',timing:'권고 시점',tests:'예정 검사·진료'};
 const planLabels=new Set(['목표','실천 방법','관찰 항목','목적','권고 시점','조기 상담 기준','예정 검사·진료']);
 const observationLabel='관찰 항목';
 const observationContext=value=>observationLabel+': '+normalized(value);

 function readDetail(detail){
  const body=detail.querySelector('p');
  body.dataset.duplicateOriginal=detail.id;
  const text=body.textContent,lines=[],sections=[],context=[];
  let current,contextLength=0;
  const keepContext=value=>{
   contextLength+=value.length+(context.length?1:0);
   context.push(value);
  };
  for(const line of text.matchAll(/[^\r\n]+/g)){
   if(!line[0].trim())continue;
   const end=line.index+line[0].length;
   const parts=line[0].match(/^\s*([^:：]+?)\s*[:：]\s*(.*)$/);
   if(parts&&planLabels.has(parts[1])){
    current={label:parts[1],contextLength,start:end-parts[2].length,end};
    sections.push(current);
    if(current.label===observationLabel)keepContext(observationContext(parts[2]));
   }else{
    lines.push({contextLength,start:line.index});
    keepContext(normalized(line[0]));
    if(current)current.end=end;
   }
  }
  return {detail,text,lines,sections,context:context.join(' ')};
 }

 function matchingRange(value,label,context,original){
  const {detail,text,lines,sections}=original;
  if(!original.context.startsWith(context))return null;
  if(label){
   const entries=sections.filter(section=>section.label===label);
   if(entries.length){
    if(entries.length!==1)return null;
    const [entry]=entries;
    return entry.contextLength===context.length&&normalized(text.slice(entry.start,entry.end))===value?entry:null;
   }
   if(primaryLabels[detail.dataset.managementDetail]!==label)return null;
  }
  // For plain prose, only take a complete field or its complete text after the same preceding lines.
  if(!context&&normalized(text)===value)return {start:0,end:text.length};
  if(sections.length)return null;
  const line=lines.find(row=>row.contextLength===context.length&&normalized(text.slice(row.start))===value);
  return line?{start:line.start,end:text.length}:null;
 }

 const detailsByIssue=new Map();
 for(const heading of template.content.querySelectorAll('[data-management-issue]')){
  const part=heading.closest('.report-part');
  detailsByIssue.set(heading.dataset.managementIssue,[...part.querySelectorAll('[data-management-detail]')].map(readDetail));
 }
 for(const article of template.content.querySelectorAll('[data-report-management-id]')){
  const allowed=detailFields[article.dataset.reportProseField]||[];
  const details=(detailsByIssue.get(article.dataset.reportManagementId)||[]).filter(({detail})=>allowed.includes(detail.dataset.managementDetail));
  const context=[],paragraphs=[...article.querySelectorAll('p:not(.plan-topic)')];
  for(const [index,node] of paragraphs.entries()){
   const label=node.dataset.reportPlanLabel;
   const value=normalized((label?node.querySelector('span'):null)?.textContent??node.textContent);
   if(!value)continue;
   // A leading observation can qualify a later instruction. Keep it with the remaining plan.
   if(label===observationLabel&&index<paragraphs.length-1){
    context.push(observationContext(value));continue;
   }
   if(node.hasAttribute('data-report-plan-continued'))continue;
   const preceding=context.join(' ');
   const matches=details.flatMap(original=>{
    const range=matchingRange(value,label,preceding,original);
    return range?[{...original,...range}]:[];
   });
   if(!label)context.push(value);
   if(matches.length!==1)continue;
   const [{detail,text,start,end}]=matches;
   const key='duplicate-'+duplicateChoices.length;node.dataset.duplicateKey=key;
   const field=document.createElement('fieldset'),legend=document.createElement('legend'),original=document.createElement('pre');
   const row=document.createElement('label'),input=document.createElement('input'),hint=document.createElement('small'),location=document.createElement('a');
   const part=detail.closest('.report-part'),title=part.dataset.reportTitle;
   const destination=title+' · '+detail.querySelector('h3').textContent;
   const paragraph=(label?node.querySelector('span'):node)?.textContent??node.textContent;
   legend.textContent=label||article.closest('.report-legacy-block')?.querySelector('h3')?.textContent||'설명 문단';
   original.textContent=label?label+': '+paragraph:paragraph;
   input.type='checkbox';input.dataset.duplicateChoice=key;
   row.append(input,document.createTextNode('이번 출력에서 이 중복 문단 생략'));
   location.textContent=destination;hint.append('원문이 남는 위치 · ',location);
   field.append(legend,hint,row,original);
   const issueId=article.dataset.reportManagementId;
   let group=duplicateGroups.get(issueId);
   if(!group){
    const section=document.createElement('section'),heading=document.createElement('h3');
    section.className='report-duplicate-group';heading.textContent=title.replace(/^소견·계획 · /,'');
    heading.id='report-duplicate-topic-'+duplicateGroups.size;
    section.setAttribute('aria-labelledby',heading.id);
    section.append(heading);duplicateBox.append(section);
    group={section,choices:[]};duplicateGroups.set(issueId,group);
   }
   group.section.append(field);
   const choice={
    key,field,legend,original,input,location,destination,target:detail.id,
    topic:group.section.firstElementChild.textContent,firstLine:paragraph.trim().split(/\r\n?|\n/,1)[0],
    searchText:normalized(title+' '+original.textContent).toLowerCase(),
    start:compactText(text.slice(0,start)).length,end:compactText(text.slice(0,end)).length
   };
   group.choices.push(choice);duplicateChoices.push(choice);
   location.addEventListener('click',event=>{event.preventDefault();showOriginal(choice);});
   input.addEventListener('change',scheduleDuplicateBuild);
  }
 }
 if(duplicateChoices.length){
  duplicateTools.hidden=false;
  selectedToggle.hidden=false;
  search.addEventListener('input',filterDuplicates);filterDuplicates();
 }else duplicateBox.textContent='같은 관리 항목의 상세와 완전히 일치하는 중복 문단이 없습니다.';
 reviewToggle.textContent='출력 전 확인'+(duplicateChoices.length?' · 중복 후보 '+duplicateChoices.length+'개':'')+(settings.missing?.length?' · 정보 확인 '+settings.missing.length+'개':'');

 function checkedDuplicates(){return duplicateChoices.filter(choice=>choice.input.checked);}
 function renderSelectedDuplicates(selected){
  selectedToggle.textContent='생략 선택 '+selected.length+'개 '+(selectedPanel.hidden?'보기':'접기');
  if(selectedPanel.hidden)return;
  selectedEmpty.hidden=selected.length>0;
  selectedList.replaceChildren(...selected.map((choice,index)=>{
   const item=document.createElement('li'), heading=document.createElement('strong');
   const firstLine=document.createElement('p'),remove=document.createElement('button');
   heading.textContent=choice.topic+' · '+choice.legend.textContent;
   firstLine.textContent=choice.firstLine;firstLine.id='report-selected-'+choice.key;
   remove.type='button';remove.dataset.removeDuplicate=choice.key;remove.textContent='생략 해제';
   remove.setAttribute('aria-label','생략 해제 · '+heading.textContent);
   remove.setAttribute('aria-describedby',firstLine.id);
   remove.addEventListener('click',()=>{
    choice.input.checked=false;
    scheduleDuplicateBuild();
    const controls=selectedList.querySelectorAll('[data-remove-duplicate]');
    (controls[index]||controls[index-1]||selectedToggle).focus();
   });
   item.append(heading,firstLine,remove);
   return item;
  }));
 }
 function toggleSelectedPanel(open){
  selectedPanel.hidden=!open;
  selectedToggle.setAttribute('aria-expanded',String(open));
  renderSelectedDuplicates(checkedDuplicates());
 }
 selectedToggle.addEventListener('click',()=>toggleSelectedPanel(selectedPanel.hidden));
 selectedPanel.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();toggleSelectedPanel(false);selectedToggle.focus();}
 });

 function filterDuplicates(){
  const query=normalized(search.value).toLowerCase().split(' ').filter(Boolean);
  let count=0;
  for(const {section,choices} of duplicateGroups.values()){
   for(const choice of choices)choice.field.hidden=!query.every(word=>choice.searchText.includes(word));
   const visible=choices.filter(choice=>!choice.field.hidden).length;
   section.hidden=!visible;count+=visible;
  }
  searchStatus.textContent=count?'중복 후보 '+count+'개'+(query.length?' · 전체 '+duplicateChoices.length+'개':''):'검색 조건에 맞는 중복 문단이 없습니다.';
 }

 function showOriginal(choice){
  const href=choice.location.getAttribute('href');
  if(document.body.dataset.reportReady!=='true'||!href)return;
  const target=pages.querySelector('#'+CSS.escape(href.slice(1)));
  if(!target)return;
  if(originalView){
   originalView.target.removeAttribute('data-original-view');
   originalView.target.removeAttribute('tabindex');
  }
  originalView={choice,target,query:search.value};
  if(!selectedPanel.hidden)toggleSelectedPanel(false);
  review.open=false;returnButton.hidden=false;
  target.setAttribute('data-original-view','');
  target.tabIndex=-1;target.focus({preventScroll:true});
  if(viewport)viewport.scrollLeft=0;
  window.scrollBy({top:target.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom-12,behavior:'instant'});
 }

 function returnToCandidate(){
  if(!originalView)return;
  const {choice,target,query}=originalView;
  originalView=null;target.removeAttribute('data-original-view');
  target.removeAttribute('tabindex');returnButton.hidden=true;review.open=true;
  if(choice.field.hidden){search.value=query;filterDuplicates();}
  const control=choice.location.hasAttribute('href')?choice.location:choice.input;
  // The search stays pinned inside this pane. Restore the start of the candidate below it.
  choice.original.scrollTop=0;
  const visibleTop=reviewOptions.getBoundingClientRect().top+reviewOptions.clientTop+duplicateTools.offsetHeight+8;
  reviewOptions.scrollTop+=choice.legend.getBoundingClientRect().top-visibleTop;
  control.focus({preventScroll:true});
 }
 returnButton.addEventListener('click',returnToCandidate);
 pages.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&originalView){event.preventDefault();returnToCandidate();}
 });

 function updateDuplicateLocations(rendered){
  const pageNumbers=new Map(rendered.map((page,index)=>[page,index+1]));
  const originals=new Map();
  for(const node of pages.querySelectorAll('[data-duplicate-original]')){
   const id=node.dataset.duplicateOriginal,value=compactText(node.textContent);
   if(!value)continue;
   const original=originals.get(id)||{length:0,fragments:[]};
   const start=original.length;original.length+=value.length;
   original.fragments.push({node,start,end:original.length,page:pageNumbers.get(node.closest('.pagedjs_page'))});
   originals.set(id,original);
  }
  for(const choice of duplicateChoices){
   const fragments=originals.get(choice.target)?.fragments||[];
   const first=fragments.find(fragment=>fragment.start<=choice.start&&choice.start<fragment.end);
   const last=fragments.find(fragment=>fragment.start<choice.end&&choice.end<=fragment.end);
   if(!first?.page||!last?.page){
    choice.location.removeAttribute('href');choice.location.textContent=choice.destination+' · 쪽수 확인 필요';continue;
   }
   const detail=pages.querySelector('#'+CSS.escape(choice.target));
   const anchor=detail?.closest('.pagedjs_page')===first.node.closest('.pagedjs_page')?detail:first.node;
   if(!anchor.id)anchor.id='report-original-'+choice.key;
   choice.location.href='#'+anchor.id;
   const number=first.page===last.page?first.page:first.page+'~'+last.page;
   choice.location.textContent=choice.destination+' · '+number+'쪽';
  }
 }

 function source(balanceStarts,headingStarts,omissions){
  const root=document.createElement('div');root.append(template.content.cloneNode(true));
  for(const cell of root.querySelectorAll('[data-management-summary]')){const input=summaryEdits.get(cell.dataset.managementSummary);if(input)cell.textContent=input.value.trim()||'상세 페이지에서 확인';}
  for(const key of omissions){
   const node=root.querySelector('[data-duplicate-key="'+key+'"]');
   (node?.closest('.plan-long')||node)?.remove();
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
   part.querySelectorAll('.report-problem h3,.report-problem h4,.report-problem .plan-topic,.plan-section-title,.report-note h3,.management-detail h3').forEach((heading,i)=>{
    const target=bodies.find(body=>!!(heading.compareDocumentPosition(body)&Node.DOCUMENT_POSITION_FOLLOWING));if(!target)return;
    heading.dataset.flowHeading=part.dataset.reportPart+'-heading-'+i;heading.dataset.flowTarget=target.dataset.flowBody;
    if(headingStarts.has(heading.dataset.flowHeading))heading.classList.add('report-heading-start');
   });
  }
  const rows=root.querySelector('[data-toc-rows]'),headings=[...root.querySelectorAll('.part-title')];
  headings.forEach((heading,i)=>{heading.dataset.sectionNumber=String(i+1).padStart(2,'0');});
  let previousGroup='';
  for(const heading of headings){const group=heading.closest('.report-part').dataset.reportGroup;if(rows&&group!==previousGroup){const tr=document.createElement('tr'),td=document.createElement('td');tr.className='toc-group';td.textContent=({plan:'관리 요약·계획',exam:'상세 검사 결과',guide:'참고 안내'})[group]||'보고서';tr.append(td);rows.append(tr);previousGroup=group;}const tr=document.createElement('tr');{const td=document.createElement('td'),a=document.createElement('a'),label=document.createElement('span'),number=document.createElement('span');a.className='toc-link';a.setAttribute('href','#'+heading.id);label.className='toc-label';label.textContent=heading.textContent;number.className='toc-page';number.textContent='—';a.append(label,number);td.append(a);tr.append(td);}if(rows)rows.append(tr);}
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
  const omissions=checkedDuplicates().map(choice=>choice.key);
  document.body.dataset.reportReady='false';pages.setAttribute('aria-busy','true');printButton.disabled=true;retry.hidden=true;
  setStatus(duplicateChangesPending?duplicateProgress(omissions.length):'글꼴·사진·목차를 준비하고 있습니다.');
  try{
   let flow,rendered,expected;const balanceStarts=new Set(),headingStarts=new Set();
   for(let pass=0;pass<3;pass++){
   const root=source(balanceStarts,headingStarts,omissions),css=await assets(root);
   if(queued||duplicateTimer!==null)return;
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
   if(queued||duplicateTimer!==null)return;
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
   for(const link of pages.querySelectorAll('.management-page-link,[data-management-ref]')){const id=link.getAttribute('href').slice(1),target=pages.querySelector('[id="'+CSS.escape(id)+'"]');const n=rendered.indexOf(target?.closest('.pagedjs_page'))+1;if(!n)throw Error('관리 항목의 상세 페이지를 확인하지 못했습니다.');link.querySelector('[data-management-page]').textContent=String(n);}
    updateDuplicateLocations(rendered);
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
   duplicateChangesPending=false;
   window.reportLayout={revision:token,pages:rendered.length,toc};document.body.dataset.reportReady='true';pages.setAttribute('aria-busy','false');printButton.disabled=false;fitScreen();
   setStatus('출력 준비 완료 · '+rendered.length+'쪽'+(duplicateChoices.length?' · 중복 문단 '+omissions.length+'개 생략':''));
  }catch(e){if(!queued&&duplicateTimer===null){clean();setStatus(e.message||'출력 준비에 실패했습니다. 다시 준비를 눌러주세요.',true);retry.hidden=false;pages.setAttribute('aria-busy','false');}}
  finally{busy=false;if(queued&&duplicateTimer===null)void build();}
 }
 function schedule(){clearTimeout(duplicateTimer);duplicateTimer=null;document.body.dataset.reportReady='false';printButton.disabled=true;void build();}
 function duplicateProgress(count){return '중복 문단 '+count+'개 생략 · 미리보기에 반영 중';}
 function scheduleDuplicateBuild(){
  clearTimeout(duplicateTimer);document.body.dataset.reportReady='false';printButton.disabled=true;
  duplicateChangesPending=true;
  const selected=checkedDuplicates();
  renderSelectedDuplicates(selected);setStatus(duplicateProgress(selected.length));
  duplicateTimer=setTimeout(schedule,300);
 }
 fitScreen();void build();
})();
