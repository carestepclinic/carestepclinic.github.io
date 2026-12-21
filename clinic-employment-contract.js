(function (g) {
 'use strict';
 const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const day = () => new Date(Date.now() + 32400000).toISOString().slice(0, 10);
 const days = ['월', '화', '수', '목', '금', '토', '일'];
 const forms = {indefinite:'기간의 정함이 없는 근로계약', fixed:'기간제 근로계약', part:'단시간 근로계약'};
 const sizes = {small:'상시 5인 미만', standard:'상시 5인 이상'};
 const units = {month:'월급', daily:'일급', hour:'시급'};
 const won = value => Number(value).toLocaleString('ko-KR') + '원';
 const payLine = () => ({name:'', amount:'', calculation:''});
 const emptyShift = () => ({work:false, start:'', end:'', restStart:'', restEnd:''});
 const shiftFields = [['start','시작'], ['end','종료'], ['restStart','휴게 시작'], ['restEnd','휴게 종료']];
 const docStyle = `
  @page {size:A4; margin:15mm}
  [data-contract-sheet] {font:10.5pt/1.55 system-ui,sans-serif;color:#18343b;background:#fff;overflow-wrap:anywhere}
  [data-contract-sheet] h1 {font-size:20pt;margin:0 0 4px;color:#134e4b}
  [data-contract-sheet] h2 {font-size:13pt;margin:15px 0 5px;break-after:avoid}
  [data-contract-sheet] p {margin:6px 0;white-space:pre-wrap}
  [data-contract-sheet] table {width:100%;table-layout:fixed;border-collapse:collapse;font:inherit;color:inherit}
  [data-contract-sheet] td,[data-contract-sheet] th {padding:5px 7px;border:1px solid #b9cecc;vertical-align:top;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere}
  [data-contract-sheet] th {background:#edf5f3;font-weight:650;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  [data-contract-sheet] thead {display:table-header-group}
  [data-contract-sheet] tr,[data-contract-sheet] .contract-signatures {break-inside:avoid}
  [data-contract-sheet] .contract-signatures {margin-top:16px}
  @media print {body {margin:0}}
 `;

 function workOn(profile = {}, date) {
  const periods = [...(profile.priorEmployments || []), ...(profile.joined || profile.left ? [profile] : [])];
  const period = periods.length ? periods.find(p => (!p.joined || p.joined <= date) && (!p.left || date <= p.left)) : profile;
  if (!period) return null;
  const index = periods.indexOf(period);
  return {
   scope:index > 0 ? period.employmentId || 'rehire:' + period.joined : '',
   rehire:index > 0 ? period.joined : '',
   left:period.left,
   weeklyHoliday:(period.workTerms || []).filter(t => t.effectiveOn <= date).at(-1)?.weeklyHoliday ?? period.weeklyHoliday
  };
 }

 function wageAt(person, date) {
  const employment = date && workOn(person.profile, date);
  if (!employment) return null;
  return (person.salaryTerms || []).filter(term => !term.withdrawn && term.effective <= date &&
   (!employment.left || term.effective <= employment.left) &&
   (term.employmentScope || '') === employment.scope && (!employment.rehire || term.effective >= employment.rehire))
   .sort((a, b) => b.effective.localeCompare(a.effective))[0] || null;
 }

 const payLines = term => term.lines.map(({name, amount, calculation}) => ({name, amount:String(amount), calculation:calculation || ''}));
 const signature = term => term ? JSON.stringify([term.effective, [...keyedPay(payLines(term))]
  .sort(([a],[b]) => a.localeCompare(b)).map(([,line]) => line)]) : null;
 const sum = lines => lines.reduce((total, line) => total + Number(line.amount || 0), 0);
 const isPayLine = row => row.name || row.amount || row.calculation;
 const hasValidPay = lines => lines.length && lines.every(line => line.name && line.amount !== '') && sum(lines) > 0;
 const textField = (name, label, type = 'text', attrs = '') =>
  '<label>' + label + '<input name="' + name + '" type="' + type + '" ' + attrs + '></label>';
 const select = (name, label, values, prompt = '선택') => '<label>' + label + '<select name="' + name +
  '"><option value="">' + prompt + '</option>' + Object.entries(values).map(([value, label]) =>
   '<option value="' + value + '">' + label + '</option>').join('') + '</select></label>';

 function initial(person, clinic) {
  const start = person.contractStart || '';
  const term = wageAt(person, start);
  const weeklyHoliday = start && workOn(person.profile, start)?.weeklyHoliday;
  return {
   fields:{size:'', type:'', partTerm:'', start, end:person.contractEnd || '', signed:day(), employer:clinic.name || '',
    representative:clinic.director || '', address:clinic.address || '', employerPhone:clinic.phone || '',
    worker:person.name || '', workerAddress:person.address || '', workerPhone:person.phone || '',
    workplace:clinic.address || '', duty:person.job || '', unit:'month', payDay:'', method:'',
    weeklyHoliday:Number.isInteger(weeklyHoliday) && weeklyHoliday >= 0 ? String(weeklyHoliday) : '', weeklyHolidayRule:'', extraLeave:'', extra:''},
   shifts:days.map(emptyShift), lines:term ? payLines(term) : [payLine()],
   source:term ? {effective:term.effective} : null,
   wageChecked:{date:start, signature:signature(term)}
  };
 }

 function shiftTiming(shift) {
  const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const start = minutes(shift.start);
  let end = minutes(shift.end);
  if (end < start) end += 1440;
  const asShiftMinutes = time => {
   const value = minutes(time);
   return value < start ? value + 1440 : value;
  };
  const restStart = shift.restStart ? asShiftMinutes(shift.restStart) : null;
  const restEnd = shift.restEnd ? asShiftMinutes(shift.restEnd) : null;
  return {start, end, restStart, restEnd, working:end - start - (restEnd - restStart)};
 }

 function displayShift(shift, value) {
  return shift[value] && (shiftTiming(shift)[value] >= 1440 ? '다음 날 ' : '') + shift[value];
 }

 const hours = minutes => [Math.floor(minutes / 60) + '시간', minutes % 60 ? minutes % 60 + '분' : ''].filter(Boolean).join(' ');

 function keyedPay(lines) {
  const counts = new Map();
  return new Map(lines.filter(isPayLine).map(line => {
   const count = counts.get(line.name) || 0;
   counts.set(line.name, count + 1);
   return [JSON.stringify([line.name,count]), line];
  }));
 }
 function changedPayKeys(before, after) {
  const previous = keyedPay(before), latest = keyedPay(after);
  return [...new Set([...previous.keys(),...latest.keys()])].filter(key =>
   JSON.stringify(previous.get(key)) !== JSON.stringify(latest.get(key))
  );
 }
 function comparePay(current, latest) {
  const before = keyedPay(current), after = keyedPay(latest || []);
  return [...new Set([...before.keys(),...after.keys()])].map(key => ({
   key, before:before.get(key), after:after.get(key),
   changed:!!latest && JSON.stringify(before.get(key)) !== JSON.stringify(after.get(key))
  }));
 }
 const hasEnd = fields => fields.type === 'fixed' || (fields.type === 'part' && fields.partTerm === 'fixed');

 function sheet(draft) {
  const f = draft.fields;
  const shifts = draft.shifts.flatMap((shift, index) => shift.work ? [{...shift, label:days[index] + '요일'}] : []);
  const total = shifts.reduce((n, shift) => n + shiftTiming(shift).working, 0);
  const lines = draft.lines.filter(isPayLine);
  const rows = items => items.map(([key, value]) => '<tr><th scope="row">' + esc(key) + '</th><td>' + esc(value) + '</td></tr>').join('');
  const table = items => '<table><colgroup><col style="width:24%"><col></colgroup><tbody>' + rows(items) + '</tbody></table>';
  const list = (heads, entries) => '<table><thead><tr>' + heads.map(head => '<th scope="col">' + esc(head) + '</th>').join('') +
   '</tr></thead><tbody>' + entries.map(entry => '<tr>' + entry.map(value => '<td>' + esc(value) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  const contact = (address, phone) => [address, phone].filter(Boolean).join('\n');
  const end = hasEnd(f) ? ' ~ ' + f.end : '부터 · 기간의 정함 없음';
  const weekly = f.weeklyHoliday !== '' && f.weeklyHoliday !== 'agreement' ?
   (['일', ...days.slice(0, 6)][Number(f.weeklyHoliday)] + '요일') : '';
  const holiday = (weekly ? '법정 요건을 충족하는 경우 주휴일은 ' + weekly + '로 한다. ' : '유급 주휴일은 법정 요건에 따른다. ') +
   '5월 1일 노동절은 유급휴일로 한다.';
  const rotatingHoliday = f.weeklyHoliday === 'agreement' ? '\n교대 주휴일 지정 기준 · ' + f.weeklyHolidayRule : '';
  const leave = f.size === 'standard'
   ? '법정 적용 요건을 충족하면 소정근로일과 겹치는 관공서 공휴일 및 대체공휴일을 유급으로 보장하고 연차유급휴가를 부여한다.'
   : '관공서 공휴일·대체공휴일 및 연차유급휴가의 법정 적용 범위는 사업장 규모에 관한 관계 법령에 따른다.';
  const shortHours = '4주(근로기간이 4주 미만이면 그 기간) 평균 주 소정근로시간이 15시간 미만이면 근로기준법상 ' +
   (f.size === 'standard' ? '주휴일·관공서 공휴일·대체공휴일 및 연차유급휴가' : '주휴일') + ' 규정은 적용되지 않는다.';
  const overtime = f.size === 'standard'
   ? '연장·야간·휴일근로의 수당은 관계 법령에 따른다.' +
    (f.type === 'part' ? ' 소정근로시간을 넘는 근로는 근로자의 동의를 받아 시행하며 법령에 따른 가산수당을 지급한다.' : '')
   : '연장·야간·휴일에 실제로 근로한 시간은 적용 법령과 약정 지급 기준에 따라 정산한다.';
  return '<article data-contract-sheet><h1>근로계약서</h1><p>' + esc(forms[f.type] + ' · ' + sizes[f.size]) + '</p>' +
   '<p>사용자와 근로자는 아래 근로조건을 확인하고 계약을 체결한다.</p>' +
   '<h2>계약 당사자</h2>' + table([
    ['사용자', f.employer + ' · 대표자 ' + f.representative], ['사업장 주소·연락처', contact(f.address, f.employerPhone)],
    ['근로자', f.worker], ...(f.workerAddress || f.workerPhone ? [['근로자 주소·연락처', contact(f.workerAddress, f.workerPhone)]] : [])
   ]) +
   '<h2>근로계약과 업무</h2>' + table([['근로계약 기간', f.start + end], ['근무 장소', f.workplace], ['업무 내용', f.duty]]) +
   '<h2>근무일·소정근로시간·휴게</h2><p>주 소정근로시간 ' + esc(hours(total)) + '</p>' +
   list(['근무일','시작·종료','휴게','소정근로'], shifts.map(shift => [
    shift.label, displayShift(shift,'start') + ' ~ ' + displayShift(shift,'end'),
    shift.restStart ? displayShift(shift,'restStart') + ' ~ ' + displayShift(shift,'restEnd') : '휴게 없음',
    hours(shiftTiming(shift).working)
   ])) +
   '<h2>휴일·휴가</h2>' + table([
    ['법정 휴일·휴가', holiday + rotatingHoliday + '\n' + leave + '\n' + shortHours],
    ['별도 약정 휴일·휴가', f.extraLeave || '별도 약정 없음']
   ]) +
   '<h2>임금</h2><p>' + esc(units[f.unit] + ' · 세전 합계 ' + won(sum(lines))) + '</p>' +
   list(['지급 항목','금액','산정 기준'], lines.map(line => [line.name, won(line.amount), line.calculation || '정액'])) +
   table([['지급일',f.payDay],['지급 방법',f.method]]) + '<p>' + esc(overtime) + '</p>' +
   '<h2>기타 근로조건</h2><p>사회보험은 관계 법령상 가입 요건에 따라 처리한다. 계약으로 정하지 않은 사항은 관계 법령 및 적용되는 취업규칙에 따른다.</p>' +
   (f.extra ? '<p>' + esc(f.extra) + '</p>' : '') +
   '<p>사용자는 체결한 계약서 사본을 근로자에게 서면 또는 전자문서로 교부한다.</p>' +
   '<section class="contract-signatures"><h2>체결일·서명</h2>' +
   table([['체결일',f.signed],['사용자',f.representative + '    (서명 또는 인)'],['근로자',f.worker + '    (서명 또는 인)']]) + '</section></article>';
 }

 function printSheet(content, title, filename) {
  const frame = document.createElement('iframe');
  frame.className = 'personnel-contract-print';
  frame.title = title;
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write('<!doctype html><html lang="ko"><meta charset="utf-8"><title>' + esc(filename) +
   '</title><style>' + docStyle + '</style><body>' + content + '</body></html>');
  doc.close();
  const clear = () => frame.remove();
  frame.contentWindow.addEventListener('afterprint', clear, {once:true});
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(clear, 60000);
 }

 function open({person, clinic, draft, trigger, dialogs, isCurrent, read, onDraft}) {
  const fresh = initial(person, clinic);
  if (!draft) draft = fresh;
  else for (const name of ['employer','representative','address','employerPhone','worker','workerAddress','workerPhone','workplace','duty']) {
   if (draft.fields[name] === draft.prefill?.[name]) draft.fields[name] = fresh.fields[name];
  }
  draft.fields.partTerm ??= '';
  draft.fields.weeklyHolidayRule ??= '';
  draft.wageChecked ??= {date:draft.fields.start, signature:draft.source?.signature ?? null};
  draft.prefill = {...fresh.fields};
  const modal = document.createElement('dialog');
  modal.className = 'personnel personnel-dialog personnel-contract';
  modal.setAttribute('aria-label','근로계약서 작성');
  modal.innerHTML = '<style>' + docStyle + '</style><header class="personnel-bar"><h2>근로계약서 작성</h2>' +
   '<button type="button" data-contract-close>닫기</button></header><p data-contract-status tabindex="-1" role="status"></p>' +
   '<form data-contract-form><p class="personnel-muted">서명 완료본과 교부 기록은 재직·계약에서 등록합니다.</p>' +
   '<fieldset class="personnel-panel"><legend>서식과 계약기간</legend><div class="personnel-grid">' +
   select('size','사업장 규모',sizes) + select('type','고용 형태',{'indefinite':'기간의 정함 없음','fixed':'기간제','part':'단시간'}) +
   textField('start','근로 시작일','date','required') + '<div data-contract-part-term hidden>' +
   select('partTerm','단시간 계약 기간',{indefinite:'기간의 정함 없음',fixed:'기간의 정함 있음'}) + '</div>' +
   '<div data-contract-end>' + textField('end','근로 종료일','date') + '</div>' +
   textField('signed','계약 체결일','date','required') + '</div><button type="button" data-contract-jump-wage hidden>급여 비교 보기</button>' +
   '<p class="personnel-muted">상시 근로자 수는 법정 산정 기준으로 확인한 뒤 선택하세요. ' +
   '<a href="https://www.moel.go.kr/policy/policydata/view.do?bbs_seq=20250300356" target="_blank" rel="noopener noreferrer">고용노동부 표준 서식</a></p></fieldset>' +
   '<fieldset class="personnel-panel"><legend>병원·직원·업무</legend><div class="personnel-grid">' +
   textField('employer','병원명','text','required maxlength="100"') + textField('representative','대표자','text','required maxlength="80"') +
   textField('address','사업장 주소','text','required maxlength="300"') + textField('employerPhone','병원 연락처','tel','maxlength="50"') +
   textField('worker','직원 이름','text','required maxlength="80"') + textField('workerPhone','직원 연락처','tel','maxlength="50"') +
   textField('workerAddress','직원 주소','text','maxlength="300"') + textField('workplace','근무 장소','text','required maxlength="300"') +
   textField('duty','업무 내용','text','required maxlength="300"') + '</div></fieldset>' +
   '<fieldset class="personnel-panel"><legend>근무시간·휴게·휴일</legend><p class="personnel-muted">근무하는 요일을 선택하고 시작·종료와 휴게 시각을 입력하세요. 자정을 지나면 다음 날로 표시합니다.</p>' +
   '<div class="personnel-contract-shifts">' + days.map((label, i) => '<div data-contract-shift="' + i + '"><label><input type="checkbox" data-work-day> ' +
    label + '요일</label><div class="personnel-contract-times">' + shiftFields.map(([key, name]) => '<label>' + name +
     '<input type="time" data-shift="' + key + '" aria-label="' + label + '요일 ' + name + '"></label>').join('') + '</div></div>').join('') +
   '</div><button type="button" data-contract-copy-hours>선택한 빈 요일에 시간 복사</button>' +
   select('weeklyHoliday','주휴일',{...Object.fromEntries(['일','월','화','수','목','금','토'].map((d, i) => [i, d + '요일'])),
    agreement:'교대·별도 약정'}, '별도 지정 없음') +
   '<div data-contract-weekly-rule hidden><label>교대 주휴일 지정 기준<textarea name="weeklyHolidayRule" maxlength="500" rows="2"></textarea></label></div>' +
   '<label>별도 약정 휴일·휴가<textarea name="extraLeave" maxlength="700" rows="2"></textarea></label>' +
   '<p class="personnel-muted">법정 휴일·휴가 문구는 미리보기에서 확인할 수 있습니다.</p></fieldset>' +
   '<fieldset class="personnel-panel"><legend>급여</legend><div class="personnel-grid">' +
   select('unit','임금 형태',units) + textField('payDay','지급일','text','required maxlength="120" placeholder="예: 매월 25일"') +
   textField('method','지급 방법','text','required maxlength="120" placeholder="예: 근로자 본인 계좌 이체"') + '</div>' +
   '<p data-contract-source role="status"></p><button type="button" data-contract-load-wage>적용일별 급여 기준 조회</button>' +
   '<div data-contract-form-offer><section data-contract-offer hidden></section></div><div data-contract-pay></div><div class="personnel-bar"><button type="button" data-contract-add-pay>급여 항목 추가</button>' +
   '<strong data-contract-total></strong></div></fieldset><label>기타 약정<textarea name="extra" maxlength="1500" rows="3"></textarea></label>' +
   '<div class="personnel-bar"><button class="primary" type="submit">미리보기</button></div></form>' +
   '<section data-contract-preview hidden><div class="personnel-bar"><button type="button" data-contract-edit>작성으로 돌아가기</button>' +
   '<button type="button" data-contract-print class="primary">인쇄 · PDF 저장</button></div>' +
   '<div data-contract-preview-offer></div><p data-contract-schedule-review role="status" hidden></p>' +
   '<p class="personnel-muted">PDF 파일은 인쇄 창의 출력 대상에서 PDF로 저장을 선택하세요.</p><div data-contract-paper></div></section>';
  const find = selector => modal.querySelector(selector);
  const form = find('[data-contract-form]');
  const fields = form.elements;
  const shifts = [...form.querySelectorAll('[data-contract-shift]')];
  const status = find('[data-contract-status]');
  const pay = find('[data-contract-pay]');
  const offer = find('[data-contract-offer]');
  const preview = find('[data-contract-preview]');
  const printButton = find('[data-contract-print]');
  const lookupButton = find('[data-contract-load-wage]');
  const jumpWage = find('[data-contract-jump-wage]');
  const startField = fields.namedItem('start');
  let pending = false, activeLookup = '', queuedLookup = '', content = '', returnFocus = null;
  let comparison = draft.wageComparison?.date === draft.fields.start ? draft.wageComparison : null;
  draft.wageComparison = comparison;
  for (const [name, value] of Object.entries(draft.fields)) fields.namedItem(name).value = value;

  function tell(message, focus = false) {
   status.textContent = message;
   if (focus) status.focus();
  }
  function updateShiftFields() {
   for (const row of shifts) {
    const working = row.querySelector('[data-work-day]').checked;
    for (const field of row.querySelectorAll('[data-shift]')) {
     field.disabled = !working;
     field.required = working && ['start','end'].includes(field.dataset.shift);
    }
   }
  }
  function updateEnd() {
   const type = fields.namedItem('type').value;
   const partTerm = fields.namedItem('partTerm');
   const short = type === 'part';
   find('[data-contract-part-term]').hidden = !short;
   partTerm.disabled = !short;
   partTerm.required = short;
   const show = hasEnd({type, partTerm:partTerm.value});
   find('[data-contract-end]').hidden = !show;
   fields.namedItem('end').disabled = !show;
   fields.namedItem('end').required = show;
   fields.namedItem('end').min = startField.value;
  }
  function updateWeeklyHoliday() {
   const show = fields.namedItem('weeklyHoliday').value === 'agreement';
   const rule = fields.namedItem('weeklyHolidayRule');
   find('[data-contract-weekly-rule]').hidden = !show;
   rule.disabled = !show;
   rule.required = show;
  }
  function remember() {
   if (!isCurrent()) return;
   for (const name of Object.keys(draft.fields)) draft.fields[name] = fields.namedItem(name).value.trim();
   draft.shifts = shifts.map(row => ({work:row.querySelector('[data-work-day]').checked, ...Object.fromEntries(
    shiftFields.map(([key]) => [key, row.querySelector('[data-shift="' + key + '"]').value])
   )}));
   draft.lines = [...pay.children].map(row => Object.fromEntries(['name','amount','calculation'].map(key => [
    key, row.querySelector('[data-pay-field="' + key + '"]').value.trim()
   ])));
   find('[data-contract-total]').textContent = '세전 합계 ' + won(sum(draft.lines));
   onDraft(draft);
  }
  function renderPay() {
   pay.innerHTML = draft.lines.map((line, i) => '<div class="personnel-contract-line"><label>지급 항목<input data-pay-field="name" maxlength="100" value="' +
    esc(line.name) + '"></label><label>금액 (원)<input data-pay-field="amount" type="number" min="0" max="10000000000" step="1" value="' +
    esc(line.amount) + '"></label><label>산정 기준<input data-pay-field="calculation" maxlength="240" value="' + esc(line.calculation) +
    '"></label><button type="button" data-contract-remove-pay="' + i + '" aria-label="' + (i + 1) + '번째 급여 항목 삭제">삭제</button></div>').join('');
   remember();
  }
  function describeWage() {
   const text = find('[data-contract-source]');
   const term = wageAt(person, draft.fields.start);
   const source = draft.source ? '최근 반영한 급여 기준 적용일 ' + draft.source.effective + '.' :
    '급여 항목을 직접 입력하거나 저장된 기준에서 선택해 반영할 수 있습니다.';
   text.textContent = source + (draft.fields.start && wageChanged(term) ? ' 현재 시작일의 급여 기준을 확인해주세요.' : '');
  }
  function wageChanged(term) {
   return draft.wageChecked.date !== draft.fields.start || draft.wageChecked.signature !== signature(term);
  }
  async function refresh(action) {
   if (pending || !isCurrent()) return;
   pending = true;
   modal.setAttribute('aria-busy','true');
   tell('최신 인사카드를 확인하고 있습니다…');
   try {
    const result = await read();
    if (!isCurrent() || !modal.open) return;
    if (!result.manager || !result.stored || result.card?.id !== person.id || (result.card.userId || '') !== (person.userId || '')) {
     deny();
     return;
    }
    person = result.card;
    tell('');
    action();
   } catch (error) {
    if (!isCurrent() || !modal.open) return;
    if ([401,403,404].includes(Number(error.status || error.statusCode))) deny();
    else tell('최신 인사카드를 조회하지 못했습니다. 같은 버튼에서 다시 시도할 수 있습니다.');
   } finally {
    pending = false;
    activeLookup = '';
    modal.removeAttribute('aria-busy');
    const next = queuedLookup;
    queuedLookup = '';
    if (next && startField.value === next && form.isConnected && !form.hidden && modal.open && isCurrent()) lookupWage();
   }
  }
  function deny() {
   form.remove();
   preview.remove();
   content = '';
   comparison = null;
   draft.wageComparison = null;
   onDraft(null);
   tell('이 직원의 근로계약서 작성 권한을 확인할 수 없습니다.', true);
  }
  function hideComparison() {
   comparison = null;
   draft.wageComparison = null;
   offer.hidden = true;
   jumpWage.hidden = true;
   printButton.disabled = false;
  }
  function updateWageNotices(state, previous) {
   const changed = changedPayKeys(previous, state.latest);
   if (!changed.length) return;
   state.changed = new Set(changed);
   const before = keyedPay(previous), latest = keyedPay(state.latest);
   for (const key of changed) {
    if (latest.has(key)) state.removed.delete(key);
    else state.removed.set(key, before.get(key).name);
   }
  }
  function showComparison(term, focus = false, showAll = false) {
   const date = startField.value;
   const latest = term ? payLines(term) : [];
   if (comparison?.date === date) {
    const previous = comparison.latest;
    if (comparison.term?.effective !== term?.effective) comparison.changed.clear();
    Object.assign(comparison, {term, latest});
    updateWageNotices(comparison, previous);
    if (showAll) comparison.reviewed = null;
   } else {
    const checked = draft.wageChecked;
    const previous = checked.date === date ? (checked.signature ? JSON.parse(checked.signature).at(-1) : []) : null;
    comparison = {term, latest, date, reviewed:showAll ? null : previous, choices:new Set(), changed:new Set(), removed:new Map()};
    draft.wageComparison = comparison;
    if (previous) updateWageNotices(comparison, previous);
   }
   find(form.hidden ? '[data-contract-preview-offer]' : '[data-contract-form-offer]').append(offer);
   offer.hidden = false;
   jumpWage.hidden = form.hidden;
   printButton.disabled = form.hidden;
   renderComparison();
   if (focus) offer.querySelector('h3').focus();
  }
  function renderComparison() {
   const state = comparison;
   if (!state) return;
   const {term,date} = state;
   const monthly = !!term && draft.fields.unit === 'month';
   const rows = comparePay(draft.lines, term ? state.latest : null);
   const needsReview = state.reviewed ? new Set(changedPayKeys(state.reviewed, state.latest)) : null;
   const selectable = row => row.changed && (!needsReview || needsReview.has(row.key));
   const rowText = line => line ? (line.amount === '' ? '금액 미입력' : won(line.amount)) +
    (line.calculation ? ' · ' + line.calculation : '') : '—';
   const rowKeys = rows.map(row => JSON.stringify([row.key,row.before,row.after]));
   const shownKeys = new Set(rows.map(row => row.key));
   const excluded = [...state.removed].filter(([key]) => !shownKeys.has(key));
   const showChange = row => state.changed.has(row.key) && !state.removed.has(row.key);
   state.rows = rows;
   state.keys = rowKeys;
   state.choices = new Set(rowKeys.filter(key => state.choices.has(key)));
   const canSelect = monthly && rows.some(selectable);
   const summary = term ? term.effective + ' · 월급' : '해당 시작일에 적용할 기준 없음';
   const prior = (draft.source?.effective || '직접 입력') + ' · ' + (units[draft.fields.unit] || '미선택');
   offer.innerHTML = '<h3 tabindex="-1">급여 기준 비교</h3><p>근로 시작일 ' + esc(date) + '</p>' +
    '<dl><div><dt>작성 중 급여 기준</dt><dd>' + esc(prior) + '</dd></div><div><dt>최신 적용 기준</dt><dd>' + esc(summary) + '</dd></div></dl>' +
    (rows.some(showChange) ? '<p data-contract-wage-notice role="status">최신 급여 기준이 변경된 항목을 확인해주세요.</p>' : '') +
    (excluded.length ? '<section data-contract-wage-excluded aria-label="반영 대상에서 빠진 급여 항목"><ul>' +
     excluded.map(([,name]) => '<li><strong>' + esc(name) + '</strong><br>최신 급여 기준에서 빠져 반영 대상에서 제외됐습니다.</li>').join('') +
     '</ul></section>' : '') +
    (rows.length ? '<table><thead><tr><th scope="col">항목</th><th scope="col">작성 중</th><th scope="col">최신 기준</th>' +
     (canSelect ? '<th scope="col">반영</th>' : '') + '</tr></thead><tbody>' + rows.map((row,index) => {
      const name = row.before?.name || row.after?.name || '이름 미입력';
      const latestText = state.removed.has(row.key) ? '최신 급여 기준에서 빠짐' : rowText(row.after);
      return '<tr><th scope="row">' + esc(name) + (showChange(row) ? '<small data-contract-wage-change class="personnel-contract-wage-change">최신 기준 변경</small>' : '') +
       '</th><td>' + esc(rowText(row.before)) + '</td><td>' + esc(latestText) + '</td>' +
       (canSelect ? '<td>' + (selectable(row) ? '<input type="checkbox" aria-label="' + esc(name + (row.after ? ' 반영' : ' 제외')) +
        '" data-contract-wage-choice="' + index + '"' + (state.choices.has(rowKeys[index]) ? ' checked' : '') + '>' : '—') + '</td>' : '') + '</tr>';
     }).join('') + '</tbody></table>' : '') +
    (term && !monthly ? '<p>저장된 기준은 월급입니다. 월급 기준 전체를 반영하면 임금 형태와 급여 항목이 함께 변경됩니다.</p>' : '') +
    (canSelect && rows.some(row => selectable(row) && !row.after) ? '<p>최신 기준에 없는 항목을 선택하면 작성 중인 급여에서 제외합니다.</p>' : '') +
    '<div class="personnel-bar"><button type="button" data-contract-wage-keep>작성한 급여 유지</button>' +
    (canSelect ? '<button type="button" class="primary" data-contract-wage-apply>선택한 항목 반영</button>' :
     term ? '<button type="button" class="primary" data-contract-wage-apply>' + (monthly ? '이 급여 기준 확인' : '월급 기준 전체 반영') + '</button>' : '') + '</div>';
   const apply = offer.querySelector('[data-contract-wage-apply]');
   const updateChoices = event => {
    state.choices = new Set([...offer.querySelectorAll('[data-contract-wage-choice]:checked')].map(input=>rowKeys[Number(input.dataset.contractWageChoice)]));
    if (canSelect) apply.disabled = !state.choices.size;
    const choice = event?.target;
    if (choice?.matches('[data-contract-wage-choice]:checked')) {
     state.changed.delete(rows[Number(choice.dataset.contractWageChoice)].key);
     choice.closest('tr').querySelector('[data-contract-wage-change]')?.remove();
     if (!rows.some(showChange)) offer.querySelector('[data-contract-wage-notice]')?.remove();
    }
   };
   offer.onchange = updateChoices;
   updateChoices();
   offer.querySelector('[data-contract-wage-keep]').onclick = () => finishComparison(false);
   if (apply) apply.onclick = () => {
    const selected = [...state.choices];
    void refresh(() => {
     if (comparison !== state || state.date !== startField.value) return;
     const latest = wageAt(person, state.date);
     if (signature(latest) !== signature(state.term)) return showComparison(latest, document.activeElement === apply);
     if (selected.length !== state.choices.size || selected.some(key => !state.choices.has(key))) return;
     finishComparison(true);
    });
   };
  }
  function finishComparison(apply) {
   const state = comparison;
   if (!state || state.date !== startField.value) return;
   const wasPreview = form.hidden;
   if (apply) {
    const lines = draft.fields.unit === 'month' ? state.rows.flatMap((row,index) => {
     const line = state.choices.has(state.keys[index]) ? row.after : row.before;
     return line ? [line] : [];
    }) : payLines(state.term);
    fields.namedItem('unit').value = 'month';
    draft.lines = lines.length ? lines : [payLine()];
    draft.source = {effective:state.term.effective};
    renderPay();
   }
   draft.wageChecked = {date:state.date, signature:signature(state.term)};
   onDraft(draft);
   hideComparison();
   describeWage();
   if (wasPreview && !hasValidPay(draft.lines.filter(isPayLine))) {
    showForm();
    return invalid('급여 항목과 금액을 확인해주세요.','[data-pay-field=name]');
   }
   if (wasPreview) {
    review(false);
    printButton.focus();
   } else lookupButton.focus();
   tell(apply ? '선택한 급여 기준을 반영했습니다.' : '작성한 급여를 유지했습니다.');
  }
  function lookupWage(focus = false) {
   const date = startField.value;
   if (!date || !startField.checkValidity()) {
    if (focus) invalid('급여 기준을 조회할 근로 시작일을 입력해주세요.','[name=start]');
    return;
   }
   if (pending) {
    if (activeLookup !== date) queuedLookup = date;
    return;
   }
   activeLookup = date;
   void refresh(() => {
    if (startField.value !== date || form.hidden) return;
    describeWage();
    showComparison(wageAt(person, date), focus && document.activeElement === lookupButton, focus);
   });
  }
  function invalid(message, selector) {
   tell(message);
   find(selector)?.focus();
   return false;
  }
  function validate() {
   const f = draft.fields;
   if (!sizes[f.size]) return invalid('사업장 규모를 선택해주세요.','[name=size]');
   if (!forms[f.type]) return invalid('고용 형태를 선택해주세요.','[name=type]');
   if (f.type === 'part' && !f.partTerm) return invalid('단시간 계약의 기간을 선택해주세요.','[name=partTerm]');
   for (const name of ['employer','representative','address','worker','workplace','duty','payDay','method']) {
    if (!f[name]) return invalid('필수 계약 항목을 입력해주세요.','[name=' + name + ']');
   }
   if (!units[f.unit]) return invalid('임금 형태를 선택해주세요.','[name=unit]');
   if (!draft.shifts.some(s => s.work)) return invalid('근무하는 요일을 선택해주세요.','[data-work-day]');
   for (const [index, shift] of draft.shifts.entries()) {
    if (!shift.work) continue;
    const focus = key => '[data-contract-shift="' + index + '"] [data-shift="' + key + '"]';
    if (shift.start === shift.end) return invalid(days[index] + '요일의 시작과 종료 시각을 확인해주세요.', focus('end'));
    if (!!shift.restStart !== !!shift.restEnd) return invalid(days[index] + '요일의 휴게 시작과 종료 시각을 모두 입력해주세요.', focus(shift.restStart ? 'restEnd' : 'restStart'));
    const timing = shiftTiming(shift);
    if (shift.restStart && (timing.restStart <= timing.start || timing.restEnd >= timing.end || timing.restEnd <= timing.restStart)) {
     return invalid(days[index] + '요일의 휴게시간을 근무 구간 안에 입력해주세요.', focus('restStart'));
    }
   }
   if (f.weeklyHoliday === 'agreement' && !f.weeklyHolidayRule) {
    return invalid('교대 주휴일 지정 기준을 입력해주세요.','[name=weeklyHolidayRule]');
   }
   const lines = draft.lines.filter(isPayLine);
   if (!hasValidPay(lines)) {
    return invalid('급여 항목과 금액을 확인해주세요.','[data-pay-field=name]');
   }
   return true;
  }
  function review(focus = true) {
   remember();
   if (!form.reportValidity() || !validate()) return false;
   const reviewNote = find('[data-contract-schedule-review]');
   const working = draft.shifts.filter(s => s.work).map(shiftTiming);
   const notes = [];
   if (working.some(t => t.restEnd - t.restStart < (t.working >= 480 ? 60 : t.working >= 240 ? 30 : 0))) {
    notes.push('휴게시간을 확인해주세요. 근로시간이 4시간 이상이면 30분 이상, 8시간 이상이면 1시간 이상이 기준입니다. 예외가 적용되면 해당 요건을 확인해주세요.');
   }
   if (!draft.fields.weeklyHoliday && working.reduce((total,t) => total + t.working,0) >= 900) {
    notes.push('주휴일을 지정했는지 확인해주세요. 교대 주휴일은 지정 기준을 입력할 수 있습니다.');
   }
   reviewNote.textContent = notes.join(' ');
   reviewNote.hidden = !notes.length;
   content = sheet(draft);
   find('[data-contract-paper]').innerHTML = content;
   find('[data-contract-paper]').querySelector('h1').tabIndex = -1;
   form.hidden = true;
   preview.hidden = false;
   if (focus) find('[data-contract-paper] h1').focus();
   return true;
  }
  function showForm() {
   preview.hidden = true;
   form.hidden = false;
   if (comparison) find('[data-contract-form-offer]').append(offer);
   jumpWage.hidden = !comparison;
   printButton.disabled = false;
  }

  shifts.forEach((row, index) => {
   row.querySelector('[data-work-day]').checked = draft.shifts[index].work;
   for (const [key] of shiftFields) row.querySelector('[data-shift="' + key + '"]').value = draft.shifts[index][key];
  });
  renderPay();
  updateShiftFields();
  updateEnd();
  updateWeeklyHoliday();
  describeWage();
  form.oninput = event => {
   if (event.target.closest('[data-contract-offer]')) return;
   if (['start','type','partTerm'].includes(event.target.name)) updateEnd();
   if (event.target.name === 'weeklyHoliday') updateWeeklyHoliday();
   if (event.target.matches('[data-work-day]')) updateShiftFields();
   remember();
   if (event.target.name === 'start') {
    hideComparison();
    describeWage();
   }
   if (event.target.name === 'unit' || event.target.matches('[data-pay-field]')) renderComparison();
  };
  startField.onchange = () => lookupWage();
  lookupButton.onclick = () => lookupWage(true);
  jumpWage.onclick = () => offer.querySelector('h3')?.focus();
  find('[data-contract-copy-hours]').onclick = () => {
   const source = draft.shifts.find(shift => shift.work && shift.start && shift.end);
   if (!source) return tell('선택한 요일 하나에 시작·종료 시각을 먼저 입력해주세요.');
   let copied = 0;
   for (const [index, shift] of draft.shifts.entries()) {
    if (!shift.work || shiftFields.some(([key]) => shift[key])) continue;
    for (const [key] of shiftFields) shifts[index].querySelector('[data-shift="' + key + '"]').value = source[key];
    copied++;
   }
   remember();
   tell(copied ? '빈 근무일 ' + copied + '개에 시간을 복사했습니다.' : '시간을 복사할 빈 근무일이 없습니다.');
  };
  find('[data-contract-add-pay]').onclick = () => {
   draft.lines.push(payLine());
   renderPay();
   renderComparison();
   pay.lastElementChild.querySelector('input').focus();
  };
  pay.onclick = event => {
   const target = event.target.closest('[data-contract-remove-pay]');
   if (!target) return;
   const index = Number(target.dataset.contractRemovePay);
   draft.lines.splice(index, 1);
   if (!draft.lines.length) draft.lines.push(payLine());
   renderPay();
   renderComparison();
   pay.children[Math.min(index, pay.children.length - 1)].querySelector('input').focus();
  };
  form.onsubmit = event => {
   event.preventDefault();
   remember();
   if (!validate()) return;
   returnFocus = event.submitter;
   void refresh(() => {
    if (!review()) return;
    const term = wageAt(person, draft.fields.start);
    if (comparison || wageChanged(term)) showComparison(term, true);
    else hideComparison();
   });
  };
  find('[data-contract-edit]').onclick = () => {
   showForm();
   (returnFocus || form.querySelector('[type=submit]')).focus();
  };
  printButton.onclick = () => {
   void refresh(() => {
    if (preview.hidden) return;
    const term = wageAt(person, draft.fields.start);
    if (wageChanged(term)) {
     showComparison(term, true);
     return;
    }
    try { printSheet(content,'근로계약서 인쇄','근로계약서 - ' + draft.fields.worker + ' - ' + draft.fields.start); }
    catch { tell('인쇄 창을 열지 못했습니다. 다시 시도해주세요.'); }
   });
  };
  modal.onclose = () => {
   dialogs.delete(modal);
   modal.remove();
   if (isCurrent() && trigger.isConnected) trigger.focus({preventScroll:true});
  };
  find('[data-contract-close]').onclick = () => modal.close();
  dialogs.add(modal);
  document.body.append(modal);
  modal.showModal();
  if (comparison) showComparison(wageAt(person, draft.fields.start), true);
  else fields.namedItem('size').focus();
 }

 function registrationDates(draft) {
  const fields = draft?.fields;
  if (!fields?.signed || !fields.start || !forms[fields.type] ||
      (fields.type === 'part' && !fields.partTerm) || (hasEnd(fields) && !fields.end)) return null;
  return {signedOn:fields.signed, start:fields.start, end:hasEnd(fields) ? fields.end : ''};
 }

 g.ClinicEmploymentContract = {open, registrationDates};
})(window);
