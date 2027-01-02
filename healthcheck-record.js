/* Health check report draft. AI never reads attached clinical photos. */
(function(g){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy=v=>JSON.parse(JSON.stringify(v)),uid=()=>crypto.randomUUID(),today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
const exams={physical:'신체검사·활력징후',nutrition:'체형·근육 상태',skin:'피부',ears:'귀',eyes:'안과',oral:'구강·치과',cardiac:'심장',respiratory:'호흡기',abdomen:'복부',musculoskeletal:'근골격',neurologic:'신경',radiograph:'방사선 소견',ultrasound:'초음파 소견',other:'기타 검사'};
const kinds={patient:'환자 사진',radiograph:'방사선',ultrasound:'초음파',eye:'안과',oral:'구강·치아',other:'기타'};
const texts={overview:'핵심 요약',summary:'종합소견',management:'관리계획',followup:'추적관찰·재검 계획',questions:'의료진 검토사항 · 보호자 보고서에는 제외'};
const aiReviewFailureLabels=new Map([
 ['evidence_mismatch','AI 인용과 검사 근거 불일치'],
 ['ai_request_failed','AI 요청 실패'],
 ['ai_timeout','AI 응답 시간 초과'],
 ['output_limit','AI 응답 작성 한도 초과'],
 ['invalid_response','AI 대조 응답 검증 실패']
]);
function aiReviewTitle(review){
 if(review?.status==='completed')return 'AI 근거 대조 완료';
 const label=aiReviewFailureLabels.get(review?.failureReason);
 return 'AI 근거 대조 미완료'+(label?' · '+label:'');
}

const PHOTO_LIMIT=60;
const steps=[['exams','문진·신체검사'],['cbc','혈구검사'],['labs','혈청생화학검사'],['urine','요검사'],['additional','추가 검사'],['radiograph','방사선'],['ultrasound','초음파'],['eyes','안과'],['oral','구강·치아'],['summary','종합소견·관리계획']];
// Public, analyzer-specific starting configurations; values and review flags are never seeded.
// Sources checked 2026-11-28; the actual laboratory report takes precedence.
const manualLabSources={cbc:'https://www.idexx.com/files/procyte-dx-reference-ranges-en.pdf',chem:'https://ca.idexx.com/files/06-18790-09-catalyst-species-reference-ranges-en.pdf',urine:'https://www.merckvetmanual.com/clinical-pathology-and-procedures/diagnostic-procedures-for-the-private-practice-laboratory/urinalysis'};
const manualCBC={
 WBC:['K/μL','5.05 - 16.76','2.87 - 17.02'],NEU:['K/μL','2.95 - 11.64','2.30 - 10.29'],LYM:['K/μL','1.05 - 5.10','0.92 - 6.88'],MONO:['K/μL','0.16 - 1.12','0.05 - 0.67'],EOS:['K/μL','0.06 - 1.23','0.17 - 1.57'],BASO:['K/μL','0.00 - 0.10','0.01 - 0.26'],RBC:['M/μL','5.65 - 8.87','6.54 - 12.20'],HGB:['g/dL','13.1 - 20.5','9.8 - 16.2'],HCT:['%','37.3 - 61.7','30.3 - 52.3'],MCV:['fL','61.6 - 73.5','35.9 - 53.1'],MCH:['pg','21.2 - 25.9','11.8 - 17.3'],MCHC:['g/dL','32.0 - 37.9','28.1 - 35.8'],RDW:['%','13.6 - 21.7','15.0 - 27.0'],RETIC:['K/μL','10.0 - 110.0','3.0 - 50.0'],PLT:['K/μL','148 - 484','151 - 600']
};
const manualCHEM={
 GLU:['mg/dL','74 - 143','74 - 159'],BUN:['mg/dL','7 - 27','16 - 36'],CREA:['mg/dL','0.5 - 1.8','0.8 - 2.4'],SDMA:['μg/dL','0 - 14','0 - 14'],TP:['g/dL','5.2 - 8.2','5.7 - 8.9'],ALB:['g/dL','2.3 - 4.0','2.2 - 4.0'],GLOB:['g/dL','2.5 - 4.5','2.8 - 5.1'],ALT:['U/L','10 - 125','12 - 130'],AST:['U/L','0 - 50','0 - 48'],ALP:['U/L','23 - 212','14 - 111'],GGT:['U/L','0 - 11','0 - 4'],TBIL:['mg/dL','0.0 - 0.9','0.0 - 0.9'],CHOL:['mg/dL','110 - 320','65 - 225'],TG:['mg/dL','10 - 100','10 - 100'],Ca:['mg/dL','7.9 - 12.0','7.8 - 11.3'],P:['mg/dL','2.5 - 6.8','3.1 - 7.5'],Na:['mmol/L','144 - 160','150 - 165'],K:['mmol/L','3.5 - 5.8','3.5 - 5.8'],Cl:['mmol/L','109 - 122','112 - 129']
};
const manualChemAge={
 young:{dog:{GLU:'77 - 150',BUN:'7 - 29',CREA:'0.3 - 1.2',SDMA:'0 - 16',TP:'4.8 - 7.2',ALB:'2.1 - 3.6',GLOB:'2.3 - 3.8',ALT:'8 - 75',ALP:'46 - 337',GGT:'0 - 2',TBIL:'0.0 - 0.8',CHOL:'100 - 400',TG:'0 - 33',Ca:'7.8 - 12.6',P:'5.1 - 10.4',Na:'145 - 157',K:'3.5 - 5.5',Cl:'105 - 119'},cat:{GLU:'77 - 153',BUN:'16 - 33',CREA:'0.6 - 1.6',TP:'5.2 - 8.2',ALB:'2.2 - 3.9',GLOB:'2.8 - 4.8',ALT:'12 - 115',AST:'0 - 32',ALP:'14 - 192',GGT:'0 - 1',CHOL:'62 - 191',TG:'8 - 54',Ca:'7.9 - 11.3',P:'4.5 - 10.4',K:'3.7 - 5.9',Cl:'115 - 126'}},
 senior:{dog:{ALB:'2.2 - 3.9',GLU:'70 - 143'},cat:{ALB:'2.3 - 3.9',GLU:'71 - 159'}}
};
const manualAges={young:'성장기',adult:'성체',senior:'노령'};
const manualUrine={요색:['정성','색·농축도 함께 해석'],요잠혈:['정성','음성'],요빌리루빈:['정성','동물종·요비중과 함께 해석','음성'],요유로빌리노겐:['정성','단독 판정 제한'],요케톤:['정성','음성'],요단백:['정성','요비중·요침사와 함께 해석'],요아질산염:['정성','동물에서 단독 판정 부적합'],요당:['정성','음성'],pH:['—','식이·검체 상태와 함께 해석'],USG:['—','수분 상태·신장 수치와 함께 해석'],요백혈구반응:['정성','동물에서 단독 판정 부적합'],UPC:['—','요침사·임상 상태와 함께 해석'],요침사:['정성','채취 방법·현미경 소견 확인']};
// Extra defaults are assay-specific reference configurations, not diagnoses or treatment targets.
const extraReferenceSources={
 idexx:['IDEXX Reference Lab 2023','https://www.idexx.com/media/filer_public/1b/bb/1bbba9e4-c494-4982-99f5-d2316ad11b0f/2023-idexx-reference-lab-dos-web.pdf'],
 pli:['Texas A&M · Spec cPL/fPL','https://vetmed.tamu.edu/gilab/service/assays/pli/'],
 tli:['Texas A&M · TLI (2024 개 기준 개정)','https://vetmed.tamu.edu/gilab/service/assays/tli/'],
 vitamins:['Texas A&M · B12/Folate','https://vetmed.tamu.edu/gilab/service/assays/b12folate/'],
 crp:['IDEXX Catalyst CRP (2024)','https://www.idexx.se/files/06-0007709-02-using-the-catalyst-crp-test-en-gb.pdf'],
 saa:['Bionote Vcheck Feline SAA 3.0','https://sdbiosensor.de/wp-content/uploads/2026/10/sdbiosensor-bionote-vcheckf-brochure-en20261005.pdf'],
 coag:['Cornell 비교응고검사실','https://www.vet.cornell.edu/animal-health-diagnostic-center/testing-laboratories/comparative-coagulation/assay-reference-intervals'],
 adrenal:['AAHA 부신 검사 지침','https://www.aaha.org/resources/2023-aaha-selected-endocrinopathies-of-dogs-and-cats-guidelines/diagnostic-testing-and-monitoring-3/'],
 lddst:['AAHA 코르티솔 검사 지침','https://www.aaha.org/resources/2023-aaha-selected-endocrinopathies-of-dogs-and-cats-guidelines/diagnostic-testing-and-monitoring-2/'],
 infection:['IDEXX 감염성 검사 안내','https://www.idexx.com/files/09-2690804-00-feline-triple-infectious-disease-clinical-reference-guide-en-na.pdf']
};
// Rows: name, group, unit, canine reference, feline reference, source key. null excludes that species.
const manualExtraPanels={
 '심장표지자':{tab:'additional',help:'NT-proBNP는 Cardiopet 선별 기준입니다. 품종·증상에 따라 해석이 달라지며 cTnI는 검사법별 차이가 큽니다. 수치만으로 심장병을 확정하거나 배제하지 않습니다.',rows:[['NT-proBNP','심장표지자','pmol/L','< 900','< 100','idexx'],['cTnI','심장표지자','ng/mL','< 0.2','< 0.2','idexx']]},
 '갑상선':{tab:'additional',help:'Free T4는 일반 측정법 기준이며 평형투석(ED)과 구분합니다. 개 TSH 기준을 고양이에 적용하지 않습니다. 약물·동반 질환과 함께 해석하세요.',rows:[['Total T4','호르몬검사','μg/dL','1.0 - 4.0','0.8 - 4.7','idexx'],['Free T4','호르몬검사','ng/dL','0.6 - 3.7','0.7 - 2.6','idexx'],['TSH','호르몬검사','ng/mL','0.05 - 0.42',null,'idexx']]},
 'Free T4 · 평형투석(ED)':{tab:'additional',help:'평형투석법 전용 기준입니다. 일반 Free T4와 별도 검사로 보존합니다.',rows:[['Free T4 (ED)','호르몬검사','ng/dL','0.7 - 3.7','1.2 - 4.3','idexx']]},
 '기초 Cortisol':{tab:'additional',help:'기초 농도의 참고범위입니다. 부신 질환의 진단 기준이나 치료 목표와 같지 않으며 자극·억제검사 결과와 구분합니다.',rows:[['기초 Cortisol','호르몬검사','μg/dL','1.0 - 6.0','0.3 - 8.8','idexx']]},
 'ACTH 자극검사':{tab:'additional',help:'채혈 시점·자극 약제·진단 또는 치료 모니터링 목적에 따라 기준이 달라집니다. 검사기관의 해당 프로토콜 범위를 직접 수정해주세요.',rows:[['ACTH 전 Cortisol','호르몬검사','μg/dL','진단·치료 목적 및 자극 전후 결과로 해석','진단·치료 목적 및 자극 전후 결과로 해석','adrenal'],['ACTH 후 Cortisol','호르몬검사','μg/dL','채혈 시점·자극 약제·검사 목적에 따라 해석','채혈 시점·자극 약제·검사 목적에 따라 해석','adrenal']]},
 'LDDST':{tab:'additional',help:'기초·4시간·8시간 결과를 함께 기록합니다. 종별 투여·채혈 프로토콜과 검사실 판정 기준을 확인하세요.',rows:[['LDDST 0시간 Cortisol','호르몬검사','μg/dL','0·4·8시간 변화와 검사실 기준으로 해석','종별 프로토콜·검사실 기준으로 해석','lddst'],['LDDST 4시간 Cortisol','호르몬검사','μg/dL','0·4·8시간 변화와 검사실 기준으로 해석','종별 프로토콜·검사실 기준으로 해석','lddst'],['LDDST 8시간 Cortisol','호르몬검사','μg/dL','0·4·8시간 변화와 검사실 기준으로 해석','종별 프로토콜·검사실 기준으로 해석','lddst']]},
 '염증표지자 · CRP/SAA':{tab:'labs',help:'개는 Catalyst CRP(mg/L), 고양이는 Vcheck SAA 3.0(μg/mL) 기준입니다. 다른 장비의 범위와 혼용하지 마세요.',rows:[['CRP','기타 혈액검사','mg/L','0 - 10',null,'crp'],['SAA','기타 혈액검사','μg/mL',null,'< 5','saa']]},
 '췌장 특이 리파아제 · cPL/fPL':{tab:'labs',help:'Spec cPL/fPL 기준입니다. Catalyst PL의 U/L 결과와 서로 바꿔 쓰지 않습니다. 참고범위 초과만으로 췌장염을 확정하지 않습니다.',rows:[['cPL','췌장 관련','μg/L','0 - 200',null,'pli'],['fPL','췌장 관련','μg/L',null,'0 - 4.4','pli']]},
 '소화·흡수 · TLI/B12/Folate':{tab:'labs',help:'Texas A&M 검사실 기준입니다. TLI는 공복 검체와 임상 증상을 함께 확인하며, B12·엽산은 보충 여부에 따라 해석합니다.',rows:[['TLI','췌장 관련','μg/L','≥ 10.9','12.0 - 82.0','tli'],['Cobalamin (B12)','기타 혈액검사','ng/L','251 - 908','290 - 1500','vitamins'],['Folate','기타 혈액검사','μg/L','7.7 - 24.4','9.7 - 21.6','vitamins']]},
 '담즙산 · 식전/식후':{tab:'labs',help:'식전과 식후 검체를 구분합니다. 공복 여부·급여 후 채혈 시점·황달·약물의 영향을 함께 확인하세요.',rows:[['식전 담즙산','간·담도 관련','μmol/L','0.0 - 14.9','0.0 - 6.9','idexx'],['식후 담즙산','간·담도 관련','μmol/L','0.0 - 29.9','0.0 - 14.9','idexx']]},
 '프럭토사민':{tab:'labs',help:'건강한 동물의 참고범위이며 당뇨 치료 목표 범위가 아닙니다. 단백질 상태와 혈당 추이를 함께 해석하세요.',rows:[['Fructosamine','혈당','μmol/L','177 - 314','191 - 349','idexx']]},
 '응고검사':{tab:'labs',help:'Cornell 검사실의 구연산 혈장·시약별 기준입니다. 병원 장비에는 해당 장비의 범위를 사용하세요. D-dimer의 FEU/DDU 단위는 검사실 확인 없이 환산하지 않습니다.',rows:[['PT','기타 혈액검사','sec','11.0 - 15.5','15.0 - 20.0','coag'],['aPTT','기타 혈액검사','sec','11.0 - 17.5','13.3 - 20.2','coag'],['Fibrinogen','기타 혈액검사','mg/dL','150 - 490','76 - 270','coag'],['D-dimer','기타 혈액검사','ng/mL','0 - 575','0 - 250','coag']]},
 '감염성 검사':{tab:'additional',help:'항원·항체 결과는 별개로 입력합니다. 음성은 감염을 완전히 배제하지 않으며 검사 시점·노출·백신·모체항체에 따라 추가 확인이 필요할 수 있습니다.',rows:[['심장사상충 항원','감염성 검사','정성','음성','음성','infection'],['심장사상충 항체','감염성 검사','정성',null,'음성','infection'],['FeLV 항원','감염성 검사','정성',null,'음성','infection'],['FIV 항체','감염성 검사','정성',null,'음성','infection']]}
};
function extraLabDefaults(kind,species,ranges=true){const panel=manualExtraPanels[kind];if(!panel||!['dog','cat'].includes(species))return [];return panel.rows.filter(r=>r[species==='dog'?3:4]!==null).map(r=>({name:r[0],group:r[1],unit:r[2],reference:ranges?r[species==='dog'?3:4]:'',source:'직접 입력 · '+(ranges?'공개 기본값 ':'단위 기본값 ')+extraReferenceSources[r[5]][0]+' · '+(species==='dog'?'개':'고양이')}));}
const manualInterpretiveReferences=new Set([...Object.values(manualUrine).flat(),...Object.values(manualExtraPanels).flatMap(p=>p.rows.flatMap(r=>r.slice(3,5)))].filter(x=>typeof x==='string'&&(x.includes('해석')||x.includes('판정')||x.includes('확인'))));
function manualLabDefaults(kind,species,age='',ranges=true){
 if(manualExtraPanels[kind])return extraLabDefaults(kind,species,ranges);
 if(!['dog','cat'].includes(species)||!['CBC','생화학','요검사'].includes(kind))return [];
 if(kind==='생화학'&&ranges&&!manualAges[age])return [];
 const animal=species==='dog'?'개':'고양이',device=kind==='CBC'?'ProCyte Dx':kind==='생화학'?'Catalyst '+manualAges[age]:'요검사 해석 기준',source='직접 입력 · '+(ranges?'공개 기본값 '+device:'단위 기본값')+' · '+animal;
 return templates[kind].map(name=>{const entry=kind==='CBC'?manualCBC[name]:kind==='생화학'?manualCHEM[name]:manualUrine[name.replace(/\s/g,'')];const unit=entry?.[0]||'',reference=!ranges?'':kind==='생화학'?(manualChemAge[age]?.[species]?.[name]??entry?.[species==='dog'?1:2]??''):kind==='CBC'?(entry?.[species==='dog'?1:2]||''):(entry?.[species==='cat'&&entry.length>2?2:1]||'');return {name,group:kind==='요검사'?'요검사':labGroup({name}),unit,reference,source};});
}
// Fill imported rows only on an explicit, reviewed selection. Never convert units or results.
const labBlank=v=>!String(v??'').trim();
function defaultUnitKey(v){return String(v||'').trim().replace(/[µμ]/g,'u').replace(/\s/g,'').replace(/^10\^6\/uL$/,'M/uL').replace(/^10\^3\/uL$/,'K/uL').replace(/^sec$/,'s');}
const labDefaultFingerprint=rows=>JSON.stringify(rows.map(r=>['id','name','originalName','group','value','unit','reference','source','date','confirmed'].map(k=>r[k]??'')));
function missingLabDefaults(existing,kind,species,age,date,tab){
 const plan={kind,species,age,date,tab,fingerprint:labDefaultFingerprint(existing),items:[],skipped:[]},configs=manualLabDefaults(kind,species,age,true);
 if(!configs.length)return plan;
 for(const r of existing){
  if(tab&&labTab(r)!==tab||!labBlank(r.unit)&&!labBlank(r.reference))continue;
  const matches=configs.filter(c=>(labTab(r)==='urine')===(labTab(c)==='urine')&&canonicalName(r.name,r.group)===canonicalName(c.name,c.group));
  if(matches.length!==1)continue;
  const c=matches[0];let reason='';
  if(!r.id||existing.filter(x=>x.id===r.id).length!==1)reason='검사 식별 확인 필요';
  else if(r.date&&r.date!==date)reason='다른 날짜의 검사 · 참고용 유지';
  else if(!labBlank(r.unit)&&defaultUnitKey(r.unit)!==defaultUnitKey(c.unit))reason='단위가 달라 기본 참고범위 적용 제외';
  const patch={};if(labBlank(r.unit)&&c.unit)patch.unit=c.unit;if(labBlank(r.reference)&&c.reference)patch.reference=c.reference;
  const fields=Object.keys(patch);if(!fields.length)continue;
  const basis=c.source.replace(/^직접 입력 · /,''),source=(r.source?r.source+'\n':'')+'[기본값 보완: '+basis+'; '+fields.map(k=>k==='unit'?'단위':'참고범위').join('·')+']';
  if(source.length>160&&!reason)reason='기존 출처가 길어 검사 설정에서 직접 확인';
  if(reason){plan.skipped.push({id:r.id,name:r.name,reason});continue;}
  plan.items.push({id:r.id,name:r.name,value:r.value,unit:r.unit,reference:r.reference,patch,basis,source,unitReview:labBlank(r.unit)&&!labBlank(r.reference)});
 }return plan;
}
function applyMissingLabDefaults(existing,plan,selected,species,date){
 if(!plan||plan.species!==species||plan.date!==date||plan.fingerprint!==labDefaultFingerprint(existing))return {labs:copy(existing),filled:0,stale:true};
 const fresh=missingLabDefaults(existing,plan.kind,species,plan.age,date,plan.tab),ids=new Set(selected),picks=new Map(fresh.items.filter(x=>ids.has(x.id)).map(x=>[x.id,x]));
 return {labs:existing.map(r=>{const p=picks.get(r.id);return p?{...copy(r),...p.patch,source:p.source,confirmed:false}:copy(r);}),filled:picks.size,stale:false};
}
function labDefaultsUndo(before,after){return after.flatMap(r=>{const old=before.find(x=>x.id===r.id);if(!old)return [];const fields=['unit','reference'].filter(k=>old[k]!==r[k]);return fields.length?[{id:r.id,before:copy(old),after:copy(r),fields,touched:[]}]:[];});}
function undoLabDefaults(existing,entries){let restored=0,preserved=0;const labs=existing.map(r=>{const op=entries.find(x=>x.id===r.id);if(!op)return copy(r);const out=copy(r);if(['name','group','date'].some(k=>r[k]!==op.after[k])){preserved+=op.fields.length;return out;}for(const k of op.fields){if(!op.touched.includes(k)&&r[k]===op.after[k]){out[k]=op.before[k];restored++;}else preserved++;}const complete=op.fields.every(k=>out[k]===op.before[k])&&op.touched.length===0;if(complete&&r.source===op.after.source)out.source=op.before.source;if(op.fields.some(k=>out[k]!==r[k]))out.confirmed=complete&&labDefaultFingerprint([r])===labDefaultFingerprint([op.after])?op.before.confirmed:false;return out;});return {labs,restored,preserved};}
function labReviewLabel(r){const source=String(r.source||'');if(source.includes('[기본값 수정:'))return '수정값 확인';if(source.includes('[기본값 보완:'))return '기본값 확인';if(source.startsWith('직접 입력 · ')||!source)return '입력 확인';return r.confirmed?'원본 대조':'수정값 확인';}
function labDisplayStatus(r){return needsReview(r)?labReviewLabel(r)+' 필요':rangeStatus(r);}
let manualDefaultSignatures=null;
const manualSignature=r=>JSON.stringify([r.name,r.group,r.source,r.unit,r.reference]);
function untouchedManualDefault(r){
 if(r.value||r.confirmed||r.date||!String(r.source||'').startsWith('직접 입력 · '))return false;
 if(!manualDefaultSignatures){manualDefaultSignatures=new Set();for(const species of ['dog','cat'])for(const kind of ['CBC','생화학','요검사',...Object.keys(manualExtraPanels)])for(const age of kind==='생화학'?Object.keys(manualAges):[''])for(const ranges of [true,false])for(const config of manualLabDefaults(kind,species,age,ranges))manualDefaultSignatures.add(manualSignature(config));}
 return manualDefaultSignatures.has(manualSignature(r));
}
function addManualLabs(existing,kind,species,age,ranges=true){
 const out=copy(existing);let added=0,filled=0;for(const config of manualLabDefaults(kind,species,age,ranges)){
  const matches=out.filter(r=>(labTab(r)==='urine')===(labTab(config)==='urine')&&canonicalName(r.name,r.group)===canonicalName(config.name,config.group));
  if(!matches.length){out.push(row(config));added++;continue;}
  // Existing lab results, dates, sources and customized configurations always win.
  if(matches.length!==1)continue;const r=matches[0];if(r.value||r.confirmed||r.date||r.source||r.unit||r.reference)continue;
  Object.assign(r,{unit:config.unit,reference:config.reference,source:config.source});filled++;
 }return {labs:out,added,filled};
}
const extraTemplates={'혈압':['수축기 혈압 · SBP','이완기 혈압 · DBP','평균혈압 · MAP'],'심장표지자':['NT-proBNP','cTnI'],'갑상선':['Total T4','Free T4','TSH'],'기초 Cortisol':['기초 Cortisol'],'ACTH 자극검사':['ACTH 전 Cortisol','ACTH 후 Cortisol'],'LDDST':['LDDST 0시간 Cortisol','LDDST 4시간 Cortisol','LDDST 8시간 Cortisol'],'감염성 검사':['심장사상충 항원','심장사상충 항체','FeLV 항원','FIV 항체']};
const extraGroups=['혈압','심장표지자','호르몬검사','감염성 검사','기타 검사'];
const imageStep=k=>['radiograph','ultrasound','eyes','oral'].includes(k);
const photoKindForStep=k=>k==='eyes'?'eye':k;
const examForPhoto=k=>k==='eye'?'eyes':k;
const physicalFields=[['체온 (°C)','number','0.1'],['심박수 (회/분)','number','1'],['호흡수 (회/분)','number','1'],['모세혈관 재충만 시간 · CRT (초)','text'],['점막색 · MMC','text'],['표재 림프절 · Superficial lymph node','text'],['의식 상태 · Mentation','text'],['청진 · Auscultation','text'],['피부 탄력 · Skin turgor','text']];
// Entry suggestions only; no interpretation or default normal finding. See AAHA 2024 fluid guidelines.
const physicalCaptions=['체온 · °C','심박수 · 회/분','호흡수 · 회/분','CRT · 초','점막색 · MMC','표재 림프절','의식 상태','청진','피부 탄력'];
const physicalChoices={3:['<1','1–2','>2','측정 불가'],4:['분홍색','창백','발적','청색·회색','황색','평가 불가'],5:['종대 없음','국소 종대','다발성 종대','촉진 불가'],6:['명료','침울','기면','혼미','혼수','평가 불가'],7:['특이 소견 없음','심잡음','불규칙 심음','호흡음 이상','평가 불가'],8:['즉시 회복','회복 지연','평가 불가']};
const eyeResponses=['반응 있음','감소·지연','반응 없음','평가 불가','미검사'];
const eyeTests=[['눈물량 · STT-1','mm/min'],['안압 · IOP','mmHg'],['위협반응 · Menace'],['눈부심반사 · Dazzle'],['안검반사 · Palpebral'],['직접 동공빛반사 · Direct PLR'],['간접 동공빛반사 · Consensual PLR']];
function eyeLabels(){return eyeTests.flatMap(([name])=>['우안 OD','좌안 OS'].map(side=>side+' · '+name));}
function clinicalValues(value,fields){const values=splitClinicalText(value,fields.map(f=>f[0]));for(const [label,type,unit] of fields)if(type==='number'&&values[label]){const raw=values[label],n=unit&&raw.endsWith(' '+unit)?raw.slice(0,-unit.length-1):raw;if(/^\d+(?:\.\d+)?$/.test(n))values[label]=n;else {values.note=[label+': '+raw,values.note].filter(Boolean).join('\n');delete values[label];}}return values;}
function labTab(r){const group=labGroup(r);return group==='CBC · 혈구검사'?'cbc':group==='요검사'?'urine':extraGroups.includes(group)?'additional':'labs';}
function importPreview(existing,incoming,mode,date){let working=copy(existing),added=0,replaced=0,kept=0;for(const raw of incoming){const next=mergeLabs(working,[raw],mode,date);if(next.length>working.length)added++;else if(JSON.stringify(next)!==JSON.stringify(working))replaced++;else kept++;working=next;}return {added,replaced,kept};}

const mcsChoices=['정상 근육량 (Normal)','가벼운 근육 소실 (Mild loss)','중등도 근육 소실 (Moderate loss)','심한 근육 소실 (Severe loss)'];
const aliases={'SYSTOLIC BP':'SBP','SYSTOLIC BLOOD PRESSURE':'SBP','수축기 혈압':'SBP','수축기 혈압 · SBP':'SBP','DIASTOLIC BP':'DBP','DIASTOLIC BLOOD PRESSURE':'DBP','이완기 혈압':'DBP','이완기 혈압 · DBP':'DBP','MEAN BP':'MAP','MEAN ARTERIAL PRESSURE':'MAP','평균혈압':'MAP','평균 혈압':'MAP','평균혈압 · MAP':'MAP',CREATININE:'CREA',CRE:'CREA',크레아티닌:'CREA',ALBUMIN:'ALB',알부민:'ALB',GLUCOSE:'GLU',혈당:'GLU',ALKP:'ALP',TBILI:'TBIL',PHOS:'P',PHOSPHORUS:'P',SODIUM:'NA',나트륨:'NA',POTASSIUM:'K',칼륨:'K',CHLORIDE:'CL',염소:'CL',HEMOGLOBIN:'HGB',HB:'HGB',HEMATOCRIT:'HCT',CHOLESTEROL:'CHOL',TRIGLYCERIDES:'TG'};
// Keep specimen identity separate: urine glucose/protein are not blood glucose/protein.
const urineAliases={COLOR:'요색',COLOUR:'요색','URINE COLOR':'요색',BLOOD:'요잠혈',HEME:'요잠혈',OCCULTBLOOD:'요잠혈',BILIRUBIN:'요빌리루빈',BIL:'요빌리루빈',UROBILINOGEN:'요유로빌리노겐',UBG:'요유로빌리노겐',KETONE:'요케톤',KETONES:'요케톤',KET:'요케톤',PROTEIN:'요단백',PRO:'요단백',TP:'요단백',UPRO:'요단백',NITRITE:'요아질산염',NIT:'요아질산염',GLUCOSE:'요당',GLU:'요당',PH:'PH','SPECIFIC GRAVITY':'USG',SG:'USG',LEUKOCYTES:'요백혈구 반응',LEUKOCYTE:'요백혈구 반응',LEU:'요백혈구 반응',UCRE:'요크레아티닌',RBC:'요적혈구',WBC:'요백혈구',SEDIMENT:'요침사'};
function canonicalName(name,group=''){let n=String(name||'').trim().toUpperCase().replace(/\s*\((?:IDEXX|CATALYST|PROCYTE|VETSCAN|ZOETIS|VCHECK|V200)[^)]*\)\s*$/i,'').replace(/\s*[-_/]\s*(?:IDEXX|CATALYST|PROCYTE|VETSCAN|ZOETIS|VCHECK).*$/i,'').trim();const urine=/요검사|urine|urinalysis/i.test(group)||/\(\s*(?:URINE|U)\s*\)|^URINE\s+/i.test(n)||['SPECIFIC GRAVITY','UPRO','UCRE'].includes(n);if(urine){n=n.replace(/\s*\(\s*(?:URINE|U)\s*\)/g,'').replace(/^URINE\s+/,'').trim();return urineAliases[n]||n;}return ({TRIG:'TG',LIPA:'LIP',FRU:'FRUCTOSAMINE',TT4:'TOTAL T4','ALB/GL':'A/G','BUN/CR':'BUN/CREA','NA/K':'NA/K'})[n]||aliases[n]||n;}
function normalizedLab(raw){const name=canonicalName(raw.name,raw.group);return {...raw,name,originalName:raw.originalName||raw.name,group:labGroup({...raw,name})};}
function labDefaultOrigin(r){let source=String(r.source||''),unitFilled=false,m;while((m=source.match(/\n?\[기본값 (?:보완|수정): [^\]\r\n]+; (단위(?:·참고범위)?|참고범위)\]$/))){unitFilled=unitFilled||m[1].startsWith('단위');source=source.slice(0,m.index);}return {source:source.trim().toUpperCase(),unitFilled};}
function sameLab(a,b,date){const ao=labDefaultOrigin(a),bo=labDefaultOrigin(b),sameUnit=String(a.unit||'').trim().toLowerCase()===String(b.unit||'').trim().toLowerCase()||ao.unitFilled&&labBlank(b.unit)||bo.unitFilled&&labBlank(a.unit);return labTab(a)===labTab(b)&&canonicalName(a.name,a.group)===canonicalName(b.name,b.group)&&(a.date||date)===(b.date||date)&&ao.source===bo.source&&sameUnit;}
function emptyLabMatch(a,b,date){
 const normalized=(v,key)=>String(v[key]||'').trim().toLowerCase();
 return !String(a.value??'').trim()&&!a.confirmed&&labTab(a)===labTab(b)&&canonicalName(a.name,a.group)===canonicalName(b.name,b.group)&&(!a.date||a.date===(b.date||date))&&(untouchedManualDefault(a)||['source','unit','reference'].every(k=>!normalized(a,k)||normalized(a,k)===normalized(b,k)));
}
function labMatchesSearch(r,query){const q=String(query||'').trim().toUpperCase();if(!q)return true;const names=[r.name,r.originalName,canonicalName(r.name,r.group),...Object.keys(aliases).filter(k=>canonicalName(k,r.group)===canonicalName(r.name,r.group))];return names.some(n=>String(n||'').toUpperCase().includes(q));}
function proposalContext(chart){return JSON.stringify(Object.fromEntries(['date','time','weight','patient','history','medications','bcs','mcs','exams','comparisonRecordId'].map(k=>[k,chart[k]]).concat([['labs',(chart.labs||[]).map(r=>Object.fromEntries(['name','group','value','unit','reference','source','date'].map(k=>[k,r[k]])))],['images',(chart.images||[]).map(im=>({kind:im.kind,caption:im.caption}))]])));}
function mergeLabs(existing,incoming,mode,date){const out=copy(existing);for(const raw of incoming){if(!String(raw.value??'').trim())continue;const r=row({...normalizedLab(raw),date,confirmed:true});let matches=out.map((v,i)=>sameLab(v,r,date)?i:-1).filter(i=>i>=0);if(mode!=='append'&&!matches.length){matches=out.map((v,i)=>emptyLabMatch(v,r,date)?i:-1).filter(i=>i>=0);}if(mode==='append'||matches.length!==1){out.push(r);continue;}const i=matches[0];if(mode==='replace')out[i]={...r,id:out[i].id};else if(!String(out[i].value??'').trim())out[i]={...r,id:out[i].id};}return out;}
function reviewableLab(r){return !!String(r.name||'').trim()&&!!String(r.value??'').trim()&&!waiting(r.value)&&r.value!=='미검사';}
function needsReview(r){return String(r.value??'').trim()!==''&&!waiting(r.value)&&r.value!=='미검사'&&!r.confirmed;}
function waiting(value){return /^결과\s*대기(?:\s|$)/m.test(String(value||'').trim());}
function visibleLab(r,mode){return mode==='waiting'?waiting(r.value):mode==='entered'?!!r.value:mode==='abnormal'?['높음','낮음'].includes(rangeStatus(r)):mode==='review'?needsReview(r):true;}
function patientDetail(d,p){const birth=d.patient?.birthDate||p.birthDate;let age='나이 미입력';if(birth&&birth<=d.date){const b=new Date(birth+'T00:00:00Z'),t=new Date(d.date+'T00:00:00Z');let months=(t.getUTCFullYear()-b.getUTCFullYear())*12+t.getUTCMonth()-b.getUTCMonth()-(t.getUTCDate()<b.getUTCDate()?1:0);if(Number.isFinite(months))age=months<12?Math.max(0,months)+'개월':Math.floor(months/12)+'세'+(months%12?' '+months%12+'개월':'');}const sex=d.patient?.sex||p.sex,n=d.patient?.neutered||p.neutered;return [age,d.patient?.breed||p.breed||'품종 미입력',sex==='male'||sex==='female'?(n==='yes'?'중성화 ':'')+(sex==='male'?'수컷':'암컷'):'성별 미입력',d.weight?d.weight+' kg':'체중 미입력'].join(' · ');}
function nutritionHTML(d){return '<section class="hc-nutrition"><h3>체형·근육 상태</h3><div class="hc-fields"><label>체형 점수 · BCS<select data-bcs><option value="">미평가</option>'+Array.from({length:9},(_,i)=>'<option value="'+(i+1)+'" '+(d.bcs===i+1?'selected':'')+'>'+(i+1)+'/9</option>').join('')+'</select></label><label>근육 상태 · MCS<select data-mcs><option value="">미평가</option>'+mcsChoices.map(x=>'<option '+(d.mcs===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label></div>'+examField('nutrition','영양 관련 추가 소견',d.exams.nutrition)+'</section>';}

const templates={CBC:['WBC','NEU','LYM','MONO','EOS','BASO','RBC','HGB','HCT','MCV','MCH','MCHC','RDW','RETIC','PLT'],생화학:['GLU','BUN','CREA','SDMA','TP','ALB','GLOB','ALT','AST','ALP','GGT','TBIL','CHOL','TG','Ca','P','Na','K','Cl'],요검사:['요색','요잠혈','요빌리루빈','요유로빌리노겐','요케톤','요단백','요아질산염','요당','pH','USG','요백혈구 반응','UPC','요침사']};

const examChoices={skin:['특이 소견 없음','발적','가려움','탈모','피부 병변'],ears:['특이 소견 없음','분비물','발적','가려움'],eyes:['특이 소견 없음','충혈','분비물','혼탁'],oral:['특이 소견 없음','치석','치은염','치아 병변'],cardiac:['특이 소견 없음','심잡음','부정맥 의심'],respiratory:['특이 소견 없음','호흡음 이상','호흡 노력 증가'],abdomen:['특이 소견 없음','복부 통증','촉진 이상'],musculoskeletal:['특이 소견 없음','파행','통증'],neurologic:['특이 소견 없음','신경학적 이상']};
const labGroups=['CBC · 혈구검사','신장 관련','간·담도 관련','단백질','혈당','지질','전해질·무기질','췌장 관련','요검사','심장표지자','호르몬검사','감염성 검사','혈압','기타 혈액검사','기타 검사'];
const labMap=[templates.CBC,['BUN','CREA','CREATININE','SDMA'],['ALT','AST','ALP','ALKP','GGT','TBIL','TBILI','DBIL','BA'],['TP','ALB','ALBUMIN','GLOB','A/G','AGR'],['GLU','GLUCOSE','FRUCTOSAMINE'],['CHOL','CHOLESTEROL','TG','TRIG'],['CA','ICA','P','PHOS','NA','K','CL','MG','TCO2'],['AMYL','AMYLASE','LIP','LIPASE','CPL','FPL','PLI','TLI'],['USG','UPC','PH','요침사']];
function labGroup(r){if(['SBP','DBP','MAP'].includes(canonicalName(r.name,r.group))&&(!r.group||['혈압','기타 검사','기타 혈액검사','blood','additional'].includes(r.group)))return '혈압';if(labGroups.includes(r.group))return r.group;if(/요검사|urine|urinalysis/i.test(r.group))return '요검사';const n=canonicalName(r.name,r.group);if(templates.요검사.some(x=>x.toUpperCase()===n)||['요크레아티닌','요적혈구','요백혈구'].includes(n))return '요검사';if(['%NEU','%LYM','%MONO','%EOS','%BASO','%RETIC','MPV','PDW','PCT','P-LCR','TNCC','BAND'].includes(n))return 'CBC · 혈구검사';if(n==='BUN/CREA')return '신장 관련';if(n==='NA/K')return '전해질·무기질';if(/^(NT[- ]?PROBNP|PROBNP|CTNI|TROPONIN I)$/i.test(n))return '심장표지자';if(/^(TOTAL T4|FREE T4|T4|FT4|TSH)$/i.test(n)||/CORTISOL/.test(n))return '호르몬검사';if(/심장사상충|HEARTWORM|FELV|FIV/.test(n))return '감염성 검사';const idx=labMap.findIndex(a=>a.some(x=>x.toUpperCase()===n));return idx<0?(r.group==='blood'?'기타 혈액검사':'기타 검사'):labGroups[idx];}
function groupedLabs(rows){return labGroups.map(group=>({group,rows:rows.map((r,i)=>({r,i})).filter(x=>labGroup(x.r)===group)})).filter(x=>x.rows.length);}
function examOptions(key){return [...new Set([...(examChoices[key]||[]),'미검사','결과 대기','평가 불가'])];}
function examField(k,l,value){if(!examChoices[k])return '<label>'+l+'<textarea data-exam="'+k+'" placeholder="관찰 소견·상세 내용">'+esc(value||'')+'</textarea></label>';const options=examOptions(k),v=String(value||''),hasDetail=v.split('\n').some(x=>x.trim()&&!options.includes(x.trim()));return '<section class="hc-exam-card" data-exam-card="'+k+'"><div class="hc-exam-title"><strong>'+l+'</strong>'+(['eyes','oral'].includes(k)?'<button type="button" data-context-photo="'+(k==='eyes'?'eye':'oral')+'">사진</button>':'')+'</div><select data-exam-choice="'+k+'" aria-label="'+l+' 소견 추가 · 복수 선택"><option value="">소견 추가 · 복수 선택</option>'+options.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select><div class="hc-finding-chips" data-exam-selected="'+k+'" aria-label="선택된 '+l+' 소견"></div><details data-exam-details="'+k+'" '+(hasDetail?'open':'')+'><summary>상세 소견 <span data-exam-preview="'+k+'">'+esc(v||'입력 없음')+'</span></summary><textarea data-exam="'+k+'" aria-label="'+l+' 상세 소견" placeholder="관찰 소견·상세 내용">'+esc(v)+'</textarea></details></section>';}

const additionalFamilies={all:'전체',pressure:'혈압',cardiac:'심장표지자',endocrine:'내분비·호르몬',infection:'감염성 검사',stool:'분변·기생충',cytology:'세포·조직검사',other:'기타 검사'};
function additionalFamily(r){const group=labGroup(r);if(group==='혈압')return 'pressure';if(group==='심장표지자')return 'cardiac';if(group==='호르몬검사')return 'endocrine';if(group==='감염성 검사')return 'infection';if(/분변|기생충|fecal|faecal/i.test(r.name))return 'stool';if(/세포|조직|cytolog|histolog/i.test(r.name))return 'cytology';return 'other';}
function splitClinicalText(value,labels){const result={note:[]};for(const line of String(value||'').split('\n')){const label=labels.find(x=>line.startsWith(x+': '));if(label&&!Object.hasOwn(result,label))result[label]=line.slice(label.length+2);else result.note.push(line);}result.note=result.note.join('\n').trim();return result;}
function joinClinicalText(fields,note){return [...Object.entries(fields).filter(([,v])=>String(v||'').trim()).map(([k,v])=>k+': '+String(v).trim()),String(note||'').trim()].filter(Boolean).join('\n');}
// Radiographic references are method-specific guidance, never automatic diagnoses.
const radiographMetrics={
 VHS:{label:'VHS (v)',title:'VHS · 척추심장크기',unit:'v',max:30,step:'0.1'},
 VLAS:{label:'VLAS (v)',title:'VLAS · 척추좌심방크기',unit:'v',max:20,step:'0.1'},
 CTR:{label:'CTR (비율)',title:'CTR · 심흉비',unit:'비율',max:1,step:'0.01'}
};
const radiographReferences={
 dog:{VHS:'8.5–10.6 v · 측면 · 건강 성견 다품종 관찰범위',VLAS:'1.4–2.2 v · 우측면 · 건강 성견 참고구간'},
 cat:{VHS:'6.7–8.1 v · 측면 · 건강 성묘 관찰범위',CTR:'0.77 초과 · VD 선형 심흉비 연구 비교기준 (정상 참고구간 아님)'}
};
function radiographKeys(species){return Object.keys(radiographReferences[species]||{});}
function radiographValues(text,species){
 const keys=radiographKeys(species),labels=keys.flatMap(k=>[radiographMetrics[k].label,k+' 참고기준']);
 const parsed=splitClinicalText(text,labels),values={},references={};
 for(const k of keys){const raw=parsed[radiographMetrics[k].label]||'';
  if(raw&&!/^\d+(?:\.\d+)?$/.test(raw)){parsed.note=[radiographMetrics[k].label+': '+raw,parsed.note].filter(Boolean).join('\n');values[k]='';}else values[k]=raw;
  // Do not assign today's default reference to an existing measurement with no saved reference.
  references[k]=parsed[k+' 참고기준']??(raw?'':radiographReferences[species][k]);
 }
 return {values,references,note:parsed.note};
}
function radiographText(species,values,references,note){
 const fields={};for(const k of radiographKeys(species)){
  const raw=String(values[k]??'').trim(),ref=String(references[k]??'').trim();
  if(raw&&(!/^\d+(?:\.\d+)?$/.test(raw)||Number(raw)<=0||Number(raw)>radiographMetrics[k].max))throw Error(k+' 측정값을 확인해주세요.');
  if(ref.length>240||/[\r\n]/.test(ref))throw Error(k+' 참고기준을 확인해주세요.');
  if(raw)fields[radiographMetrics[k].label]=raw;
  if(ref&&(raw||ref!==radiographReferences[species][k]))fields[k+' 참고기준']=ref;
 }
 const result=joinClinicalText(fields,note);if(result.length>4000)throw Error('방사선 소견은 측정값·참고기준을 포함해 4,000자까지입니다.');return result;
}
function radiographReport(text){
 const keys=Object.keys(radiographMetrics),parts=splitClinicalText(text,keys.flatMap(k=>[radiographMetrics[k].label,k+' 참고기준'])),rows=keys.filter(k=>parts[radiographMetrics[k].label]);
 if(!rows.length)return null;
 const unpaired=keys.filter(k=>!rows.includes(k)&&parts[k+' 참고기준']).map(k=>k+' 참고기준: '+parts[k+' 참고기준']);
 const note=[...unpaired,parts.note].filter(Boolean).join('\n');
 return '<table class="exam-result-table" data-exam-table="radiograph" aria-label="방사선 심장 측정값"><thead><tr><th scope="col">검사 항목</th><th scope="col">측정값</th><th scope="col">참고범위·기준</th></tr></thead><tbody>'+rows.map(k=>'<tr><th scope="row">'+esc(radiographMetrics[k].title)+'</th><td>'+esc(parts[radiographMetrics[k].label])+' '+esc(radiographMetrics[k].unit)+'</td><td>'+esc(parts[k+' 참고기준']||'미기록')+'</td></tr>').join('')+'</tbody></table><p class="muted">촬영 자세·호흡·연령·품종에 따라 해석이 달라집니다. 수치만으로 심장질환을 확진하거나 배제하지 않습니다.</p>'+(note?'<article class="report-note"><h3>방사선 소견</h3><p>'+esc(note)+'</p></article>':'');
}
function replaceFollowupGuidance(note,chosen){
 const titles=new Set();
 for(const x of chosen){
  const title=String(x.title||'관리 항목').trim();
  if(titles.has(title))throw Error('같은 제목의 관리 항목은 하나씩 선택해주세요.');titles.add(title);
  const timing=String(x.timing||'').trim(),structured=/^(?:목적|권고 시점|조기 상담 기준)\s*[:：]/m.test(timing),block='['+title+']\n'+[timing?(structured?timing:'재검 시점: '+timing):'',x.tests?'예정 검사: '+x.tests:''].filter(Boolean).join('\n');
  const headers=[...note.matchAll(/^[ \t]*\[([^\]\r\n]+)\][ \t]*\r?$/gm)],matches=headers.map((h,i)=>({title:h[1].trim(),start:h.index,end:headers[i+1]?.index??note.length})).filter(h=>h.title===title);
  if(!matches.length){note=[note,block].filter(Boolean).join('\n\n');continue;}
  // Replace the selected section in place, including duplicates left by older imports.
  // Unselected sections and introductory free text keep their original bytes.
  for(let i=matches.length-1;i>=0;i--){const h=matches[i],prior=note.slice(h.start,h.end);if(!i&&prior.trim()===block)continue;note=note.slice(0,h.start)+(i?'':block+(h.end<note.length?'\n\n':''))+note.slice(h.end);}
 }
 return note.trim();
}
function proseLimit(key){return key==='overview'?1500:8000;}
function followupBudget(value){const parts=splitClinicalText(value,['재검 날짜','예정 검사']),prefix=joinClinicalText({'재검 날짜':parts['재검 날짜'],'예정 검사':parts['예정 검사']},'');return {parts,maxNote:Math.max(0,8000-prefix.length-(prefix?1:0)),used:String(value||'').trim().length};}
function followupDate(base,offset){if(!/^\d{4}-\d{2}-\d{2}$/.test(base||''))return '';const date=new Date(base+'T12:00:00Z');if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==base)return '';if(offset==='month'){const day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+1);date.setUTCDate(Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()));}else date.setUTCDate(date.getUTCDate()+Number(offset));return date.toISOString().slice(0,10);}
function workflowState(chart,key){
 if(key==='summary'){
  if(chart.reviewed&&chart.clinicalStatus==='complete')return '검토 완료';
  if(chart.clinicalStatus==='amended')return '수정 후 확인 필요';
  const confirmed=managementConfirmed(chart).length,issues=(chart.managementIssues||[]).length;
  if(issues>confirmed)return '관리 항목 확인 필요';
  if(String(chart.summary||'').trim()||confirmed)return chart.reviewed?'검토 확인':'입력 완료';
  return ['overview','management','followup'].some(k=>String(chart[k]||'').trim())?'입력 중':'미입력';
 }

 let values=[],expected=0;if(['cbc','labs','urine','additional'].includes(key)&&!chart.labs.some(r=>labTab(r)===key))return '미구성';if(imageStep(key)&&!(chart.examSelection||[]).includes(key)&&!chart.exams[key]&&!chart.images.some(im=>im.kind===photoKindForStep(key)))return '미구성';
 if(key==='exams'){const keys=[...new Set([...(chart.examSelection||[]),...Object.keys(chart.exams||{}).filter(k=>chart.exams[k])])].filter(k=>!imageStep(k));values=keys.map(k=>k==='nutrition'?[chart.bcs,chart.mcs,chart.exams[k]].filter(Boolean).join(' '):chart.exams[k]||'');expected=keys.length;}
 else if(['cbc','labs','urine','additional'].includes(key)){const rows=chart.labs.filter(r=>labTab(r)===key),entered=rows.filter(r=>String(r.value??'').trim()&&!waiting(r.value)&&r.value!=='미검사').length,pending=rows.filter(r=>waiting(r.value)).length,review=rows.filter(needsReview).length,unperformed=rows.filter(r=>r.value==='미검사').length;return [entered?'결과 '+entered+'개':'',review?'대조 필요 '+review+'개':'',pending?'대기 '+pending+'개':'',unperformed?'미검사 '+unperformed+'개':''].filter(Boolean).join(' · ')||'결과 미입력';}
 else if(imageStep(key)){values=[chart.exams[key]||''];expected=1;}
 else if(key==='summary'){values=[chart.overview,chart.summary,chart.management,chart.followup];expected=values.length;}
 if(values.some(waiting))return '결과 대기';
 const filled=values.filter(v=>String(v||'').trim());if(!filled.length)return imageStep(key)&&chart.images.some(im=>im.kind===photoKindForStep(key))?'소견 미입력':'미입력';
 if(filled.every(v=>v==='미검사'))return '미검사';
 if(filled.length<expected)return '입력 중';
 if(['cbc','labs','urine','additional'].includes(key)&&chart.labs.some(r=>labTab(r)===key&&needsReview(r)))return '검사 확인 필요';if(chart.reviewed)return '검토 완료';return '입력 완료';
}


// Management categories are explicitly confirmed by a clinician, never inferred from a reference interval.
const managementStates={priority:'우선 진료 필요',followup:'재검·추적관찰',care:'생활 관리',clear:'현재 특이 소견 없음',unperformed:'미검사',waiting:'결과 대기',deferred:'판정 보류'};
const managementDraftFields={finding:'확인한 소견',meaning:'소견의 의미',action:'집에서 실천할 일',timing:'재검 시점·날짜',tests:'예정 검사·진료'};
const managementDraftReasons={
 unchanged:['변경 없음','연결된 원문과 현재 내용이 같습니다.'],
 conflicting_evidence:['수의사 확인 필요','연결된 기록의 내용이 서로 다릅니다.'],
 insufficient_evidence:['근거 부족','이 관리 항목에 연결된 근거가 없습니다.'],
 not_proposed:['AI 미제안','연결된 기록은 있지만 이번 AI 응답에 제안이 없었습니다.'],
 excluded:['검증 제외','제안이 원문 대조 또는 응답 형식 확인을 통과하지 못했습니다.']
};
const aiPlanFields={management:['action'],followup:['timing','tests']};
const planPartLabels={finding:'확인한 소견',meaning:'소견의 의미',action:'실천 방법',timing:'권고 시점',tests:'예정 검사·진료'};
const planPartAliases=new Map(Object.entries(planPartLabels).map(([key,label])=>[label,key]));
for(const [label,key] of [['예정 검사','tests'],['예정 진료','tests'],['실천할 일','action'],['재검 시점','timing'],['재검 시점·날짜','timing'],['재검 날짜','timing']])planPartAliases.set(label,key);
const planPartHeader=/^([ \t]*([가-힣][가-힣 ·ㆍ/]{0,23})[ \t]*[:：][ \t]*)([^\r\n]*)/gm;
const planCondition=/(?:(?:목표|목적|관찰\s*항목|조기\s*(?:상담|진료)\s*기준)\s*[:：]|조건부|경우|때는|때에|(?:있을|없을|나타날|생길)\s*때|[가-힣](?:하면|되면|으면|다면|라면|지면|오면|나면)|(?:^|\s)다만(?:\s|,)|(?:\s|^|필요|악화)시(?:\s|,|에)|[.!?。][ \t]+\S)/;
const samePlanText=(left,right)=>left.trim().replace(/[ \t]+/g,' ')===right.trim().replace(/[ \t]+/g,' ');
function planParts(value){
 const headers=[...value.matchAll(planPartHeader)];
 return headers.map((match,index)=>{
  const start=match.index+match[1].length,end=start+match[3].trimEnd().length;
  return {key:planPartAliases.get(match[2].trim().replace(/\s+/g,' ')),label:match[2].trim(),text:match[3].trim(),start,end,
   continued:!!value.slice(start+match[3].length,headers[index+1]?.index??value.length).trim()};
 });
}
function comparePlanParts(current,proposed,keys,plainKey){
 const before=planParts(current),after=planParts(proposed),edits=[],additions=[];
 for(const key of keys){
  const matches=before.filter(part=>part.key===key),suggestions=after.filter(part=>part.key===key);
  const plain=proposed.trim(),suggestion=suggestions[0];
  const text=suggestion?.text??(!after.length&&plainKey===key&&!/[\r\n]/.test(plain)?plain:'');
  if(!text||suggestions.length>1||suggestion?.continued||matches.length>1)continue;
  const [part]=matches;
  if(part&&!part.continued&&!planCondition.test(part.text)&&!samePlanText(part.text,text))edits.push({...part,proposed:text});
  else if(!part&&before.length)additions.push({label:planPartLabels[key],proposed:text});
 }
 let next=current;
 for(const part of edits.sort((a,b)=>b.start-a.start))next=next.slice(0,part.start)+part.proposed+next.slice(part.end);
 if(additions.length){
  const newline=current.includes('\r\n')?'\r\n':'\n';
  next+=(next.endsWith('\n')?'':newline)+additions.map(part=>part.label+': '+part.proposed).join(newline);
 }
 return {next,parts:[...edits,...additions]};
}
function managementFieldComparison(key,current,proposed){
 if(key==='timing')return {...managementTimingComparison(current,proposed),proposed,label:'권고 시점'};
 const label=planPartLabels[key];
 if(!current.trim()||samePlanText(current,proposed))return {current,proposed,label,next:current.trim()?current:proposed};
 const {next,parts}=comparePlanParts(current,proposed,[key],key),[part]=parts;
 if(part)return {current:part.text||'',proposed:part.proposed,label,next:next.length<=(key==='tests'?2000:8000)?next:null};
 // Simple one-line findings and interpretations can be compared as a whole.
 if(['finding','meaning'].includes(key)&&!planParts(current).length&&!/[\r\n]/.test(current.trim())&&!planCondition.test(current))return {current,proposed,label,next:proposed};
 return {current,proposed,label,next:null};
}
const managementTimingLabel=/^([ \t]*(?:권고\s*시점|재검\s*시점(?:[ \t]*[·ㆍ][ \t]*날짜)?|재검\s*날짜)[ \t]*[:：][ \t]*)(.*)$/;
const managementTimingContext=/^[ \t]*(목적|조기\s*상담\s*기준)[ \t]*[:：]/;
const inlineManagementTimingLabel=/(?:권고\s*시점|재검\s*시점|재검\s*날짜|목적|조기\s*상담\s*기준)\s*[:：]/;
const managementPlainTiming=/^(?:추후\s*결정|미정|다음\s*내원\s*시|\d{4}\s*[-./]\s*\d{1,2}\s*[-./]\s*\d{1,2}\.?|\d+\s*(?:[~–-]\s*\d+\s*)?(?:시간|일|주|개월|달|년)\s*(?:후|뒤|이내)(?:\s*재검)?)$/;
function managementTimingParts(value){
 const lines=value.split(/(\r\n|\n|\r)/),timing=[],context=[];
 for(let index=0;index<lines.length;index+=2){
  const match=lines[index].match(managementTimingLabel),heading=lines[index].match(managementTimingContext);
  if(match)timing.push({index,prefix:match[1],value:match[2]});
  if(heading)context.push(index);
 }
 if(timing.length>1)return null;
 const slot=timing[0];
 if(slot){
  const nextHeading=context.find(index=>index>slot.index)??lines.length;
  if(inlineManagementTimingLabel.test(slot.value)||lines.slice(slot.index+1,nextHeading).join('').trim())return null;
  return {lines,slot};
 }
 if(context.length){
  if(lines.slice(0,context[0]).join('').trim())return null;
  const early=context.find(index=>/^조기/.test(lines[index].trimStart()));
  return {lines,insertAt:early??lines.length};
 }
 const plain=value.trim();
 return /[\r\n]/.test(plain)||inlineManagementTimingLabel.test(plain)?null:{plain};
}
function managementTimingComparison(current,proposed){
 const parts=managementTimingParts(current);
 if(!parts)return {current:'',next:null};
 const before=parts.slot?.value.trim()??parts.plain??'';
 if(before.replace(/\s+/g,' ')===proposed.replace(/\s+/g,' '))return {current:before,next:current};
 if(parts.plain!==undefined){
  if(before&&!managementPlainTiming.test(before))return {current:before,next:null};
  return {current:before,next:before?current.replace(before,()=>proposed):proposed};
 }
 const {lines,slot,insertAt}=parts;
 if(slot&&planCondition.test(before))return {current:before,next:null};
 if(slot)lines[slot.index]=slot.prefix+proposed+(slot.value.match(/[ \t]*$/)?.[0]||'');
 else{
  const newline=lines[1]||'\n',line='권고 시점: '+proposed;
  if(insertAt<lines.length)lines.splice(insertAt,0,line,newline);
  else lines.push(/[\r\n]$/.test(current)?'':newline,line);
 }
 const next=lines.join('');
 return {current:before,next:next.length<=8000?next:null};
}
function managementDraftBasis(chart){
 return JSON.stringify([proposalContext(chart),(chart.labs||[]).map(x=>[x.id,x.confirmed]),chart.summary,chart.management,chart.followup,(chart.managementIssues||[]).map(x=>
  [x.id,x.title,x.links])]);
}
function checkedManagementDrafts(value,chart){
 if(!Array.isArray(value))return [];
 return value.slice(0,30).filter(x=>x&&typeof x.id==='string'&&typeof x.title==='string'&&Array.isArray(x.links)).map(x=>{
  const fields={},fieldReasons={};
  for(const key of Object.keys(managementDraftFields)){
   const field=x.fields?.[key];
   if(field){
    if(typeof field.text==='string'&&field.text.length<=300&&typeof field.evidence==='string'&&field.evidence.trim()&&field.evidence.length<=320){
     const parts=key==='timing'?managementTimingParts(field.text):null;
     const text=key==='timing'?(parts?.slot?.value??parts?.plain??'').trim():field.text.trim();
     if(text){
      const source=key==='meaning'&&['linked_summary','linked_summary_excerpt'].includes(field.source)?field.source:null;
      fields[key]={text,evidence:field.evidence.trim(),source};continue;
     }
    }
    fieldReasons[key]='excluded';continue;
   }
   const reason=x.fieldReasons?.[key];
   if(Object.hasOwn(managementDraftReasons,reason))fieldReasons[key]=reason;
  }
  const original=chart?.managementIssues?.find(issue=>issue.id===x.id);
  const auditInputs=Object.fromEntries(Object.keys(managementDraftFields).map(key=>[key,String(original?.[key]||'')]));
  const missingLabIds=Array.isArray(x.missingLabIds)?[...new Set(x.missingLabIds.filter(id=>typeof id==='string'&&id.length<=80))].slice(0,160):[];
  const conflicts=Array.isArray(x.conflicts)?x.conflicts.slice(0,16).filter(entry=>entry&&Object.hasOwn(managementDraftFields,entry.field)&&
   Array.isArray(entry.quotes)&&entry.quotes.length===2&&entry.quotes.every(quote=>typeof quote==='string'&&quote.trim()&&quote.length<=300)):[];
  for(const {field} of conflicts){delete fields[field];fieldReasons[field]='conflicting_evidence';}

  return {id:x.id,title:x.title.slice(0,80),links:x.links.filter(k=>typeof k==='string').slice(0,240),fields,fieldReasons,
   missingLabIds,conflicts,auditInputs};
 });
}
function fillManagementDrafts(chart,drafts){
 let filled=0;
 for(const x of chart.managementIssues||[]){
  const draft=drafts.find(row=>row.id===x.id);if(!draft)continue;
  const keys=Object.keys(managementDraftFields).filter(key=>draft.fields[key]&&!draft.fields[key].source&&!String(x[key]||'').trim());
  for(const key of keys)x[key]=draft.fields[key].text;
  if(keys.length){x.confirmed=false;x.basis='';filled+=keys.length;}
 }
 return filled;
}
function readManagementReviewFields(chart){
 return new Map((chart.managementReviewFields||[]).map(row=>[row.id,new Set(row.fields)]));
}
function packManagementReviewFields(chart,review=readManagementReviewFields(chart)){
 return (chart.managementIssues||[]).flatMap(issue=>{
  const fields=Object.keys(managementDraftFields).filter(key=>review.get(issue.id)?.has(key)&&!String(issue[key]||'').trim());
  return fields.length?[{id:issue.id,fields}]:[];
 });
}
function rememberManagementReviewFields(chart,drafts){
 const review=readManagementReviewFields(chart);
 for(const draft of drafts)if(draft.id)review.set(draft.id,new Set(Object.keys(managementDraftFields).filter(key=>!draft.fields[key])));
 const next=packManagementReviewFields(chart,review);
 if(JSON.stringify(next)===JSON.stringify(chart.managementReviewFields||[]))return false;
 chart.managementReviewFields=next;
 return true;
}
function managementBasis(d){
 const text=JSON.stringify([d.date,d.weight??'',String(d.history||'').trim(),String(d.medications||'').trim(),d.bcs||'',d.mcs||'',Object.entries(d.exams||{}).map(([k,v])=>[k,String(v||'').trim()]).sort(),(d.labs||[]).map(r=>['id','name','group','value','unit','reference','source','confirmed'].map(k=>typeof r[k]==='boolean'?r[k]:String(r[k]??'').trim())).sort(),(d.images||[]).map(r=>[r.id,r.kind,String(r.caption||'').trim(),r.includeInPrint!==false]).sort(),...['summary','management','followup'].map(k=>String(d[k]||'').trim())]);
 let hash=2166136261;for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);return (hash>>>0).toString(16);
}
function managementConfirmed(d){const basis=managementBasis(d);return (d.managementIssues||[]).filter(x=>x.confirmed&&x.basis===basis&&x.title&&managementStates[x.status]).sort((a,b)=>Object.keys(managementStates).indexOf(a.status)-Object.keys(managementStates).indexOf(b.status));}
// Preserve only already-valid confirmations when editing report prose. Linked source
// changes still require review; evidence edits and unconfirmed cards never gain approval.
function editManagementProse(d,key,value,changedTopics){
 if(!['overview','summary','management','followup','questions'].includes(key))return false;
 const confirmed=managementConfirmed(d);d[key]=value;const basis=managementBasis(d);
 for(const x of confirmed){
  const topic=reportTopicKey(managementSourceTitle(x['source'+key])||x.title);
  if(!changedTopics?.has(topic)&&!managementSourceChanges(d,x).length)x.basis=basis;
 }
 return true;
}
function managementBadge(x){return '<span class="management-badge management-'+x.status+'">'+esc(managementStates[x.status])+'</span>';}
function managementLinked(issues,link){return issues.filter(x=>(x.links||[]).includes(link)).map(x=>'<span class="management-evidence">'+managementBadge(x)+' <a class="management-reference" data-management-ref href="#management-issue-'+esc(x.id)+'" title="'+esc(x.title)+'">관리 계획 <span data-management-page>—</span>쪽</a></span>').join('');}

function managementSummaryKey(value){
 const text=String(value||'').trim().replace(/\s+/g,' ');let a=2166136261,b=5381;
 for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b,33)^text.charCodeAt(i);}
 return text.length.toString(16)+'-'+(a>>>0).toString(16)+'-'+(b>>>0).toString(16);
}
function managementStructuredBrief(value,kind){
 const labels=kind==='action'?['실천 방법','관찰 항목','목표']:kind==='timing'?['권고 시점','조기 상담 기준','목적']:[];
 if(!labels.length)return null;
 const lines=String(value||'').trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean),pattern=new RegExp('^('+labels.join('|')+')\\s*[:：]\\s*(.*)$');
 const parts=lines.map(line=>{const match=line.match(pattern);return {label:match?.[1]||'',text:match?match[2]:line};});
 if(!parts.some(x=>x.label))return null;
 // Keep every supplied condition and warning; remove labels and exact duplicates only.
 const first=parts.filter(x=>x.label===labels[0]),rest=parts.filter(x=>x.label!==labels[0]);
 return [...new Set([...first,...rest].map(x=>x.text).filter(Boolean))].join(' · ');
}
function managementBrief(value,kind='finding'){
 const structured=managementStructuredBrief(value,kind);if(structured!==null)return structured;
 const original=String(value||'').trim(),text=original.replace(/\s+/g,' ');if(text.length<=100)return text;
 const lines=original.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const preferred=kind==='action'?lines.find(x=>/^실천 방법\s*[:：]/.test(x)):kind==='timing'?lines.find(x=>/^권고 시점\s*[:：]/.test(x)):null;
 const segment=v=>{try{return [...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(v)].map(x=>x.segment.trim()).filter(Boolean);}catch{return v.split(/(?<=[.!?。！？])\s+/);}};
 const sentences=segment(preferred||lines[0]||text),selected=[sentences[0]];
 // Keep a following qualification with its statement; never cut a sentence mid-negation.
 if(sentences[1]&&(/^(다만|그러나|하지만|단,|반면)/.test(sentences[1])||selected[0].length+sentences[1].length<160))selected.push(sentences[1]);
 const warnings=lines.filter(x=>/^(조기 상담 기준|관찰 항목)\s*[:：]/.test(x));
 if(kind!=='finding')for(const warning of warnings)if(!selected.includes(warning))selected.push(warning);
 return selected.join(' ');
}
function managementSummaryText(d,x,key,value){
 const matches=(d.managementSummaries||[]).filter(r=>r.title===x.title&&r.sources?.[key]===managementSummaryKey(value)&&typeof r[key]==='string'&&r[key].trim());
 return matches.length===1?(managementStructuredBrief(matches[0][key],key)??matches[0][key]):managementBrief(value,key);
}
function managementPrintBrief(d,issue,key,value){
 const limit=140,label=key==='action'?'실천 방법':key==='timing'?'권고 시점':'';
 const original=key==='timing'?issue.timing:value;
 const lines=String(original||'').split(/\r?\n/).filter(line=>line.trim()).map(reportPlanLine);
 if(label&&lines.length&&lines.every(Boolean)){
  const main=lines.filter(line=>line.label===label).map(line=>line.text);
  if(main.length!==1||main[0].length>limit)return '상세 내용 참조';
  const combined=key==='timing'?[main[0],issue.tests].filter(Boolean).join(' · '):main[0];
  return combined.length<=limit?combined:main[0];
 }
 const brief=managementSummaryText(d,issue,key,value);
 return brief.length<=limit?brief:'상세 내용 참조';
}
function mergeManagementSummaries(previous,incoming){
 const out=[];for(const r of [...(Array.isArray(incoming)?incoming:[]),...(Array.isArray(previous)?previous:[])]){
  if(!r||typeof r.title!=='string'||r.title.length>80||!r.sources||['finding','action','timing'].some(k=>typeof r[k]!=='string'||r[k].length>160||typeof r.sources[k]!=='string'))continue;
  if(!out.some(x=>x.title===r.title&&JSON.stringify(x.sources)===JSON.stringify(r.sources)))out.push(copy(r));
 }return out.slice(0,30);
}


function managementSectionText(s){return (s.title?'['+s.title+']\n':'')+s.lines.join('\n').trim();}
function managementCandidates(d){
 const existing=d.managementIssues||[],used=new Set(existing.flatMap(x=>[x.title,...(x.links||[]),...reportSections(x.sourcesummary).map(s=>s.title).filter(Boolean)])),items=[],groups=['summary','management','followup'].map(k=>reportSections(d[k]));
 const make=(title,fields={})=>({id:uid(),title,status:'',finding:'',meaning:'',action:'',timing:'',tests:'',links:[],confirmed:false,basis:'',...fields});
 for(const s of groups[0])if(s.title&&!used.has(s.title)&&groups[0].filter(x=>x.title===s.title).length===1){const matching=groups.slice(1).map(g=>g.filter(x=>x.title===s.title)),m=matching[0].length===1?matching[0][0]:null,f=matching[1].length===1?matching[1][0]:null;items.push(make(s.title,{finding:s.lines.join('\n').trim(),action:m?.lines.join('\n').trim()||'',timing:f?.lines.join('\n').trim()||'',sourcesummary:managementSectionText(s),sourcemanagement:m?managementSectionText(m):'',sourcefollowup:f?managementSectionText(f):''}));used.add(s.title);}
 // Prefer the patient's written problem list; do not duplicate it with one card per abnormal analyte.
 if(!groups[0].some(s=>s.title&&groups[0].filter(x=>x.title===s.title).length===1)){
  for(const [k,v] of Object.entries(d.exams||{}))if(String(v||'').trim()&&!used.has('exam:'+k)&&!used.has(exams[k]||k))items.push(make(exams[k]||k,{finding:v,links:['exam:'+k]}));
  const abnormal=(d.labs||[]).filter(r=>r.confirmed&&outsideRange(r)&&!used.has('lab:'+r.id));for(const group of groupedLabs(abnormal)){if(used.has(group.group))continue;const rows=group.rows.map(x=>x.r);items.push(make(group.group,{finding:rows.map(r=>r.name+' '+r.value+' '+r.unit+' (참고범위 '+r.reference+')').join('\n'),links:rows.map(r=>'lab:'+r.id)}));}
 }
 return items.slice(0,30-existing.length);
}

const managementProseFields=[
 ['summary','finding','소견','meaning','소견의 의미'],
 ['management','action','관리계획'],
 ['followup','timing','재검','tests','예정 검사·진료']
];
function managementSourceTitle(value){return reportSections(value).find(s=>s.title)?.title;}
function managementProseBody(x,key,extraKey,extraLabel){
 const main=String(x[key]||'').trim(),detail=extraKey?String(x[extraKey]||'').trim():'';
 return [main,detail&&detail!==main?extraLabel+': '+detail:''].filter(Boolean).join('\n').replace(/\r\n/g,'\n');
}
function managementSourceChanges(d,x){
 const summaryTitle=managementSourceTitle(x.sourcesummary);
 return managementProseFields.flatMap(([source,key,label,extraKey,extraLabel])=>{
  const title=managementSourceTitle(x['source'+source])||summaryTitle;if(!title)return [];
  const previous=x['source'+source]||'',all=reportSections(d[source]).filter(s=>s.title===title),matches=[...new Map(all.map(s=>[managementSectionText(s),s])).values()],ambiguous=matches.length>1,current=matches.map(managementSectionText).join('\n\n'),value=matches[0]?.lines.join('\n').trim()||'';
  const marker=extraKey?'\n'+extraLabel+': ':'',hadDetail=marker&&previous.includes(marker);
  if(current===previous||!matches.length&&previous==='['+title+']')return [];
  if(!ambiguous&&matches.length&&value===(hadDetail?managementProseBody(x,key,extraKey,extraLabel):String(x[key]||'').trim()))return [];
  if(!previous&&!matches.length)return [];
  const split=hadDetail?('\n'+value).lastIndexOf(marker):-1;
  const detail=split<0?'':('\n'+value).slice(split+marker.length).trim();
  const blocked=ambiguous||extraKey==='tests'&&detail.length>2000;
  return [{key,label,sourceKey:'source'+source,previous,current,snapshot:current||'['+title+']',value:blocked?null:value,
   replacement:split<0?value:('\n'+value).slice(0,split).trim(),extraKey,extra:hadDetail?detail:null,
   existing:hadDetail?managementProseBody(x,key,extraKey,extraLabel):x[key]||'',
   reason:ambiguous?'같은 제목이 여러 개여서 자동으로 연결할 수 없습니다.':blocked?'예정 검사·진료 입력 한도를 넘습니다.':!matches.length?'원래 제목이 변경되었거나 해당 소견이 삭제되었습니다.':''}];
 });
}

function managementProseChanges(d,x){
 const sharedTitle=managementSourceTitle(x.sourcesummary)||x.title.trim();
 return managementProseFields.flatMap(([key,field,,extra,extraLabel])=>{
  const sourceKey='source'+key,linkedTitle=managementSourceTitle(x[sourceKey]),title=linkedTitle||sharedTitle;
  const body=managementProseBody(x,field,extra,extraLabel);
  if(!body)return [];
  const change={key,sourceKey,title,body};
  if(!title||reportSectionTitle('['+title+']')!==title)return [{...change,reason:'관리 항목에 한 줄 제목을 입력해주세요.'}];
  const text=key==='followup'?followupBudget(d.followup).parts.note:String(d[key]||'');
  // Replace a single paragraph by offsets so the other paragraphs keep their original formatting.
  const headings=[...text.matchAll(/^[^\S\r\n]*\[[^\]\r\n]{1,80}\][^\S\r\n]*(?:\r?\n|$)/gm)]
   .filter(m=>reportSectionTitle(m[0]));
  const matches=headings.map((m,i)=>({title:reportSectionTitle(m[0]),start:m.index+m[0].length,end:headings[i+1]?.index??text.length})).filter(s=>s.title===title);
  const [section]=matches,original=section?text.slice(section.start,section.end):'';
  if(matches.length>1)return [{...change,reason:'같은 제목의 문단이 여러 개 있습니다. 해당 입력란에서 제목을 구분해주세요.'}];
  if(original.trim().replace(/\r\n/g,'\n')===body)return [];
  const before=section?original.trim():String(d[key]||'').trim();
  const reason=(d.managementIssues||[]).some(other=>other.id!==x.id&&managementSourceTitle(other[sourceKey])===title)?'다른 관리 항목에 연결된 문단입니다.'
   :reportSections(body).some(s=>s.title)||key==='followup'&&/^(재검 날짜|예정 검사): /m.test(body)?'문단 제목 또는 공통 재검 정보를 포함합니다. 해당 입력란에서 직접 수정해주세요.':'';
  if(reason)return [{...change,before,reason}];
  const snapshot='['+title+']\n'+body;
  const newline=text.includes('\r\n')?'\r\n':'\n';
  const after=section?text.slice(section.end):'',gap=original.slice(original.trimEnd().length);
  const next=section?text.slice(0,section.start)+(text[section.start-1]==='\n'?'':newline)+body+(gap||(after?newline:''))+after
   :text+(text&&!text.endsWith(newline)?newline:'')+(text&&!text.endsWith(newline+newline)?newline:'')+snapshot;
  const limit=key==='followup'?followupBudget(d.followup).maxNote:proseLimit(key);
  return [{...change,before,next,snapshot,adding:!section,missingLink:!section&&!!linkedTitle,reason:next.length>limit?'반영하면 입력 한도 '+limit.toLocaleString('ko-KR')+'자를 넘습니다.':''}];
 });
}

function managementParts(d,issues,overview,linkedProse=new Map()){
 const parts=[],table=issues.length?managementSummaryTable(d,issues):'';
 if(overview||table)parts.push({title:'검진 결과 요약',summary:true,body:overview+table});
 for(const issue of issues){
  const fields=[['finding','확인한 소견'],['meaning','소견의 의미'],['action','집에서 실천할 일'],['timing','재검 시점'],['tests','예정 검사·진료']];
  const details=fields.filter(([key])=>issue[key]).map(([key,label])=>'<article data-management-detail="'+key+'"><h3>'+label+'</h3><p>'+esc(issue[key])+'</p></article>').join('');
  parts.push({title:issue.title,topic:true,summary:true,body:'<div id="management-issue-'+esc(issue.id)+'" class="management-issue-heading" data-management-issue="'+esc(issue.id)+'">'+managementBadge(issue)+'</div>'+details+linkedProse.get(issue.id)});
 }
 return parts;
}
function managementSummaryTable(d,issues){
 const labels={finding:'핵심 소견',action:'실천할 일',timing:'재검·예정 검사'};
 const counts=Object.keys(managementStates).map(key=>{const count=issues.filter(issue=>issue.status===key).length;return count?'<span>'+managementBadge({status:key})+' <b>'+count+'</b></span>':'';}).join('');
 const rows=issues.map(issue=>{
  const fields=[['finding',issue.finding||'상세 소견 참조'],['action',issue.action||'별도 안내'],['timing',[issue.timing,issue.tests].filter(Boolean).join(' · ')||'별도 안내']];
  const cells=fields.map(([key,value])=>'<td data-management-summary="'+esc(issue.id)+'|'+key+'" data-summary-label="'+esc(issue.title)+' · '+labels[key]+'" data-summary-original="'+esc(value)+'">'+esc(managementPrintBrief(d,issue,key,value))+'</td>').join('');
  return '<tr><td><strong>'+esc(issue.title)+'</strong>'+managementBadge(issue)+'</td>'+cells+'<td><a class="management-page-link" href="#management-issue-'+esc(issue.id)+'"><span data-management-page>—</span>쪽</a></td></tr>';
 }).join('');
 return '<p class="management-intro">담당 수의사가 확인한 관리 계획입니다. 참고범위 이탈과 진료 우선순위는 서로 다를 수 있습니다.</p><div class="management-counts">'+counts+'</div><table class="management-table"><thead><tr><th>관리 항목·상태</th><th>핵심 소견</th><th>실천할 일</th><th>재검·예정 검사</th><th>상세</th></tr></thead><tbody>'+rows+'</tbody></table><p class="management-reading-note">자세한 안내와 조기 상담 기준은 각 카드 상단의 상세 쪽수에서 확인해 주세요.</p>';
}

function blank(){return {date:today(),time:'',patient:{sex:'unknown',neutered:'unknown'},weight:null,veterinarian:'',history:'',medications:'',clinicalStatus:'inProgress',bcs:null,mcs:'',examSelection:['physical','nutrition'],exams:{},labs:[],images:[],managementIssues:[],overview:'',comparisonRecordId:'',summary:'',management:'',followup:'',questions:'',aiSource:'',reviewed:false};}
function row(v={}){return {id:uid(),group:'',name:'',originalName:'',value:'',unit:'',reference:'',source:'',date:'',confirmed:false,...v};}
function rangeStatus(r){const val=String(r.value??'').trim(),ref=String(r.reference??'').trim();if(!val)return '';if(waiting(val))return '결과 대기';if(val==='미검사')return '미검사';if(!r.confirmed)return String(r.source||'').startsWith('직접 입력 · ')?'입력 확인 전':'대조 전';if(val==='판정 보류')return '판정 보류';if(manualInterpretiveReferences.has(ref))return '개별 해석';if(/^(음성|양성|negative|positive|검출|불검출)$/i.test(val))return '정성 결과';const number='[-+]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)';if(!new RegExp('^'+number+'$').test(val))return '수치 비교 불가';const n=Number(val),m=ref.match(new RegExp('^\\s*('+number+')\\s*(?:~|–|—|-)\\s*('+number+')\\s*$'));if(m&&+m[1]<=+m[2])return n<+m[1]?'낮음':n>+m[2]?'높음':'범위 내';const one=ref.match(new RegExp('^\\s*(<=|>=|<|>|≤|≥)\\s*('+number+')\\s*$'));if(one){const op=one[1],v=+one[2],ok=op==='<'?n<v:op==='>'?n>v:op==='≤'||op==='<='?n<=v:n>=v;return ok?'범위 내':op.includes('<')||op==='≤'?'높음':'낮음';}return ref?'참고범위 형식 확인':'참고범위 미제공';}
function outsideRange(r){return ['높음','낮음'].includes(rangeStatus(r));}
function updateLabState(card,r){card.querySelector('[data-range]').textContent=labDisplayStatus(r);const label=card.querySelector('[data-lab-review-label]');if(label)label.textContent=r.confirmed?labReviewLabel(r):'확인 완료';const source=card.querySelector('[data-lab=source]');if(source&&document.activeElement!==source)source.value=r.source;card.classList.toggle('hc-lab-abnormal',outsideRange(r));}
function reportLabSource(value){return reportSourceText(String(value||'').replace(/\[기본값 (?:보완|수정):[^\]\r\n]*\]/g,'')).split(/\r?\n/).map(s=>s.trim()).filter(Boolean).join('\n');}
function printLabs(labs,previous=null,issues=[]){
 const labels={WBC:'백혈구',RBC:'적혈구',HGB:'혈색소',HCT:'적혈구 용적률',PLT:'혈소판',BUN:'요소질소',CREA:'크레아티닌',SDMA:'SDMA',ALT:'ALT',AST:'AST',ALP:'ALP',TP:'총단백',ALB:'알부민',GLOB:'글로불린',GLU:'혈당',CHOL:'콜레스테롤',TG:'중성지방',CA:'칼슘',P:'인',NA:'나트륨',K:'칼륨',CL:'염소',USG:'요비중',UPC:'요단백/크레아티닌 비율'};
 const groups=groupedLabs(labs.filter(r=>String(r.value??'').trim())),sources=[...new Set(labs.map(r=>reportLabSource(r.source)).filter(Boolean))],commonSource=sources.length===1&&labs.every(r=>reportLabSource(r.source)===sources[0]);
 const header='<thead><tr><th>검사 항목</th><th class="numeric">이번 결과</th>'+(previous?'<th class="numeric">이전 결과<small>'+esc(previous.date)+'</small></th>':'')+'<th>단위</th><th>참고범위</th><th>참고범위 대비</th></tr></thead>';
 return (commonSource?'<p class="lab-source">검사기관 · '+esc(sources[0])+'</p>':'')+'<table class="lab-table '+(previous?'with-prior':'')+'">'+header+groups.map(g=>{
  return '<tbody><tr class="lab-group-row"><th colspan="'+(previous?6:5)+'" scope="colgroup">'+esc(g.group)+'</th></tr>'+g.rows.map(({r})=>{
   const c=previous?labComparison(r,previous,labs):null,label=labels[canonicalName(r.name,r.group)],state=rangeStatus(r);
   return '<tr class="lab-result"><td>'+esc(r.name)+managementLinked(issues,'lab:'+r.id)+(label&&label!==r.name?'<small class="lab-name"> '+esc(label)+'</small>':'')+(!commonSource&&reportLabSource(r.source)?'<small>'+esc(reportLabSource(r.source))+'</small>':'')+'</td><td class="numeric '+(outsideRange(r)?'lab-abnormal':'')+'">'+esc(r.value)+(outsideRange(r)?' '+(state==='높음'?'↑':'↓'):'')+'</td>'+(c?'<td class="numeric">'+esc(c.value)+(c.unit&&c.unit!==r.unit?' '+esc(c.unit):'')+'<small class="comparison-note '+(c.comparable?'is-comparable':'')+'">'+esc(c.note)+'</small>'+(!c.comparable&&reportLabSource(c.source)?'<small class="comparison-note">'+esc(reportLabSource(c.source))+' · '+esc(c.reference||'참고범위 미제공')+'</small>':'')+'</td>':'')+'<td>'+esc(r.unit)+'</td><td>'+esc(r.reference||'미제공')+'</td><td class="'+(outsideRange(r)?'lab-abnormal':'')+'">'+esc(state)+'</td></tr>';
  }).join('')+'</tbody>';
 }).join('')+'</table>';
}
// General education only: these descriptions never determine a patient's diagnosis or reference interval.
const guideSources={
 pressure:['ACVIM · 개·고양이 혈압 평가','https://pmc.ncbi.nlm.nih.gov/articles/PMC6271319/'],
 blood:['Cornell eClinPath · 혈구검사','https://eclinpath.com/hematology/tests/hematology-guide/'],
 counts:['Cornell eClinPath · 혈구 지표','https://eclinpath.com/hematology/hemogram-basics/'],
 white:['Cornell eClinPath · 백혈구 변화','https://eclinpath.com/hematology/leukogram-changes/leukogram-patterns/'],
 anemia:['Cornell eClinPath · 빈혈','https://eclinpath.com/hematology/anemia/'],
 platelet:['Cornell eClinPath · 혈소판','https://eclinpath.com/hematology/tests/platelet-count/'],
 bun:['Cornell eClinPath · 요소질소','https://eclinpath.com/chemistry/kidney/urea-nitrogen/'],
 crea:['Cornell eClinPath · 크레아티닌','https://eclinpath.com/chemistry/kidney/creatinine/'],
 sdma:['Cornell eClinPath · SDMA','https://eclinpath.com/chemistry/kidney/sdma/'],
 protein:['Cornell eClinPath · 단백질','https://eclinpath.com/chemistry/chemistry-quick-guide/'],
 alb:['Cornell eClinPath · 알부민','https://eclinpath.com/chemistry/proteins/albumin/'],
 glob:['Cornell eClinPath · 글로불린','https://eclinpath.com/chemistry/proteins/globulins/'],
 liver:['Cornell eClinPath · 간세포 손상','https://eclinpath.com/chemistry/liver/liver-injury/'],
 alp:['Cornell eClinPath · ALP','https://eclinpath.com/chemistry/liver/cholestasis/alkaline-phosphatase/'],
 ggt:['Cornell eClinPath · GGT','https://eclinpath.com/chemistry/liver/cholestasis/gamma-glutamyl-transferase/'],
 bilirubin:['Cornell eClinPath · 빌리루빈','https://eclinpath.com/chemistry/liver/cholestasis/bilirubin/'],
 glucose:['Cornell eClinPath · 혈당','https://eclinpath.com/chemistry/energy-metabolism/glucose/'],
 chol:['Cornell eClinPath · 콜레스테롤','https://eclinpath.com/chemistry/energy-metabolism/cholesterol/'],
 tg:['Cornell eClinPath · 중성지방','https://eclinpath.com/chemistry/energy-metabolism/triglycerides/'],
 ca:['Cornell eClinPath · 칼슘','https://eclinpath.com/chemistry/minerals/calcium/'],
 phos:['Cornell eClinPath · 인','https://eclinpath.com/chemistry/minerals/phosphate/'],
 na:['Cornell eClinPath · 나트륨','https://eclinpath.com/chemistry/electrolytes/sodium/'],
 k:['Cornell eClinPath · 칼륨','https://eclinpath.com/chemistry/electrolytes/potassium/'],
 cl:['Cornell eClinPath · 염소','https://eclinpath.com/chemistry/electrolytes/chloride/'],
 usg:['Cornell eClinPath · 소변 농축','https://eclinpath.com/urinalysis/concentrating-ability/'],
 urineVisual:['Cornell eClinPath · 소변 외관','https://eclinpath.com/urinalysis/visual-features/'],
 urine:['Cornell eClinPath · 요화학','https://eclinpath.com/urinalysis/chemical-constituents/'],
 sediment:['Cornell eClinPath · 요침사','https://eclinpath.com/urinalysis/cellular-constituents/'],
 cardiac:['Illinois 수의과대학 · 심장표지자','https://vetmed.illinois.edu/2019/07/11/using-cardiac-biomarkers-in-dogs-and-cats/'],
 endocrine:['AAHA · 갑상선·코르티솔 해석','https://www.aaha.org/wp-content/uploads/globalassets/02-guidelines/2023-aaha-selected-endocrinopathies-of-dogs-and-cats-guidelines/resources/interpretive-guidelines-for-thyroid-and-cortisol-testing-for-dogs-and-cats_zoetis.pdf'],
 retrovirus:['FelineVMA · FeLV/FIV 검사','https://catvets.com/resource/retrovirus-toolkit-diagnosis/'],
 fructosamine:['Cornell eClinPath · 프룩토사민','https://eclinpath.com/chemistry/energy-metabolism/fructosamine/'],
 ba:['Cornell eClinPath · 담즙산','https://eclinpath.com/chemistry/liver/liver-function-tests/bile-acids/'],
 mg:['Cornell eClinPath · 마그네슘','https://eclinpath.com/chemistry/minerals/magnesium/'],
 acid:['Cornell eClinPath · 산염기','https://eclinpath.com/chemistry/acid-base/laboratory-detection/'],
 amyl:['Cornell eClinPath · 아밀라아제','https://eclinpath.com/chemistry/pancreas/amylase/'],
 lip:['Cornell eClinPath · 리파아제','https://eclinpath.com/chemistry/pancreas/lipase/'],
 pli:['Texas A&M · 췌장염 검사','https://vetmed.tamu.edu/gilab/research/pancreatitis-information/'],
 tli:['Texas A&M · TLI','https://vetmed.tamu.edu/gilab/service/assays/tli/'],
 heartworm:['CAPC · 심장사상충 검사','https://capcvet.org/guidelines/heartworm/']
};
const lowEnzyme='낮은 값만으로 특정 질환을 판단하지 않습니다.';
// Each entry contains exact aliases, a short purpose, two interpretation labels/texts, and checked primary references.
const labGuides=[
 ['SBP|DBP|MAP','혈압 · 수축기·이완기·평균혈압','혈압은 혈액이 혈관에 가하는 압력입니다. 수축기·이완기·평균혈압을 구분하여 기록하며, 고혈압 평가는 주로 수축기 혈압을 중심으로 합니다.','긴장이나 측정 조건을 확인하고 반복 측정합니다. 지속적인 상승 여부와 눈·신장 등 장기 상태를 함께 평가합니다.','측정 조건·활력 상태·투약 여부를 함께 확인합니다. 수축기·이완기·평균혈압에 같은 판정 기준을 적용하지 않습니다.','pressure','높게 측정될 때','낮게 측정될 때'],
 ['WBC','백혈구','감염·염증에 대응하는 면역세포의 총수입니다.','염증·스트레스 등에 증가할 수 있습니다. 백혈구 종류별 수치를 함께 봅니다.','심한 염증에서의 소모나 골수 생성 저하 등을 확인합니다.','white'],
 ['NEU|NEUT|NEUTROPHILS','호중구','염증 반응에 빠르게 참여하는 백혈구입니다.','염증·스트레스·스테로이드의 영향을 확인합니다.','심한 염증에서의 소모나 골수 억제 등을 확인합니다.','white'],
 ['LYM|LYMPH|LYMPHOCYTES','림프구','면역 반응과 항체 생성에 관여합니다.','흥분·면역 자극 등이 원인일 수 있습니다.','스트레스·스테로이드·림프구 소실 등이 원인일 수 있습니다.','white'],
 ['MONO|MONOCYTES','단핵구','염증 부위의 세포와 이물질을 처리합니다.','염증·조직 손상, 개에서는 스트레스 영향도 확인합니다.','낮은 값만의 임상적 의미는 제한적입니다.','white'],
 ['EOS|EOSINOPHILS','호산구','알레르기·기생충 등에 대한 반응에 관여합니다.','알레르기·기생충성 질환 등을 확인합니다.','스트레스·스테로이드 영향이 있을 수 있습니다.','blood'],
 ['BASO|BASOPHILS','호염기구','알레르기·염증 반응에 관여하는 소수의 백혈구입니다.','알레르기·기생충성 질환 등을 함께 확인합니다.','매우 적거나 검출되지 않아도 질환을 뜻하지는 않습니다.','blood'],
 ['RBC|HGB|HCT|PCV','적혈구·혈색소·적혈구용적률','각각 적혈구 수, 산소 운반 단백질, 혈액에서 적혈구가 차지하는 비율입니다.','탈수에 따른 혈액 농축이나 적혈구 증가 등을 확인합니다.','빈혈 가능성을 평가합니다. 출혈·적혈구 파괴·생성 저하 등을 구분합니다.','anemia,blood'],
 ['MCV','평균 적혈구 크기','적혈구의 평균 부피로 빈혈의 유형을 평가합니다.','어린 적혈구 증가·품종 차이·검체 보관 영향을 확인합니다.','철 부족·일부 간혈관 이상·품종 차이 등을 확인합니다.','blood'],
 ['MCH|MCHC','적혈구 혈색소 지표','MCH는 적혈구당 혈색소량, MCHC는 적혈구 내 혈색소 농도입니다.','적혈구 크기와 검체 영향을 확인합니다. 특히 MCHC 증가는 용혈·지질 등 측정 간섭을 먼저 살핍니다.','철 부족이나 어린 적혈구 증가 등을 다른 빈혈 지표와 함께 봅니다.','counts,blood'],
 ['RDW|RDW-CV|RDW-SD','적혈구 크기 분포','적혈구들의 크기가 얼마나 서로 다른지 나타냅니다.','크기가 다른 적혈구가 섞여 있음을 뜻하며 빈혈 지표·도말과 함께 봅니다.','단독으로 질환을 판단하는 의미는 제한적입니다.','counts'],
 ['RETIC|RETICULOCYTES','망상적혈구','새로 만들어진 적혈구로 골수의 빈혈 대응을 평가합니다.','출혈·적혈구 파괴 후 재생 반응 등을 확인합니다.','빈혈이 있는데 증가하지 않으면 생성 저하 또는 아직 반응 전인지 확인합니다.','anemia,counts'],
 ['PLT|PLATELETS','혈소판','출혈을 멎게 하는 데 관여합니다.','염증 등 반응성 증가가 흔하며 다른 검사와 함께 봅니다.','생성 저하·소모·파괴 등을 확인합니다. 특히 고양이는 혈소판 뭉침에 의한 가성 감소를 확인합니다.','platelet'],
 ['BUN','요소질소','단백질 대사 후 만들어져 신장으로 배출되는 물질입니다.','탈수·신장 여과 저하뿐 아니라 소화관 출혈·단백질 섭취도 영향을 줍니다.','간의 합성 저하·낮은 단백질 섭취·수분 상태 등을 확인합니다.','bun'],
 ['CREA','크레아티닌','근육에서 생겨 신장으로 배출되는 물질입니다.','탈수·신장 여과 저하·소변 배출 장애 등을 확인합니다.','근육량이 적거나 감소했을 수 있습니다. 낮다고 신장 기능이 좋다는 뜻은 아닙니다.','crea'],
 ['SDMA','신장 여과 지표','신장의 여과 능력 평가를 보조합니다.','여과 능력 저하 가능성을 요검사·수분 상태·재검 추세와 함께 평가합니다.','낮은 값만으로 질환을 판단하지 않으며 정상 수치도 모든 신장 문제를 배제하지는 못합니다.','sdma'],
 ['TP|TOTAL PROTEIN','총단백','혈액 속 알부민과 글로불린의 합입니다.','탈수 또는 글로불린 증가 등을 확인합니다.','출혈·단백질 소실·합성 저하 등을 확인합니다.','protein'],
 ['ALB','알부민','혈액 속 수분 유지와 여러 물질 운반에 관여하는 단백질입니다.','주로 탈수에 따른 농축을 확인합니다.','장·신장으로의 단백질 소실, 염증, 간 합성 저하 등을 확인합니다.','alb'],
 ['GLOB|GLOBULIN','글로불린','면역·염증 반응 등에 관여하는 여러 단백질의 합입니다.','만성 염증·면역 자극·탈수 등을 확인합니다.','단백질 소실·면역글로불린 부족 등을 다른 검사와 함께 평가합니다.','glob'],
 ['ALT','간세포 관련 효소','주로 간세포 손상의 단서를 제공합니다. 간 기능 자체를 나타내는 수치는 아닙니다.','간세포 손상 등을 평가합니다. 상승 정도만으로 원인·예후를 확정하지 않습니다.',lowEnzyme,'liver'],
 ['AST','간·근육 관련 효소','간과 근육 등 여러 조직에 존재합니다.','간·근육 손상 또는 용혈의 영향을 구분합니다.',lowEnzyme,'liver'],
 ['ALP','담도·뼈 관련 효소','담즙 흐름과 뼈 성장 등의 영향을 받습니다.','담즙 정체·성장기 뼈 활동, 개에서는 스테로이드 영향 등을 확인합니다.',lowEnzyme,'alp'],
 ['GGT','담도 관련 효소','간·담도 상태 평가를 보조합니다.','담즙 정체·담도 변화 등을 다른 간 수치와 함께 봅니다.',lowEnzyme,'ggt'],
 ['TBIL|BILIRUBIN','총빌리루빈','적혈구 분해 후 생겨 간과 담도로 처리되는 색소입니다.','적혈구 파괴·간의 처리 문제·담즙 배출 장애 등을 확인합니다.','낮은 값만의 임상적 의미는 제한적입니다.','bilirubin'],
 ['GLU','혈당','몸에서 사용하는 주요 에너지원입니다.','당뇨뿐 아니라 식사·스트레스 영향을 확인합니다. 특히 고양이는 스트레스성 증가가 가능합니다.','인슐린 영향·섭취 부족·간 기능 문제 등을 확인하며 검체 처리 지연도 영향을 줍니다.','glucose'],
 ['CHOL','콜레스테롤','지질 대사와 간·장·내분비 상태 평가에 이용합니다.','지질 대사·내분비 질환·담즙 정체 등을 확인합니다.','장 흡수·단백질 소실·간 합성 문제 등을 확인합니다.','chol'],
 ['TG|TRIG','중성지방','혈액 속 지방으로 식사 영향을 받습니다.','식후 변화·지질 대사 이상·내분비 질환 등을 확인합니다.','단독으로 질환을 판단하는 의미는 제한적입니다.','tg'],
 ['CA|TCA','총칼슘','뼈·근육·신경 기능과 관련된 칼슘의 총량입니다.','지속 상승 시 호르몬·종양성 질환 등 원인을 평가합니다. 이온화칼슘 확인이 필요할 수 있습니다.','알부민 감소만으로 낮아질 수 있어 실제 활성 칼슘 부족 여부를 구분합니다.','ca'],
 ['P','인','뼈와 에너지 대사에 관여하는 무기질입니다.','신장 배출 저하 등을 확인하며 성장기에는 성체보다 높을 수 있습니다.','섭취·흡수 부족·세포 내 이동·신장 소실 등을 확인합니다.','phos'],
 ['NA','나트륨','체내 수분과 전해질 균형을 반영합니다.','주로 물 부족 또는 나트륨 과다 등을 확인합니다.','나트륨 소실·상대적 수분 과다 등을 확인합니다.','na'],
 ['K','칼륨','심장·근육·신경 기능에 중요한 전해질입니다.','신장 배출 저하·요로 폐색·부신 질환 등을 확인하며 검체 영향도 구분합니다.','위장관·신장 소실·섭취 부족 등을 확인합니다.','k'],
 ['CL','염소','수분 및 산·염기 균형에 관여하는 전해질입니다.','탈수 또는 산·염기 변화 등을 나트륨과 함께 평가합니다.','구토로 인한 소실 또는 산·염기 변화 등을 확인합니다.','cl'],

 ['DBIL|DIRECT BILIRUBIN','직접빌리루빈','간에서 처리된 빌리루빈을 중심으로 측정하는 지표입니다.','간의 배출 장애·담즙 정체 등을 총빌리루빈과 함께 평가합니다.','낮은 값만의 임상적 의미는 제한적입니다.','bilirubin'],
 ['BA|BILE ACIDS','담즙산','간의 처리 기능과 간으로 흐르는 혈류 평가를 보조합니다.','간 기능 저하·문맥혈류 이상·담즙 정체 등을 확인합니다. 식전·식후 채혈 조건을 함께 봅니다.','낮다고 모든 간 질환을 배제하지는 못합니다.','ba'],
 ['A/G|AGR','알부민/글로불린 비율','두 단백질의 상대적인 균형을 나타냅니다.','글로불린 감소 등 각 단백질의 실제 수치를 확인합니다.','알부민 감소 또는 글로불린 증가 등을 구분하며 단독으로 질환을 확정하지 않습니다.','alb,glob'],
 ['FRUCTOSAMINE|프룩토사민','프룩토사민','일정 기간의 혈당 경향을 반영하는 당화 단백질입니다.','지속적인 고혈당 가능성을 증상·혈당과 함께 평가합니다.','지속적인 낮은 혈당 외에 단백질 감소·고양이 갑상선기능항진증 영향도 확인합니다.','fructosamine'],
 ['ICA|IONIZED CALCIUM','이온화칼슘','몸에서 직접 작용하는 활성 칼슘입니다. 총칼슘과 다른 검사입니다.','호르몬·종양성 질환 등 원인을 평가하며 채혈·보관 영향을 확인합니다.','실제 활성 칼슘 부족 여부와 동반 질환을 평가합니다.','ca'],
 ['MG|MAGNESIUM','마그네슘','근육·신경·효소 기능에 관여하는 무기질입니다.','신장 배출 저하·과다 공급·검체 보관 영향을 확인합니다.','섭취·흡수 부족·위장관 또는 신장 소실 등을 확인합니다.','mg'],
 ['TCO2|TOTAL CO2','총 이산화탄소','주로 중탄산을 반영하며 산·염기 평가를 보조합니다.','대사성 알칼리증 또는 호흡성 변화에 대한 보상 등을 확인합니다.','대사성 산증·호흡성 변화에 대한 보상·검체 보관 영향을 구분합니다.','acid'],
 ['AMYL|AMYLASE','아밀라아제','탄수화물 소화 관련 효소로 췌장 외 요인도 영향을 줍니다.','췌장·위장관 질환이나 신장 배출 저하 등을 확인하며 단독으로 췌장염을 확정하지 않습니다.',lowEnzyme,'amyl'],
 ['LIP|LIPASE','리파아제 활성','지방 소화 관련 효소 활성입니다. 췌장특이 검사 PLI와 구분합니다.','췌장염 외 다른 질환도 영향을 주므로 검사법·증상·영상 소견을 함께 봅니다.',lowEnzyme,'lip'],
 ['CPL|FPL|PLI|CPLI|FPLI|SPEC CPL|SPEC FPL','췌장특이 리파아제','개·고양이 각각의 췌장 유래 효소를 평가합니다.','췌장염 가능성을 증상·초음파 등과 함께 평가합니다.','낮거나 참고범위 내여도 모든 췌장염을 완전히 배제하지는 못합니다.','pli'],
 ['TLI|CTLI|FTLI','트립신 유사 면역반응성','췌장의 소화효소 생성 기능을 평가하는 검사입니다.','췌장·위장관 질환 또는 신장 기능 영향 등을 확인하며 췌장염 확진 수치는 아닙니다.','외분비 췌장기능부전 가능성을 금식 상태·동물종·검사법에 맞춰 평가합니다.','tli'],
 ['요색','소변 색깔','소변의 외관을 기록합니다.','짙거나 붉은 색 등 변화는 농축·색소·혈액·약물 등의 영향을 함께 확인합니다.','옅은 색만으로 농축 능력이나 질환 여부를 판단하지 않습니다.','urineVisual'],
 ['요잠혈|요빌리루빈|요유로빌리노겐|요케톤|요단백|요아질산염|요당|요백혈구 반응','요시험지 검사','소변 성분에 대한 시험지 반응을 기록합니다.','양성은 검사 항목과 방법, 요비중·요침사·다른 검사에 따라 해석합니다. 혈뇨와 잠혈 반응은 동일하지 않습니다.','음성만으로 질환을 배제하지 않습니다. 개·고양이의 백혈구 시험지와 유로빌리노겐은 해석에 제한이 있어 다른 검사와 대조합니다.','urine'],
 ['USG','요비중','소변이 얼마나 농축되어 있는지 나타냅니다.','농축된 소변을 뜻하며 탈수·소변 내 당 등의 영향을 확인합니다.','음수·수액·약물 영향과 신장 농축 능력 저하 등을 구분합니다.','usg'],
 ['PH','소변 pH','소변의 산성·알칼리성 정도를 나타냅니다.','알칼리성 방향입니다. 식이·검체 보관·일부 세균의 영향을 확인합니다.','산성 방향입니다. 식이·산염기 상태 등과 함께 해석합니다.','urine'],
 ['UPC|UPCR','요단백/크레아티닌 비율','소변으로 빠져나가는 단백질의 정도를 평가합니다.','단백뇨를 확인하되 출혈·요로 염증을 먼저 구분하고 지속 여부를 봅니다.','적은 단백질 배출을 뜻하지만 다른 신장 질환까지 배제하지는 못합니다.','urine'],
 ['요침사|URINE SEDIMENT','요침사','소변 속 세포·원주·결정·미생물 등을 관찰합니다.','염증·출혈 등의 가능성을 채뇨 방법·배양검사와 함께 판단합니다.','미관찰이 감염·결석의 완전한 배제를 뜻하지는 않습니다.','sediment','소견이 있을 때','소견이 없을 때'],
 ['NT-PROBNP|NTPROBNP|PROBNP','심장 부담 표지자','심장근육이 늘어나거나 부담을 받을 때 증가할 수 있습니다.','심장 부담 가능성을 평가하며 신장 기능과 심장초음파 등을 함께 확인합니다.','심장 부담 가능성을 낮추는 단서이지만 모든 심장 질환을 배제하지는 못합니다.','cardiac'],
 ['CTNI|TROPONIN I','심장 트로포닌 I','심장근육 세포 손상의 단서를 제공합니다.','심장근육 손상을 시사할 수 있지만 심장 질환 외 전신 질환에서도 상승할 수 있습니다.','측정 가능한 손상이 적다는 뜻이며 심장 질환을 완전히 배제하지는 못합니다.','cardiac'],
 ['TOTAL T4|T4|TT4|FREE T4|FT4','갑상선호르몬 T4','갑상선 기능을 평가합니다. 총 T4와 유리 T4는 서로 다른 검사입니다.','고양이의 갑상선기능항진증 등을 평가합니다. 약물·검사법 영향도 확인합니다.','개의 갑상선기능저하증 가능성 외에 다른 질병·약물 영향도 있어 단독 확정하지 않습니다.','endocrine'],
 ['TSH','갑상선자극호르몬','갑상선을 자극하는 호르몬으로 T4와 함께 해석합니다.','개에서 T4가 낮으면서 높으면 갑상선기능저하증을 뒷받침할 수 있습니다.','낮거나 정상이어도 개의 갑상선기능저하증을 배제하지는 못합니다.','endocrine'],
 ['기초 CORTISOL|BASAL CORTISOL|CORTISOL','기초 코르티솔','부신 기능 평가를 위한 출발점입니다.','스트레스 등으로도 증가하므로 쿠싱증후군을 확진할 수 없습니다.','부신기능저하증 확인을 위한 추가 검사가 필요할 수 있으며 낮은 값만으로 확진하지 않습니다.','endocrine'],
 ['ACTH 전 CORTISOL|ACTH 후 CORTISOL','ACTH 자극검사','자극 전·후 코르티솔 변화로 부신 반응을 평가합니다.','검사 목적·약물·채혈 시점에 맞추어 전후 값을 함께 해석합니다.','반응이 낮으면 부신기능저하·약물 영향 등을 구분합니다. 한 시점만으로 판단하지 않습니다.','endocrine','반응이 클 때','반응이 작을 때'],
 ['LDDST 0시간 CORTISOL|LDDST 4시간 CORTISOL|LDDST 8시간 CORTISOL','저용량 덱사메타손 억제검사','투여 전·후 코르티솔이 억제되는 양상을 확인합니다.','억제 부족은 쿠싱증후군을 뒷받침할 수 있으나 동반 질환·스트레스 영향을 확인합니다.','억제 양상을 검사 시점별로 봅니다. 단순히 낮다고 부신기능저하증을 뜻하지는 않습니다.','endocrine','억제가 부족할 때','억제될 때'],
 ['심장사상충 항원|HEARTWORM ANTIGEN|HW AG','심장사상충 항원','주로 성숙한 암컷 사상충의 항원을 찾습니다.','현재 감염 가능성을 확인하는 추가 평가가 필요합니다.','항원이 검출되지 않았다는 뜻입니다. 초기 감염·수컷만의 감염, 특히 고양이 감염은 놓칠 수 있습니다.','heartworm','양성','음성'],
 ['심장사상충 항체|HEARTWORM ANTIBODY|HW AB','심장사상충 항체','주로 고양이에서 사상충에 노출된 면역 반응을 평가합니다.','노출의 단서이며 현재 살아 있는 성충 감염을 단독 확정하지는 못합니다.','현재 또는 과거 감염을 완전히 배제하지는 못합니다.','heartworm','양성','음성'],
 ['FELV 항원|FELV AG|FELV ANTIGEN','고양이 백혈병바이러스 항원','FeLV 감염 관련 항원을 찾습니다.','추가 검사·재검으로 감염 상태를 확인합니다.','최근 노출 시 아직 검출되지 않을 수 있어 노출 시점에 따라 재검합니다.','retrovirus','양성','음성'],
 ['FIV 항체|FIV AB|FIV ANTIBODY','고양이 면역결핍바이러스 항체','FIV에 대한 항체를 찾습니다.','감염 가능성과 함께 어린 고양이의 모체 항체·백신 이력을 확인합니다.','최근 감염에서는 항체가 아직 생기지 않았을 수 있어 필요 시 재검합니다.','retrovirus','양성','음성']
].map(([names,title,purpose,high,low,refs,highLabel='증가 시',lowLabel='감소 시'])=>({names:names.split('|'),title,purpose,high,low,refs:refs.split(','),highLabel,lowLabel}));
function reportLabGuides(labs,species){
 if(!['dog','cat'].includes(species))return [];
 const entered=new Set((labs||[]).filter(r=>String(r.value??'').trim()&&(labTab(r)!=='urine'||[...templates.요검사.map(x=>x.toUpperCase()),'UPCR','URINE SEDIMENT'].includes(canonicalName(r.name)))).map(r=>canonicalName(r.name)));
 return labGuides.flatMap(entry=>{const names=entry.names.filter(n=>entered.has(canonicalName(n)));return names.length?[{...entry,names:[...new Set(names.map(canonicalName))]}]:[];});
}
function labGuideParts(labs,species){
 const entries=reportLabGuides(labs,species),parts=[];
 if(entries.length){const rows=entries;parts.push({title:'검사 이해 안내',body:'<p class="guide-intro">이번 결과에 포함된 검사의 일반 설명입니다. 아래 원인은 가능성의 예시이며 이 환자의 진단을 뜻하지 않습니다. 검사실 참고범위·동물종·나이·증상·약물·검체 상태를 함께 해석합니다.</p><div class="lab-guide-grid">'+rows.map(e=>'<article class="lab-guide"><h3>'+esc(e.title)+'</h3><div class="guide-names">'+esc(e.names.join(' · '))+'</div><p>'+esc(e.purpose)+'</p><p><b>'+esc(e.highLabel)+'</b> '+esc(e.high)+'</p><p><b>'+esc(e.lowLabel)+'</b> '+esc(e.low)+'</p><small>'+e.refs.map(id=>'<a href="'+esc(guideSources[id][1])+'" target="_blank" rel="noopener">'+esc(guideSources[id][0])+'</a>').join(' · ')+'</small></article>').join('')+'</div><p class="guide-footer">참고자료는 전자 보고서의 출처 링크에서 확인할 수 있습니다. 개별 해석·재검 계획은 앞쪽 종합소견을 확인하세요.</p>'});}
 return parts;
}

// General owner education is separate from the clinician's findings; never infer normality.
const examGuideSources={
 nutrition:['WSAVA 영양 평가','https://wsava.org/Global-Guidelines/Global-Nutrition-Guidelines/'],
 dogBCS:['WSAVA 개 BCS','https://wsava.org/wp-content/uploads/2025/06/WSAVA_BCSCat_BCSDog_Nutrition_250612.pdf'],
 catBCS:['WSAVA 고양이 BCS','https://wsava.org/wp-content/uploads/2020/08/Body-Condition-Score-cat-updated-August-2020.pdf'],
 care:['MSD/Merck 예방·일상 관리','https://www.merckvetmanual.com/management-and-nutrition/preventative-health-care-and-husbandry-in-small-animals/overview-of-preventative-health-care-and-husbandry-in-small-animals'],
 dental:['AAHA 구강검사·관리','https://www.aaha.org/resources/2019-aaha-dental-care-guidelines-for-dogs-and-cats/history-and-physical-examination/'],
 life:['AAHA 생애주기 관리','https://www.aaha.org/resources/life-stage-canine-2019/life-stage-checklist/']
};
const examGuides={
 physical:['신체검사·활력징후','전신 상태와 체중·체온·심박·호흡 등을 함께 살펴봅니다. 긴장이나 활동에 따라 측정값이 달라질 수 있습니다.','평소 식욕·활력·음수·배뇨·배변 변화를 기록해 다음 진료 때 알려주세요. 재검 시기는 의료진 계획을 따릅니다.',['care','life']],
 skin:['피부','피부와 털의 변화는 원인이 다양하여 겉모습만으로 질환을 확정할 수 없습니다.','빗질하며 발적·탈모·가려움 변화를 관찰하고 사진으로 남겨주세요. 목욕·피부 제품은 병원에서 안내한 방법을 따릅니다.',['care']],
 ears:['귀','귀의 분비물·냄새·가려움 등은 귀 안쪽 검사와 함께 해석합니다.','분비물과 머리 흔들기 변화를 관찰하세요. 세정이나 귀약 사용 방법은 병원에서 확인한 뒤 적용합니다.',['care']],
 eyes:['안과','눈 표면과 주변 상태를 살피며, 필요에 따라 눈물량·안압 등 추가 검사를 합니다.','충혈·분비물·눈을 감는 행동 등 변화를 기록하고 새 증상은 병원에 알리세요. 점안은 안내받은 약과 방법을 따릅니다.',['care']],
 oral:['구강·치과','치석·잇몸·치아 상태를 확인합니다. 겉으로 보이는 검사만으로 치아 뿌리와 잇몸 아래 상태를 모두 알 수는 없습니다.','통증이나 최근 구강 처치가 있다면 양치 재개 시점을 확인하세요. 가능한 경우 반려동물용 제품으로 규칙적으로 양치하고 구취·출혈·씹기 변화는 상담합니다.',['dental']],
 cardiac:['심장','청진에서 들리는 소리와 맥박을 평가합니다. 심잡음이나 리듬 변화의 원인·정도는 추가 검사와 함께 판단합니다.','기침·활동 능력·휴식 중 호흡 변화를 기록해 병원에 알려주세요. 약물이나 운동 계획은 개별 지시를 따릅니다.',['life']],
 respiratory:['호흡기','호흡의 양상과 소리를 살핍니다. 진료실의 긴장·활동 여부도 함께 고려합니다.','편안히 쉬는 상태의 호흡 변화를 관찰하고 기침·힘들어 보이는 호흡은 병원에 알리세요. 운동은 환자 상태에 맞춰 조절합니다.',['life']],
 abdomen:['복부','복부 촉진은 통증이나 장기의 변화를 살피는 검사로, 필요하면 영상·혈액검사를 함께 확인합니다.','식사량·구토·배변·배뇨 변화를 기록하세요. 식이 변경과 약물 사용은 의료진의 개별 관리계획을 따릅니다.',['care']],
 musculoskeletal:['근골격','보행·관절 움직임·통증 등 운동 기능을 확인합니다. 집에서의 움직임도 진료에 도움이 됩니다.','걷기·일어나기·계단 이용의 변화를 영상으로 남겨주세요. 미끄럼과 낙상을 줄이는 환경을 마련하고 운동 강도는 상담합니다.',['life']],
 neurologic:['신경','보행·자세·반응 등 신경 기능을 평가하며, 이상 소견은 병력과 추가 검사로 확인합니다.','평소와 다른 움직임이나 반응이 있으면 안전한 환경에서 영상과 발생 시간을 기록해 병원에 전달하세요.',['care']],
 nutrition:['체형·영양','BCS는 체지방, MCS는 근육 상태를 평가합니다. 몸무게만으로 두 상태를 대신 판단하지 않습니다.','사료·간식의 종류와 하루 급여량을 기록하고 체중 변화를 비교하세요. 식사량과 목표 체중은 의료진과 정합니다.',['nutrition']],
 other:['기타 검사','이 항목의 의미는 의료진이 작성한 검사명과 소견을 기준으로 확인합니다.','종합소견에 적힌 관리·재검 계획을 따르고 새로운 변화는 병원에 알려주세요.',['care']]
};
function examSourceLinks(ids){return ids.map(id=>'<a href="'+examGuideSources[id][1]+'" target="_blank" rel="noopener">'+esc(examGuideSources[id][0])+'</a>').join(' · ');}
function bcsDiagram(species,shape){
 const waist=[29,40,63][shape],hip=[45,48,60][shape],cat=species==='cat';
 const body='M 68 51 C 39 62 37 92 '+(100-waist)+' 117 C '+(100-waist)+' 138 '+(100-hip)+' 147 '+(100-hip)+' 168 Q 100 194 '+(100+hip)+' 168 C '+(100+hip)+' 147 '+(100+waist)+' 138 '+(100+waist)+' 117 C 163 92 161 62 132 51 Z';
 return '<svg viewBox="0 0 200 215" role="img" aria-label="'+(cat?'고양이':'개')+' 위에서 본 체형 개념도 · '+['마른 쪽','적정 체형','체지방이 많은 쪽'][shape]+'"><path d="M 100 184 Q '+(cat?'160 218 164 178':'124 207 130 203')+'" fill="none" stroke="#547a76" stroke-width="6" stroke-linecap="round"/><path d="'+body+'" fill="#e6f1ed" stroke="#547a76" stroke-width="3"/><ellipse cx="100" cy="38" rx="29" ry="25" fill="#e6f1ed" stroke="#547a76" stroke-width="3"/>'+(cat?'<path d="M 73 29 L 72 6 L 90 15 M 110 15 L 128 6 L 127 29" fill="#e6f1ed" stroke="#547a76" stroke-width="3"/>':'<path d="M 76 23 Q 47 27 68 60 M 124 23 Q 153 27 132 60" fill="#bfd8d1" stroke="#547a76" stroke-width="3"/>')+'<path d="M 100 66 L 100 157" stroke="#92aaa4" stroke-dasharray="4 4" fill="none"/>'+(shape===0?'<path d="M 77 77 Q 100 89 123 77 M 75 88 Q 100 100 125 88 M 77 99 Q 100 111 123 99" fill="none" stroke="#72938b" stroke-width="2"/>':'')+'</svg>';
}
function nutritionGuide(d,species){
 const score=Number(d.bcs),hasBCS=Number.isInteger(score)&&score>=1&&score<=9,hasMCS=!!String(d.mcs||'').trim();
 if(!['dog','cat'].includes(species)||!hasBCS&&!hasMCS)return null;
 const cat=species==='cat',low=cat?4:3,labels=[['1–'+low+'점 · 마른 쪽','갈비뼈가 쉽게 만져지며 허리가 뚜렷합니다. 낮은 점수일수록 지방 덮임이 적습니다.'],[cat?'5점 · 적정 체형':'4–5점 · 적정 체형','갈비뼈가 과한 지방 없이 만져지고 위에서 허리선이 보입니다.'],['6–9점 · 체지방이 많은 쪽','갈비뼈를 덮는 지방이 늘고 허리선이 흐려집니다.']],active=hasBCS?(score<=low?0:score<=5?1:2):-1;
 let body='<p class="guide-intro">BCS는 체지방, MCS는 근육 상태를 나타냅니다. 서로 다른 지표로 함께 평가합니다.</p>';
 if(hasBCS)body+='<div class="bcs-result">이번 BCS <strong>'+score+'/9</strong> · '+(cat?'고양이':'개')+'</div><div class="bcs-grid">'+labels.map(([title,desc],i)=>'<article class="bcs-card '+(active===i?'bcs-current':'')+'">'+bcsDiagram(species,i)+'<h3>'+title+'</h3><p>'+desc+'</p>'+(active===i?'<b class="bcs-marker">이번 점수가 속한 구간</b>':'')+'</article>').join('')+'</div><p class="guide-intro">그림은 체형 차이를 설명하는 CARESTEP 개념도입니다. 그림만으로 점수를 정하지 않으며, 갈비뼈 촉진·허리선·복부와 품종·나이를 함께 평가합니다. 목표 체형은 개별 환자에 맞게 정합니다.</p>';
 if(hasMCS)body+='<article class="exam-guide mcs-guide"><h3>이번 MCS · '+esc(d.mcs)+'</h3><p>정상 근육량 → 가벼운 소실 → 중등도 소실 → 심한 소실로 기록합니다. 체지방이 많아도 근육은 줄어들 수 있습니다.</p><p>근육 변화는 체중·식사량·활동과 함께 비교하고, 소실이 있으면 원인 평가와 영양 계획을 상담합니다.</p></article>';
 body+='<p class="guide-intro">기본 관리: 사료·간식의 하루 급여량과 체중 변화를 기록하세요. 급여량·운동량은 담당 수의사의 계획에 맞춰 조절합니다.</p><p class="guide-footer">'+examSourceLinks([cat?'catBCS':'dogBCS','nutrition'])+'</p>';
 return {title:'체형·근육 상태 이해',body};
}
function examGuideParts(d,species){
 if(!['dog','cat'].includes(species))return [];
 const parts=[],nutrition=nutritionGuide(d,species);if(nutrition)parts.push(nutrition);
 const entries=Object.entries(examGuides).filter(([key])=>String(d.exams?.[key]||'').trim()&&!(key==='nutrition'&&nutrition));
 if(entries.length)parts.push({title:'신체검사 이해·기본 관리',body:'<p class="guide-intro">소견이 입력된 항목의 일반적인 검사 설명과 관리 안내입니다. 정상·이상 여부를 자동 판정한 내용이 아니며, 이번 검사 소견과 의료진의 개별 계획을 먼저 확인하세요. 평가 불가로 기록된 항목도 정상으로 간주하지 않습니다.</p><div class="exam-guide-grid">'+entries.map(([key,[title,meaning,care,refs]])=>'<article class="exam-guide" data-exam-guide="'+key+'"><h3>'+title+'</h3><p>'+meaning+'</p><p><b>기본 관리</b> '+care+'</p><small>'+examSourceLinks(refs)+'</small></article>').join('')+'</div><p class="guide-footer">처방·재검 일정은 종합소견을 따릅니다.</p>'});
 return parts;
}

function reportSectionTitle(line){return line.trim().match(/^\[([^\]\n]{1,80})\]$/)?.[1]||'';}
function reportSections(value){
 const sections=[];let current=null;
 for(const line of String(value||'').split(/\r?\n/)){const title=reportSectionTitle(line);if(title){current={title,lines:[]};sections.push(current);}else{if(!current){current={title:'',lines:[]};sections.push(current);}current.lines.push(line);}}
 return sections.filter(x=>x.title||x.lines.join('\n').trim());
}
function reportPlanLine(line){
 const match=line.match(/^\s*(목표|실천 방법|관찰 항목|목적|권고 시점|조기 상담 기준|예정 검사·진료)\s*[:：]\s*(.*)$/);
 return match?{label:match[1],text:match[2]}:null;
}

const reportTopicKey=title=>String(title||'').trim().replace(/\s+/g,' ');
function reportManagementTopics(chart,confirmed){
 const confirmedIds=new Set(confirmed.map(issue=>issue.id));
 const result=new Map();
 for(const [field] of managementProseFields){
  const scope=new Map(),counts=new Map();
  for(const section of reportSections(chart[field])){
   const topic=reportTopicKey(section.title);
   counts.set(topic,(counts.get(topic)||0)+1);
  }
  for(const issue of chart.managementIssues||[]){
   const topic=reportTopicKey(managementSourceTitle(issue['source'+field])||issue.title);
   if(!topic||counts.get(topic)!==1)continue;
   const ids=scope.get(topic)||new Set();ids.add(issue.id);scope.set(topic,ids);
  }
  result.set(field,new Map([...scope].flatMap(([topic,ids])=>{
   const [id]=ids;
   return ids.size===1&&confirmedIds.has(id)?[[topic,id]]:[];
  })));
 }
 return result;
}

const reportProseFields=['summary','management','followup'];
const reportProseLabels=['검진 소견','관리 계획','재검 계획'];
function reportProse(sections,field,issueId='',omitTitle=''){
 const plan=field!=='summary';
 return sections.map(section=>{
  const header=section.title&&reportTopicKey(section.title)!==reportTopicKey(omitTitle)?(plan?'<p class="plan-topic">'+esc(section.title)+'</p>':'<h3>'+esc(section.title)+'</h3>'):'';
  const body=plan?section.lines.map((line,index)=>{
   if(!line.trim())return '';
   const entry=reportPlanLine(line);
   if(!entry)return '<p>'+esc(line)+'</p>';
   const caption=({ '권고 시점':'재검 시점','조기 상담 기준':'병원에 연락할 때' })[entry.label]||entry.label;
   const next=section.lines[index+1];
   const tagged=' data-report-plan-label="'+esc(entry.label)+'"'+(next?.trim()&&!reportPlanLine(next)?' data-report-plan-continued':'');
   return entry.text.length>320?'<div class="plan-long"><h4>'+caption+'</h4><p'+tagged+'>'+esc(entry.text)+'</p></div>':'<p class="plan-row"'+tagged+'><b>'+caption+'</b><span>'+esc(entry.text)+'</span></p>';
  }).join(''):section.lines.join('\n').trim().split(/\n\s*\n/).filter(Boolean).map(text=>'<p>'+esc(text)+'</p>').join('');
   return '<article class="report-problem"'+(issueId?' data-report-prose-source="'+esc(section.lines.join('\n').trim())+'"':'')+'>'+header+body+'</article>';
 }).join('');
}

function reportPlanBlock(label,sections,field,issueId='',omitTitle=''){
 return sections.length?'<div class="report-legacy-block"><h3 class="plan-section-title">'+label+'</h3>'+reportProse(sections,field,issueId,omitTitle)+'</div>':'';
}

function managementReportParts(d,issues,overview){
 const topics=reportManagementTopics(d,issues),byIssue=new Map();
 const groups=reportProseFields.map((field,index)=>reportSections(d[field]).filter(section=>{
  const id=topics.get(field).get(reportTopicKey(section.title));
  if(!id)return true;
  const sections=byIssue.get(id)||reportProseFields.map(()=>[]);
  sections[index].push(section);
  byIssue.set(id,sections);
  return false;
 }));
 const linkedProse=new Map(issues.map(issue=>[issue.id,reportProseFields.map((field,index)=>{
  const sections=byIssue.get(issue.id)?.[index]||[];
  return '<div class="report-legacy-block" data-report-plan-field="'+field+'" id="report-plan-'+esc(issue.id)+'-'+field+'"><h3 class="plan-section-title">'+reportProseLabels[index]+'</h3>'+reportProse(sections,field,issue.id,issue.title)+'</div>';
 }).join('')]));
 return [...managementParts(d,issues,overview,linkedProse),...problemParts(d,groups,issues)];
}

// Keep unmatched prose, including ambiguous titles, apart from confirmed items.
function problemParts(d,groups,issues){
 const key=s=>reportTopicKey(s.title);
 const reserved=new Set(issues.map(key));
 const counts=groups.map(list=>{const map=new Map();for(const s of list)if(key(s))map.set(key(s),(map.get(key(s))||0)+1);return map;});
 const matched=groups[0].filter(s=>key(s)&&!reserved.has(key(s))&&counts.every(map=>(map.get(key(s))||0)<=1)&&(counts[1].has(key(s))||counts[2].has(key(s))));
 const used=new Set(matched.map(key));
 const parts=matched.map(s=>{
  const values=groups.map(list=>list.filter(x=>key(x)===key(s)));
  const body=values.map((value,i)=>reportPlanBlock(reportProseLabels[i],value,reportProseFields[i],'',value[0]?.title)).join('');
  return {title:s.title,topic:true,summary:true,keepTogether:values.flat().map(x=>x.lines.join('\n')).join('').length<600,body};
 });
 const rest=groups.map(list=>list.filter(s=>!used.has(key(s))));
 if(rest[0].length)parts.unshift({title:'종합소견',summary:true,keepTogether:d.summary.length<600,body:reportProse(rest[0],'summary')});
 if(rest[1].length||rest[2].length)parts.push({
  title:rest.slice(1).flat().some(section=>section.title)?'관리 및 재검 계획':'공통 관리 및 재검 계획',
  summary:true,keepTogether:(d.management||'').length+(d.followup||'').length<600,
  body:reportPlanBlock(reportProseLabels[1],rest[1],'management')+reportPlanBlock(reportProseLabels[2],rest[2],'followup')
 });
 return parts.map(part=>({...part,legacy:true}));
}

function labComparison(current,previous,currentRows=[]){
 if(!previous)return null;
 const norm=v=>String(v||'').trim().replace(/\s+/g,' '),key=r=>labTab(r)+'|'+canonicalName(r.name,r.group);
 const matches=(previous.labs||[]).filter(r=>r.value&&key(r)===key(current));
 if(matches.length!==1||currentRows.filter(r=>r.value&&key(r)===key(current)).length>1)return {value:'—',note:matches.length?'동일 항목 중복 · 비교 보류':'이전 결과 없음'};
 const prior=matches[0],same=['unit','source','reference'].every(k=>norm(current[k])&&norm(current[k])===norm(prior[k]));
 if(!same||!current.confirmed||!prior.confirmed)return {value:prior.value,note:'조건·원본 대조 필요',unit:prior.unit,source:prior.source,reference:prior.reference};
 const numeric=/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/;
 if(!numeric.test(String(current.value).trim())||!numeric.test(String(prior.value).trim()))return {value:prior.value,note:'정성·문자 결과',unit:prior.unit};
 const delta=Number(current.value)-Number(prior.value),formatted=Number(delta.toPrecision(8));
 return {value:prior.value,note:delta===0?'수치 동일':'변화 '+(delta>0?'+':'')+formatted,unit:prior.unit,comparable:true};
}
function reportCSSString(value){return JSON.stringify(String(value||'').replace(/[\r\n]/g,' ').slice(0,180)).replace(/</g,'\\3c ').replace(/>/g,'\\3e ');}

function reportAction(value,label){
 for(const s of reportSections(value))for(const line of s.lines){const m=line.match(new RegExp('^\\s*'+label+'\\s*[:：]\\s*(.+)$'));if(m&&m[1].length<=240)return m[1];}
 const plain=String(value||'').trim();return plain&&!plain.includes('\n')&&plain.length<=180?plain:'';
}
// Presentation only: preserve unrecognized prose, repeated measurements and source boundaries.
// Report-only formatting keeps the source chart, dates and record links intact.
function reportSourceText(value){
 const names={ophthalmic:'안과',dental:'치과',healthcheck:'건강검진',chronic:'만성질환',anesthesia:'마취',neuro:'신경계',ward:'입원'};
 const kinds=Object.keys(names).join('|'),date='(\\d{4}-\\d{2}-\\d{2})';
 const original=String(value||'');let text=original.replace(new RegExp('\\[(검사 연결 · )?'+date+' · ('+kinds+') · [^\\]\\r\\n]+\\]','g'),(_,reference,day,kind)=>names[kind]+' '+(reference?'참고 기록':'기록')+' · 검사일 '+day)
  .replace(new RegExp(date+' · ('+kinds+') · [^·\\r\\n]+(?= · |$)','gm'),(_,day,kind)=>day+' · '+names[kind])
  .replace(/\b(?:cc|ce)_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,'')
  .replace(/\[\/검사 연결\]/g,'');
 if(text!==original)text=text.replace(/(?:[ \t]*·){2,}[ \t]*/g,' · ').replace(/^[ \t]*·[ \t]*|[ \t]*·[ \t]*$/gm,'');
 return text;
}
// Apply to generated display text only. IDs, anchors, image URLs and stored charts stay intact.
function reportPublicMarkup(markup){
 return markup.replace(/<[^>]*>|[^<]+/g,part=>part.startsWith('<')?part.replace(/\b(data-summary-original|data-summary-label|data-report-title|data-report-prose-source|title|alt)="([^"]*)"/g,(_,name,value)=>name+'="'+reportSourceText(value)+'"'):reportSourceText(part));
}
function examLine(line,kind){
 if(kind==='oral')return dentalReportRow(line);
 if(kind==='physical'){const i=physicalFields.findIndex(([label])=>line.startsWith(label+':'));return i<0?null:{label:physicalCaptions[i],result:line.slice(physicalFields[i][0].length+1).trim(),line};}
 const m=line.match(/^(우안 OD|좌안 OS)\s*·\s*([^:]+):\s*(.*)$/);return m?{label:m[2].trim(),side:m[1]==='우안 OD'?'od':'os',result:m[3],line}:null;
}
function reportExamEvidence(d){
 const out=[];for(const kind of ['physical','eyes','oral']){const lines=String(d.exams?.[kind]||'').split(/\r?\n/);let sourceDate=d.date;for(const line of lines){const header=line.match(/^\[(\d{4}-\d{2}-\d{2}) · [^·]+ · [^\]]+\]$/);if(header){sourceDate=header[1];continue;}const row=examLine(line,kind);if(row&&row.result.trim()&&sourceDate===d.date&&lines.filter(v=>v===line).length===1)out.push({kind,line,label:(row.side?(row.side==='od'?'우안':'좌안')+' · ':'')+row.label,result:row.result});}}
 return out;
}
function reportExamHighlights(d,kind){
 const evidence=reportExamEvidence(d).filter(x=>x.kind===kind),confirmed=managementConfirmed(d);
 return new Set(d.veterinarian?.trim()?evidence.filter(row=>confirmed.some(x=>['priority','followup'].includes(x.status)&&(x.links||[]).includes('exam:'+kind)&&String(x.finding||'').trim()===row.line.trim())).map(x=>x.line):[]);
}
function reportCellChunks(value){
 let rest=String(value),out=[];while(rest){const chars=Array.from(rest);if(chars.length<=240&&(rest.match(/\n/g)||[]).length<6){out.push(rest);break;}
  let prefix=chars.slice(0,240).join(''),sixth=[...prefix.matchAll(/\n/g)][5];if(sixth)prefix=prefix.slice(0,sixth.index+1);
  const boundaries=[...prefix.matchAll(/(?:[.!?。！？]["')\]]*[ \t]+|\n)/g)].map(m=>m.index+m[0].length),words=[...prefix.matchAll(/\s+/g)].map(m=>m.index+m[0].length);
  const cut=boundaries.filter(i=>i>=prefix.length*.35).at(-1)||words.filter(i=>i>=prefix.length*.35).at(-1)||prefix.length;
  out.push(rest.slice(0,cut));rest=rest.slice(cut);
 }return out;
}
function reportExamTable(value,kind,highlights=new Set()){
 const output=[],pending=[],notes=[];let recognized=false;
 const flushNotes=()=>{if(notes.length){output.push('<article class="report-note"><p>'+esc(reportSourceText(notes.join('\n')))+'</p></article>');notes.length=0;}};
 const flushTable=()=>{if(!pending.length)return;const eye=kind==='eyes',cells=row=>eye?[row.od,row.os]:[row.result],marked=row=>eye?[row.odMarked,row.osMarked]:[row.marked];
  output.push('<table class="exam-result-table '+(eye?'eye-result-table':'physical-result-table')+'" data-exam-table="'+kind+'" aria-label="'+(eye?'안과 검사 결과':'신체검사 결과')+'"><colgroup><col class="exam-label-col">'+(eye?'<col><col>':'<col>')+'</colgroup><thead><tr><th scope="col">검사 항목</th>'+(eye?'<th scope="col">우안 OD</th><th scope="col">좌안 OS</th>':'<th scope="col">결과</th>')+'</tr></thead><tbody>'+pending.map(row=>{const values=cells(row),marks=marked(row),pieces=values.map(v=>reportCellChunks(v??'')),count=Math.max(1,...pieces.map(x=>x.length)),label=row.label.split(' · ');return Array.from({length:count},(_,i)=>'<tr'+(i?' class="exam-continuation"':'')+'><th scope="row">'+esc(label[0])+(label.length>1?'<small>'+esc(label.slice(1).join(' · '))+'</small>':'')+(i?'<small>계속</small>':'')+'</th>'+values.map((v,j)=>'<td'+(marks[j]&&pieces[j][i]!==undefined?' class="exam-confirmed-finding"':'')+'>'+(pieces[j][i]!==undefined?(marks[j]&&i===0?'<span class="exam-finding-mark" aria-label="수의사 확인 소견">◆</span>':'')+'<span class="exam-cell-value">'+esc(pieces[j][i])+'</span>':i?'':'<span class="exam-unrecorded">미기록</span>')+'</td>').join('')+'</tr>').join('');}).join('')+'</tbody></table>');
  pending.length=0;
 };
 for(const line of String(value||'').split(/\r?\n/)){
  const parsed=examLine(line,kind);
  if(!parsed){flushTable();notes.push(line);continue;}
  recognized=true;flushNotes();
  if(kind==='physical'){pending.push({...parsed,marked:highlights.has(line)});continue;}
  let row=pending.find(r=>r.label===parsed.label);if(row&&Object.hasOwn(row,parsed.side)){flushTable();row=null;}
  if(!row){row={label:parsed.label};pending.push(row);}row[parsed.side]=parsed.result;row[parsed.side+'Marked']=highlights.has(line);
 }
 flushTable();flushNotes();return recognized?(highlights.size?'<p class="exam-highlight-key">◆ 수의사가 확인한 우선 진료·재검 소견</p>':'')+output.join(''):null;
}

// Dental reporting is a view of the existing oral text, never a clinical rewrite.
function dentalReportRow(line){
 const m=String(line).match(/^\s*([1-8](?:0[1-9]|1[01]))번 치아:\s*(.*)$/);if(!m)return null;
 const grades={},notes=[];
 for(const token of m[2].split(/\s*·\s*/)){const g=token.match(/^(GI|PI|CI|PD)\s+(\d+(?:\.\d+)?)$/);if(g&&!Object.hasOwn(grades,g[1]))grades[g[1]]=g[2];else if(token)notes.push(token);}
 const states=notes.filter(x=>['결손','발치 시행','발치','발치 완료','미검사','미입력','미기록'].includes(x));
 return {id:m[1],label:m[1]+'번 치아',result:m[2],line,grades,notes,
  state:states.length?states.join(' · '):m[2].trim()?'기록 있음':'미입력'};
}
function dentalReportDiagram(value,species,highlights,date){
 if(!['dog','cat'].includes(species))return '';
 const rows=new Map();let sourceDate=date;
 for(const line of String(value||'').split(/\r?\n/)){
  const header=line.match(/^\[(\d{4}-\d{2}-\d{2}) · [^·]+ · [^\]]+\]$/);if(header){sourceDate=header[1];continue;}
  const row=dentalReportRow(line);if(row&&sourceDate===date){const found=rows.get(row.id)||[];found.push(row);rows.set(row.id,found);}
 }
 const ids=q=>(species==='dog'?Array.from({length:q<3?10:11},(_,i)=>i+1):q<3?[1,2,3,4,6,7,8,9]:[1,2,3,4,7,8,9]).map(n=>String(q*100+n));
 const block=(q,title)=>{
  const numbers=ids(q);if(q===1||q===4)numbers.reverse();
  return '<div class="dental-quadrant"><h4>'+title+'</h4><div class="dental-tooth-row">'+numbers.map(id=>{
   const found=rows.get(id)||[],row=found.length===1?found[0]:null,state=found.length>1?'복수 기록':row?row.state:'미입력',marked=!!row&&highlights.has(row.line);
   return '<div class="dental-tooth'+(marked?' dental-tooth-confirmed':'')+'" data-tooth="'+id+'"'+(marked?' data-confirmed="true"':'')+'><strong>'+id+'</strong><span>'+(marked?'◆':'')+'</span><small>'+esc(state==='기록 있음'?'기록':state)+'</small></div>';
  }).join('')+'</div></div>';
 };
 const extra=[...rows.keys()].filter(id=>![1,2,4,3].flatMap(ids).includes(id));
 return '<section class="dental-diagram" aria-label="치아 위치도"><h3>치아 위치도</h3><p class="dental-diagram-key">환자 기준 좌우 · 영구치 위치도 · ◆ 수의사가 확인한 우선 진료·재검 항목</p><div class="dental-arch">'+block(1,'위턱 · 우측')+block(2,'위턱 · 좌측')+'</div><div class="dental-arch">'+block(4,'아래턱 · 우측')+block(3,'아래턱 · 좌측')+'</div><p class="dental-diagram-key">결손·발치·미검사는 기록된 상태대로 구분합니다. 미입력은 정상 판정이 아닙니다. 복수 기록은 상세표를 확인하세요.'+(extra.length?' 유치·기타 치아('+esc(extra.join(', '))+')는 상세표에 표시합니다.':'')+'</p></section>';
}
function dentalReport(value,species,highlights,date){
 const output=[],intro=[],pending=[],notes=[];let recognized=false;
 const flushNotes=()=>{if(notes.some(x=>x.trim())){const text=notes.join('\n'),title=/^(홈케어|관리|향후 치료|재검|추후)/.test(text.trim())?'관리 안내':'구강 소견';(recognized?output:intro).push('<article class="report-note dental-prose"><h3>'+title+'</h3><p>'+esc(reportSourceText(text))+'</p></article>');}notes.length=0;};
 const flush=()=>{
  if(!pending.length)return;
  output.push('<table class="exam-result-table dental-result-table" data-exam-table="oral" aria-label="치아별 검사 결과"><colgroup><col class="dental-number-col"><col><col><col><col><col class="dental-note-col"></colgroup><thead><tr><th scope="col">치아</th><th scope="col">치은염<small>GI</small></th><th scope="col">치태<small>PI</small></th><th scope="col">치석<small>CI</small></th><th scope="col">치주질환<small>PD · 단계</small></th><th scope="col">상태·추가 소견</th></tr></thead><tbody>'+pending.map(row=>{
   const chunks=reportCellChunks(row.notes.join(' · ')||'');
   return Array.from({length:Math.max(1,chunks.length)},(_,i)=>'<tr'+(i?' class="exam-continuation"':'')+'><th scope="row">'+row.id+(i?'<small>계속</small>':'')+'</th>'+['GI','PI','CI','PD'].map(k=>'<td>'+(i?'':esc(row.grades[k]??'—'))+'</td>').join('')+'<td'+(highlights.has(row.line)?' class="exam-confirmed-finding"':'')+'>'+(highlights.has(row.line)&&i===0?'<span class="exam-finding-mark">◆ 관리 필요</span>':'')+'<span class="exam-cell-value">'+esc(chunks[i]??(row.result?'':'미입력'))+'</span></td></tr>').join('');
  }).join('')+'</tbody></table>');pending.length=0;
 };
 for(const line of String(value||'').split(/\r?\n/)){const row=dentalReportRow(line);if(row){flushNotes();recognized=true;pending.push(row);}else{flush();notes.push(line);}}
 flush();flushNotes();if(!recognized)return null;
 return intro.join('')+dentalReportDiagram(value,species,highlights,date)+'<h3 class="exam-table-title">치아별 상세 결과</h3><p class="dental-diagram-key">— 미입력 · 지수 0은 기록된 값이며, 빈칸을 정상으로 채우지 않습니다. 치주낭 깊이는 추가 소견에 mm로 표시합니다.</p>'+output.join('');
}

const reportTitle='건강검진 결과 및 관리 안내';
function reportHTML(d,p,images,hospital={},options={}){
 const photos=(images||[]).filter(im=>im.includeInPrint!==false),parts=[],previous=options.previous||null;
 const reviewed=d.clinicalStatus==='complete'&&d.reviewed&&d.veterinarian;
 const assetBase=typeof location==='object'&&/^https?:$/.test(location.protocol)?new URL('.',location.href).href:'https://carestepclinic.com/';
 const asset=name=>new URL(name,assetBase).href,version='20261226-healthcheck-report-download';
 const note=(label,value)=>value?'<article class="report-note"><h3>'+esc(label)+'</h3><p>'+esc(value)+'</p></article>':'';
 const logo=String(hospital.logo||'').trim(),safeLogo=/^(?:data:image\/(?:png|jpeg|webp|gif);base64,|https?:\/\/)/i.test(logo);
 const hospitalCover='<div class="hospital-cover">'+(safeLogo?'<img src="'+esc(logo)+'" alt="병원 로고" onerror="this.hidden=true">':'')+'<div><strong>'+esc(hospital.name||'')+'</strong>'+(hospital.address?'<p>'+esc(hospital.address)+'</p>':'')+(hospital.phone?'<p>전화 '+esc(hospital.phone)+'</p>':'')+'</div></div>';
 const identity='<div class="patient-block"><strong>'+esc(p.name)+'</strong><p>'+esc(p.species==='dog'?'개':p.species==='cat'?'고양이':p.species||'동물종 미입력')+esc((()=>{const info=patientDetail(d,p).split(' · ').filter(v=>!['나이 미입력','품종 미입력','성별 미입력','체중 미입력'].includes(v)).join(' · ');return info?' · '+info:'';})())+'</p><p>'+esc([p.guardianName?'보호자 '+p.guardianName:'',p.chartNumber?'차트 '+p.chartNumber:''].filter(Boolean).join(' · '))+'</p></div>';
 const coverage=[['신체·진료 소견',Object.values(d.exams||{}).filter(x=>String(x||'').trim()).length],['검사 결과',(d.labs||[]).filter(r=>String(r.value??'').trim()).length],['영상·사진',photos.length]].filter(([,n])=>n);
 const confirmedIssues=managementConfirmed(d);
 const overview=d.overview?'<section class="cover-summary"><h2>이번 검진의 핵심 소견</h2><ul class="report-highlights">'+d.overview.split(/\r?\n/).filter(x=>x.trim()).map(x=>'<li>'+esc(x.replace(/^\s*[-•]\s*/,''))+'</li>').join('')+'</ul></section>':'';
 const action=confirmedIssues.length?'':reportSections(d.management).filter(s=>s.title).length>1?'문제별 관리 계획을 본문에서 확인해주세요.':reportAction(d.management,'실천 방법');
 const followup=confirmedIssues.length?'':reportSections(d.followup).filter(s=>s.title).length>1?'문제별 재검 시점을 본문에서 확인해주세요.':reportAction(d.followup,'권고 시점');
 const summary=overview+(action||followup?'<div class="cover-actions">'+note('집에서 할 일',action)+note('다음 재검',followup)+'</div>':'')+(coverage.length?'<p class="report-coverage">'+coverage.map(([label,n])=>label+' '+n+(label==='영상·사진'?'장':'항목')).join(' · ')+'</p>':'')+(previous?'<p class="report-prior">비교 검사일 '+esc(previous.date)+'</p>':'');
 parts.push({title:'표지',cover:true,body:'<div class="cover-sheet"><div class="cover-heading"><p class="report-kicker">CARESTEP · HEALTH EXAMINATION</p><h1 id="report-cover">'+reportTitle+'</h1><p class="cover-subtitle">건강 상태와 앞으로의 관리 계획을 담았습니다.</p></div>'+identity+'<div class="report-meta cover-meta"><span>건강검진일 <b>'+esc(d.date||'미입력')+'</b></span><span>담당 수의사 <b>'+esc(d.veterinarian||'미입력')+'</b></span><span>발행일 <b>'+esc(options.issuedDate||today())+'</b></span></div>'+(reviewed?'':'<p class="draft">검토 중 초안 · 확정 전</p>')+hospitalCover+'</div>'});
 parts.push({title:'목차',contents:true,body:'<div class="cover-navigation"><nav class="report-toc" aria-label="보고서 목차"><h2>목차</h2><table><tbody data-toc-rows></tbody></table></nav><p class="report-guide">미검사·평가 불가 항목은 정상 판정에 포함되지 않으며, 참고범위 이탈만으로 질환을 확정하지 않습니다.</p></div>'});
 parts.push(...managementReportParts(d,confirmedIssues,summary));
 const findingRows=[];if(d.bcs||d.mcs)findingRows.push(['체형·근육 상태',[d.bcs?'BCS '+d.bcs+'/9':'',d.mcs?'MCS '+d.mcs:''].filter(Boolean).join(' · ')]);
 for(const [k,l] of Object.entries(exams))if(!imageStep(k)&&String(d.exams?.[k]||'').trim())findingRows.push([l,d.exams[k]]);
 const physicalTable=reportExamTable(d.exams?.physical,'physical',reportExamHighlights(d,'physical'));
 if(findingRows.length){const brief=findingRows.filter(([l,v])=>!(l===exams.physical&&physicalTable)&&v.length<=180&&!v.includes('\n')),long=findingRows.filter(x=>!brief.includes(x));parts.push({title:'신체검사·진료 소견',exam:true,keepTogether:!long.length&&brief.map(([,v])=>v).join('').length<600,body:(brief.length?'<div class="finding-table" role="table" aria-label="신체검사 소견">'+brief.map(([l,v])=>'<p class="finding-row" role="row"><strong role="rowheader">'+esc(l)+'</strong><span role="cell">'+esc(v)+managementLinked(confirmedIssues,'exam:'+Object.keys(exams).find(k=>exams[k]===l))+'</span></p>').join('')+'</div>':'')+long.map(([l,v])=>managementLinked(confirmedIssues,'exam:'+Object.keys(exams).find(k=>exams[k]===l))+(l===exams.physical&&physicalTable?'<h3 class="exam-table-title">'+esc(l)+'</h3>'+physicalTable:note(l,v))).join('')});}
 for(const [key,title] of [['labs','혈액검사'],['urine','요검사'],['additional','추가 검사']]){const rows=(d.labs||[]).filter(r=>(key==='labs'?['cbc','labs'].includes(labTab(r)):labTab(r)===key)&&String(r.value??'').trim());const groups=key==='labs'?[{title:'혈액검사 · CBC',rows:rows.filter(r=>labGroup(r)==='CBC · 혈구검사')},{title:'혈액검사 · 생화학',rows:rows.filter(r=>labGroup(r)!=='CBC · 혈구검사')}]:[{title,rows}];for(const group of groups)if(group.rows.length)parts.push({title:group.title,exam:true,body:'<p class="muted">참고범위는 검사기관 원본 기준입니다.'+(previous?' 이전 검사 '+esc(previous.date)+' · 비교 조건이 다르면 증감 판단을 보류합니다.':'')+'</p>'+printLabs(group.rows,previous,confirmedIssues)});}
 for(const kind of Object.keys(kinds)){
  const examKey=examForPhoto(kind),prose=imageStep(examKey)?d.exams?.[examKey]:'',list=photos.filter(im=>im.kind===kind);
  if(prose||list.length)parts.push({title:imageStep(examKey)?kinds[kind]+' 검사':kinds[kind],exam:true,body:managementLinked(confirmedIssues,'exam:'+examKey)+(kind==='radiograph'?(radiographReport(prose)||note('검사 소견',prose)):kind==='eye'?(reportExamTable(prose,'eyes',reportExamHighlights(d,'eyes'))||note('검사 소견',reportSourceText(prose))):kind==='oral'?(dentalReport(prose,p.species,reportExamHighlights(d,'oral'),d.date)||note('검사 소견',reportSourceText(prose))):note('검사 소견',prose))+(kind==='oral'&&list.length?'<h3 class="exam-table-title">구강·치아 사진</h3>':'')+'<div data-gallery="'+kind+'">'+list.map((im,i)=>'<figure data-photo-kind="'+esc(kinds[kind])+'" data-photo-id="'+esc(im.id||kind+'-'+i)+'"><img src="'+esc(im.dataUrl)+'" alt="'+esc(kinds[kind])+' '+(i+1)+'"><figcaption><b>'+esc(kinds[kind])+' '+(i+1)+'</b>'+(im.caption?' · <span class="photo-caption">'+esc(im.caption)+'</span>':'')+managementLinked(confirmedIssues,'image:'+im.id)+'</figcaption></figure>').join('')+'</div>'});
 }
 parts.push(...[...examGuideParts(d,p.species),...labGuideParts(d.labs,p.species)].map(part=>({...part,appendix:true})));
 const missing=[!hospital.name&&'병원명',!p.name&&'환자명',!d.date&&'검진일',!d.veterinarian&&'담당 수의사'].filter(Boolean);
 const settings={contentBox:{widthMm:180,heightMm:263},missing,includeGuides:options.includeGuides===true,css:asset('healthcheck-report-layout.css?v='+version),assetBase,pdfScript:asset('healthcheck-report-pdf.js?v='+version),pdfFileName:[p?.name,'건강검진',d.date].filter(Boolean).join('-').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,110)+'.pdf'};
 const font='@font-face{font-family:CarestepReport;src:url('+reportCSSString(asset('pretendard-variable-1.3.9.woff2'))+') format("woff2");font-style:normal;font-weight:100 900;font-display:block}';
 const pageCSS='@page{size:A4 portrait;margin:17mm 15mm 17mm;@top-left{content:'+reportCSSString(hospital.name||reportTitle)+';font:8.5pt CarestepReport;color:#53605e}@top-right{content:'+reportCSSString(p.name+' · '+d.date)+';font:8.5pt CarestepReport;color:#53605e}@bottom-left{content:'+reportCSSString(reportTitle+' · '+(d.veterinarian||'검토 중'))+';font:8.5pt CarestepReport;color:#53605e}@bottom-right{content:counter(page) " / " counter(pages);font:9pt CarestepReport;color:#273332}}';
 const ui='*{box-sizing:border-box}body{margin:0;font:14px/1.5 CarestepReport,sans-serif;background:#e8eceb;color:#252c2b}.print-tools{position:sticky;top:0;z-index:20;background:#fff;border-bottom:1px solid #cbd4d1;padding:12px 20px}.print-tools button,.print-tools select{font:inherit;padding:7px 12px;margin:3px;border:1px solid #aabbb5;border-radius:5px;background:white;color:#174f49}.print-tools button:disabled{opacity:.5}.print-tools label{display:inline-block;margin:4px 12px 4px 0}.print-tools small{display:block;color:#52605c}.print-tools summary{cursor:pointer}.report-review-options{margin-top:6px}.report-review-options label{display:block}.report-review-options textarea{display:block;width:100%;max-width:720px;min-height:54px;font:inherit;padding:8px}.report-review-options fieldset{border-bottom:1px solid #d7e0dc;margin-bottom:10px;padding:8px 0}.report-review-options pre{white-space:pre-wrap;font:inherit;background:#f5f8f7;padding:8px;max-height:120px;overflow:auto}.report-review-options [data-report-missing]:empty{display:none}.report-options{max-height:35vh;overflow:auto}.report-options fieldset{border:0;padding:5px 0}.report-options legend{font-weight:600}.report-options [data-guide-options]{display:flex;flex-wrap:wrap;gap:0 12px}.report-options [data-guide-options] label{font-size:13px}.print-state,.print-pdf-state{margin:5px 0;color:#52605c}.print-error{color:#9d301d}.report-pages{margin:20px auto}.pagedjs_page{margin:0 auto 20px;background:white;box-shadow:0 2px 10px #223b3220}.report-pages[aria-busy=true]{visibility:hidden;height:0;overflow:hidden}.report-pages[aria-busy=true] .pagedjs_pages{zoom:1!important}.report-pages .pagedjs_pages{display:block}.print-only-status{display:none}@media screen and (max-width:850px){.print-tools{padding:10px}.report-pages{margin:10px 0}}@media print{@page{size:A4;margin:0}html,body{background:white!important;margin:0!important}.print-tools{display:none!important}.report-pages{margin:0!important}.pagedjs_pages{zoom:1!important}.pagedjs_page{margin:0!important;box-shadow:none!important;break-after:page}.pagedjs_page:last-child{break-after:auto}body:not([data-report-ready=true]) .report-pages{display:none}body:not([data-report-ready=true]) .print-only-status{display:block;font-size:12pt;padding:20mm}}';
 const previewCSS='@media screen{html{scroll-padding-top:calc(var(--report-toolbar-height,0px) + 10px)}.report-viewport{overflow-x:auto;overscroll-behavior-x:contain}.report-viewport .pagedjs_pages{zoom:var(--report-zoom,1)}.report-preview-controls{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}.report-preview-controls button{min-height:40px}.report-preview-controls button[aria-pressed=true]{background:#e6f2ef;border-color:#26756a;font-weight:700}.report-preview-controls [hidden]{display:none}.report-navigation,.report-navigation-steps{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.report-navigation{margin:6px 0}.report-navigation button{min-height:34px;margin:0;padding:5px 9px}.report-navigation[hidden],.report-navigation [hidden]{display:none}.report-viewport:focus-visible{outline:2px solid #19766f;outline-offset:-2px}.report-viewport .part-title:focus-visible{outline:2px solid #19766f;outline-offset:3px}.management-wide-heading>strong:has([data-report-card-title]){position:relative;text-decoration:underline;text-underline-offset:.16em}.management-wide-heading [data-report-card-title]{position:absolute;inset:-4px;width:calc(100% + 8px);margin:0;padding:0;border:0;background:transparent;cursor:pointer}.management-wide-heading [data-report-card-title]:focus-visible{outline:2px solid #19766f;outline-offset:1px}}@media print{[data-report-card-title]{display:none!important}}';
 const dentalViewCSS='@media screen{#report-pages.dental-scaled .pagedjs_pages{zoom:1!important;width:210mm;transform:scale(var(--dental-scale,1));transform-origin:top left}#report-pages.dental-scaled[aria-busy=true] .pagedjs_pages{transform:none}}@media print{#report-pages.dental-scaled{width:auto!important;height:auto!important}#report-pages.dental-scaled .pagedjs_pages{transform:none!important;zoom:1!important}}';
 const compact=!photos.length&&(d.labs||[]).length<8&&['overview','summary','management','followup'].reduce((n,k)=>n+(d[k]||'').length,0)<900&&Object.values(d.exams||{}).join('').length<240;
 const markup=parts.map((part,i)=>'<section class="report-part'+(part.cover?' report-cover-page':part.contents?' report-contents-page':'')+'" data-report-part="'+i+'" data-report-title="'+esc(part.title)+'" data-new-page="'+!part.cover+'" data-compact="'+compact+'" data-keep-together="'+!!part.keepTogether+'" data-report-summary="'+!!(part.cover||part.summary)+'" data-report-appendix="'+!!part.appendix+'" data-report-legacy="'+!!part.legacy+'"'+(part.topic?' data-report-topic':'')+' data-report-group="'+(part.appendix?'guide':part.exam?'exam':'plan')+'">'+(!part.cover&&!part.contents?'<h2 class="part-title" id="report-section-'+i+'">'+esc(part.title)+'</h2>':'')+part.body+'</section>').join('');
 const reviewCSS=[
  '.report-print-command{display:flex;align-items:center;gap:4px 10px;flex-wrap:wrap}.report-print-command .print-state{margin:0;overflow-wrap:anywhere}.report-print-command [data-print]{flex:none}',
  '.report-selected-comparisons{max-height:min(24vh,16rem);max-width:850px;overflow:auto;overscroll-behavior:contain;margin:5px 0 8px;border:1px solid #cbd4d1;border-radius:6px;background:#f5f8f7}.report-selected-comparisons ul{list-style:none;margin:0;padding:0}.report-selected-comparisons li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;padding:8px 10px;align-items:start}.report-selected-comparisons li+li{border-top:1px solid #d7e0dc}.report-selected-comparisons strong{font-size:13px;color:#174f49;overflow-wrap:anywhere}.report-selected-comparisons p{margin:0}.report-selected-comparisons>p{padding:8px 10px}.report-selected-comparisons li p{grid-column:1;font-size:13px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}.report-selected-comparisons li a{grid-column:1/-1;justify-self:start;line-height:1.6;color:#455e57}.report-selected-comparisons li a[href]{color:#0d635b;text-decoration:underline}.report-selected-comparisons li button{grid-column:2;grid-row:1/span 2;margin:0;padding:4px 8px;white-space:nowrap}',
  '@media screen and (max-width:420px){.report-selected-comparisons li{padding-block:6px}.report-selected-comparisons strong,.report-selected-comparisons li p{word-break:keep-all}.report-selected-comparisons li p{grid-column:1/-1;grid-row:2;-webkit-line-clamp:1}.report-selected-comparisons li button{grid-row:1;min-height:40px}}',
  '.report-summary-review{margin:8px 0}.report-comparison-tools{position:sticky;top:0;z-index:1;background:#fff;border-bottom:1px solid #d7e0dc;padding:6px 0;display:flex;align-items:flex-end;flex-wrap:wrap;gap:4px 8px}.report-comparison-tools[hidden]{display:none}.report-comparison-tools small{flex-basis:100%}',
  '.report-review-options .report-comparison-tools label{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap;margin:0}.report-comparison-tools label:first-child{flex:1 1 14rem}.report-comparison-tools input{font:inherit;min-width:0;width:100%;max-width:24rem;padding:6px 8px;border:1px solid #aabbb5;border-radius:5px}.report-comparison-tools select{max-width:100%;margin:0;padding:5px 8px}',
  '.report-comparison-group{padding:8px 0 0}.report-comparison-group>h3{margin:4px 0 7px;font-size:15px;color:#174f49}.report-comparison-group legend{font-size:13px;color:#455e57}',
  '.report-comparison-group a[href]{display:block;margin:4px 0 10px;color:#0d635b;text-decoration:underline;overflow-wrap:anywhere}',
  '@media screen{#report-pages [data-original-view]{outline:2px solid #19766f;outline-offset:3px}}'
 ].join('');
 return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+reportTitle+'</title><style data-pagedjs-ignore>'+font+ui+previewCSS+reviewCSS+dentalViewCSS+'</style></head><body data-report-ready="false"><div class="print-tools"><div class="report-print-command"><button data-print aria-describedby="report-print-status" disabled>인쇄·PDF 저장</button><button type="button" data-report-pdf aria-describedby="report-pdf-status" disabled>PDF 다운로드</button><button type="button" data-selected-comparisons aria-controls="report-selected-comparisons" aria-expanded="false" hidden>반영 선택 0개 보기</button><p id="report-print-status" class="print-state" role="status">글꼴·사진·목차를 준비하고 있습니다.</p><button data-rebuild hidden>다시 준비</button><p id="report-pdf-status" class="print-pdf-state" data-report-pdf-status role="status" hidden></p></div><div class="report-preview-controls" role="group" aria-label="미리보기 크기"><button type="button" data-report-view="fit" aria-pressed="true" aria-controls="report-viewport">페이지 맞춤</button><button type="button" data-report-view="enlarged" aria-pressed="false" aria-controls="report-viewport">확대</button><small data-report-pan-hint hidden>좌우로 밀어 읽을 수 있습니다.</small></div><section id="report-selected-comparisons" class="report-selected-comparisons" data-selected-comparison-panel aria-label="추가 반영할 내용" hidden><p>반영할 내용을 선택하지 않았습니다.</p><ul></ul></section><label>보고서 구성 <select data-report-mode><option value="concise" '+(!settings.includeGuides?'selected':'')+'>전체 기록 · 검사 결과</option><option value="summary">핵심 요약 · 소견·관리계획</option><option value="detailed" '+(settings.includeGuides?'selected':'')+'>전체 기록 · 검사 설명 포함</option><option value="custom">설명 직접 선택</option></select></label><label><input type="checkbox" data-report-mono> 흑백</label><label><input type="checkbox" data-include-guides '+(settings.includeGuides?'checked':'')+'> 일반 검사 안내 포함</label><details><summary>출력 구성·사진 크기</summary><div class="report-options"><fieldset><legend>포함할 안내</legend><div data-guide-options></div></fieldset><fieldset data-photo-options><legend>사진 배치</legend><label>배치 <select data-photo-layout><option value="featured">대표 사진 크게</option><option value="paired">모두 2열</option></select></label></fieldset></div></details><details class="report-review-options"><summary>출력 전 확인 · 요약과 관리 내용 비교</summary><div class="report-options"><p data-report-missing></p><p>저장된 종합소견·관리계획·재검 계획을 기준으로 표시합니다. 선택한 내용은 이번 보고서의 요약 카드와 상세 본문에 추가됩니다.</p><details class="report-summary-review"><summary>요약 문구 수정</summary><div data-summary-options></div></details><div class="report-comparison-tools" data-comparison-tools hidden><label>관리 항목·문단 검색<input type="search" data-comparison-search autocomplete="off" maxlength="160" aria-describedby="report-comparison-search-status"></label><label>비교 유형<select data-comparison-filter><option value="">전체</option><option value="only">관리 항목에만 있음</option><option value="condition">적용 조건 다름</option><option value="different">내용 다름</option></select></label><small id="report-comparison-search-status" data-comparison-search-status role="status"></small></div><div data-comparison-options></div></div></details><button type="button" data-comparison-return hidden>비교 목록으로 돌아가기 · Esc</button><div class="report-navigation" data-report-navigation role="group" aria-label="보고서 항목 이동" hidden><div class="report-navigation-steps" data-report-navigation-steps hidden><button type="button" data-report-previous>이전 항목</button><button type="button" data-report-next>다음 항목</button></div><button type="button" data-report-navigation-return hidden></button><button type="button" data-report-navigation-toc hidden>보던 목차로 돌아가기</button></div><small>A4 세로 · 배율 100% · 브라우저 머리글/바닥글 끄기</small></div><p class="print-only-status">출력 준비가 완료된 후 보고서의 인쇄·PDF 저장 버튼을 눌러주세요.</p><div id="report-viewport" class="report-viewport" role="region" aria-label="건강검진 보고서 미리보기"><div class="report-pages" id="report-pages" aria-busy="true"></div></div><template id="report-source">'+reportPublicMarkup(markup)+'</template><script type="application/json" id="report-settings">'+JSON.stringify(settings).replace(/</g,'\\u003c')+'</script><script type="text/plain" id="report-page-style">'+font+pageCSS+'</script><script defer src="'+esc(asset('paged-0.4.3.min.js'))+'"></script><script defer src="'+esc(asset('healthcheck-report-layout.js?v='+version))+'"></script></body></html>';
}
function mediaQueue(limit=4){
 let active=0;const queue=[];
 const pump=()=>{while(active<limit&&queue.length){const job=queue.shift();active++;Promise.resolve().then(job.run).then(job.resolve,job.reject).finally(()=>{active--;pump();});}};
 return run=>new Promise((resolve,reject)=>{queue.push({run,resolve,reject});pump();});
}
// The next action follows configured tests; every tab remains available for adding tests.
function nextWorkStep(chart,key){
 const relevant=k=>['exams','summary'].includes(k)||(['cbc','labs','urine','additional'].includes(k)?chart.labs.some(r=>labTab(r)===k):(chart.examSelection||[]).includes(k)||!!chart.exams[k]||chart.images.some(im=>im.kind===photoKindForStep(k)));
 const unfinished=k=>['cbc','labs','urine','additional'].includes(k)?chart.labs.some(r=>labTab(r)===k&&(!String(r.value||'').trim()||needsReview(r)||waiting(r.value))):!['입력 완료','검토 완료','미검사'].includes(workflowState(chart,k));
 const later=steps.slice(steps.findIndex(([k])=>k===key)+1).map(([k])=>k).filter(relevant);
 return later.find(unfinished)||'summary';
}
function stepBadge(chart,key){
 if(['cbc','labs','urine','additional'].includes(key)){const rows=chart.labs.filter(r=>labTab(r)===key);if(!rows.length)return '미구성';const review=rows.filter(needsReview).length,pending=rows.filter(r=>waiting(r.value)).length;return review?'대조 '+review:pending?'대기 '+pending:rows.some(r=>r.value)?rows.filter(r=>r.value).length+'개':'미입력';}
 return workflowState(chart,key);
}
function proseDiff(current,next){
 if(current===next)return esc(next||'미입력');
 const split=v=>String(v||'').match(/[^\n.!?。！？]+(?:[.!?。！？]+|(?=\n)|$)|\n+|[.!?。！？]+/gu)||[];
 const aa=split(current),bb=split(next),chunks=[];
 const changed=(left,right)=>{const x=Array.from(left),y=Array.from(right);let first=0,last=0;while(first<x.length&&first<y.length&&x[first]===y[first])first++;while(last<x.length-first&&last<y.length-first&&x[x.length-1-last]===y[y.length-1-last])last++;const middle=y.slice(first,last?y.length-last:undefined).join('');return esc(y.slice(0,first).join(''))+(middle?'<mark>'+esc(middle)+'</mark>':left!==right?'<em class="hc-ai-deletion">〔삭제〕</em>':'')+esc(last?y.slice(-last).join(''):'');};
 if(aa.length*bb.length>250000)return changed(String(current||''),String(next||''));
 const dp=Array.from({length:aa.length+1},()=>new Uint16Array(bb.length+1));for(let i=aa.length-1;i>=0;i--)for(let j=bb.length-1;j>=0;j--)dp[i][j]=aa[i]===bb[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
 let i=0,j=0,left='',right='';const flush=()=>{if(left||right)chunks.push(changed(left,right));left=right='';};
 while(i<aa.length||j<bb.length){if(i<aa.length&&j<bb.length&&aa[i]===bb[j]){flush();chunks.push(esc(bb[j++]));i++;}else if(i<aa.length&&(j===bb.length||dp[i+1][j]>=dp[i][j+1]))left+=aa[i++];else right+=bb[j++];}flush();return chunks.join('');
}
function aiComparisonBlocks(current,next){
 const values=[String(current||''),String(next||'')],groups=values.map(reportSections);
 const usable=groups.every(list=>list.every(x=>x.title)&&new Set(list.map(x=>x.title)).size===list.length);
 if(!usable||!groups.some(list=>list.length))return null;
 const titles=[...new Set([...groups[1],...groups[0]].map(x=>x.title))];
 return titles.map(title=>{const pair=groups.map(list=>list.find(x=>x.title===title)),texts=pair.map(x=>x?x.lines.join('\n').trim():'');return {title,current:texts[0],next:texts[1],status:!pair[0]?'new':!pair[1]?'removed':texts[0]===texts[1]?'same':'changed'};}).sort((a,b)=>(a.status==='same')-(b.status==='same'));
}
function aiComparisonHTML(key,current,next,applied=false,compareOnly=false){
 const full='<div class="hc-ai-compare hc-ai-shared-scroll"><div><b>'+(applied?'반영 전 내용':'현재 내용')+'</b><p data-ai-current="'+key+'">'+esc(current||'미입력')+'</p></div><div><b>'+(applied?'반영된 AI 초안':'AI 제안')+'</b><p data-ai-proposed="'+key+'">'+proseDiff(current,next)+'</p></div></div>',blocks=aiComparisonBlocks(current,next);
 if(!blocks)return full;
 const labels={new:'새 내용',removed:'기존에만 있음',same:'변경 없음',changed:'수정 제안'};
 return '<div class="hc-ai-problem-list">'+blocks.map(x=>'<details class="hc-ai-problem" data-ai-compare-id="'+esc(x.title)+'" '+(x.status==='same'?'':'open')+'><summary><b>'+esc(x.title)+'</b><span>'+labels[x.status]+'</span></summary><div class="hc-ai-compare hc-ai-shared-scroll"><div><b>'+(applied?'반영 전 내용':'현재 내용')+'</b><p>'+esc(x.current||'없음')+'</p></div><div><b>'+(applied?'반영된 AI 초안':'AI 제안')+'</b><p>'+ (x.status==='removed'?'<em>'+(applied?'이 문제는 AI 초안에 포함되지 않았습니다. 이전 내용은 되돌릴 수 있습니다.':compareOnly?'이 문제는 AI 제안에 없습니다. 기존 내용은 유지됩니다.':'이 문제는 새 제안에 없습니다. 전체 항목 반영 시 제외됩니다.')+'</em>':proseDiff(x.current,x.next))+'</p></div></div></details>').join('')+'</div><details class="hc-ai-original" data-ai-compare-id="__full"><summary>전체 원문</summary>'+full+'</details>';
}
function aiPlanBody(key,value){return key==='followup'?followupBudget(value).parts.note:String(value||'');}
function aiSuggestedPlanBody(key,value){
 if(key!=='followup')return String(value||'');
 let withinTopic=false;
 return String(value||'').split(/\r?\n/).flatMap(line=>{
  if(reportSectionTitle(line))withinTopic=true;
  const match=line.match(/^[ \t]*(재검 날짜|예정 검사)[ \t]*[:：][ \t]*(.*)$/);
  if(!match)return [line];
  return withinTopic?[planPartLabels[match[1]==='재검 날짜'?'timing':'tests']+': '+match[2]]:[];
 }).join('\n').trim();
}
function aiPlanParagraphs(value){
 const headings=[...value.matchAll(/^[ \t]*\[([^\]\r\n]{1,80})\][ \t]*(?:\r?\n|$)/gm)];
 const plain=value.slice(0,headings[0]?.index??value.length).split(/\r?\n[ \t]*\r?\n/).map(body=>body.trim()).filter(Boolean).map(body=>({title:'',body}));
 const named=headings.map((heading,index)=>{
  const start=heading.index+heading[0].length,end=headings[index+1]?.index??value.length,raw=value.slice(start,end);
  return {title:reportTopicKey(heading[1]),body:raw.trim(),start,end,raw,hasNewline:heading[0].endsWith('\n')};
 });
 return [...plain,...named];
}
function aiPlanRows(key,value,proposal){
 const current=aiPlanBody(key,value),existing=aiPlanParagraphs(current),incoming=aiPlanParagraphs(aiSuggestedPlanBody(key,proposal));
 const rows=incoming.map((draft,index)=>{
  const id=key+':'+index, matches=draft.title?existing.filter(row=>row.title===draft.title):existing.filter(row=>!row.title&&samePlanText(row.body,draft.body));
  const original=matches[0];
  if(!draft.body)return {id,draft,original,status:'same'};
  if(draft.title&&(matches.length>1||incoming.filter(row=>row.title===draft.title).length>1))return {id,draft,original,status:'ambiguous'};
  if(!original)return {id,draft,status:'new',next:draft.body};
  if(samePlanText(original.body,draft.body))return {id,draft,original,status:'same'};
  if(!original.body)return {id,draft,original,status:'changed',next:draft.body};
  const {next}=comparePlanParts(original.body,draft.body,aiPlanFields[key]);
  return {id,draft,original,next,status:next===original.body?'protected':'changed'};
 });
 for(const [index,original] of existing.entries())if(!rows.some(row=>row.original===original))rows.push({id:key+':kept:'+index,original,status:'kept'});
 return rows;
}
function mergeAiPlan(key,value,rows){
 let body=aiPlanBody(key,value);
 const nl=body.includes('\r\n')?'\r\n':'\n';
 for(const {original,next} of rows.filter(row=>row.original).sort((a,b)=>b.original.start-a.original.start)){
  const {start,end,raw,hasNewline}=original,lead=raw.match(/^[ \t]*/)[0],gap=raw.slice(raw.trimEnd().length);
  body=body.slice(0,start)+(hasNewline?'':nl)+lead+next+(gap||(end<body.length?nl:''))+body.slice(end);
 }
 const additions=rows.filter(row=>!row.original),plain=additions.filter(row=>!row.draft.title).map(row=>row.next);
 if(plain.length){
  const boundary=body.search(/^[ \t]*\[[^\]\r\n]{1,80}\][ \t]*\r?$/m),end=boundary<0?body.length:boundary;
  body=[body.slice(0,end).trimEnd(),...plain,body.slice(end)].filter(Boolean).join(nl+nl);
 }
 const named=additions.filter(row=>row.draft.title).map(({draft,next})=>'['+draft.title+']'+nl+next);
 if(named.length)body=[body.trimEnd(),...named].filter(Boolean).join(nl+nl);
 if(key!=='followup')return body;
 const parts=followupBudget(value).parts;
 return joinClinicalText({'재검 날짜':parts['재검 날짜'],'예정 검사':parts['예정 검사']},body);
}
function aiPlanComparisonHTML(key,value,proposal,selection){
 const compareOnly=proposal.compareOnly;
 const labels={new:'새 문단',changed:compareOnly?'변경 제안':'선택 반영 가능',same:'변경 없음',kept:'기존 문단 유지',protected:'기존 문단 유지 · 직접 비교 필요',ambiguous:'같은 제목이 여러 개 있어 직접 비교 필요'};
 return '<div class="hc-ai-problem-list">'+aiPlanRows(key,value,proposal[key]).map(row=>{
  const {id,draft,original,next,status}=row,consumed=proposal.appliedPlanParts?.includes(id),selectable=!consumed&&(status==='new'||status==='changed');
  const title=draft?.title||original?.title||'제목 없는 문단';
  return '<details class="hc-ai-problem" data-ai-compare-id="'+esc(id)+'" '+(selectable?'open':'')+'><summary><b>'+esc(title)+'</b><span>'+esc(consumed?'반영 완료':labels[status])+'</span></summary>'+
   (selectable?'<label class="hc-check hc-ai-select"><input type="checkbox" data-ai-pick="'+esc(id)+'" '+(selection?.has(id)?'checked':'')+'>'+(compareOnly?'이 문단 비교 선택':'이 문단 반영')+'</label>':'')+
   '<div class="hc-ai-compare hc-ai-shared-scroll"><div><b>현재 내용</b><p>'+esc(original?.body||'미입력')+'</p></div><div><b>'+(selectable&&!compareOnly?'반영할 내용':draft?'AI 제안':compareOnly?'유지할 내용':'반영 후 내용')+'</b><p>'+(selectable?proseDiff(original?.body||'',next):esc(draft?.body||original?.body||''))+'</p></div></div></details>';
 }).join('')+'</div>';
}
// Three-way merge: unrelated edits are retained; competing edits require an explicit choice.
function mergeHealthcheck(base,local,remote,choices={}){
 const conflicts=[],clone=v=>v===undefined?undefined:copy(v),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const labels={...texts,date:'검사일',time:'검사 시각',weight:'체중',veterinarian:'담당 수의사',history:'문진·과거력',medications:'현재 약물',bcs:'BCS',mcs:'MCS',examSelection:'표시 검사',patient:'환자 정보',comparisonRecordId:'이전 검사 연결',managementSummaries:'관리 요약 문구'};
 const choose=(b,l,r,key,label)=>{if(same(l,r)||same(b,r))return clone(l);if(same(b,l))return clone(r);conflicts.push({key,label,local:clone(l),remote:clone(r)});return clone(choices[key]==='remote'?r:l);};
 const result={};for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
  if(['reviewed','clinicalStatus','aiSource','managementReviewFields'].includes(key))continue;
  if(['labs','images','managementIssues'].includes(key)){
   const b=new Map((base[key]||[]).map(r=>[r.id,r])),l=new Map((local[key]||[]).map(r=>[r.id,r])),r=new Map((remote[key]||[]).map(r=>[r.id,r]));
   result[key]=[...new Set([...r.keys(),...l.keys(),...b.keys()])].map(id=>{const row=l.get(id)||r.get(id)||b.get(id);return choose(b.get(id),l.get(id),r.get(id),key+'.'+id,(key==='managementIssues'?'관리 항목 · '+row.title:key==='labs'?'검사 · '+row.name:'사진 · '+(row.caption||kinds[row.kind]||'첨부 사진')));}).filter(Boolean);
  }else if(['exams','patient'].includes(key)){
   result[key]={};for(const sub of new Set([...Object.keys(base[key]||{}),...Object.keys(local[key]||{}),...Object.keys(remote[key]||{})])){const value=choose(base[key]?.[sub],local[key]?.[sub],remote[key]?.[sub],key+'.'+sub,exams[sub]||sub);if(value!==undefined)result[key][sub]=value;}
  }else{const value=choose(base[key],local[key],remote[key],key,labels[key]||key);if(value!==undefined)result[key]=value;}
 }
 if([base,local,remote].some(chart=>Object.hasOwn(chart,'managementReviewFields'))){
  const [original,mine,latest]=[base,local,remote].map(readManagementReviewFields);
  const review=new Map((result.managementIssues||[]).map(issue=>[issue.id,new Set(Object.keys(managementDraftFields).filter(key=>{
   const prior=original.get(issue.id)?.has(key)??false,current=mine.get(issue.id)?.has(key)??false;
   return prior===current?latest.get(issue.id)?.has(key):current;
  }))]));
  result.managementReviewFields=packManagementReviewFields(result,review);
 }
 result.reviewed=false;result.aiSource='';result.clinicalStatus=[local.clinicalStatus,remote.clinicalStatus].some(x=>['complete','amended'].includes(x))?'amended':'inProgress';
 return {chart:result,conflicts};
}

function mount(root,a){
 // Share the existing completion rules with the common guide, including off-screen tabs.
 root.recordFlowGuidance=()=>{
  if(!d||screen!=='record')return null;
  const issues=completionIssues().filter(x=>!x.selector.startsWith('[data-row='));
  d.labs.forEach((r,i)=>{if(needsReview(r))issues.push({label:r.name+' · 원본 대조',step:labTab(r),selector:'[data-row="'+i+'"] [data-lab=confirmed]'});});
  return {issues,reviewed:d.reviewed&&d.clinicalStatus==='complete'&&!issues.length,navigate:locateIssue};
 };

 let manualReference=true,manualAge='',manualExtra={labs:'',additional:''},fillChoices={},fillChoiceContext='',fillUndo=null;
 let managementSuggestionRefresh=null;const managementSuggestionChoices=new Map(),managementComparisons=new Map();
 const managementProseSelections=new Map();let managementAI=null;
 function markLabEdit(r,key){if(fillUndo){const op=fillUndo.entries.find(x=>x.id===r.id);if(op&&!op.touched.includes(key))op.touched.push(key);}if(key!=='confirmed'&&key!=='source')r.source=String(r.source||'').replaceAll('[기본값 보완:','[기본값 수정:');}
 let scope=a.identity(),item=null,d=null,entry=null,dirty=false,busy=false,error='',screen='list',step='exams',list=[],query='',next='',pending=null,epoch=0,proposal=null,imported=null,fileURL='',fileData='',fileName='',fileSeq=0,saveMark='',labFilters={cbc:'all',labs:'all',urine:'all',additional:'all'},photoFilter='',aiBusy=false,aiPhase='preparing',undoAI=null,prior=null,priorList=[],priorNext='',priorBusy=false,listFilters={status:'',from:'',to:'',vet:''};let workflowItems=null,workflowTask=null,staffNames=[],staffLoaded=false,staffTask=null,fileQueue=[];const queueImage=mediaQueue(4),imageCache=new Map(),photoSelection=new Set(),labSelection=new Set();let photoObserver=null,photoEditor='',photoKind='patient',historyOpen=true,deletePending=null,additionalCategory='all',photoReturn='exams';const stepPositions=new Map();let importState={},importOpen=false,aiSelection=null,shownProposal=null,proseDialog=null,headerObserver=null,saveIssue=null;const proposalCache=new Map(),importSources=new WeakMap();let proposalApplied=[],followupBase='record';let proposalBasis='',proposalStale=false,moveDialog=null,labSearch={cbc:'',labs:'',urine:'',additional:''};let savedBase=null,conflict=null,conflictDialog=null,removed=[],autosaveTimer=null,autosavePaused=false,composing=false,compact=false;
 const live=key=>a.ready()&&scope===a.identity()&&key===epoch,edit=()=>a.can('records.edit')&&a.ready()&&scope===a.identity(),request=(p,o={})=>a.request('/practice/clinical'+p,{...o,...(o.body?{body:JSON.stringify(o.body)}:{})});
 function stopAutosave(){clearTimeout(autosaveTimer);autosaveTimer=null;}
 function scheduleAutosave(){stopAutosave();if(!item?.id||!dirty||conflict||autosavePaused||!edit())return;autosaveTimer=setTimeout(()=>{autosaveTimer=null;if(busy||moveDialog||screen!=='record'||composing){scheduleAutosave();return;}if(dirty&&!pending&&edit()){const issue=inputIssue();if(issue){saveIssue=issue;status('자동 저장 대기 · '+issue.label+'을 확인해주세요. 입력은 유지됩니다.');return;}void save(false,false,true);}},15000);}
 function resumeDraft(){if(!dirty)status('');}
 function removal(kind,ids){if(!edit()||busy||pending||conflict)return;const rows=d[kind].map((value,index)=>({value:copy(value),index})).filter(x=>ids.includes(x.value.id));if(!rows.length)return;removed.push({kind,rows});if(removed.length>5)removed.shift();d[kind]=d[kind].filter(x=>!ids.includes(x.id));for(const id of ids)(kind==='labs'?labSelection:photoSelection).delete(id);changed();render();}
 function undoRemoval(){if(!removed.length||!edit()||busy||pending||conflict)return;const op=removed[removed.length-1],max=op.kind==='labs'?160:PHOTO_LIMIT,missing=op.rows.filter(x=>!d[op.kind].some(r=>r.id===x.value.id));if(d[op.kind].length+missing.length>max){status('추가한 항목 때문에 복구 가능한 개수를 넘었습니다. 항목 수를 확인해주세요.');return;}removed.pop();for(const x of missing)d[op.kind].splice(Math.min(x.index,d[op.kind].length),0,copy(x.value));changed();render();status('삭제한 '+(op.kind==='labs'?'검사':'사진')+' '+missing.length+'개를 복구했습니다.');}
 function inputIssue(){if(root.querySelector('[data-radiograph-value]:invalid,[data-exam=radiograph]:invalid'))return {label:'방사선 측정값·참고기준',step:'radiograph',selector:'[data-radiograph-value]:invalid,[data-exam=radiograph]:invalid'};for(const key of Object.keys(texts)){const length=String(d[key]||'').trim().length;if(length>proseLimit(key))return {label:texts[key]+' '+(length-proseLimit(key))+'자 초과',step:'summary',selector:'[data-prose="'+key+'"]'};}const i=d.labs.findIndex(r=>!r.name.trim());if(i>=0)return {label:'검사명',step:labTab(d.labs[i]),selector:'[data-row="'+i+'"] [data-lab=name]'};if(root.querySelector('[data-eye-value]:invalid'))return {label:'안과 측정값',step:'eyes',selector:'[data-eye-value]:invalid'};for(const [k,v] of Object.entries(d.exams||{}))if(String(v||'').length>4000)return {label:(exams[k]||k)+' 4,000자 초과',step:imageStep(k)?k:'exams',selector:'[data-exam="'+k+'"]'};if(root.querySelector('[data-vital]:invalid'))return {label:'활력징후 입력값',step:'exams',selector:'[data-vital]:invalid'};return null;}
 function completionIssues(){const issues=[];if((d.managementIssues||[]).length>managementConfirmed(d).length)issues.push({label:'관리 항목 상태 확인',step:'summary',selector:'[data-management-editor]'});if(!d.veterinarian.trim())issues.push({label:'담당 수의사',step:'exams',selector:'[data-field=veterinarian]'});if(!d.summary.trim()&&!managementConfirmed(d).length)issues.push({label:'종합소견',step:'summary',selector:'[data-prose=summary]'});const i=d.labs.findIndex(needsReview);if(i>=0)issues.push({label:'검사 확인 '+d.labs.filter(needsReview).length+'개',step:labTab(d.labs[i]),selector:'[data-row="'+i+'"] [data-lab=value]'});if(fileQueue.length)issues.push({label:'미반영 검사 파일',step,selector:'[data-action=resume-import]',files:true});if(!d.reviewed)issues.push({label:'최종 검토 확인',step:'summary',selector:'[data-review]'});return issues;}
 function updateCompletion(){const box=root.querySelector('[data-completion-check]');if(!box||!d)return;const issues=completionIssues();box.innerHTML='<strong>'+(issues.length?'완료 전 확인 '+issues.length+'건':'필수 확인 완료')+'</strong>'+issues.map((x,i)=>'<button type=button data-completion-issue="'+i+'">'+esc(x.label)+'</button>').join('');box.querySelectorAll('button').forEach(b=>b.onclick=()=>locateIssue(issues[+b.dataset.completionIssue]));}
 function locateIssue(issue,invalid=false){if(!issue||proseDialog)return;if(issue.files){importScreen();return;}goStep(issue.step,issue.selector);{const el=root.querySelector(issue.selector);if(!el)return;for(let parent=el.parentElement;parent&&parent!==root;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;if(invalid)el.setAttribute('aria-invalid','true');el.focus({preventScroll:true});el.scrollIntoView({block:'center'});}}
 function conflictText(value){if(value===undefined)return '삭제됨';if(typeof value==='string')return value||'미입력';if(Array.isArray(value))return value.map(x=>exams[x]||String(x)).join(' · ')||'선택 없음';if(value&&typeof value==='object'){if(value.kind)return '종류: '+(kinds[value.kind]||value.kind)+'\n설명: '+(value.caption||'없음')+'\n보고서: '+(value.includeInPrint!==false?'포함':'제외');const labels={name:'검사명',value:'결과',unit:'단위',reference:'참고범위',source:'검사실·장비',date:'검사일',group:'분류',confirmed:'원본 대조',breed:'품종',birthDate:'생년월일',sex:'성별',neutered:'중성화'};return Object.entries(labels).filter(([k])=>Object.hasOwn(value,k)).map(([k,l])=>l+': '+(k==='confirmed'?(value[k]?'완료':'필요'):String(value[k]??'')||'미입력')).join('\n')||'입력 없음';}return String(value??'미입력');}
 function closeConflict(){conflictDialog?.close();conflictDialog?.remove();conflictDialog=null;}
 async function compareConflict(){if(!conflict||busy||!edit())return;const n=epoch;busy=true;buttons();status('최신 기록을 불러오는 중…');try{const r=await request('/cases/'+encodeURIComponent(item.id)+'?view=healthcheck');if(!live(n))return;const latest=r.item;if(latest.id!==item.id||latest.patient_id!==item.patient_id||latest.body?.species!==item.body.species||latest.body?.deleted||!latest.body?.healthcheckChart)throw Error('기록의 연결 또는 상태가 변경됐습니다. 목록에서 최신 상태를 확인해주세요.');const mine=copy(d),base=copy(savedBase||item.body.healthcheckChart),plan=mergeHealthcheck(base,mine,latest.body.healthcheckChart);closeConflict();const dialog=document.createElement('dialog');conflictDialog=dialog;dialog.className='hc-record hc-conflict-dialog';dialog.innerHTML='<header><h2>최신 기록과 내 입력 비교</h2><button type=button data-conflict-close>닫기</button></header><p>서로 다른 항목의 변경은 함께 유지합니다. 같은 항목을 수정한 경우 사용할 내용을 선택하세요.</p><div class="hc-conflict-items">'+plan.conflicts.map((x,i)=>'<fieldset><legend>'+esc(x.label)+'</legend>'+['local','remote'].map(side=>'<label><input type=radio name="conflict-'+i+'" value="'+side+'">'+(side==='local'?'내 입력':'서버 최신 내용')+'<pre>'+esc(conflictText(x[side]))+'</pre></label>').join('')+'</fieldset>').join('')+(plan.conflicts.length?'':'<p>같은 항목을 다르게 수정한 부분이 없습니다. 양쪽의 변경 내용을 함께 유지할 수 있습니다.</p>')+'</div><footer><p data-conflict-message role=status></p><button type=button data-conflict-apply class=pt-primary>선택 내용으로 편집 이어가기</button></footer>';document.body.append(dialog);dialog.querySelector('[data-conflict-close]').onclick=closeConflict;dialog.querySelector('[data-conflict-apply]').onclick=()=>{if(!live(n)||!edit())return closeConflict();const choices={};for(let i=0;i<plan.conflicts.length;i++){const v=dialog.querySelector('[name="conflict-'+i+'"]:checked');if(!v){dialog.querySelector('[data-conflict-message]').textContent='각 항목에서 사용할 내용을 선택해주세요.';dialog.querySelector('[name="conflict-'+i+'"]').focus();return;}choices[plan.conflicts[i].key]=v.value;}d=mergeHealthcheck(base,mine,latest.body.healthcheckChart,choices).chart;item=latest;savedBase=copy(latest.body.healthcheckChart);conflict=null;pending=null;dirty=true;autosavePaused=true;if(proposal){proposalStale=proposalContext(d)!==proposalBasis;aiSelection=null;}prior=null;closeConflict();error='최신 기록과 비교한 내용을 반영했습니다. 확인 후 작성 내용을 저장해주세요.';render();};dialog.showModal();status('내 입력을 유지하고 최신 기록과 비교하고 있습니다.');}catch(e){if(live(n))status('최신 기록 조회 실패 · 내 입력 유지 · '+e.message);}finally{if(live(n)){busy=false;buttons();}}}
 function focusLab(index){const origin=document.activeElement;requestAnimationFrame(()=>{if(document.activeElement!==origin&&root.contains(document.activeElement))return;const el=root.querySelector('[data-row="'+index+'"] [data-lab=value]');el?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest'});});}
 function bindSummaryLinks(){root.querySelectorAll('[data-prose-jump]').forEach(b=>b.onclick=()=>{const el=root.querySelector('[data-prose="'+b.dataset.proseJump+'"]');revealProse(el);el?.scrollIntoView({block:'center',behavior:'auto'});el?.focus({preventScroll:true});});}

 function status(msg){error=msg;const e=root.querySelector('[data-hc-status]');if(e){e.textContent=msg;e.dataset.tone=/失敗|실패|확인해주세요|오류/.test(msg)?'error':/완료/.test(msg)?'success':'info';}const retry=root.querySelector('[data-save-retry]');if(retry)retry.hidden=!!conflict||!msg.startsWith('저장 실패');const target=root.querySelector('[data-save-target]');if(target)target.hidden=!(msg.startsWith('저장 실패')||msg.startsWith('자동 저장 대기')||msg.startsWith('저장 전 확인'))||!saveIssue;const state=root.querySelector('[data-save-state]');if(state){if(msg.startsWith('저장 실패'))state.textContent='저장 실패 · 입력 유지';else if(msg.startsWith('저장 중')||msg.startsWith('사진 저장 중'))state.textContent='저장 중…';}syncProse();}
 function changed(evidence=true){if(a.demo)a.demoEvent?.('edited',{id:item?.id,patientId:item?.patient_id,labSignature:JSON.stringify((d?.labs||[]).map(r=>[r.name,r.value,r.unit,r.reference]))});if((error.startsWith('자동 저장 대기')||error.startsWith('저장 전 확인'))&&!inputIssue()){saveIssue=null;status('');}dirty=true;const state=root.querySelector('[data-save-state]');if(state)state.textContent='변경 있음 · 자동 저장 대기';const preview=root.querySelector('[data-action=print]');if(preview)preview.textContent='저장 후 미리보기';scheduleAutosave();if(evidence&&proposal){proposalStale=proposalContext(d)!==proposalBasis;updateProposalWarning();}if(d){d.reviewed=false;if(evidence&&d.aiSource){d.aiSource='';status('검사 내용이 변경됐습니다. 종합소견을 다시 확인해주세요.');}if(d.clinicalStatus==='complete')d.clinicalStatus='amended';}refreshProgress();const rev=root.querySelector('[data-review]');if(rev)rev.checked=false;syncProse();refreshManagementState();syncSaveActions();}
 function closeFile(){importState={};importOpen=false;fileQueue=[];fileSeq++;if(fileURL)URL.revokeObjectURL(fileURL);fileURL='';fileData='';fileName='';imported=null;}
 let resourceUsage=null,resourceBox=null;
 function attachUsage(){if(a.demo)return;if(!g.CarestepResources?.attachRecordUsage||!['summary','cbc','labs','urine','additional'].includes(step)&&!importOpen)return;const panel=root.querySelector('[data-panel]');if(!panel)return;if(!resourceUsage){resourceBox=document.createElement('aside');resourceBox.className='resource-ai-inline';resourceUsage=g.CarestepResources.attachRecordUsage(resourceBox,(path,options)=>a.request(path.replace(/^\/saas(?=\/)/,''),options),()=>({scope:a.ready()&&scope===a.identity()?scope:'',recordId:item?.id,canManage:a.can('billing.manage')}));}panel.prepend(resourceBox);void resourceUsage.load();}
 function reset(){if(!a.ready()||scope!==a.identity())clearUndoStorage(true);managementSuggestionRefresh=null;managementAI=null;managementSuggestionChoices.clear();managementComparisons.clear();managementProseSelections.clear();fillChoices={};fillChoiceContext='';fillUndo=null;manualReference=true;manualAge='';manualExtra={labs:'',additional:''};resourceUsage?.dispose();resourceUsage=null;closeMove();proposalApplied=[];followupBase='record';proposalBasis='';proposalStale=false;labSearch={cbc:'',labs:'',urine:'',additional:''};if(scope!==a.identity())proposalCache.clear();stopAutosave();closeConflict();savedBase=null;conflict=null;removed=[];autosavePaused=false;compact=false;closeProse();headerObserver?.disconnect();aiSelection=null;shownProposal=null;saveIssue=null;if(scope!==a.identity()){proposalCache.clear();workflowItems=null;workflowTask=null;staffNames=[];staffLoaded=false;staffTask=null;}++epoch;busy=false;deletePending=null;closeFile();item=d=entry=null;dirty=false;pending=null;proposal=null;undoAI=null;prior=null;priorList=[];priorNext='';labFilters={cbc:'all',labs:'all',urine:'all',additional:'all'};photoFilter='';saveMark='';imageCache.clear();photoSelection.clear();labSelection.clear();photoEditor='';photoObserver?.disconnect();historyOpen=true;stepPositions.clear();additionalCategory='all';screen='list';}
 function saveNeeded(){return dirty||!!pending||!item?.id;}
 function syncSaveActions(){updateUndoControls();const needed=saveNeeded(),saveButton=root.querySelector('[data-action=save]'),preview=root.querySelector('[data-action=print]');if(saveButton){saveButton.disabled=busy||aiBusy||!edit()||!!conflict||!needed;saveButton.textContent=busy?'처리 중…':needed?'지금 저장':'저장됨';saveButton.classList.toggle('pt-primary',needed);}if(preview){preview.textContent=needed?'저장 후 미리보기':'보고서 미리보기';preview.classList.toggle('pt-primary',!needed&&d?.reviewed===true&&d?.clinicalStatus==='complete');}syncReportExclusions();}
 function syncReportExclusions(){
  const notice=root.querySelector('[data-report-excluded]');
  if(!notice||!d)return;
  const count=d.managementIssues?.length||0,excluded=count?count-managementConfirmed(d).length:0;
  const message=excluded?'보고서에서 제외되는 미확인 관리 항목 '+excluded+'개':'';
  if(notice.textContent!==message)notice.textContent=message;
  notice.hidden=!excluded;
 }
 function buttons(){syncProse();root.querySelectorAll('button,input,textarea,select').forEach(e=>{if(e.closest('[data-hc-editor]')){if(g.CarestepClinicalRights&&((['ai','ai-compare','read-file'].includes(e.dataset.action)&&!g.CarestepClinicalRights.ai())||((e.dataset.action==='complete'||e.hasAttribute('data-management-confirm')||e.hasAttribute('data-management-suggest-confirm'))&&!g.CarestepClinicalRights.approve()))){e.disabled=true;e.title='원장에게 해당 작업 권한을 요청해주세요.';return;}const view=e.closest('.resource-ai-inline')||e.matches('[data-conflict-load],[data-completion-issue],[data-management-review-jump],[data-prose-jump],[data-compact-nav],[data-save-target],[data-expand-prose],[data-step],[data-next-step],[data-photo-retry],[data-photo-edit],[data-lab-filter],[data-lab-search],[data-photo-filter],[data-first-review],[data-clear-lab-filter],[data-previous],[data-prior-id],[data-prior-more],[data-zoom],[data-additional-category],[data-review-jump],[data-context-photo],[data-file-preview-index],[data-import-source],[data-import-view],[data-import-return]')||['back','print'].includes(e.dataset.action),retry=e.dataset.action==='save'||e.hasAttribute('data-save-retry'),edge=e.hasAttribute('data-shift')&&Number(e.dataset.target)<0;const unavailable=e.dataset.action==='undo-ai'&&!undoPlan().keys.length||e.hasAttribute('data-management-ambiguous')||e.hasAttribute('data-fill-apply')&&(!root.querySelector('[data-fill-confirm]:checked')||!root.querySelector('[data-fill-pick]:checked'))||e.closest('.hc-fill-defaults')&&!['dog','cat'].includes(item.body.species)||e.closest('.hc-manual-entry')&&!e.closest('.hc-manual-custom')&&!['dog','cat'].includes(item.body.species)||e.hasAttribute('data-manual-extra-add')&&!manualExtraPanels[manualExtra[step]]||(e.hasAttribute('data-eye-import')||e.hasAttribute('data-dental-import'))&&(!item.patient_id||!item.id||!g.ClinicConnections?.importInto)||e.hasAttribute('data-eye-bilateral-apply')&&(!root.querySelector('[data-eye-bilateral-response]')?.value||!root.querySelector('[data-eye-bilateral-pick]:checked'))||e.hasAttribute('data-normal-pick')&&!!String(d.exams[e.dataset.normalPick]||'').trim()||e.hasAttribute('data-normal-apply')&&![...root.querySelectorAll('[data-normal-pick]:checked')].some(x=>!String(d.exams[x.dataset.normalPick]||'').trim())||e.hasAttribute('data-followup-import-apply')&&!root.querySelector('[data-followup-import-pick]:checked')||e.hasAttribute('data-already-imported')||e.hasAttribute('data-lab-waiting')&&!!d.labs[+e.dataset.labWaiting]?.value&&!waiting(d.labs[+e.dataset.labWaiting]?.value)||e.hasAttribute('data-confirm-picked')&&![...root.querySelectorAll('[data-lab-pick]:checked')].some(c=>reviewableLab(d.labs[+c.dataset.labPick]))||e.hasAttribute('data-first-review')&&!d.labs.some(r=>labTab(r)===step&&needsReview(r))||e.hasAttribute('data-photo-bulk')&&!photoSelection.size;e.disabled=!!unavailable||!!edge||(busy&&!aiBusy)||!!aiBusy&&!e.hasAttribute('data-step')&&!e.hasAttribute('data-compact-nav')||(!view&&!edit())||!!pending&&!view&&!retry||!!conflict&&!view&&!e.hasAttribute('data-conflict-load');}});syncSaveActions();}
 function refreshProgress(){if(!d)return;updateCompletion();root.querySelectorAll('[data-step-status]').forEach(e=>{const state=workflowState(d,e.dataset.stepStatus);e.textContent=state;e.dataset.state=state;e.closest('button').title=state;});root.querySelectorAll('[data-step-badge]').forEach(e=>e.textContent=stepBadge(d,e.dataset.stepBadge));const current=root.querySelector('[data-current-step-state]');if(current){current.hidden=['cbc','labs','urine','additional'].includes(step);current.textContent=(steps.find(([k])=>k===step)?.[1]||'첨부 사진')+' · '+(step==='images'?d.images.length+'장':workflowState(d,step));}updateNext();const review=root.querySelector('.hc-output-review');if(review){const opened=review.open;review.outerHTML=reviewChecklist();root.querySelector('.hc-output-review').open=opened;bindReviewChecklist(root.querySelector('[data-panel]'));}}
 function nav(){return '<nav class="hc-steps" aria-label="검진 구역">'+steps.map(([k,l])=>'<button data-step="'+k+'" aria-label="'+l+'" aria-pressed="'+(k===step)+'">'+({exams:'문진·신체',cbc:'혈구검사',labs:'혈청생화학검사',urine:'요검사',additional:'추가 검사',radiograph:'방사선',ultrasound:'초음파',summary:'소견·계획'}[k]||l)+'<small class="hc-visually-hidden" data-step-status="'+k+'">'+workflowState(d,k)+'</small><small data-step-badge="'+k+'">'+stepBadge(d,k)+'</small></button>').join('')+'</nav>';}
 function scrollHost(){for(let el=root.parentElement;el;el=el.parentElement){if(/auto|scroll/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+1)return el;}return document.scrollingElement;}
 function rememberPosition(){const host=scrollHost();stepPositions.set(step,{host,top:host.scrollTop});}
 function goStep(key,selector=''){if(busy&&!aiBusy)return;const invalid=root.querySelector('[data-vital]:invalid,[data-eye-value]:invalid,[data-radiograph-value]:invalid,[data-exam=radiograph]:invalid');if(invalid){invalid.reportValidity();invalid.focus();return;}rememberImport();rememberProposal();importOpen=false;rememberPosition();step=key;if(selector&&['cbc','labs','urine','additional'].includes(key)){labFilters[key]='all';labSearch[key]='';additionalCategory='all';}if(!selector)compact=(stepPositions.get(key)?.top||0)>260;render();requestAnimationFrame(()=>{if(selector){const el=root.querySelector(selector);el?.scrollIntoView({block:'center'});el?.focus({preventScroll:true});}else {const saved=stepPositions.get(key),host=scrollHost();host.scrollTop=saved&&saved.host===host?saved.top:0;}const active=root.querySelector('.hc-steps [aria-pressed=true]');if(active){if(!selector&&!root.contains(document.activeElement))(active.getClientRects().length?active:root.querySelector('[data-compact-nav]'))?.focus({preventScroll:true});const tabs=active.parentElement;if(active.offsetLeft<tabs.scrollLeft||active.offsetLeft+active.offsetWidth>tabs.scrollLeft+tabs.clientWidth)tabs.scrollLeft=active.offsetLeft;}});}
 function bindNavigation(){root.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{if(b.dataset.step==='images'){photoReturn=step==='images'?photoReturn:step;photoFilter='';}goStep(b.dataset.step);});const retry=root.querySelector('[data-save-retry]');if(retry)retry.onclick=()=>void save();const target=root.querySelector('[data-save-target]');if(target)target.onclick=()=>{if(saveIssue)goStep(saveIssue.step,saveIssue.selector);};}
 function completionIssue(){return completionIssues()[0]||null;}
 function updateNext(){const b=root.querySelector('[data-next-step]');if(!b)return;b.hidden=step==='summary';const key=step==='images'?photoReturn:nextWorkStep(d,step);b.textContent=step==='images'?'이전 검사로 돌아가기':key==='summary'?'종합소견·관리계획 검토로':'다음 미완료 항목: '+steps.find(([k])=>k===key)[1];b.onclick=()=>goStep(key);}
 function rememberImport(){if(!importOpen)return;const box=root.querySelector('.hc-import');if(!box)return;importState.previewOpen=!!box.querySelector('[data-file-preview]')?.parentElement.open;if(imported){importState.mode=box.querySelector('[data-import-mode]')?.value||'fill';importState.checked=!!box.querySelector('[data-import-checked]')?.checked;importState.reviewOnly=!!box.querySelector('[data-import-review-only]')?.checked;importState.excluded=new Set([...box.querySelectorAll('[data-import-pick]:not(:checked)')].map(e=>imported.results[+e.dataset.importPick]));}}
 function rememberProposal(){if(!proposal||shownProposal!==proposal)return;const picks=root.querySelectorAll('[data-ai-pick]');if(picks.length)aiSelection=new Set([...picks].filter(e=>e.checked).map(e=>e.dataset.aiPick));}
 // Saved comparison snapshots stay in this authenticated browser tab, never in the report.
 const undoStoragePrefix='carestep.healthcheck.ai-undo.v1:';
 const undoStorageKey=(id=item?.id)=>undoStoragePrefix+encodeURIComponent(scope)+':'+encodeURIComponent(id||'');
 function clearUndoStorage(all=false,id=item?.id){if(a.demo)return;try{if(all){for(let i=g.sessionStorage.length-1;i>=0;i--){const k=g.sessionStorage.key(i);if(k?.startsWith(undoStoragePrefix))g.sessionStorage.removeItem(k);}}else if(id)g.sessionStorage.removeItem(undoStorageKey(id));}catch{}}
 function persistUndo(){
  if(a.demo||!item?.id||!live(epoch))return;
  if(!undoAI?.automatic){clearUndoStorage();return;}
  const u=undoAI,payload={version:1,scope,recordId:item.id,patientId:item.patient_id||'',species:item.body.species||'',date:d.date,savedRevision:item.revision,values:u.values,after:u.after,source:u.source||'',generatedSource:u.proposal?.source||'',structured:u.structured===true,review:u.review||null,basis:u.basis||'',edited:u.edited||[]};
  try{const encoded=JSON.stringify(payload);if(encoded.length>1000000)throw Error('snapshot too large');g.sessionStorage.setItem(undoStorageKey(),encoded);u.persisted=true;u.storageUnavailable=false;}catch{clearUndoStorage();u.persisted=false;u.storageUnavailable=true;}
 }
 function restoreSavedUndo(){
  if(a.demo||!item?.id||!live(epoch))return null;
  try{const raw=g.sessionStorage.getItem(undoStorageKey());if(!raw)return null;if(raw.length>1000000)throw Error('invalid snapshot');const v=JSON.parse(raw),keys=Object.keys(texts);
   if(v.version!==1||v.scope!==scope||v.recordId!==item.id||v.patientId!==(item.patient_id||'')||v.species!==(item.body.species||'')||v.date!==d.date||!Number.isInteger(v.savedRevision)||v.savedRevision<1||v.savedRevision>item.revision||typeof v.basis!=='string'||typeof v.source!=='string'||typeof v.generatedSource!=='string'||!Array.isArray(v.edited)||keys.some(k=>typeof v.values?.[k]!=='string'||typeof v.after?.[k]!=='string'||v.values[k].length>proseLimit(k)||v.after[k].length>proseLimit(k)))throw Error('invalid snapshot');
   const review=v.review&&['completed','incomplete'].includes(v.review.status)?{status:v.review.status,elapsedMs:v.review.elapsedMs,...(aiReviewFailureLabels.has(v.review.failureReason)?{failureReason:v.review.failureReason}:{}),...Object.fromEntries(['notes','completedChecks','references'].map(k=>[k,Array.isArray(v.review[k])?v.review[k].filter(x=>x&&typeof x==='object'&&!Array.isArray(x)).slice(0,12):[]]))}:null;
   return {automatic:true,structured:v.structured===true,persisted:true,values:v.values,after:v.after,source:v.source,review,proposal:{...v.after,source:v.generatedSource,review},basis:v.basis,edited:v.edited.filter(k=>keys.includes(k)),stale:false,selection:[],applied:[]};
  }catch{clearUndoStorage();return null;}
 }
 function undoFieldEdited(k){return !!undoAI?.automatic&&((undoAI.edited||[]).includes(k)||d[k]!==undoAI.after[k]);}
 function undoPlan(){if(!undoAI)return {keys:[],kept:[]};const keys=Object.keys(undoAI.values);return {keys:keys.filter(k=>d[k]!==undoAI.values[k]&&(!undoAI.automatic||!undoFieldEdited(k))),kept:undoAI.automatic?keys.filter(undoFieldEdited):[]};}
 function updateUndoControls(){const plan=undoPlan(),button=root.querySelector('[data-action="undo-ai"]'),count=root.querySelector('[data-ai-undo-count]');if(count)count.textContent=(plan.keys.length?'되돌릴 항목 '+plan.keys.length+'개':'되돌릴 항목 없음')+(plan.kept.length?' · 직접 수정한 '+plan.kept.length+'개 유지':'');if(button)button.disabled=!plan.keys.length||busy||aiBusy||!edit()||!!pending||!!conflict;}
 function updateAutoComparison(){updateUndoControls();if(!undoAI?.automatic)return;const note=root.querySelector('.hc-ai-history-note');if(note)note.textContent=aiHistoryNote();root.querySelectorAll('[data-ai-edit-state]').forEach(e=>{const k=e.dataset.aiEditState;e.textContent=undoFieldEdited(k)?'직접 수정됨 · 되돌려도 유지':undoAI.values[k]===undoAI.after[k]?'변경 없음':'반영 완료';});}
 function cacheProposal(){rememberProposal();if(item?.id&&(proposal||undoAI?.automatic||managementAI?.recordId===item.id))proposalCache.set(item.id,{managementAI,undo:undoAI?.automatic?copy(undoAI):null,proposal:proposal?copy(proposal):null,basis:proposalBasis,selection:aiSelection?[...aiSelection]:null,applied:[...proposalApplied]});}
 function restoreProposal(){const cached=proposalCache.get(item.id);managementAI=cached?.managementAI||null;undoAI=cached?cached.undo||null:restoreSavedUndo();proposal=cached?.proposal||null;proposalApplied=cached?.applied||[];proposalBasis=cached?.basis||'';proposalStale=!!proposal&&proposalContext(d)!==proposalBasis;aiSelection=cached?.selection?new Set(cached.selection):null;proposalCache.delete(item.id);}
 function updateProposalWarning(){const warning=root.querySelector('[data-ai-stale]');if(warning){warning.hidden=!proposalStale;const check=warning.querySelector('input');if(check)check.checked=false;}}
 function clearProposal(){if(proposal?.compareOnly&&managementAI?.compareOnly)managementAI=null;proposalApplied=[];proposal=null;aiSelection=null;proposalBasis='';proposalStale=false;proposalCache.delete(item?.id);}
 function closeMove(){if(moveDialog){const dialog=moveDialog;moveDialog=null;dialog.close();dialog.remove();}}
 function confirmMove(){
  if(busy||moveDialog)return Promise.resolve(false);
  if(!dirty&&!fileQueue.length&&!proposal)return Promise.resolve(true);
  return new Promise(resolve=>{
   const n=epoch,dialog=document.createElement('dialog');moveDialog=dialog;dialog.className='hc-record hc-move-dialog';
   dialog.innerHTML='<h2>작성 중인 기록에서 이동</h2><p>입력한 내용을 저장한 뒤 이동할 수 있습니다.</p>'+(fileQueue.length?'<p>미반영 검사 파일 '+fileQueue.length+'개는 먼저 검토하거나 아래에서 제외 여부를 선택해주세요.</p><label class="hc-check"><input type=checkbox data-move-files>미반영 검사 파일은 제외하고 이동</label>':'')+(proposal?'<p>미반영 AI 제안은 이 창에서 보관됩니다. 같은 기록을 다시 열면 검토를 이어갈 수 있습니다. 새로고침·창 닫기 전에는 필요한 내용을 반영해주세요.</p>':'')+'<p data-move-status role=status></p><div class="hc-move-actions"><button type=button data-move=stay>계속 작성</button><button type=button data-move=discard>변경 버리고 이동</button><button type=button data-move=save class=pt-primary>저장 후 이동</button></div>';
   let settled=false;const finish=ok=>{if(settled)return;settled=true;closeMove();resolve(ok);if(!ok)scheduleAutosave();};
   dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)finish(false);});dialog.addEventListener('close',()=>{if(!settled){settled=true;resolve(false);}});
   dialog.querySelector('[data-move=stay]').onclick=()=>finish(false);
   dialog.querySelector('[data-move=discard]').onclick=()=>{if(!live(n)||busy)return finish(false);cacheProposal();finish(true);};
   dialog.querySelector('[data-move=save]').onclick=async()=>{
    if(!live(n)||!edit()||busy)return;
    if(fileQueue.length&&!dialog.querySelector('[data-move-files]').checked){dialog.querySelector('[data-move-status]').textContent='미반영 파일을 먼저 검토하거나 제외에 체크해주세요.';return;}
    if(inputIssue()){const issue=inputIssue();finish(false);locateIssue(issue,true);status('저장 전 확인 · '+issue.label+'을 확인해주세요.');return;}
    dialog.querySelectorAll('button,input').forEach(el=>el.disabled=true);
    const ok=!dirty||await save();
    if(!live(n))return finish(false);
    if(!ok){finish(false);return;}
    cacheProposal();finish(true);
   };
   document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-move=stay]').focus();
  });
 }
 function restoreImport(){if(!imported)return;root.querySelectorAll('[data-import-pick]').forEach(e=>e.checked=!importState.excluded?.has(imported.results[+e.dataset.importPick]));const mode=root.querySelector('[data-import-mode]');if(mode)mode.value=importState.mode||'fill';const check=root.querySelector('[data-import-checked]');if(check)check.checked=!!importState.checked;const filter=root.querySelector('[data-import-review-only]');if(filter){filter.checked=!!importState.reviewOnly;filter.dispatchEvent(new Event('change'));}}
 function closeProse(){if(proseDialog){const dialog=proseDialog;proseDialog=null;dialog.close();dialog.remove();}}
 function fitProse(el){if(!el)return;const max=Math.max(200,Math.min(600,g.innerHeight*.6));el.style.height='auto';el.style.height=Math.max(parseFloat(getComputedStyle(el).minHeight)||0,Math.min(el.scrollHeight+2,max))+'px';}
 function proseCountText(key){const used=String(d[key]||'').trim().length,max=proseLimit(key),left=max-used;return (key==='followup'?'날짜·예정 검사 포함 ':'')+used+' / '+max+'자 · '+(left<0?(-left)+'자 초과':left+'자 남음');}
 function updateProseCount(key){const count=root.querySelector('[data-prose-count="'+key+'"]');if(count){count.textContent=proseCountText(key);count.dataset.nearLimit=String(d[key]||'').trim().length>=proseLimit(key)*.9;}if(key==='followup'){const memo=root.querySelector('[data-prose=followup]');if(memo)memo.maxLength=followupBudget(d.followup).maxNote;updateFollowupHint();}syncProse();}
 function editProse(key,value){
  if(!d||!edit()||busy||conflict||pending)return;
  const priorValue=d[key];const current=root.querySelector('[data-prose="'+key+'"]');if(current&&current.value!==value)current.value=value;
  if(key==='followup'){const parts=followupBudget(d.followup).parts;editManagementProse(d,key,joinClinicalText({'재검 날짜':root.querySelector('[data-followup-date]')?.value??parts['재검 날짜'],'예정 검사':root.querySelector('[data-followup-tests]')?.value??parts['예정 검사']},value));}else editManagementProse(d,key,value);
  const review=root.querySelector('.hc-review-notes summary');if(key==='questions'&&review)review.textContent='의료진 검토사항 · '+(value?'내용 있음':'입력 없음')+' · 보고서 제외';
  const pick=root.querySelector('[data-ai-pick="'+key+'"]'),before=root.querySelector('.hc-proposal [data-ai-current="'+key+'"]');if(pick)pick.checked=false;if(before)before.textContent=d[key]||'미입력';
  if(undoAI?.automatic&&priorValue!==d[key]&&!(undoAI.edited||[]).includes(key)){undoAI.edited=[...new Set([...(undoAI.edited||[]),key])];if(undoAI.persisted)persistUndo();}if(!undoAI?.automatic)undoAI=null;changed(false);updateAutoComparison();fitProse(current);
  const comparison=root.querySelector('[data-ai-comparison="'+key+'"]');
  if(comparison&&proposal){
   const opened=new Map([...comparison.querySelectorAll('[data-ai-compare-id]')].map(e=>[e.dataset.aiCompareId,e.open]));
   rememberProposal();
   if(aiPlanFields[key]){
    const before=new Map(aiPlanRows(key,priorValue,proposal[key]).map(row=>[row.id,row]));
    const bodyChanged=aiPlanBody(key,priorValue)!==aiPlanBody(key,d[key]);
    for(const row of aiPlanRows(key,d[key],proposal[key])){
     const previous=before.get(row.id);
     if(previous?.original?.body!==row.original?.body||previous?.next!==row.next||bodyChanged&&!row.draft?.title&&!row.original)aiSelection?.delete(row.id);
    }
    comparison.innerHTML=aiPlanComparisonHTML(key,d[key],proposal,aiSelection);
   }else comparison.innerHTML=aiComparisonHTML(key,d[key],proposal[key],false,proposal.compareOnly);
   comparison.querySelectorAll('[data-ai-compare-id]').forEach(e=>{if(opened.has(e.dataset.aiCompareId))e.open=opened.get(e.dataset.aiCompareId);});
  }
  rememberProposal();updateAiSelection();updateProseCount(key);
 }
 function syncProse(){if(!proseDialog)return;const key=proseDialog.dataset.proseKey;proseDialog.querySelector('[data-prose-target]').hidden=!saveIssue;const limit=key==='followup'?followupBudget(d.followup).maxNote:proseLimit(key);proseDialog.querySelector('textarea').maxLength=limit;proseDialog.querySelector('[data-prose-dialog-count]').textContent=proseCountText(key);const input=proseDialog.querySelector('textarea'),button=proseDialog.querySelector('[data-prose-save]');input.readOnly=busy||!edit()||!!conflict||!!pending;button.disabled=busy||aiBusy||!edit()||!!conflict||!saveNeeded();button.textContent=busy?'처리 중…':saveNeeded()?'지금 저장':'저장됨';button.classList.toggle('pt-primary',saveNeeded());proseDialog.querySelector('[data-prose-status]').textContent=busy?'처리 중…':conflict?'동시 수정 확인 필요 · 편집을 마치고 최신 기록과 비교해주세요.':error.startsWith('저장 실패')?error:saveIssue?error:dirty?'저장 전 변경 있음 · 입력 중단 15초 후 자동 저장':saveMark?'저장 완료 · '+saveMark:'저장된 기록';}
 function expandProse(key){
  const source=root.querySelector('[data-prose="'+key+'"]');if(!source||busy)return;closeProse();
  const n=epoch,dialog=document.createElement('dialog');proseDialog=dialog;dialog.className='hc-record hc-prose-dialog';dialog.dataset.proseKey=key;
  dialog.innerHTML='<header><h2>'+esc(texts[key]||'소견 편집')+'</h2><button type=button data-prose-close>편집 마치기</button></header><textarea aria-label="'+esc(texts[key]||'소견')+' 확대 편집" maxlength="'+source.maxLength+'"></textarea><small data-prose-dialog-count></small><footer><span data-prose-status role=status></span><button type=button data-prose-target hidden>문제 항목으로 이동</button><button type=button data-prose-save class=pt-primary>지금 저장</button></footer>';
  const input=dialog.querySelector('textarea');input.value=source.value;
  input.oninput=()=>{if(!live(n)||!edit()||busy||conflict||pending)return;editProse(key,input.value);};
  dialog.addEventListener('compositionstart',onComposition);dialog.addEventListener('compositionend',onComposition);
  dialog.querySelector('[data-prose-target]').onclick=()=>{const issue=saveIssue;closeProse();locateIssue(issue);};dialog.querySelector('[data-prose-close]').onclick=()=>dialog.close();dialog.querySelector('[data-prose-save]').onclick=()=>void save();
  dialog.onclose=()=>{if(proseDialog===dialog)proseDialog=null;composing=false;dialog.remove();const current=root.querySelector('[data-prose="'+key+'"]');if(current){revealProse(current);fitProse(current);current.focus({preventScroll:true});}scheduleAutosave();};
  document.body.append(dialog);syncProse();dialog.showModal();input.focus();
 }

 function watchHeader(){bindNavigation();bindSummaryLinks();root.classList.toggle('hc-scrolled',compact);const compactNav=root.querySelector('[data-compact-nav]');if(compactNav)compactNav.onchange=e=>goStep(e.target.value);const undo=root.querySelector('[data-undo-remove]');if(undo)undo.onclick=undoRemoval;const compare=root.querySelector('[data-conflict-load]');if(compare)compare.onclick=()=>void compareConflict();headerObserver?.disconnect();const header=root.querySelector('.hc-sticky');if(!header)return;const update=()=>root.style.setProperty('--hc-header-height',header.getBoundingClientRect().height+'px');headerObserver=new ResizeObserver(update);headerObserver.observe(header);update();}
 function rowComparison(r){if(!prior)return '';const c=labComparison(r,prior.chart,d.labs);return '<div class="hc-row-comparison" data-row-comparison><span>이전 '+esc(prior.chart.date)+' · <b>'+esc(c.value)+' '+esc(c.unit||'')+'</b></span><span>이번 <b>'+esc(r.value||'미입력')+' '+esc(r.unit||'')+'</b></span><span>'+esc(c.note)+'</span></div>';}
 function updateRowComparison(card,r){const old=card.querySelector('[data-row-comparison]');if(old)old.remove();if(prior)card.insertAdjacentHTML('beforeend',rowComparison(r));}
 function redraw(){const host=scrollHost(),top=host.scrollTop;render();host.scrollTop=top;}
 function normalExamTools(){
 const keys=selectedExams().filter(k=>examChoices[k]&&!imageStep(k));if(!keys.length)return '';
 return '<details class="hc-normal-tools"><summary>정상 소견 빠른 입력</summary><p>실제로 확인한 항목만 선택하세요. 이미 입력한 소견·미검사·결과 대기는 유지합니다.</p><div class="hc-normal-picks">'+keys.map(k=>'<label class="hc-check"><input type=checkbox data-normal-pick="'+k+'">'+exams[k]+'</label>').join('')+'</div><button type=button data-normal-apply>선택 항목에 특이 소견 없음 입력</button></details>';
 }
 function examContent(){const keys=selectedExams(),body=Object.entries(exams).filter(([k])=>keys.includes(k)&&!['physical','nutrition'].includes(k)&&!imageStep(k));return (keys.some(k=>['physical','nutrition'].includes(k))?'<h3 class="hc-section-title">신체·영양</h3><div class="hc-basics">'+(keys.includes('physical')?examField('physical',exams.physical,d.exams.physical):'')+(keys.includes('nutrition')?nutritionHTML(d):'')+'</div>':'')+(body.length?normalExamTools()+'<h3 class="hc-section-title">부위별 검사</h3><div class="hc-exams">'+body.map(([k,l])=>examField(k,l,d.exams[k])).join('')+'</div>':'');}

 async function workflows(refresh=false){if(workflowItems&&!refresh)return workflowItems;if(!workflowTask){const identity=scope;let task;task=request('/workflows').then(r=>{if(identity!==a.identity()||workflowTask!==task)throw Error('병원 연결이 변경됐습니다.');return workflowItems=(r.items||[]).filter(x=>x.body?.kind?.startsWith('healthcheck-'));}).finally(()=>{if(workflowTask===task)workflowTask=null;});workflowTask=task;}return workflowTask;}
 function configuration(kind,title,device){return {kind,title,species:item.body.species,device:device||'',examSelection:kind==='healthcheck-template'?selectedExams():[],labs:d.labs.map(r=>Object.fromEntries(['name','group','unit','reference','source'].map(k=>[k,String(r[k]||(k==='source'&&kind==='healthcheck-lab-profile'?device:'')||'')]))).filter(r=>r.name)};}
 function attachWorkflow(panel,kind){
  const box=document.createElement('details');box.className='hc-workflow';box.innerHTML='<summary>'+ (kind==='healthcheck-template'?'병원 검진 서식':'검사실·장비별 단위·참고범위')+'</summary><div class="hc-workflow-controls"><select data-workflow-choice aria-label="저장한 서식"><option value="">불러오는 중…</option></select><button type=button data-workflow-refresh>목록 새로고침</button><button data-workflow-apply>설정 적용</button><input data-workflow-title placeholder="저장할 서식 이름" aria-label="서식 이름" maxlength=100>'+(kind==='healthcheck-lab-profile'?'<input data-workflow-device placeholder="검사실·장비명" aria-label="검사실·장비명" maxlength=120>':'')+'<button data-workflow-save>현재 구성 저장</button></div><small>검사 구성·단위·참고범위만 재사용합니다. 이번 결과·판정은 새로 입력합니다.</small><p data-workflow-message role=status></p>';
  panel.prepend(box);let loading=false;
  const refresh=async()=>{if(loading)return;loading=true;const n=epoch,select=box.querySelector('select'),selected=select.value,button=box.querySelector('[data-workflow-refresh]'),message=box.querySelector('[data-workflow-message]');button.disabled=true;message.textContent='서식 목록 불러오는 중…';try{const values=await workflows(true);if(!live(n)||!box.isConnected)return;const options=values.filter(x=>x.body.kind===kind&&['both',item.body.species].includes(x.body.species));select.innerHTML='<option value="">서식 선택</option>'+options.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.body.title)+(x.body.device?' · '+esc(x.body.device):'')+'</option>').join('');if(options.some(x=>x.id===selected))select.value=selected;message.textContent=options.length?'서식 목록 갱신 완료':'저장된 서식이 없습니다.';}catch(e){if(live(n)&&box.isConnected)message.textContent='목록 조회 실패 · 목록 새로고침으로 다시 시도하세요. '+e.message;}finally{loading=false;if(live(n)&&box.isConnected)button.disabled=busy||!edit();}};
  box.ontoggle=()=>{if(box.open)void refresh();};box.querySelector('[data-workflow-refresh]').onclick=()=>void refresh();
  box.querySelector('[data-workflow-save]').onclick=async()=>{if(busy||!edit())return;const title=box.querySelector('[data-workflow-title]').value.trim(),device=box.querySelector('[data-workflow-device]')?.value.trim();if(!title||kind==='healthcheck-lab-profile'&&!device){box.querySelector('[data-workflow-message]').textContent='서식 이름과 검사실·장비명을 확인해주세요.';return;}const n=epoch,body=configuration(kind,title,device);busy=true;buttons();try{await request('/workflows',{method:'POST',body:{requestKey:uid(),confirm:true,body}});if(!live(n))return;workflowItems=null;await refresh();if(live(n)&&box.isConnected)box.querySelector('[data-workflow-message]').textContent='병원 공통 서식 저장 완료';}catch(e){if(live(n))box.querySelector('[data-workflow-message]').textContent='저장 실패 · '+e.message;}finally{if(live(n)){busy=false;buttons();}}};
  box.querySelector('[data-workflow-apply]').onclick=()=>{if(busy||!edit())return;const v=workflowItems?.find(x=>x.id===box.querySelector('select').value)?.body;if(!v)return;let added=0,filled=0,conflicts=0;const output=copy(d.labs);for(const config of v.labs){const matches=output.filter(r=>labTab(r)===labTab(config)&&canonicalName(r.name,r.group)===canonicalName(config.name,config.group));if(!matches.length){if(kind==='healthcheck-template'){output.push(row(config));added++;}continue;}if(matches.length!==1){conflicts++;continue;}const r=matches[0];if(r.value||r.date||r.confirmed){if(['unit','reference','source'].some(k=>config[k]&&r[k]!==config[k]))conflicts++;continue;}for(const k of ['unit','reference','source'])if(!r[k]&&config[k]){r[k]=config[k];filled++;}else if(config[k]&&r[k]!==config[k])conflicts++;}
   if(output.length>160){status('검사 항목은 160개 이하입니다.');return;}d.labs=output;if(kind==='healthcheck-template')d.examSelection=[...new Set([...selectedExams(),...v.examSelection])];changed();error='서식 적용 · 새 검사 '+added+'개 · 빈 설정 '+filled+'개 채움'+(conflicts?' · 원본/기존 설정과 다른 '+conflicts+'개는 유지했습니다. 검사표에서 직접 확인하세요.':'');render();};
 }
 function attachStaff(panel){const el=panel.querySelector('[data-field=veterinarian]');if(!el)return;el.setAttribute('list','hc-vets');const list=document.createElement('datalist');list.id='hc-vets';el.after(list);const retry=document.createElement('button');retry.type='button';retry.dataset.staffRetry='';retry.textContent='담당자 목록 다시 불러오기';retry.hidden=true;list.after(retry);const draw=()=>{list.innerHTML=staffNames.map(name=>'<option value="'+esc(name)+'"></option>').join('');};draw();const load=()=>{const n=epoch;retry.hidden=true;if(staffLoaded){draw();return;}if(!staffTask){const identity=scope;let task;task=request('/members').then(r=>{if(identity!==a.identity()||staffTask!==task)throw Error('병원 연결이 변경됐습니다.');staffNames=[...new Set((r.members||[]).map(x=>x.display_name).filter(Boolean))];staffLoaded=true;}).finally(()=>{if(staffTask===task)staffTask=null;});staffTask=task;}staffTask.then(()=>{if(live(n)&&list.isConnected)draw();}).catch(()=>{if(live(n)&&retry.isConnected)retry.hidden=false;});};retry.onclick=load;load();}
 function attachContext(panel){const holder=panel.querySelector('.hc-history');if(!item.patient_id||!holder)return;const button=document.createElement('button');button.textContent='다른 기록의 과거력·약물 가져오기';button.type='button';holder.append(button);button.onclick=async()=>{if(busy||!edit())return;const n=epoch;button.disabled=true;try{const r=await request('/chronic-context?patientId='+encodeURIComponent(item.patient_id));if(!live(n)||!holder.isConnected)return;let box=holder.querySelector('[data-intake-context]');if(!box){box=document.createElement('div');box.dataset.intakeContext='';holder.append(box);}const values=(r.items||[]).filter(x=>x.id!==item.id&&x.medications),medText=x=>'['+x.date+' · '+(x.title||x.category)+']\n'+x.medications;box.innerHTML=values.length?values.map((x,i)=>'<label class="hc-check"><input type=checkbox data-context-med="'+i+'" '+(d.medications.includes(medText(x))?'disabled data-already-imported':'')+'>'+esc(x.date+' · '+(x.title||x.category))+'<span>'+esc(x.medications)+'</span>'+(d.medications.includes(medText(x))?'<small>이미 가져옴</small>':'')+'</label>').join('')+'<button data-context-apply>현재 사용 약물로 확인·가져오기</button>':'가져올 약물 기록이 없습니다. 이전 검사의 과거력은 아래에서 연결할 수 있습니다.';box.insertAdjacentHTML('beforeend','<button data-context-prior>이전 건강검진 과거력 보기</button><div data-intake-history></div>');box.querySelector('[data-context-apply]')?.addEventListener('click',()=>{const text=[...box.querySelectorAll('[data-context-med]:checked')].map(e=>{const x=values[+e.dataset.contextMed];return medText(x);}).filter(text=>!d.medications.includes(text)).join('\n');if(!text)return;d.medications=[d.medications,text].filter(Boolean).join('\n');changed();render();});box.querySelector('[data-context-prior]').onclick=async()=>{const target=box.querySelector('[data-intake-history]');try{const out=await request('/healthcheck?patientId='+encodeURIComponent(item.patient_id)+'&to='+d.date);if(!live(n)||!target.isConnected)return;target.innerHTML=(out.items||[]).filter(x=>x.id!==item.id).map(x=>'<button data-history-record="'+esc(x.id)+'">'+esc(x.date||x.updated_at||'이전 기록')+'</button>').join('')||'이전 건강검진 기록이 없습니다.';target.querySelectorAll('[data-history-record]').forEach(b=>b.onclick=async()=>{try{const out=await request('/cases/'+encodeURIComponent(b.dataset.historyRecord)+'?view=healthcheck');if(!live(n)||!target.isConnected)return;const chart=out.item.body.healthcheckChart;target.replaceChildren();const text=document.createElement('p');text.textContent=chart.date+' · '+(chart.history||'과거력 없음');target.append(text);if(chart.history){const apply=document.createElement('button');const importedHistory='[이전 검진 '+chart.date+']\n'+chart.history;apply.textContent=d.history.includes(importedHistory)?'이미 가져온 과거력':'확인한 과거력 가져오기';apply.disabled=d.history.includes(importedHistory);if(apply.disabled)apply.dataset.alreadyImported='';apply.onclick=()=>{if(d.history.includes(importedHistory))return;d.history=[d.history,importedHistory].filter(Boolean).join('\n');changed();render();};target.append(apply);}}catch(e){status(e.message);}});}catch(e){status(e.message);}};}catch(e){status('이전 기록 조회 실패 · '+e.message);}finally{if(live(n)&&button.isConnected)button.disabled=false;}};}
 function updateFollowupHint(){const hint=root.querySelector('[data-followup-hint]');if(!hint)return;const date=root.querySelector('[data-followup-date]')?.value;hint.textContent=date&&date<today()?'선택한 재검일 '+date+'은 오늘보다 이전입니다. 날짜를 확인해주세요.':'';hint.hidden=!hint.textContent;}
 function attachFollowupImport(section){
  const box=document.createElement('details');box.className='hc-followup-import';box.innerHTML='<summary>관리 항목에서 가져오기</summary><div data-followup-import-options></div>';section.querySelector('h3').after(box);
  const message=document.createElement('p');message.dataset.followupImportStatus='';message.setAttribute('role','status');message.hidden=true;section.querySelector('.hc-fields').after(message);
  const showImported=()=>{const memo=section.querySelector('[data-prose=followup]');revealProse(memo);message.hidden=false;memo.focus({preventScroll:true});memo.setSelectionRange(0,0);memo.scrollTop=0;memo.scrollIntoView({block:'center'});};
  box.ontoggle=()=>{if(!box.open)return;const target=box.querySelector('[data-followup-import-options]'),items=(d.managementIssues||[]).filter(x=>String(x.timing||'').trim()||String(x.tests||'').trim());
   target.innerHTML=items.length?'<p>선택한 항목을 아래 재검 추가 안내에 반영합니다. 같은 제목의 기존 안내는 선택한 내용으로 바뀌며, 나머지 항목과 날짜는 유지합니다.</p>'+items.map(x=>'<label class="hc-check"><input type=checkbox data-followup-import-pick="'+esc(x.id)+'"><span><strong>'+esc(x.title||'제목 없는 관리 항목')+'</strong><small>'+esc([x.timing,x.tests].filter(Boolean).join(' · '))+'</small></span></label>').join('')+'<button type=button data-followup-import-apply>선택한 재검 정보 가져오기</button>':'<p>관리 항목에 재검 시점이나 예정 검사를 입력하면 여기에서 가져올 수 있습니다.</p>';
   target.querySelectorAll('[data-followup-import-pick]').forEach(e=>e.onchange=()=>buttons());
   const apply=target.querySelector('[data-followup-import-apply]');if(apply)apply.onclick=()=>{
    if(!edit()||busy||pending||conflict)return;
    const ids=new Set([...target.querySelectorAll('[data-followup-import-pick]:checked')].map(e=>e.dataset.followupImportPick)),chosen=(d.managementIssues||[]).filter(x=>ids.has(x.id)),parts=splitClinicalText(d.followup,['재검 날짜','예정 검사']);
    if(!chosen.length)return;
    let note;try{note=replaceFollowupGuidance(parts.note,chosen);}catch(e){message.hidden=false;message.textContent=e.message;message.scrollIntoView({block:'center'});return;}
    const dates=[...new Set(chosen.map(x=>String(x.timing||'').trim()))],candidate=dates.length===1&&/^\d{4}-\d{2}-\d{2}$/.test(dates[0])&&Number.isFinite(Date.parse(dates[0]))&&new Date(dates[0]).toISOString().slice(0,10)===dates[0]?dates[0]:'';
    const date=parts['재검 날짜']||candidate,tests=[...new Set([parts['예정 검사']||'',...chosen.map(x=>String(x.tests||'').trim())].flatMap(x=>x.split(',').map(y=>y.trim()).filter(Boolean)))].join(', '),next=joinClinicalText({'재검 날짜':date,'예정 검사':tests},note);
    if(next.length>8000){message.hidden=false;message.textContent='재검 안내가 8,000자를 넘습니다. 가져올 항목을 줄여주세요. 기존 입력은 유지했습니다.';message.scrollIntoView({block:'center'});return;}
    if(next===d.followup){message.textContent='선택한 재검 정보가 이미 반영되어 있습니다.';showImported();return;}
    section.querySelector('[data-followup-date]').value=date;section.querySelector('[data-followup-tests]').value=tests;editProse('followup',note);updateFollowupHint();
    target.querySelectorAll('[data-followup-import-pick]').forEach(e=>e.checked=false);buttons();message.textContent=chosen.length+'개 항목을 재검 추가 안내에 반영했습니다. '+(parts['재검 날짜']?'기존 재검 날짜는 유지했습니다.':candidate?'재검 날짜도 입력했습니다.':'구체적인 날짜는 지정하지 않았습니다. 권고 시점은 추가 안내에서 확인하세요.');showImported();
   };buttons();
  };
 }
 function attachFollowup(panel){
  const section=panel.querySelector('.hc-followup'),controls=document.createElement('div');controls.className='hc-followup-shortcuts';
  controls.innerHTML='<label>날짜 계산 기준<select data-followup-base><option value="record">검사일 '+esc(d.date)+'</option><option value="today">오늘 '+today()+'</option></select></label>'+[['7','1주'],['14','2주'],['month','1개월']].map(([k,v])=>'<button type=button data-followup-offset="'+k+'" data-offset-label="'+v+'"></button>').join('')+'<select data-followup-choice aria-label="예정 검사 추가"><option value="">예정 검사 추가</option>'+['혈액검사','요검사','혈압 측정','체중·BCS·MCS 확인','방사선 검사','초음파 검사','내복약 처방'].map(x=>'<option>'+x+'</option>').join('')+'</select>';
  section.querySelector('h3').after(controls);attachFollowupImport(section);const hint=document.createElement('p');hint.dataset.followupHint='';hint.setAttribute('role','status');controls.after(hint);
  const basis=controls.querySelector('[data-followup-base]');basis.value=followupBase;const labels=()=>controls.querySelectorAll('[data-followup-offset]').forEach(b=>b.textContent=(followupBase==='today'?'오늘':'검사일')+' + '+b.dataset.offsetLabel);labels();basis.onchange=()=>{followupBase=basis.value;labels();};
  controls.querySelectorAll('[data-followup-offset]').forEach(b=>b.onclick=()=>{const value=followupDate(followupBase==='today'?today():d.date,b.dataset.followupOffset);if(!value){status('날짜 계산 기준을 확인해주세요.');return;}const e=panel.querySelector('[data-followup-date]');e.value=value;e.dispatchEvent(new Event('input'));});
  controls.querySelector('[data-followup-choice]').onchange=e=>{if(!e.target.value)return;const input=panel.querySelector('[data-followup-tests]');input.value=[...new Set([...input.value.split(',').map(s=>s.trim()).filter(Boolean),e.target.value])].join(', ');input.dispatchEvent(new Event('input'));e.target.value='';};updateFollowupHint();
 }

 function renderExams(panel){const h=splitClinicalText(d.history,['검진 목적','주요 증상']);panel.innerHTML='<div class="hc-fields">'+field('date','검사일','date')+field('veterinarian','담당 수의사')+field('weight','체중 · kg','number')+'</div><details class="hc-history" '+(historyOpen?'open':'')+'><summary>문진·과거력·현재 약물</summary><div class="hc-fields hc-history-fields"><label>검진 목적<input list=hc-purposes data-history-purpose value="'+esc(h['검진 목적']||'')+'" placeholder="선택 또는 직접 입력"><datalist id=hc-purposes><option>정기 건강검진</option><option>노령 건강검진</option><option>증상 평가</option><option>재검·추적관찰</option><option>수술 전 평가</option></datalist></label><label>주요 증상<input data-history-symptoms value="'+esc(h['주요 증상']||'')+'" placeholder="보호자가 설명한 증상"></label><label>과거력·문진 메모<textarea data-field="history">'+esc(h.note)+'</textarea></label><label>현재 약물<textarea data-field="medications">'+esc(d.medications)+'</textarea></label></div></details><details class="hc-exam-selector"><summary>검사 추가·제외</summary><div class="hc-exam-picks">'+Object.entries(exams).filter(([k])=>!imageStep(k)).map(([k,l])=>'<label class="hc-check"><input type=checkbox data-exam-pick="'+k+'" '+(selectedExams().includes(k)?'checked':'')+'>'+l+'</label>').join('')+'</div></details><div data-exam-content>'+examContent()+'</div>';const updateHistory=()=>{d.history=joinClinicalText({'검진 목적':panel.querySelector('[data-history-purpose]').value,'주요 증상':panel.querySelector('[data-history-symptoms]').value},panel.querySelector('[data-field=history]').value);changed();};panel.querySelectorAll('[data-history-purpose],[data-history-symptoms],[data-field=history]').forEach(e=>e.oninput=updateHistory);attachWorkflow(panel,'healthcheck-template');attachStaff(panel);attachContext(panel);}
 function updateExamChips(key){
  const box=root.querySelector('[data-exam-selected="'+key+'"]');if(!box)return;
  const options=examOptions(key),lines=(d.exams[key]||'').split('\n'),selected=options.filter(v=>lines.some(x=>x.trim()===v));
  box.innerHTML=selected.map((value,i)=>'<button type=button data-remove-finding="'+i+'" aria-label="'+esc(value)+' 삭제">'+esc(value)+' <span aria-hidden=true>×</span></button>').join('');box.hidden=!selected.length;
  const select=root.querySelector('[data-exam-choice="'+key+'"]');select.value='';[...select.options].forEach(o=>o.disabled=selected.includes(o.value));
  box.querySelectorAll('[data-remove-finding]').forEach(b=>b.onclick=()=>{if(!edit()||busy||pending||conflict)return;const value=selected[+b.dataset.removeFinding];d.exams[key]=(d.exams[key]||'').split('\n').filter(x=>x.trim()!==value).join('\n');root.querySelector('[data-exam="'+key+'"]').value=d.exams[key];root.querySelector('[data-exam-preview="'+key+'"]').textContent=d.exams[key]||'입력 없음';changed();updateExamChips(key);buttons();select.focus({preventScroll:true});});
 }
 function bindExamFields(){
  root.querySelectorAll('[data-normal-pick]').forEach(e=>e.onchange=()=>buttons());
  const normal=root.querySelector('[data-normal-apply]');if(normal)normal.onclick=()=>{
   if(!edit()||busy||pending||conflict)return;let count=0;
   root.querySelectorAll('[data-normal-pick]:checked').forEach(e=>{const k=e.dataset.normalPick;e.checked=false;if(!selectedExams().includes(k)||!examChoices[k]||String(d.exams[k]||'').trim())return;d.exams[k]='특이 소견 없음';root.querySelector('[data-exam="'+k+'"]').value=d.exams[k];root.querySelector('[data-exam-preview="'+k+'"]').textContent=d.exams[k];updateExamChips(k);count++;});
   if(count)changed();buttons();status(count+'개 항목에 특이 소견 없음을 입력했습니다. 기존 소견은 유지했습니다.');
  };

  root.querySelectorAll('[data-exam-choice]').forEach(e=>{updateExamChips(e.dataset.examChoice);e.onchange=()=>{if(!e.value||!edit()||busy||pending||conflict)return;const k=e.dataset.examChoice,markers=['특이 소견 없음','미검사','결과 대기','평가 불가'],lines=(d.exams[k]||'').split('\n').filter(x=>x&&!markers.includes(x.trim()));if(markers.includes(e.value))for(let i=lines.length-1;i>=0;i--)if(examOptions(k).includes(lines[i].trim()))lines.splice(i,1);if(!lines.some(x=>x.trim()===e.value))lines.push(e.value);d.exams[k]=lines.join('\n');root.querySelector('[data-exam="'+k+'"]').value=d.exams[k];root.querySelector('[data-exam-preview="'+k+'"]').textContent=d.exams[k];changed();updateExamChips(k);buttons();};});
  root.querySelectorAll('[data-exam]').forEach(e=>e.oninput=()=>{d.exams[e.dataset.exam]=e.value;const preview=root.querySelector('[data-exam-preview="'+e.dataset.exam+'"]');if(preview)preview.textContent=e.value||'입력 없음';changed();updateExamChips(e.dataset.exam);buttons();});root.querySelectorAll('[data-context-photo]').forEach(b=>b.onclick=()=>{photoReturn=step;photoKind=b.dataset.contextPhoto;photoFilter=photoKind;goStep('images');});
 }
 function field(key,label,type='text'){return '<label>'+label+'<input data-field="'+key+'" type="'+type+'" value="'+esc(d[key])+'"></label>';}
 async function listOpen(more=false){if(busy)return;screen='list';const n=++epoch;status('불러오는 중…');try{const r=await request('/healthcheck?'+new URLSearchParams({q:query,...listFilters,...(more&&next?{cursor:next}:{})}));if(!live(n))return;list=more?list.concat(r.items||[]):r.items||[];next=r.next||'';error='';renderList();}catch(e){if(live(n)){renderList();readFailure(e,()=>listOpen(more));}}}
 function renderList(){root.className='hc-record';root.innerHTML='<div class="cs-record-list-actions"><button data-action="new" class="pt-primary">새 건강검진 기록</button><button data-action="refresh">새로고침</button></div><p class="hc-draft-help">작성 중인 기록도 아래 목록에서 이어 쓸 수 있습니다.</p>'+((dirty||fileQueue.length||proposal)&&d?'<button data-action=resume>작성 중 기록 이어쓰기</button>':'')+'<form data-search class="hc-search"><label>검색<input name="q" value="'+esc(query)+'" placeholder="환자·보호자·차트번호"></label><label>기록 상태<select name=state><option value="">전체 상태</option>'+[['inProgress','작성 중'],['complete','검토 완료'],['amended','검토 후 수정']].map(([k,v])=>'<option value="'+k+'" '+(listFilters.status===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label><button>검색</button><details><summary>상세 조건</summary><label>시작일<input name=from type=date value="'+esc(listFilters.from)+'"></label><label>종료일<input name=to type=date value="'+esc(listFilters.to)+'"></label><label>담당 수의사<input name=vet value="'+esc(listFilters.vet)+'"></label></details></form><p data-hc-status role="status">'+esc(error)+'</p><div class="hc-list">'+list.map(r=>'<article class="hc-list-card"><button data-open="'+esc(r.id)+'"><b>'+esc(r.patient?.name||'환자')+'</b><span>'+esc(r.date)+' · '+esc(r.clinicalStatus==='complete'?'검토 완료':r.clinicalStatus==='amended'?'검토 후 수정':'작성 중')+'</span><small>'+esc([r.patient?.guardianName,r.patient?.chartNumber,r.veterinarian].filter(Boolean).join(' · '))+'</small></button>'+(edit()?'<button class="hc-delete" data-delete="'+esc(r.id)+'" aria-label="'+esc(r.patient?.name||'환자')+' 건강검진 기록 삭제">삭제</button>':'')+'</article>').join('')+'</div>'+(!list.length&&!error?'<p>건강검진 기록이 없습니다.</p>':'')+(next?'<button data-action="more">더 불러오기</button>':'');root.querySelector('[data-search]').onsubmit=e=>{e.preventDefault();query=e.target.q.value;listFilters={status:e.target.state.value,from:e.target.from.value,to:e.target.to.value,vet:e.target.vet.value};void listOpen();};root.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>void openRecord(b.dataset.open));root.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>void deleteRecord(b.dataset.delete));bind();root.querySelector('[data-action=new]').disabled=!edit();}
 async function deleteRecord(id){
  if(!id||!edit()||busy||pending||aiBusy)return;
  const shown=list.find(r=>r.id===id),name=(item?.id===id?item.patient?.name:shown?.patient?.name)||'선택한 환자';
  if(!g.confirm(name+'의 건강검진 기록을 삭제할까요?'))return;
  const n=epoch;busy=true;root.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=true);status('삭제 중…');
  try{
   if(!deletePending||deletePending.id!==id){const r=item?.id===id?item:(await request('/cases/'+encodeURIComponent(id)+'?view=healthcheck')).item;if(!live(n))return;deletePending={id,body:{revision:r.revision,requestKey:uid(),kind:'case.delete',data:{confirm:true}}};}
   await request('/cases/'+encodeURIComponent(id)+'/events',{method:'POST',body:deletePending.body});if(!live(n))return;
   deletePending=null;clearUndoStorage(false,id);proposalCache.delete(id);if(item?.id===id){clearProposal();reset();}busy=false;await listOpen();status('건강검진 기록을 삭제했습니다.');
  }catch(e){if(live(n)){if(e.status===400||e.status===403||e.status===409)deletePending=null;busy=false;screen==='record'?render():renderList();status('삭제 실패 · '+e.message);}}
  finally{if(live(n)){busy=false;buttons();}}
 }
 async function begin(p={}){if(!await confirmMove())return false;cacheProposal();reset();screen='start';d=blank();if(a.demo)d.patient={sex:p.sex||'unknown',neutered:p.neutered||'unknown'};if(p.entryDate)d.date=p.entryDate;if(p.connectionNote)d.history=p.connectionNote;item={id:'',revision:0,patient_id:p.id||'',patient:p,body:{species:p.species||''}};entry={values:g.ClinicRecordStart.values(p,d),touched:false};renderStart();}
 function renderStart(){g.ClinicRecordStart.mount(root,{kind:'healthcheck',state:entry,patientId:item.patient_id,key:()=>epoch,valid:live,canEdit:edit,request:a.request,pending:()=>!!pending,confirmBack:false,error:()=>error,apply(v,p,options,prior){g.ClinicRecordStart.syncPrior(d,prior,'healthcheck');const pat=g.ClinicRecordStart.patient(v);item.patient={...item.patient,...pat};item.patient_id=p?.id||'';item.body.species=pat.species;d.weight=pat.weight;d.patient={breed:pat.breed,birthDate:pat.birthDate,sex:pat.sex,neutered:pat.neutered,...(!p?{guardianName:pat.guardianName,chartNumber:pat.chartNumber}:{})};dirty=true;},save:()=>save(false,true),back:()=>{reset();void listOpen();}});}
 function readFailure(e,retry){if(!root.querySelector('[data-hc-status]')){const message=document.createElement('p');message.dataset.hcStatus='';message.setAttribute('role','status');root.append(message);}const auth=[401,403].includes(e.status||e.statusCode),missing=(e.status||e.statusCode)===404;status(auth?'기록 조회 권한 또는 로그인 상태를 확인해주세요.':missing?'기록을 찾을 수 없습니다. 목록을 새로고침해주세요.':'기록을 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해주세요.');root.querySelector('[data-read-retry]')?.remove();const anchor=root.querySelector('[data-hc-status]');if(!anchor)return;const button=document.createElement('button');button.type='button';button.dataset.readRetry='';button.textContent=missing?'목록 새로고침':'다시 불러오기';button.onclick=()=>{button.remove();void (missing?listOpen():retry());};anchor.after(button);}
 async function openRecord(id){if(!await confirmMove())return;cacheProposal();const n=++epoch;root.querySelector('[data-read-retry]')?.remove();status('기록 불러오는 중…');try{const r=await request('/cases/'+encodeURIComponent(id)+'?view=healthcheck');if(!live(n))return;if(item?.id!==r.item.id||item?.patient_id!==r.item.patient_id)managementProseSelections.clear();closeFile();fillChoices={};fillChoiceContext='';fillUndo=null;item=r.item;followupBase='record';d=copy(item.body.healthcheckChart);savedBase=copy(d);conflict=null;closeConflict();removed=[];autosavePaused=false;stopAutosave();dirty=false;pending=null;restoreProposal();prior=null;priorList=[];priorNext='';saveMark=item.updated_at?new Date(item.updated_at).toLocaleString('ko-KR'):'';imageCache.clear();photoSelection.clear();labSelection.clear();photoEditor='';historyOpen=true;stepPositions.clear();labSearch={cbc:'',labs:'',urine:'',additional:''};additionalCategory='all';screen='record';step='exams';error='';render();if(d.clinicalStatus!=='complete')resumeDraft();}catch(e){if(live(n))readFailure(e,()=>openRecord(id));}}
 // Only retain DOM bindings when the server confirms the same editable values.
 function sameSavedValue(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameSavedValue(a[k],b[k]));}
 function refreshSavedEditor(){const meta=root.querySelector('.hc-patient-meta');if(meta)meta.textContent=patientDetail(d,item.patient);const state=root.querySelector('[data-save-state]');if(state)state.textContent=dirty?'변경 있음 · 자동 저장 대기':'저장 완료 · '+saveMark;const recordState=root.querySelector('[data-record-state]');if(recordState)recordState.textContent=d.date+' · '+(d.clinicalStatus==='complete'?'검토 완료':d.clinicalStatus==='amended'?'검토 후 수정':'작성 중');refreshProgress();buttons();updateAutoComparison();status(error==='저장 완료'?'':error);}
 const editorControls='input,textarea,select,button,summary';
 function captureEditor(){
  const active=document.activeElement,host=scrollHost(),focus=[...root.querySelectorAll(editorControls)].indexOf(active);
  const disclosures=[...root.querySelectorAll('details')],details=disclosures.map(e=>e.open);
  const focusSummary=active?.tagName==='SUMMARY'?disclosures.indexOf(active.parentElement):-1;
  const caret=typeof active?.selectionStart==='number'?[active.selectionStart,active.selectionEnd,active.selectionDirection]:null;
  return {focus,focusId:focus>=0?active.id:'',focusSummary,details,host,top:host.scrollTop,left:host.scrollLeft,caret,value:caret?active.value:'',textTop:active?.scrollTop||0};
 }
 function trackAutosaveEditor(position){
  let focusMoved=false;
  const onFocus=()=>{focusMoved=true;};
  document.addEventListener('focusin',onFocus);
  return restore=>{
   document.removeEventListener('focusin',onFocus);
   if(!restore)return null;
   const current=captureEditor(),active=document.activeElement;
   const detailsChanged=current.details.length!==position.details.length||current.details.some((open,i)=>open!==position.details[i]);
   // Disabling the controls can blur an input without the user moving focus.
   if(focusMoved||detailsChanged||active&&active!==document.body&&active!==document.documentElement)return current;
   return {...position,details:current.details,host:current.host,top:current.top,left:current.left};
  };
 }
 function restoreEditor(state){
  if(!state)return;
  const disclosures=[...root.querySelectorAll('details')];
  disclosures.forEach((e,i)=>{if(i<state.details.length)e.open=state.details[i];});
  root.querySelectorAll('[data-row] details').forEach(e=>e.dispatchEvent(new Event('toggle')));
  const controls=[...root.querySelectorAll(editorControls)];
  // Comparison controls can appear after the editor is rebuilt, so identified fields use their ID.
  const target=state.focusId?controls.find(e=>e.id===state.focusId)
   :state.focusSummary>=0?disclosures[state.focusSummary]?.querySelector(':scope > summary'):controls[state.focus];
  if(target){
   // A disclosure title is focusable even when its own section is closed.
   const container=target.matches('details > summary')?target.parentElement.parentElement:target.parentElement;
   for(let el=container;el&&el!==root;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;
   target.focus({preventScroll:true});
   if(state.caret&&typeof target.selectionStart==='number'){
    const [start,end,direction]=state.caret;
    const removed=target.value===state.value.trim()?state.value.length-state.value.trimStart().length:0;
    target.setSelectionRange(Math.max(0,start-removed),Math.max(0,end-removed),direction);
   }
   target.scrollTop=state.textTop;
  }
  state.host.scrollTop=state.top;state.host.scrollLeft=state.left;
 }
 async function save(complete=false,start=false,automatic=false){if(complete&&g.CarestepClinicalRights&&!g.CarestepClinicalRights.approve()){status('최종 검토·확정 권한이 필요합니다. 초안 저장은 가능합니다.');return false;}if(busy||!edit()||conflict)return false;if(!complete&&!start&&!saveNeeded())return true;stopAutosave();const invalidInput=inputIssue();if(invalidInput){saveIssue=invalidInput;locateIssue(invalidInput,true);status('저장 전 확인 · '+invalidInput.label+'을 확인해주세요. 입력은 유지됩니다.');return false;}if(complete){const issue=completionIssue();if(issue){saveIssue=issue;locateIssue(issue);status('완료 전 확인이 필요합니다: '+completionIssues().map(x=>x.label).join(', '));return false;}}rememberImport();rememberProposal();const invalid=root.querySelector('[data-vital]:invalid,[data-eye-value]:invalid,[data-radiograph-value]:invalid,[data-exam=radiograph]:invalid');if(invalid){invalid.reportValidity();invalid.focus();return false;}const position=start?null:captureEditor(),n=epoch;let keepEditor=false,photosChanged=false;saveIssue=null;busy=true;status('저장 중…');buttons();const finishAutosave=automatic&&position?trackAutosaveEditor(position):null;try{let again=true;while(again){if(!pending){const chart=copy(d);if(Object.hasOwn(chart,"managementReviewFields"))chart.managementReviewFields=packManagementReviewFields(chart);const uploads=chart.images.filter(im=>im.dataUrl),batch=new Set(uploads.slice(0,4).map(im=>im.id));again=uploads.length>4;chart.images=chart.images.filter(im=>!im.dataUrl||batch.has(im.id));chart.clinicalStatus=again?(d.clinicalStatus==='complete'?'amended':'inProgress'):complete?'complete':d.clinicalStatus;const body=item.id?{revision:item.revision,requestKey:uid(),kind:'healthcheck.chart',data:chart}:{requestKey:uid(),category:'healthcheck',kind:'consult',species:item.body.species,title:'건강검진',healthcheckChart:chart,...(item.patient_id?{patientId:item.patient_id}:{quickPatient:{name:item.patient.name,guardianName:item.patient.guardianName||'',chartNumber:item.patient.chartNumber||''}})};pending={path:'/cases'+(item.id?'/'+item.id+'/events':''),body,complete};}const origin=item.patient?.connectionContext,creating=pending.path==='/cases',pid=item.patient_id;const r=await request(pending.path,{method:'POST',body:pending.body});if(!live(n))return false;if(creating){const connectionSaved=await g.ClinicConnections?.created('healthcheck',r.id,pid,origin);if(connectionSaved?.revision)r.revision=connectionSaved.revision;}if(r.healthcheckChart&&item.id===r.id&&!r.replayed){item={...item,revision:r.revision,body:{...item.body,healthcheckChart:r.healthcheckChart}};}else{const full=await request('/cases/'+r.id+'?view=healthcheck');if(!live(n))return false;item=full.item;}const stored=item.body.healthcheckChart,refs=new Map(stored.images.map(im=>[im.id,im]));d.images=d.images.map(im=>{const ref=refs.get(im.id);if(ref){if(sameSavedValue(im,ref))return im;photosChanged=true;if(im.dataUrl)imageCache.set(im.id,im.dataUrl);return copy(ref);}return im;});complete=pending.complete;pending=null;again=d.images.some(im=>im.dataUrl&&!refs.has(im.id));if(!again){keepEditor=!start&&!importOpen&&!photosChanged&&!!root.querySelector('[data-hc-editor]')&&sameSavedValue({...d,clinicalStatus:stored.clinicalStatus},stored);if(keepEditor)d.clinicalStatus=stored.clinicalStatus;else d=copy(stored);}else status('사진 저장 중 · '+stored.images.length+' / '+d.images.length+'장');}dirty=false;savedBase=copy(d);persistUndo();autosavePaused=false;error=automatic?'자동 저장 완료':'저장 완료';saveMark=new Date().toLocaleTimeString('ko-KR');screen='record';if(start)step='exams';if(a.demo)a.demoEvent?.('saved',{id:item?.id,patientId:item?.patient_id});return true;}catch(e){if(live(n)){autosavePaused=true;saveIssue=complete&&(e.status===400||e.statusCode===400)?completionIssue():null;error='저장 실패 · 입력 유지 · 저장을 다시 누르면 남은 내용부터 이어갑니다. '+e.message;if(e.status===400||e.statusCode===400||e.status===409||e.statusCode===409)pending=null;if(e.status===409||e.statusCode===409){conflict={revision:item.revision};error='다른 사용자가 수정했습니다. 내 입력을 유지했습니다. 최신 기록과 비교해주세요.';}}return false;}finally{const current=live(n),state=finishAutosave?finishAutosave(current&&screen==='record'&&!conflict):position;busy=false;if(current){if(screen==='record'){if(keepEditor&&!conflict)refreshSavedEditor();else render();if(!conflict)restoreEditor(state);}else status(error==='저장 완료'?'':error);}}}
 function render(){if(!d)return;if(a.demo)a.demoEvent?.('context',{id:item?.id,patientId:item?.patient_id});rememberImport();rememberProposal();photoObserver?.disconnect();root.className='hc-record'+(compact?' hc-scrolled':'');root.innerHTML='<section data-hc-editor><div class="hc-sticky"><header class="hc-toolbar"><div><strong>'+esc(item.patient.name)+'</strong><small class="hc-patient-meta">'+esc(patientDetail(d,item.patient))+'</small><small class="hc-patient-identity">'+esc([item.patient.guardianName?'보호자 '+item.patient.guardianName:'',item.patient.chartNumber||item.patient.externalPatientId?'차트 '+(item.patient.chartNumber||item.patient.externalPatientId):''].filter(Boolean).join(' · '))+'</small><span data-record-state>'+esc(d.date)+' · '+(d.clinicalStatus==='complete'?'검토 완료':d.clinicalStatus==='amended'?'검토 후 수정':'작성 중')+'</span></div><div class="hc-main-actions"><details class="hc-linked-tools"><summary>자료·연결 도구</summary><div data-hc-linked-tools></div></details><button data-action="back">목록으로</button>'+(edit()?'<details class="hc-record-menu"><summary>더보기</summary><button data-action="delete" class="hc-delete">기록 삭제</button></details>':'')+'<button data-action="save" class="pt-primary">지금 저장</button><button data-action="print" aria-describedby="hc-report-excluded">'+(dirty?'저장 후 미리보기':'보고서 미리보기')+'</button><small id="hc-report-excluded" data-report-excluded role="status" hidden></small></div></header>'+nav()+'<div class="hc-compact-nav"><select data-compact-nav aria-label="현재 검사 구역">'+steps.map(([k,l])=>'<option value="'+k+'" '+(step===k?'selected':'')+'>'+l+'</option>').join('')+'</select></div><small data-save-state role="status" aria-live="polite">'+esc(busy?'처리 중…':error.startsWith('저장 실패')?'저장 실패 · 입력 유지':dirty?'변경 있음 · 자동 저장 대기':saveMark?'저장 완료 · '+saveMark:'변경 없음 · 저장된 기록')+'</small><span data-current-step-state></span><div class="hc-save-feedback"><p data-hc-status role="status">'+esc(error)+'</p><button type=button data-save-target hidden>확인할 항목으로</button><button type=button data-save-retry hidden>저장 다시 시도</button></div></div>'+(conflict?'<aside class="hc-conflict-banner"><strong>동시 수정 확인 필요 · 내 입력 유지</strong><button data-conflict-load>최신 기록과 비교</button></aside>':'')+(removed.length?'<aside class="hc-undo-banner" role=status>삭제한 '+(removed.at(-1).kind==='labs'?'검사':'사진')+' '+removed.at(-1).rows.length+'개 <button data-undo-remove>삭제 되돌리기</button></aside>':'')+(aiBusy?'<div class="hc-progress" role=status>'+esc(summaryPhaseText())+' · 다른 검사 내용을 확인할 수 있습니다.</div>':'')+(fileQueue.length?'<aside class="hc-import-resume"><span>미반영 검사 파일 '+fileQueue.length+'개 · 반영 전 파일은 이 창에서만 유지됩니다.</span><button data-action="resume-import">파일 검토 이어가기</button></aside>':'')+'<div data-panel></div><div class="hc-step-footer"><details class="hc-input-help"><summary>입력·저장 도움말</summary><p>입력을 멈추면 15초 후 자동 저장합니다. 바로 저장하려면 상단의 ‘지금 저장’을 누르세요. 저장 실패 시 입력은 유지되며 다시 시도할 수 있습니다.</p><p>필요한 검사만 입력하세요. 미검사·결과 대기는 정상으로 처리하지 않습니다. 참고범위가 없는 결과도 원본 대조 완료로 기록할 수 있습니다. 범위 이탈은 화면과 보고서에 붉게 표시됩니다.</p></details><button data-next-step>다음 단계</button></div></section>';const panel=root.querySelector('[data-panel]');if(importOpen){const message=error;importScreen();watchHeader();refreshProgress();status(message);return;}if(step==='exams')renderExams(panel);else if(['cbc','labs','urine','additional'].includes(step))renderLabs(panel);else if(step==='images'||imageStep(step))renderImages(panel);else renderSummary(panel);attachUsage();g.RecordHandoff?.attach(root,{kind:'healthcheck',allowed:()=>edit()&&!busy&&!pending&&!conflict&&!aiBusy,get:()=>({item,chart:d}),apply:chart=>{d=chart;changed();render();}});const linked=root.querySelector('.hc-linked-tools');if(linked)linked.hidden=!linked.querySelector('[data-handoff-import]');
 root.querySelectorAll('[data-field]').forEach(e=>{if(e.dataset.field==='history')return;e.oninput=()=>{d[e.dataset.field]=e.dataset.field==='weight'?(e.value===''?null:Number(e.value)):e.value;changed(!['veterinarian','time'].includes(e.dataset.field));};});root.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{if(b.dataset.step==='images'){photoReturn=step==='images'?photoReturn:step;photoFilter='';}goStep(b.dataset.step);});bind();bindExams();bindExamFields();organizeEditor(panel);const history=root.querySelector('.hc-history');if(history)history.ontoggle=()=>{historyOpen=history.open;};const nextButton=root.querySelector('[data-next-step]');nextButton.hidden=step==='summary';const nextKey=step==='images'?photoReturn:steps[steps.findIndex(([k])=>k===step)+1]?.[0]||'summary';nextButton.textContent=step==='images'?'이전 검사로 돌아가기':'다음: '+steps.find(([k])=>k===nextKey)[1];nextButton.onclick=()=>goStep(nextKey);buttons();refreshProgress();root.querySelector('[data-save-retry]').onclick=()=>void save();watchHeader();status(error==='저장 완료'?'':error);}


 function organizeExams(){
  const summary=root.querySelector('.hc-exam-selector summary');
  if(summary){let chips=root.querySelector('[data-selected-exams]');if(!chips){chips=document.createElement('div');chips.dataset.selectedExams='';chips.className='hc-selected-exams';summary.prepend(chips);}chips.innerHTML='<span>표시 검사</span>'+selectedExams().filter(k=>!imageStep(k)).map(k=>'<span class="hc-exam-chip">'+esc(exams[k])+'</span>').join('');}
  const memo=root.querySelector('[data-exam=physical]');
  if(memo&&!root.querySelector('[data-vitals]')){
   const fields=physicalFields,values=clinicalValues(d.exams.physical,fields),box=document.createElement('section');box.className='hc-vitals';box.dataset.vitals='';
   box.innerHTML='<h3>활력징후·신체검사</h3><div class="hc-vital-fields">'+fields.map(([label,type,precision],i)=>'<label title="'+esc(label)+'">'+physicalCaptions[i]+'<input '+(physicalChoices[i]?'list="hc-physical-'+i+'" ':'')+'type="'+type+'" '+(type==='number'?'min="0" step="'+precision+'" inputmode="decimal"':'maxlength="180"')+' data-vital="'+i+'" aria-label="'+label+'" value="'+esc(values[label]||'')+'" placeholder="'+(type==='number'?'미측정':'선택 또는 직접 입력')+'">'+(physicalChoices[i]?'<datalist id="hc-physical-'+i+'">'+physicalChoices[i].map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist>':'')+'</label>').join('')+'</div>';
   memo.closest('label').before(box);box.append(memo.closest('label'));memo.previousSibling.textContent='기타 신체 소견';memo.value=values.note;
   const update=()=>{const inputs=[...box.querySelectorAll('[data-vital]')];if(inputs.some(e=>!e.validity.valid))return;d.exams.physical=joinClinicalText(Object.fromEntries(inputs.map((e,i)=>[fields[i][0],e.value])),memo.value);changed();};
   box.querySelectorAll('[data-vital]').forEach(e=>e.oninput=update);memo.oninput=update;
  }
 }
 function organizeEditor(panel){panel.querySelectorAll('[data-lab=value],[data-lab=unit],[data-lab=reference],[data-lab=source]').forEach(el=>el.addEventListener('input',()=>{const card=el.closest('[data-row]'),r=d.labs[+card.dataset.row];if(r[el.dataset.lab]!==el.value)markLabEdit(r,el.dataset.lab);r[el.dataset.lab]=el.value;r.confirmed=false;card.querySelector('[data-lab=confirmed]').checked=false;changed();updateLabState(card,r);updateRowComparison(card,r);updateLabTools(panel);}));
  if(step==='exams')organizeExams();if(step==='eyes')bindEyePanel();if(step==='radiograph')bindRadiographPanel();if(['eyes','oral'].includes(step))bindSpecialtyPanel();
  root.querySelectorAll('[data-exam-preview]').forEach(e=>{e.hidden=true;});
  if(['cbc','labs','urine','additional'].includes(step)){
   panel.querySelector('.hc-toolbar')?.classList.add('hc-lab-actions');
   const list=panel.querySelector('.hc-labs');list?.classList.toggle('hc-single-group',list.children.length===1);
   panel.querySelectorAll('[data-row]').forEach(card=>{
    const r=d.labs[+card.dataset.row],fields=[...card.querySelectorAll('[data-lab=name],[data-lab=unit],[data-lab=reference]')];
    const details=card.querySelector('details'),toggle=details.querySelector('summary');toggle.dataset.labSettings='';toggle.textContent='검사 설정';
    const setEditing=()=>{fields.forEach(el=>{const locked=el.dataset.lab==='name'&&!details.open&&!!el.value;el.readOnly=locked;el.tabIndex=locked?-1:0;if(el.dataset.lab==='name'){el.hidden=locked;const text=card.querySelector('[data-lab-name]');text.hidden=!locked;text.textContent=el.value;}});};
    setEditing();details.addEventListener('toggle',setEditing);toggle.onclick=e=>{e.preventDefault();details.open=!details.open;setEditing();};
   });
   panel.querySelectorAll('[data-lab=value],[data-qual-choice]').forEach(el=>el.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;e.preventDefault();
    const inputs=[...panel.querySelectorAll('[data-lab=value],[data-qual-choice]')].filter(x=>!x.hidden&&!x.disabled&&x.getClientRects().length),next=inputs[inputs.indexOf(el)+(e.shiftKey?-1:1)];
    el.blur();if(next){next.focus();if(next.tagName==='INPUT')next.select();}
   }));
  }
 }
 function selectedExams(){return [...new Set([...(d.examSelection||Object.keys(exams)),...Object.keys(d.exams).filter(k=>d.exams[k]),...(d.bcs||d.mcs?['nutrition']:[])])];}
 function bindExams(){root.querySelectorAll('[data-exam-pick]').forEach(e=>e.onchange=()=>{const invalid=root.querySelector('[data-vital]:invalid,[data-eye-value]:invalid,[data-radiograph-value]:invalid,[data-exam=radiograph]:invalid');if(invalid){e.checked=!e.checked;invalid.reportValidity();invalid.focus();return;}const keys=selectedExams();if(!e.checked&&(d.exams[e.dataset.examPick]||e.dataset.examPick==='nutrition'&&(d.bcs||d.mcs))){e.checked=true;status('입력된 소견이 있는 검사는 표시를 유지합니다.');return;}d.examSelection=e.checked?[...new Set([...keys,e.dataset.examPick])]:keys.filter(k=>k!==e.dataset.examPick);changed();root.querySelector('[data-exam-content]').innerHTML=examContent();bindExams();bindExamFields();organizeExams();buttons();});const b=root.querySelector('[data-bcs]'),m=root.querySelector('[data-mcs]');if(b)b.onchange=()=>{d.bcs=b.value?Number(b.value):null;changed();};if(m)m.onchange=()=>{d.mcs=m.value;changed();};}

 function attachMissingLabDefaults(panel){
  const context=item.id+'|'+item.body.species+'|'+d.date;if(fillChoiceContext!==context){fillChoices={};fillUndo=null;fillChoiceContext=context;}
  const launch=document.createElement('button');launch.type='button';launch.dataset.fillDefaultsOpen='';launch.textContent='빈 단위·참고범위 채우기';panel.querySelector('.hc-toolbar>div').append(launch);
  const box=document.createElement('section');box.className='hc-fill-defaults';box.hidden=true;box.setAttribute('aria-label','빈 단위·참고범위 채우기');panel.querySelector('.hc-toolbar').after(box);
  const species=item.body.species,supported=['dog','cat'].includes(species),choices=(step==='urine'?['요검사']:step==='cbc'?['CBC']:step==='labs'?['생화학']:[]).concat(Object.keys(manualExtraPanels).filter(k=>manualExtraPanels[k].tab===step&&extraLabDefaults(k,species).length));
  let plan=null;
  box.innerHTML='<div class="hc-fill-heading"><strong>빈 단위·참고범위 채우기</strong><button type=button data-fill-close>닫기</button></div><p>현재 탭의 빈칸만 채웁니다. 검사 결과와 기존 설정은 유지하며, 실제 검사 장비·측정법에 맞는 기준을 선택하세요.</p><div class="hc-manual-controls"><span>'+esc(species==='dog'?'개':species==='cat'?'고양이':'동물종 확인 필요')+'</span><label>검사 기준<select data-fill-kind><option value="">선택해주세요</option>'+choices.map(k=>'<option value="'+esc(k)+'">'+esc(k==='CBC'?'CBC · ProCyte Dx':k==='생화학'?'CHEM · Catalyst':k)+'</option>').join('')+'</select></label><label data-fill-age-label hidden>CHEM 연령 기준<select data-fill-age><option value="">선택해주세요</option>'+Object.entries(manualAges).map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')+'</select></label></div><div data-fill-preview></div><p data-fill-message role=status></p>';
  const kind=box.querySelector('[data-fill-kind]'),age=box.querySelector('[data-fill-age]'),preview=box.querySelector('[data-fill-preview]'),message=box.querySelector('[data-fill-message]');
  if(fillChoices[step]){kind.value=fillChoices[step].kind;age.value=fillChoices[step].age;}
  const show=()=>{
   plan=null;preview.innerHTML='';message.textContent='';box.querySelector('[data-fill-age-label]').hidden=kind.value!=='생화학';
   if(!supported){message.textContent='개·고양이 외 동물종은 검사 설정에서 직접 입력해주세요.';return;}
   if(!kind.value)return;if(kind.value==='생화학'&&!age.value){message.textContent='CHEM 참고범위의 연령 기준을 선택해주세요.';return;}
   plan=missingLabDefaults(d.labs,kind.value,species,age.value,d.date,step);
   const info=manualExtraPanels[kind.value],basis=[...new Set(plan.items.map(x=>x.basis))];
   preview.innerHTML=(basis.length?'<p class="hc-manual-method">'+basis.map(esc).join(' · ')+'</p>':'')+(info?'<p>'+esc(info.help)+'</p>':'')+(plan.items.length?'<div class="hc-fill-heading"><label><input type=checkbox data-fill-all checked> 채울 항목 전체 선택</label><span>'+plan.items.length+'개 항목</span></div><div class="hc-fill-rows">'+plan.items.map((x,i)=>'<article class="hc-fill-row"><label><input type=checkbox data-fill-pick="'+i+'" checked> <strong>'+esc(x.name)+'</strong></label><span>결과 '+esc(x.value||'미입력')+'</span><div><small>단위</small><span>'+esc(x.unit||'비어 있음')+(x.patch.unit?' → <strong>'+esc(x.patch.unit)+'</strong>':' · 유지')+'</span></div><div><small>참고범위</small><span>'+esc(x.reference||'비어 있음')+(x.patch.reference?' → <strong>'+esc(x.patch.reference)+'</strong>':' · 유지')+'</span></div>'+(x.unitReview?'<small class="hc-fill-warning">기존 참고범위가 이 단위 기준인지 확인해주세요.</small>':'')+'</article>').join('')+'</div><label class="hc-fill-confirm"><input type=checkbox data-fill-confirm> 선택한 검사의 측정법·단위를 확인했습니다.</label><small>기존 출처 뒤에 보완 기준을 기록합니다. 적용한 항목은 대조 완료 표시가 해제되므로 채운 설정을 확인해주세요.</small><button type=button data-fill-apply>선택한 빈칸 채우기</button>':'<p>이 기준으로 채울 수 있는 빈칸이 없습니다. 기존 값은 유지됩니다.</p>')+(plan.skipped.length?'<details class="hc-fill-skipped"><summary>적용 제외 '+plan.skipped.length+'개</summary>'+plan.skipped.map(x=>'<p>'+esc(x.name)+' · '+esc(x.reason)+'</p>').join('')+'</details>':'');
   const picks=()=>[...box.querySelectorAll('[data-fill-pick]')],all=box.querySelector('[data-fill-all]'),sync=()=>{if(all){const n=picks().filter(e=>e.checked).length;all.checked=n===picks().length;all.indeterminate=n>0&&n<picks().length;}buttons();};
   if(all)all.onchange=()=>{picks().forEach(e=>e.checked=all.checked);sync();};picks().forEach(e=>e.onchange=sync);const confirm=box.querySelector('[data-fill-confirm]');if(confirm)confirm.onchange=sync;
   const apply=box.querySelector('[data-fill-apply]');if(apply)apply.onclick=()=>{
    if(!edit()||busy||pending||conflict||aiBusy||!confirm.checked)return;const selected=picks().filter(e=>e.checked).map(e=>plan.items[+e.dataset.fillPick].id);if(!selected.length)return;
    const result=applyMissingLabDefaults(d.labs,plan,selected,item.body.species,d.date);
    if(result.stale){show();message.textContent='검사 내용이 변경되어 다시 불러왔습니다. 적용 항목을 다시 확인해주세요.';return;}
    if(!result.filled)return;fillUndo={context,entries:labDefaultsUndo(d.labs,result.labs)};d.labs=result.labs;changed();error='빈 단위·참고범위 '+result.filled+'개 항목 보완 · 채운 설정을 확인해주세요.';render();root.querySelector('[data-fill-defaults-open]')?.focus({preventScroll:true});
   };sync();
  };
  if(fillUndo?.context===context){const undo=document.createElement('button');undo.type='button';undo.dataset.fillUndo='';undo.textContent='최근 기본값 적용 되돌리기';undo.title='이 기록을 작성하는 동안 최근 적용만 되돌립니다. 이후 직접 수정한 값은 보존합니다.';panel.querySelector('.hc-toolbar>div').append(undo);undo.onclick=()=>{if(!edit()||busy||pending||conflict||aiBusy||fillUndo?.context!==context)return;const result=undoLabDefaults(d.labs,fillUndo.entries);fillUndo=null;if(result.restored){d.labs=result.labs;changed();}error='기본값 '+result.restored+'칸 되돌림'+(result.preserved?' · 이후 수정한 '+result.preserved+'칸 유지':'');render();};}
  launch.onclick=()=>{if(!edit()||busy||pending||conflict||aiBusy)return;box.hidden=false;show();kind.focus();};const remember=()=>{fillChoices[step]={kind:kind.value,age:age.value};show();};kind.onchange=remember;age.onchange=remember;box.querySelector('[data-fill-close]').onclick=()=>{box.hidden=true;plan=null;preview.innerHTML='';launch.focus();};
 }
 function attachManualLabs(panel){
  if(!['cbc','labs','urine','additional'].includes(step))return;const species=item.body.species,supported=['dog','cat'].includes(species),hasRows=d.labs.some(r=>labTab(r)===step),box=document.createElement('details');box.className='hc-manual-entry';box.id='hc-manual-entry';box.open=false;const extraOptions=Object.keys(manualExtraPanels).filter(k=>manualExtraPanels[k].tab===step&&extraLabDefaults(k,species).length);const extraSelector=extraOptions.length?'<label>추가 기본값<select data-manual-extra><option value="">검사 묶음 선택</option>'+extraOptions.map(k=>'<option '+(manualExtra[step]===k?'selected':'')+'>'+esc(k)+'</option>').join('')+'</select></label><button type=button data-manual-extra-add>선택 검사 입력</button>':'';
  box.innerHTML='<summary>직접 검사 입력 · 단위·참고범위 기본값</summary><div class="hc-manual-controls"><span>'+esc(species==='dog'?'개':species==='cat'?'고양이':'동물종 확인 필요')+'</span><label>참고범위<select data-manual-reference><option value="default" '+(manualReference?'selected':'')+'>공개 기본값</option><option value="blank" '+(!manualReference?'selected':'')+'>직접 설정 · 단위만 입력</option></select></label>'+(step==='labs'?'<label>CHEM 연령 기준<select data-manual-age><option value="">선택해주세요</option>'+Object.entries(manualAges).map(([k,v])=>'<option value="'+k+'" '+(manualAge===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>':'')+(step==='cbc'?'<button type=button data-manual-labs="CBC">CBC 직접 입력</button>':step==='labs'?'<button type=button data-manual-labs="생화학">CHEM 직접 입력</button>':step==='urine'?'<button type=button data-manual-labs="요검사">요검사 직접 입력</button>':'')+extraSelector+'</div><div data-manual-extra-preview></div><small>빈 결과 입력표를 추가합니다. 결과·정상 소견은 자동 입력하지 않으며, 기존 검사와 수정한 설정은 유지합니다.</small><details class="hc-manual-sources"><summary>기본값 기준·출처</summary><p>CBC는 IDEXX ProCyte Dx, CHEM은 Catalyst 공개 참고범위입니다. 실제 장비·검사실 기준이 우선하며 검사 설정에서 수정할 수 있습니다. 요검사는 단위와 정성 기준을 제공하며, USG·pH·UPC 등은 임상 상태에 따라 해석합니다. 추가 검사는 선택한 묶음에서 측정법·출처를 확인하세요. 참고범위는 질환 확진이나 치료 목표와 같지 않습니다. 확인일: 2026-11-28.</p>'+Object.entries(manualLabSources).map(([k,url])=>'<a href="'+url+'" target="_blank" rel="noopener">'+({cbc:'CBC 참고범위',chem:'CHEM 참고범위',urine:'요검사 해석 기준'}[k])+'</a>').join(' · ')+'</details><p data-manual-message role=status></p>';
  panel.prepend(box);if(!supported){box.querySelector('[data-manual-message]').textContent='개·고양이 외 동물종은 검사 추가에서 직접 입력해주세요.';box.querySelectorAll('button,select').forEach(e=>e.disabled=true);}
  const showExtra=()=>{const kind=manualExtra[step],info=manualExtraPanels[kind],preview=box.querySelector('[data-manual-extra-preview]'),add=box.querySelector('[data-manual-extra-add]');if(add)add.disabled=!supported||!edit()||!info;if(!info){preview.innerHTML='';return;}const rows=extraLabDefaults(kind,species,manualReference),keys=[...new Set(info.rows.filter(r=>r[species==='dog'?3:4]!==null).map(r=>r[5]))];preview.innerHTML='<p class="hc-manual-method">'+keys.map(k=>esc(extraReferenceSources[k][0])).join(' · ')+'</p><small>'+esc(info.help)+'</small><details><summary>선택한 기본값 확인 · '+rows.length+'항목</summary><div class="hc-manual-preview-scroll"><table><thead><tr><th>검사명</th><th>단위</th><th>참고범위</th></tr></thead><tbody>'+rows.map(r=>'<tr><th>'+esc(r.name)+'</th><td>'+esc(r.unit)+'</td><td>'+esc(r.reference||'직접 입력')+'</td></tr>').join('')+'</tbody></table></div>'+keys.map(k=>'<a href="'+esc(extraReferenceSources[k][1])+'" target="_blank" rel="noopener">'+esc(extraReferenceSources[k][0])+'</a>').join(' · ')+'</details>';};
  box.querySelector('[data-manual-reference]').onchange=e=>{manualReference=e.target.value==='default';showExtra();};const extra=box.querySelector('[data-manual-extra]');if(extra)extra.onchange=e=>{manualExtra[step]=e.target.value;showExtra();};showExtra();const age=box.querySelector('[data-manual-age]');if(age)age.onchange=e=>{manualAge=e.target.value;};
  const applyManual=kind=>{if(!edit()||busy||pending||conflict||!supported)return;if(!kind)return;if(kind==='생화학'&&manualReference&&!manualAge){box.querySelector('[data-manual-message]').textContent='CHEM 참고범위의 연령 기준을 선택해주세요.';age.focus();return;}const result=addManualLabs(d.labs,kind,species,manualAge,manualReference);if(result.labs.length>160){box.querySelector('[data-manual-message]').textContent='검사 결과는 160개 이하로 입력해주세요.';return;}if(!result.added&&!result.filled){box.querySelector('[data-manual-message]').textContent='이미 있는 검사와 설정을 유지했습니다. 검사표에서 결과를 입력하세요.';return;}d.labs=result.labs;labSearch[step]='';labFilters[step]='all';additionalCategory='all';changed();error='직접 입력표 준비 · 새 항목 '+result.added+'개 · 빈 설정 '+result.filled+'개 채움';render();const index=d.labs.findIndex(r=>labTab(r)===step&&!String(r.value||'').trim());if(index>=0)focusLab(index);};box.querySelectorAll('[data-manual-labs]').forEach(b=>b.onclick=()=>applyManual(b.dataset.manualLabs));const addExtra=box.querySelector('[data-manual-extra-add]');if(addExtra)addExtra.onclick=()=>applyManual(manualExtra[step]);
 }
 function renderLabs(panel){const available=step==='urine'?{요검사:templates.요검사}:step==='additional'?extraTemplates:step==='cbc'?{CBC:templates.CBC}:{생화학:templates.생화학};panel.innerHTML=(step==='additional'?'<label class="hc-additional-category">검사 분류<select data-additional-category>'+Object.entries(additionalFamilies).map(([k,v])=>'<option value="'+k+'" '+(additionalCategory===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>':'')+'<div class="hc-toolbar"><div><button data-action="import">전체 검사 파일 가져오기</button><button data-action="addrow">검사 추가</button><select data-template><option value="">빈 검사 항목 묶음 추가</option>'+Object.keys(available).filter(k=>step!=='additional'||additionalCategory==='all'||available[k].some(name=>additionalFamily({name})===additionalCategory)).map(k=>'<option>'+k+'</option>').join('')+'</select></div><small class="hc-entry-hint">결과 입력 후 Enter: 다음 검사 · Shift+Enter: 이전 검사</small></div><div class="hc-lab-tools"><span data-lab-count></span><label class="hc-lab-search">검사명 검색<input type=search data-lab-search value="'+esc(labSearch[step])+'" placeholder="예: CREA, 크레아티닌"></label><label>표시<select data-lab-filter>'+[['all','전체'],['entered','입력한 검사'],['abnormal','참고범위 이탈'],['review','확인 필요'],['waiting','결과 대기']].map(([k,v])=>'<option value="'+k+'" '+(labFilters[step]===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label><button data-select-visible>표시 검사 전체 선택</button><button data-first-review>첫 확인 항목으로</button><span class="hc-lab-bulk" data-lab-bulk hidden><button data-clear-selection>선택 해제</button><button data-confirm-picked>선택 검사 확인 완료</button></span><button data-previous>이전 검사 비교</button></div><div data-prior></div><div class="hc-labs">'+groupedLabs(d.labs).map(g=>({...g,rows:g.rows.filter(({r})=>labTab(r)===step&&visibleLab(r,labFilters[step])&&labMatchesSearch(r,labSearch[step])&&(step!=='additional'||additionalCategory==='all'||additionalFamily(r)===additionalCategory))})).filter(g=>g.rows.length).map(g=>'<section class="hc-lab-group"><h3>'+esc(g.group)+'</h3><div class="hc-lab-heading"><span>검사명</span><span>결과</span><span>단위</span><span>참고범위</span><span>대조·상태</span></div>'+g.rows.filter(({r})=>visibleLab(r,labFilters[step])).map(({r,i})=>labRow(r,i)).join('')+'</section>').join('')+'</div>';bindLabTools(panel);attachManualLabs(panel);attachMissingLabDefaults(panel);simplifyLabEntry(panel);const category=panel.querySelector('[data-additional-category]');if(category)category.onchange=e=>{additionalCategory=e.target.value;redraw();};const labList=panel.querySelector('.hc-labs');if(!labList.children.length){const hasRows=d.labs.some(r=>labTab(r)===step);labList.innerHTML='<div class="hc-lab-empty">'+(hasRows?'현재 표시 조건에 맞는 검사가 없습니다. <button data-clear-lab-filter>전체 검사 보기</button>':'파일 가져오기 또는 직접 입력으로 검사를 추가하세요.')+'</div>';const clear=labList.querySelector('[data-clear-lab-filter]');if(clear)clear.onclick=()=>{labFilters[step]='all';labSearch[step]='';additionalCategory='all';redraw();};}if(step==='additional')panel.insertAdjacentHTML('beforeend','<details class="hc-test-help"><summary>추가 검사 항목 안내</summary><p>필요한 검사만 추가하세요. 호르몬 자극·억제 검사는 채혈 시점별 결과를 구분하며, 단위·참고범위는 검사기관 원본을 입력합니다. 항원·항체 결과는 서로 별도로 기록합니다.</p><a href="https://www.idexx.com/media/filer_public/c7/ed/c7edcef1-b415-4525-a64f-18eb8301e506/ref-lab-inspection-request-form-kr.pdf" target="_blank" rel="noopener">공식 검사 목록 참고</a></details>');panel.querySelector('[data-template]').onchange=e=>{const names=(available[e.target.value]||[]).filter(name=>!d.labs.some(r=>canonicalName(r.name)===canonicalName(name)));if(d.labs.length+names.length>160){status('검사 결과는 160개 이하로 입력해주세요.');return;}labSearch[step]='';labFilters[step]='all';const first=d.labs.length;for(const name of names)d.labs.push(row({group:step==='urine'?'요검사':labGroup({name,group:''}),name,...(labGroup({name})==='혈압'?{unit:'mmHg'}:{})}));changed();render();if(names.length)focusLab(first);else root.querySelector('[data-template]')?.focus({preventScroll:true});};panel.querySelectorAll('[data-qual-choice]').forEach(el=>el.onchange=()=>{const card=el.closest('[data-row]'),r=d.labs[+card.dataset.row],input=card.querySelector('[data-lab=value]');if(el.value==='__custom'){input.hidden=false;input.focus();return;}if(r.value!==el.value)markLabEdit(r,'value');r.value=el.value;input.value=r.value;input.hidden=true;r.confirmed=false;card.querySelector('[data-lab=confirmed]').checked=false;updateLabState(card,r);updateRowComparison(card,r);changed();updateLabTools(panel);buttons();});panel.querySelectorAll('[data-lab]').forEach(el=>el.onchange=()=>{const r=d.labs[+el.closest('[data-row]').dataset.row];const next=el.type==='checkbox'?el.checked:el.value;if(r[el.dataset.lab]!==next)markLabEdit(r,el.dataset.lab);r[el.dataset.lab]=next;if(el.dataset.lab==='name'&&['기타 혈액검사','기타 검사'].includes(r.group)){const group=labGroup({...r,group:''});if(group!=='기타 검사')r.group=group;}if(el.dataset.lab!=='confirmed')r.confirmed=false;changed();const card=el.closest('[data-row]');card.querySelector('[data-lab=confirmed]').checked=r.confirmed;updateLabState(card,r);updateRowComparison(card,r);updateLabTools(panel);buttons();if(['group','name'].includes(el.dataset.lab))redraw();});panel.querySelectorAll('[data-lab-waiting]').forEach(b=>b.onclick=()=>{const r=d.labs[+b.dataset.labWaiting];if(!edit()||busy||r.value&&!waiting(r.value))return;markLabEdit(r,'value');r.value='결과 대기';r.confirmed=false;changed();redraw();});panel.querySelectorAll('[data-remove-row]').forEach(b=>b.onclick=()=>{removal('labs',[d.labs[+b.dataset.removeRow].id]);});}


 function simplifyLabEntry(panel){
  const manual=panel.querySelector('.hc-manual-entry'),toolbar=panel.querySelector('.hc-toolbar'),launch=document.createElement('div');
  launch.className='hc-lab-start';launch.innerHTML='<button type=button data-manual-open aria-controls="hc-manual-entry" aria-expanded="false">직접 입력</button>';
  panel.prepend(launch);launch.prepend(panel.querySelector('[data-action=import]'));manual.after(toolbar);
  const extra=document.createElement('div');extra.className='hc-manual-custom';extra.append(panel.querySelector('[data-action=addrow]'),panel.querySelector('[data-template]'));manual.querySelector('[data-manual-extra-preview]').before(extra);
  const toggle=launch.querySelector('[data-manual-open]');manual.hidden=true;toggle.onclick=()=>{manual.hidden=false;manual.open=!manual.open;};manual.addEventListener('toggle',()=>{manual.hidden=!manual.open;toggle.setAttribute('aria-expanded',String(manual.open));});
  const hasRows=d.labs.some(r=>labTab(r)===step);panel.querySelector('.hc-lab-tools').hidden=!hasRows;
  const fill=panel.querySelector('[data-fill-defaults-open]');if(fill)fill.hidden=!hasRows;
  const category=panel.querySelector('.hc-additional-category');if(category)category.hidden=!hasRows;
  if(step==='additional')attachExtraFinder(panel,launch,manual,toggle);
 }
 function attachExtraFinder(panel,launch,manual,toggle){
  const species=item.body.species,select=manual.querySelector('[data-manual-extra]'),finder=document.createElement('section');
  const kinds=select?[...select.options].map(o=>o.value).filter(Boolean):[],popular=['심장표지자','갑상선','감염성 검사'];
  const aliases={'심장표지자':'BNP proBNP 트로포닌 troponin 심장','갑상선':'thyroid 호르몬','Free T4 · 평형투석(ED)':'갑상선 thyroid 호르몬','기초 Cortisol':'코르티솔 코티솔 부신 호르몬','ACTH 자극검사':'코르티솔 코티솔 부신 호르몬','LDDST':'저용량 덱사메타손 억제 코르티솔 코티솔 부신 호르몬','감염성 검사':'사상충 백혈병 면역결핍'};
  const norm=v=>String(v).toLowerCase().replace(/[\s·()\-]/g,'');let expanded=false;
  finder.className='hc-extra-finder';finder.setAttribute('aria-label','추가할 검사 찾기');
  finder.innerHTML='<div class="hc-extra-search"><label>검사 찾아 추가<input type="search" data-extra-search placeholder="심장, BNP, 트로포닌, T4, 사상충" autocomplete="off"></label><button type="button" data-extra-clear>검색 지우기</button></div><div class="hc-extra-results" data-extra-results></div><div class="hc-extra-footer"><span data-extra-count role="status"></span><button type="button" data-extra-all aria-expanded="false">전체 검사 묶음 보기</button><button type="button" data-extra-custom>목록에 없는 검사 직접 추가</button></div>';
  launch.after(finder);const search=finder.querySelector('[data-extra-search]'),results=finder.querySelector('[data-extra-results]'),all=finder.querySelector('[data-extra-all]');
  const openManual=()=>{manual.hidden=false;manual.open=true;toggle.setAttribute('aria-expanded','true');};
  const show=()=>{const q=norm(search.value),matches=kinds.filter(k=>!q||norm(k+' '+aliases[k]+' '+extraLabDefaults(k,species).map(r=>r.name).join(' ')).includes(q)),shown=q||expanded?matches:popular.filter(k=>matches.includes(k));
   results.innerHTML=shown.map(k=>'<button type="button" data-extra-kind="'+esc(k)+'"><strong>'+esc(k)+'</strong><span>'+esc(extraLabDefaults(k,species).map(r=>r.name).join(' · '))+'</span></button>').join('')||'<p>일치하는 검사 묶음이 없습니다. 검사명을 바꾸거나 직접 추가하세요.</p>';
   finder.querySelector('[data-extra-count]').textContent=q?'검색 결과 '+matches.length+'개':expanded?'전체 '+kinds.length+'개':'자주 찾는 검사';
   all.hidden=!!q;all.textContent=expanded?'자주 찾는 검사만 보기':'전체 검사 묶음 보기 · '+kinds.length;all.setAttribute('aria-expanded',String(expanded));
   results.querySelectorAll('[data-extra-kind]').forEach(b=>b.onclick=()=>{if(!edit()||busy||pending||conflict||aiBusy)return;openManual();select.value=b.dataset.extraKind;select.dispatchEvent(new Event('change'));const preview=manual.querySelector('[data-manual-extra-preview] details');if(preview)preview.open=true;manual.scrollIntoView({block:'nearest'});manual.querySelector('[data-manual-extra-add]').focus({preventScroll:true});});buttons();
  };
  search.oninput=show;finder.querySelector('[data-extra-clear]').onclick=()=>{search.value='';show();search.focus();};all.onclick=()=>{expanded=!expanded;show();};
  finder.querySelector('[data-extra-custom]').onclick=()=>{if(!edit()||busy||pending||conflict||aiBusy)return;openManual();manual.querySelector('[data-action=addrow]').click();};show();
 }
 function bindLabTools(panel){panel.querySelector('[data-select-visible]').onclick=()=>{if(!edit()||busy)return;panel.querySelectorAll('[data-lab-pick]').forEach(e=>{const r=d.labs[+e.dataset.labPick];if(reviewableLab(r)){labSelection.add(r.id);e.checked=true;}});updateLabTools(panel);buttons();};panel.querySelector('[data-clear-selection]').onclick=()=>{labSelection.clear();panel.querySelectorAll('[data-lab-pick]').forEach(e=>e.checked=false);updateLabTools(panel);buttons();};attachWorkflow(panel,'healthcheck-lab-profile');const tools=panel.querySelector('.hc-lab-tools'),extra=document.createElement('details');extra.className='hc-lab-more';extra.open=false;extra.innerHTML='<summary>검사 도구·서식</summary><div class="hc-lab-more-controls"></div>';const body=extra.querySelector('div');for(const selector of ['[data-select-visible]','[data-first-review]','[data-previous]','.hc-workflow']){const el=panel.querySelector(selector);if(el)body.append(el);}const toolbar=panel.querySelector('.hc-toolbar');toolbar.classList.add('hc-lab-actions');const hint=toolbar.querySelector('.hc-entry-hint');if(hint)body.append(hint);toolbar.append(tools,extra);updateLabTools(panel);panel.querySelectorAll('[data-lab-pick]').forEach(e=>e.onchange=()=>{const id=d.labs[+e.dataset.labPick].id;e.checked?labSelection.add(id):labSelection.delete(id);updateLabTools(panel);buttons();});const search=panel.querySelector('[data-lab-search]'),searchNow=e=>{if(e.isComposing)return;const caret=[e.target.selectionStart,e.target.selectionEnd];labSearch[step]=e.target.value;redraw();const current=root.querySelector('[data-lab-search]');current?.focus({preventScroll:true});if(current&&caret[0]!==null)current.setSelectionRange(...caret);};search.oninput=searchNow;search.addEventListener('compositionend',searchNow);panel.querySelector('[data-lab-filter]').onchange=e=>{labFilters[step]=e.target.value;redraw();};panel.querySelector('[data-first-review]').onclick=()=>{const i=d.labs.findIndex(r=>labTab(r)===step&&needsReview(r));if(i<0){status('확인 필요한 검사 결과가 없습니다.');return;}labFilters[step]='all';labSearch[step]='';additionalCategory='all';render();const el=root.querySelector('[data-row="'+i+'"]');el?.scrollIntoView({block:'center'});el?.querySelector('[data-lab=value]')?.focus();};panel.querySelector('[data-confirm-picked]').onclick=()=>{if(!edit()||busy)return;const selected=[...panel.querySelectorAll('[data-lab-pick]:checked')].map(e=>+e.dataset.labPick).filter(i=>reviewableLab(d.labs[i]));if(!selected.length){status('원본과 대조한 검사를 선택해주세요.');return;}for(const i of selected)if(reviewableLab(d.labs[i])){markLabEdit(d.labs[i],'confirmed');d.labs[i].confirmed=true;labSelection.delete(d.labs[i].id);}changed();render();};panel.querySelector('[data-previous]').onclick=()=>void loadPriorList();if(prior||priorList.length||priorNext)showPrior(panel);}
 function updateLabTools(panel){const rows=d.labs.filter(r=>labTab(r)===step),count=panel.querySelector('[data-lab-count]');if(count)count.textContent=workflowState(d,step);const bulk=panel.querySelector('[data-lab-bulk]');if(bulk)bulk.hidden=!labSelection.size;const b=panel.querySelector('[data-confirm-picked]');if(b){const n=[...panel.querySelectorAll('[data-lab-pick]:checked')].filter(e=>reviewableLab(d.labs[+e.dataset.labPick])).length;b.textContent=n?'표시된 선택 '+n+'개 확인 완료':'검사 선택 후 확인 완료';}panel.querySelectorAll('[data-lab-pick]').forEach(e=>{const usable=reviewableLab(d.labs[+e.dataset.labPick]);e.setAttribute('aria-description',usable?'원본 또는 변경한 설정을 확인한 뒤 선택하세요.':'결과 입력 후 대조할 수 있습니다.');});}
 async function loadPriorList(more=false){if(priorBusy||!item.patient_id){status(item.patient_id?'이전 검사 조회 중…':'등록 환자를 연결하면 이전 검사를 비교할 수 있습니다.');return;}const n=epoch,id=item.id;priorBusy=true;try{const r=await request('/healthcheck?'+new URLSearchParams({patientId:item.patient_id,to:d.date,...(more&&priorNext?{cursor:priorNext}:{})}));if(!live(n)||item.id!==id)return;priorList=(more?priorList:[]).concat((r.items||[]).filter(x=>x.id!==id&&x.date<d.date));priorNext=r.next||'';showPrior(root.querySelector('[data-panel]'),true);status(priorList.length?'비교할 이전 검사를 선택해주세요.':priorNext?'더 불러오기를 눌러 이전 검사를 확인하세요.':'이전 검사 기록이 없습니다.');}catch(e){if(live(n))status('이전 검사 조회 실패 · '+e.message);}finally{priorBusy=false;}}
 async function ensurePrior(){
  if(!d.comparisonRecordId){prior=null;return null;}if(prior?.id===d.comparisonRecordId&&prior.chart.date<d.date)return prior;
  const n=epoch,id=d.comparisonRecordId,patientId=item.patient_id;if(!patientId)throw Error('등록 환자의 이전 검사만 연결할 수 있습니다.');
  const r=await request('/cases/'+encodeURIComponent(id)+'?view=healthcheck');
  if(!live(n)||d.comparisonRecordId!==id||item.patient_id!==patientId)throw Error('검사 연결이 변경됐습니다.');
  if(r.item.patient_id!==patientId||r.item.body.species!==item.body.species||r.item.body.healthcheckChart.date>=d.date)throw Error('현재 검사일보다 앞선 같은 환자의 검사를 선택해주세요.');
  prior={id,chart:r.item.body.healthcheckChart};return prior;
 }
 function showPrior(panel,choose=false){const box=panel?.querySelector('[data-prior]');if(!box)return;const options=[...priorList];if(prior&&!options.some(x=>x.id===prior.id))options.unshift({id:prior.id,date:prior.chart.date,veterinarian:prior.chart.veterinarian});
  box.innerHTML='<label>이전 검사 · AI·보고서에 함께 반영<select data-prior-id><option value="">연결 안 함</option>'+options.map(x=>'<option value="'+esc(x.id)+'" '+(d.comparisonRecordId===x.id?'selected':'')+'>'+esc(x.date+' · '+(x.veterinarian||'담당 미입력'))+'</option>').join('')+'</select></label>'+(d.comparisonRecordId&&!prior?'<p>저장된 비교 검사 · <button data-prior-load>다시 확인</button> <button data-prior-clear>연결 해제</button></p>':'')+(priorNext?'<button data-prior-more>이전 검사 더 불러오기</button>':'')+(prior&&!choose?'<p>비교 검사일 '+esc(prior.chart.date)+' · 이번 결과와 구분하여 반영합니다.</p>'+(['cbc','labs','urine','additional'].includes(step)?'<details class="hc-prior-details"><summary>이전 검사 전체 보기</summary><div class="hc-compare-table">'+printLabs(prior.chart.labs.filter(r=>labTab(r)===step))+'</div></details>':''):'');
  panel.querySelectorAll('[data-row]').forEach(card=>updateRowComparison(card,d.labs[+card.dataset.row]));const clear=()=>{prior=null;d.comparisonRecordId='';changed();showPrior(panel,true);};const clearButton=box.querySelector('[data-prior-clear]');if(clearButton)clearButton.onclick=clear;
  const reload=box.querySelector('[data-prior-load]');if(reload)reload.onclick=async()=>{try{await ensurePrior();showPrior(panel);}catch(err){status(err.message);}};
  if(priorNext)box.querySelector('[data-prior-more]').onclick=()=>void loadPriorList(true);
  box.querySelector('[data-prior-id]').onchange=async e=>{if(!e.target.value){clear();return;}const old=d.comparisonRecordId||'',id=e.target.value,n=epoch;d.comparisonRecordId=id;prior=null;changed();try{await ensurePrior();if(live(n))showPrior(panel);}catch(err){if(live(n)&&d.comparisonRecordId===id){d.comparisonRecordId=old;prior=null;showPrior(panel);status('이전 검사 조회 실패 · '+err.message);}}};
 }


 function labRow(r,i){const qualitative=/심장사상충|HEARTWORM|FELV|FIV/i.test(r.name),choices=['','음성','양성','판정 보류'],custom=!choices.includes(r.value);return '<article data-row="'+i+'" class="hc-lab hc-lab-compact '+(outsideRange(r)?'hc-lab-abnormal ':'')+(qualitative?'hc-qualitative':'')+'"><label><span class="hc-cell-label">검사명</span><input type=checkbox data-lab-pick="'+i+'" '+(labSelection.has(r.id)?'checked':'')+' aria-label="'+esc(r.name)+' 일괄 대조 대상 선택"><span class="hc-lab-name" data-lab-name title="'+esc(r.originalName||r.name)+'">'+esc(r.name)+'</span><input aria-label="검사명" data-lab="name" value="'+esc(r.name)+'"></label>'+['value','unit','reference'].map((k,j)=>'<label><span class="hc-cell-label">'+['결과','단위','참고범위'][j]+'</span>'+(k==='value'&&qualitative?'<select data-qual-choice aria-label="결과 선택">'+choices.map((v,n)=>'<option value="'+v+'" '+(r.value===v?'selected':'')+'>'+(['미검사','음성','양성','판정 보류'][n])+'</option>').join('')+'<option value="__custom" '+(custom?'selected':'')+'>직접 입력</option></select>':'')+'<input '+(qualitative&&k==='value'&&!custom?'hidden ':'')+'aria-label="'+['결과','단위','참고범위'][j]+'" data-lab="'+k+'" value="'+esc(r[k])+'"></label>').join('')+'<div class="hc-lab-check"><label class="hc-check"><input type="checkbox" data-lab="confirmed" '+(r.confirmed?'checked':'')+'>'+ ('<span data-lab-review-label>'+esc(r.confirmed?labReviewLabel(r):'확인 완료')+'</span>')+'</label><span data-range>'+esc(labDisplayStatus(r))+'</span></div><details><summary>상세</summary>'+'<button data-lab-waiting="'+i+'" '+(r.value&&!waiting(r.value)?'disabled':'')+'>결과 대기로 표시</button><label>분류<select data-lab="group">'+labGroups.map(g=>'<option '+(labGroup(r)===g?'selected':'')+'>'+g+'</option>').join('')+'</select></label><label>검사실·장비<input data-lab="source" value="'+esc(r.source)+'"></label><small>원본 검사명 '+esc(r.originalName||r.name)+' · 원본 검사일 '+esc(r.date||'직접 입력')+'</small><button data-remove-row="'+i+'">삭제</button></details>'+rowComparison(r)+'</article>';}
 function specialtyChoices(kind){return '<label class="hc-specialty-choice">소견 빠른 입력<select data-specialty-choice="'+kind+'"><option value="">소견 선택 · 직접 작성 가능</option>'+examChoices[kind].map(v=>'<option>'+v+'</option>').join('')+'</select></label><p data-specialty-status role=status></p><div data-specialty-compare hidden></div>';}
 function specialtyReferences(kind){
  const refs=g.RecordHandoff?.references(d,kind)||[];return refs.length?'<details class="hc-specialty-references"><summary>연결한 기록·과거 참고 '+refs.length+'건</summary><p>원본 참고 자료입니다. 현재 검사값과 구분해 확인하세요.</p>'+refs.map(r=>'<article><strong>'+esc(r.date)+' · '+(kind==='ophthalmic'?'안과기록':'치과기록')+(r.date!==d.date?' · 검사일 다름':'')+'</strong><p>'+esc(r.lines.join('\n'))+'</p></article>').join('')+'</details>':'';
 }
 function oralPanel(){return '<div class="hc-specialty-heading"><h3>구강·치아 검사</h3><button type=button data-dental-import>치과기록 불러오기</button></div>'+(!item.patient_id?'<p class="hc-field-help">등록 환자와 연결하면 기존 치과기록을 가져올 수 있습니다.</p>':'')+specialtyReferences('dental')+specialtyChoices('oral')+'<label>구강·치아 소견<textarea data-exam=oral rows=4 maxlength=4000 placeholder="관찰·검사·처치 소견">'+esc(d.exams.oral||'')+'</textarea></label>';}
 function bindSpecialtyPanel(){
  const kind=step,b=root.querySelector(kind==='eyes'?'[data-eye-import]':'[data-dental-import]');
  b.onclick=()=>{if(!item.patient_id||!item.id||!edit()||busy||pending||conflict||aiBusy)return;const invalid=root.querySelector('[data-eye-value]:invalid');if(invalid){invalid.reportValidity();invalid.focus();return;}g.ClinicConnections?.importInto({kind:'healthcheck',sourceKind:kind==='eyes'?'ophthalmic':'dental',allowed:()=>edit()&&!busy&&!pending&&!conflict&&!aiBusy,get:()=>({item,chart:d}),apply:chart=>{d=chart;changed();render();}});};
  const choice=root.querySelector('[data-specialty-choice]');choice.onchange=()=>{
   if(!edit()||busy||pending||conflict||aiBusy)return;const invalid=root.querySelector('[data-eye-value]:invalid');if(invalid){invalid.reportValidity();invalid.focus();choice.value='';return;}const value=choice.value,memo=root.querySelector('[data-exam="'+kind+'"]'),message=root.querySelector('[data-specialty-status]');choice.value='';if(!value)return;
   const compare=root.querySelector('[data-specialty-compare]');compare.hidden=true;compare.replaceChildren();
   const before=memo.value,lines=before.split('\n'),normal='특이 소견 없음',isConflict=value===normal&&before.trim()||value!==normal&&lines.some(x=>x.trim()===normal);
   if(lines.some(x=>x.trim()===value)){message.textContent='이미 입력한 소견입니다.';return;}
   const applyText=next=>{if(next.length>4000){message.textContent='소견이 4,000자를 넘습니다. 기존 입력은 유지했습니다.';return false;}memo.value=next;memo.dispatchEvent(new Event('input',{bubbles:true}));return true;};
   if(isConflict){
    const replaceable=line=>value===normal?examChoices[kind].filter(x=>x!==normal).includes(line.trim()):line.trim()===normal;
    let source=false;const kept=lines.filter(line=>{if(/^\[/.test(line.trim()))source=true;return source||!replaceable(line);});
    const next=[kept.join('\n'),value].filter(Boolean).join('\n');
    compare.hidden=false;compare.innerHTML='<div class="hc-specialty-comparison"><div><strong>기존 내용</strong><p>'+esc(before)+'</p></div><div><strong>선택 후 내용</strong><p>'+esc(next)+'</p></div></div><p>직접 작성한 설명과 연결한 기록은 유지됩니다. 남는 설명이 선택한 소견과 맞는지 확인하세요.</p><button type=button data-specialty-accept>비교한 내용 반영</button> <button type=button data-specialty-cancel>기존 내용 유지</button>';
    message.textContent='기존 소견과 다른 내용입니다. 비교 후 선택해주세요.';
    compare.querySelector('[data-specialty-cancel]').onclick=()=>{compare.hidden=true;compare.replaceChildren();message.textContent='기존 내용을 유지했습니다.';};
    compare.querySelector('[data-specialty-accept]').onclick=()=>{if(!edit()||busy||pending||conflict||aiBusy)return;const invalid=root.querySelector('[data-eye-value]:invalid');if(invalid){invalid.reportValidity();invalid.focus();return;}if(memo.value!==before){compare.hidden=true;compare.replaceChildren();message.textContent='비교 중 입력이 변경되었습니다. 소견을 다시 선택해주세요.';return;}if(applyText(next)){compare.hidden=true;compare.replaceChildren();message.textContent='선택한 소견을 반영했습니다. 직접 작성한 내용은 유지했습니다.';}};
    return;
   }
   if(applyText([before,value].filter(Boolean).join('\n')))message.textContent='선택한 소견을 추가했습니다.';
  };
 }
 function radiographPanel(){
  const species=item.body.species,keys=radiographKeys(species),v=radiographValues(d.exams.radiograph,species);
  if(!keys.length)return '<p class="hc-field-help">개의 VHS·VLAS, 고양이의 VHS·CTR 입력은 환자 동물종 등록 후 사용할 수 있습니다.</p>'+examField('radiograph',exams.radiograph,d.exams.radiograph);
  return '<h3>심장 크기 측정 · '+(species==='dog'?'개':'고양이')+'</h3><div class="hc-radiograph-grid">'+keys.map(k=>{const m=radiographMetrics[k];return '<section class="hc-radiograph-metric"><h4>'+m.title+'</h4><label>측정값 · '+m.unit+'<input type="number" min="'+(k==='CTR'?'0.01':'0.1')+'" max="'+m.max+'" step="'+m.step+'" inputmode="decimal" data-radiograph-value="'+k+'" aria-label="'+k+' 측정값" value="'+esc(v.values[k])+'" placeholder="미측정"></label><label>참고범위·기준<input data-radiograph-reference="'+k+'" aria-label="'+k+' 참고범위·기준" maxlength="240" value="'+esc(v.references[k])+'" placeholder="환자에 맞는 기준 직접 입력"></label>'+(k==='CTR'?'<small>VD 영상의 최대 심장 너비 ÷ 같은 높이의 흉곽 너비. 65%는 0.65로 입력합니다. 면적비 CTR 기준과 다릅니다.</small>':'<small>v = 척추 단위. 품종별 기준이 있으면 참고범위·기준을 수정하세요.</small>')+'</section>';}).join('')+'</div><p class="hc-field-help">성체 문헌 기준입니다. 성장기·품종·촬영 자세와 호흡에 따라 달라지며, 정상/이상을 자동 판정하지 않습니다. 측정한 값만 보고서에 표시합니다.</p><details class="hc-specialty-references"><summary>측정 기준·참고문헌</summary><p>'+(species==='dog'?'<a href="https://pubmed.ncbi.nlm.nih.gov/7751220/" target="_blank" rel="noopener noreferrer">VHS · Buchanan &amp; Bücheler, 1995</a><br><a href="https://pubmed.ncbi.nlm.nih.gov/32621373/" target="_blank" rel="noopener noreferrer">VLAS · Vezzosi 등, 2020</a>':'<a href="https://pubmed.ncbi.nlm.nih.gov/10649755/" target="_blank" rel="noopener noreferrer">VHS · Litster &amp; Buchanan, 2000</a><br><a href="https://vet.osu.edu/sites/default/files/documents/2013BookOfAbstracts.pdf#page=81" target="_blank" rel="noopener noreferrer">CTR · Wetli·Schober·Drost, 2013 연구 초록</a><br>CTR 0.77은 해당 연구에서 비교한 경계값이며 건강 성묘의 정상 참고구간으로 간주하지 않습니다. 성장기 고양이는 성묘 기준을 그대로 적용하지 마세요.')+'</p></details><label>방사선 소견·추가 설명<textarea data-exam="radiograph" rows="4" maxlength="4000">'+esc(v.note)+'</textarea></label><p data-radiograph-status role="status"></p>';
 }
 function bindRadiographPanel(){
  const inputs=[...root.querySelectorAll('[data-radiograph-value]')];if(!inputs.length)return;
  const refs=[...root.querySelectorAll('[data-radiograph-reference]')],memo=root.querySelector('[data-exam=radiograph]'),message=root.querySelector('[data-radiograph-status]');
  const update=()=>{if(!edit()||busy||pending||conflict||aiBusy)return;
   memo.setCustomValidity('');if(inputs.some(e=>!e.validity.valid)){message.textContent='측정값을 확인해주세요. CTR은 0~1 사이의 비율로 입력합니다.';return;}
   try{d.exams.radiograph=radiographText(item.body.species,Object.fromEntries(inputs.map(e=>[e.dataset.radiographValue,e.value])),Object.fromEntries(refs.map(e=>[e.dataset.radiographReference,e.value])),memo.value);message.textContent='';changed();}
   catch(error){memo.setCustomValidity(error.message);message.textContent=error.message;}
  };[...inputs,...refs,memo].forEach(e=>e.oninput=update);
 }
 function eyePanel(){
  const defs=eyeTests.flatMap(([name,unit])=>['우안 OD','좌안 OS'].map(side=>[side+' · '+name,unit?'number':'select',unit])),values=clinicalValues(d.exams.eyes,defs);
  const options=value=>['',...eyeResponses,...(value&&!eyeResponses.includes(value)?[value]:[])].map(v=>'<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(v||'미입력')+'</option>').join('');
  return '<div class="hc-specialty-heading"><h3>안과 검사</h3><button type="button" data-eye-import>안과기록 불러오기</button></div>'+(!item.patient_id?'<p class="hc-field-help">등록 환자와 연결하면 기존 안과기록을 가져올 수 있습니다.</p>':'')+specialtyReferences('ophthalmic')+'<details class="hc-bilateral"><summary>신경반응 빠른 입력</summary><p>확인한 반응만 선택해 양안의 빈칸에 넣습니다. 기존 반응과 측정값은 유지됩니다.</p><div class="hc-bilateral-picks">'+eyeTests.slice(2).map(([name],i)=>'<label class="hc-check"><input type=checkbox data-eye-bilateral-pick="'+(i+2)+'">'+name.split(' · ')[0]+'</label>').join('')+'</div><div class="hc-specialty-heading"><select data-eye-bilateral-response aria-label="양안에 적용할 반응"><option value="">반응 선택</option>'+eyeResponses.map(v=>'<option>'+v+'</option>').join('')+'</select><button type=button data-eye-bilateral-apply disabled>선택한 반응의 빈칸에 적용</button></div><p data-eye-bilateral-status role=status></p></details><div class="hc-eye-grid"><div class="hc-eye-heading"><strong>검사 항목</strong><strong>우안 OD</strong><strong>좌안 OS</strong></div>'+eyeTests.map(([name,unit],i)=>'<div class="hc-eye-row"><strong>'+name+(unit?' · '+unit:'')+'</strong>'+['우안 OD','좌안 OS'].map((side,j)=>{const label=side+' · '+name,value=values[label]||'';return '<label><span>'+side+'</span>'+(unit?'<input type="number" min="0" step="0.1" inputmode="decimal" data-eye-value="'+(i*2+j)+'" aria-label="'+label+'" value="'+esc(value)+'" placeholder="미측정">':'<select data-eye-value="'+(i*2+j)+'" aria-label="'+label+'">'+options(value)+'</select>')+'</label>';}).join('')+'</div>').join('')+'</div>'+specialtyChoices('eyes')+'<label>안과 소견·추가 검사<textarea data-exam="eyes" rows="4" maxlength="4000" placeholder="관찰 소견·검사 방법·추가 설명">'+esc(values.note)+'</textarea></label>';
 }
 function bindEyePanel(){
  const inputs=[...root.querySelectorAll('[data-eye-value]')],memo=root.querySelector('[data-exam=eyes]'),labels=eyeLabels();
  const update=()=>{if(inputs.some(e=>!e.validity.valid))return;d.exams.eyes=joinClinicalText(Object.fromEntries(inputs.map((e,i)=>[labels[i],e.value!==''?e.value+(eyeTests[Math.floor(i/2)][1]?' '+eyeTests[Math.floor(i/2)][1]:''):''])),memo.value);changed();};
  inputs.forEach(e=>e.oninput=update);memo.oninput=update;
  root.querySelectorAll('[data-eye-bilateral-pick],[data-eye-bilateral-response]').forEach(e=>e.onchange=()=>buttons());
  root.querySelector('[data-eye-bilateral-apply]').onclick=()=>{
   if(!edit()||busy||pending||conflict||aiBusy)return;const invalid=root.querySelector('[data-eye-value]:invalid');if(invalid){invalid.reportValidity();invalid.focus();return;}const response=root.querySelector('[data-eye-bilateral-response]').value;if(!response)return;let count=0;
   root.querySelectorAll('[data-eye-bilateral-pick]:checked').forEach(e=>{const i=Number(e.dataset.eyeBilateralPick);for(const index of [i*2,i*2+1])if(inputs[index].value===''){inputs[index].value=response;count++;}e.checked=false;});
   if(count)update();buttons();root.querySelector('[data-eye-bilateral-status]').textContent=count?count+'개 빈칸에 반영했습니다. 기존 값은 유지했습니다.':'선택한 반응에는 빈칸이 없습니다. 기존 값은 유지했습니다.';
  };
 }
 function renderImages(panel){
  const dedicated=imageStep(step)?step:'',dedicatedKind=photoKindForStep(dedicated);if(dedicated)photoKind=dedicatedKind;const shown=d.images.map((im,i)=>({im,i})).filter(({im})=>dedicated?im.kind===dedicatedKind:!photoFilter||im.kind===photoFilter);
  for(const id of photoSelection)if(!d.images.some(im=>im.id===id))photoSelection.delete(id);
  panel.innerHTML=(dedicated?'<div class="hc-photo-navigation"><button data-step="images">전체 첨부사진 관리</button></div>':'')+(dedicated?'<div class="hc-imaging-notes">'+(dedicated==='radiograph'?radiographPanel():dedicated==='eyes'?eyePanel():dedicated==='oral'?oralPanel():examField(dedicated,exams[dedicated],d.exams[dedicated]))+'</div>':'')+'<div class="hc-toolbar"><label '+(dedicated?'hidden':'')+'>사진 종류<select data-image-kind>'+Object.entries(kinds).map(([k,v])=>'<option value="'+k+'" '+(photoKind===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label class="hc-upload">사진 추가 · '+(dedicated?kinds[dedicatedKind]+' '+shown.length+'장 · ':'')+'전체 '+d.images.length+'/'+PHOTO_LIMIT+'장<input data-image-file type="file" multiple accept="image/jpeg,image/png,image/webp"></label><label '+(dedicated?'hidden':'')+'>보기<select data-photo-filter><option value="">전체 사진</option>'+Object.entries(kinds).map(([k,v])=>'<option value="'+k+'" '+(photoFilter===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label></div><small>보고서용 축소 사진 · 원본 별도 보관 · AI 영상 판독 제외</small><div class="hc-photo-bulk"><label class="hc-check"><input type=checkbox data-photo-all>현재 목록 선택</label><span data-photo-count></span><span class="hc-bulk-actions" data-bulk-actions hidden><button data-photo-bulk="include">보고서 포함</button><button data-photo-bulk="exclude">보고서 제외</button><select data-bulk-kind aria-label="선택 사진 종류"><option value="">종류 선택</option>'+Object.entries(kinds).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select><button data-photo-bulk="kind">종류 변경</button><input data-bulk-caption maxlength=100 aria-label="공통 사진 설명" placeholder="공통 부위·설명"><button data-photo-bulk="caption">설명 덧붙이기</button><button data-photo-bulk="delete">선택 삭제</button></span></div><div class="hc-images">'+shown.map(({im,i},position)=>'<article class="'+(im.includeInPrint===false?'hc-photo-excluded':'')+'" data-photo-card="'+esc(im.id)+'"><div class="hc-photo-head"><label class="hc-check"><input type=checkbox data-photo-pick="'+esc(im.id)+'" '+(photoSelection.has(im.id)?'checked':'')+'>'+esc(kinds[im.kind])+' '+(position+1)+'</label><button data-drag="'+esc(im.id)+'" draggable="'+edit()+'" aria-label="사진 순서 끌어서 이동" title="끌어서 순서 변경">↔</button></div><button class="hc-photo-open" data-zoom="'+i+'" aria-label="사진 확대"><img loading="lazy" data-photo="'+esc(im.id)+'" alt="'+esc(kinds[im.kind])+'"></button><button data-photo-retry="'+esc(im.id)+'" hidden>사진 다시 불러오기</button><div class="hc-photo-caption">'+esc(im.caption||'설명 없음')+'</div><label class="hc-check hc-print-toggle"><input type=checkbox data-print-image="'+i+'" '+(im.includeInPrint!==false?'checked':'')+'>보고서에 포함</label><details name="hc-photo-editor" data-photo-details="'+esc(im.id)+'" '+(photoEditor===im.id?'open':'')+'><summary>설명·순서 편집</summary><label>사진 설명<textarea data-caption="'+i+'" maxlength="160" placeholder="의료진이 확인한 소견">'+esc(im.caption)+'</textarea></label><div class="hc-photo-actions"><button data-shift="'+i+'" data-dir="-1" data-target="'+(shown[position-1]?.i??-1)+'" '+(position===0?'disabled':'')+'>앞으로</button><button data-shift="'+i+'" data-dir="1" data-target="'+(shown[position+1]?.i??-1)+'" '+(position===shown.length-1?'disabled':'')+'>뒤로</button><button data-remove-image="'+i+'">삭제</button></div></details></article>').join('')+'</div>';
  const update=()=>{panel.querySelector('.hc-photo-bulk').hidden=!shown.length&&!photoSelection.size;panel.querySelector('[data-bulk-actions]').hidden=!photoSelection.size;panel.querySelector('[data-photo-count]').textContent='선택 '+photoSelection.size+'장'+(photoSelection.size>shown.filter(({im})=>photoSelection.has(im.id)).length?' · 숨김 '+(photoSelection.size-shown.filter(({im})=>photoSelection.has(im.id)).length)+'장 포함':'');const all=panel.querySelector('[data-photo-all]'),n=shown.filter(({im})=>photoSelection.has(im.id)).length;all.checked=!!shown.length&&n===shown.length;all.indeterminate=n>0&&n<shown.length;buttons();};
  if(dedicated){const nav=panel.querySelector('.hc-photo-navigation');let heading=panel.querySelector('.hc-imaging-notes>.hc-specialty-heading');if(!heading){heading=document.createElement('div');heading.className='hc-specialty-heading';const title=document.createElement('h3');title.textContent=exams[dedicated];heading.append(title);panel.querySelector('.hc-imaging-notes').prepend(heading);}const actions=document.createElement('div');actions.className='hc-imaging-actions';const linked=heading.querySelector('button');if(linked)actions.append(linked);actions.append(nav.querySelector('button'));heading.append(actions);nav.remove();}
  panel.querySelector('[data-image-kind]').onchange=e=>photoKind=e.target.value;
  panel.querySelector('[data-image-file]').onchange=e=>void addImages([...e.target.files],panel.querySelector('[data-image-kind]').value);
  panel.querySelector('[data-photo-filter]').onchange=e=>{photoFilter=e.target.value;render();};
  panel.querySelectorAll('[data-photo-pick]').forEach(e=>e.onchange=()=>{e.checked?photoSelection.add(e.dataset.photoPick):photoSelection.delete(e.dataset.photoPick);update();});
  panel.querySelector('[data-photo-all]').onchange=e=>{for(const {im} of shown)e.target.checked?photoSelection.add(im.id):photoSelection.delete(im.id);panel.querySelectorAll('[data-photo-pick]').forEach(x=>x.checked=photoSelection.has(x.dataset.photoPick));update();};
  panel.querySelectorAll('[data-photo-bulk]').forEach(b=>b.onclick=()=>{if(!edit()||busy||pending||!photoSelection.size)return;const op=b.dataset.photoBulk,kind=panel.querySelector('[data-bulk-kind]').value;if(op==='kind'&&!kind){status('변경할 사진 종류를 선택해주세요.');return;}if(op==='caption'){const text=panel.querySelector('[data-bulk-caption]').value.trim();if(!text)return;const selected=d.images.filter(im=>photoSelection.has(im.id));if(selected.some(im=>(im.caption?im.caption+' · ':'').length+text.length>160)){status('설명을 합치면 160자를 넘는 사진이 있습니다. 개별 설명을 확인해주세요.');return;}for(const im of selected)im.caption=[im.caption,text].filter(Boolean).join(' · ');changed();render();return;}if(op==='delete'){removal('images',[...photoSelection]);return;}else for(const im of d.images)if(photoSelection.has(im.id)){if(op==='kind')im.kind=kind;else im.includeInPrint=op==='include';}changed(op==='delete'||op==='kind');render();});
  panel.querySelectorAll('[data-photo-details]').forEach(e=>e.ontoggle=()=>{if(e.open){photoEditor=e.dataset.photoDetails;panel.querySelectorAll('[data-photo-details]').forEach(x=>{if(x!==e)x.open=false;});}else if(photoEditor===e.dataset.photoDetails)photoEditor='';});
  panel.querySelectorAll('[data-caption]').forEach(e=>e.oninput=()=>{d.images[+e.dataset.caption].caption=e.value;e.closest('article').querySelector('.hc-photo-caption').textContent=e.value||'설명 없음';changed();});
  panel.querySelectorAll('[data-print-image]').forEach(e=>e.onchange=()=>{d.images[+e.dataset.printImage].includeInPrint=e.checked;e.closest('article').classList.toggle('hc-photo-excluded',!e.checked);changed(false);});
  panel.querySelectorAll('[data-remove-image]').forEach(b=>b.onclick=()=>{removal('images',[d.images[+b.dataset.removeImage].id]);});
  const move=(from,to)=>{if(!edit()||busy||pending||from<0||to<0||to>=d.images.length||from===to)return;const visible=shown.map(x=>x.i),a=visible.indexOf(from),b=visible.indexOf(to);if(a<0||b<0)return;const reordered=visible.map(i=>d.images[i]),[im]=reordered.splice(a,1);reordered.splice(b,0,im);visible.forEach((i,n)=>{d.images[i]=reordered[n];});changed(false);render();};
  panel.querySelectorAll('[data-shift]').forEach(b=>b.onclick=()=>move(+b.dataset.shift,+b.dataset.target));
  panel.querySelectorAll('[data-drag]').forEach(b=>b.ondragstart=e=>{if(!edit()||busy||pending){e.preventDefault();return;}e.dataTransfer.setData('text/carestep-photo',b.dataset.drag);e.dataTransfer.effectAllowed='move';});
  panel.querySelectorAll('[data-photo-card]').forEach(card=>{card.ondragover=e=>{if(edit()&&!busy&&!pending&&Array.from(e.dataTransfer.types).includes('text/carestep-photo'))e.preventDefault();};card.ondrop=e=>{e.preventDefault();move(d.images.findIndex(im=>im.id===e.dataTransfer.getData('text/carestep-photo')),d.images.findIndex(im=>im.id===card.dataset.photoCard));};});
  panel.querySelectorAll('[data-zoom],[data-additional-category],[data-review-jump],[data-context-photo]').forEach(b=>b.onclick=async()=>{try{const n=epoch,url=await imageURL(d.images[+b.dataset.zoom]);if(!live(n)||!b.isConnected)return;const modal=document.createElement('dialog');modal.className='hc-photo-dialog';modal.innerHTML='<button>닫기</button><img alt="검사 사진 확대">';modal.querySelector('img').src=url;modal.querySelector('button').onclick=()=>modal.close();modal.onclose=()=>modal.remove();root.append(modal);modal.showModal();}catch(e){status('사진 조회 실패 · '+e.message);}});
  const n=epoch,queue=[],queued=new Set();let active=0;
  const pump=()=>{while(active<2&&queue.length&&live(n)&&panel.isConnected){const el=queue.shift(),im=d.images.find(x=>x.id===el.dataset.photo),retry=el.closest('article').querySelector('[data-photo-retry]');active++;imageURL(im).then(url=>{if(live(n)&&el.isConnected){el.src=url;retry.hidden=true;}}).catch(()=>{if(live(n)&&el.isConnected){el.alt='사진 불러오기 실패';retry.hidden=false;}}).finally(()=>{active--;pump();});}};
  const enqueue=el=>{if(!queued.has(el)){queued.add(el);queue.push(el);pump();}};
  panel.querySelectorAll('[data-photo-retry]').forEach(b=>b.onclick=()=>{const el=b.closest('article').querySelector('[data-photo]');b.hidden=true;queued.delete(el);enqueue(el);});
  if('IntersectionObserver' in g){photoObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){photoObserver.unobserve(entry.target);enqueue(entry.target);}},{rootMargin:'180px'});panel.querySelectorAll('[data-photo]').forEach(el=>photoObserver.observe(el));}else panel.querySelectorAll('[data-photo]').forEach(enqueue);
  update();
 }
 async function imageURL(im){if(im.dataUrl)return im.dataUrl;if(imageCache.has(im.id))return imageCache.get(im.id);const n=epoch,key=im.id,caseId=item.id,task=queueImage(()=>{if(!live(n)||item?.id!==caseId)throw Error('환자가 변경됐습니다.');return request('/cases/'+caseId+'/healthcheck-images?id='+encodeURIComponent(key));}).then(r=>{if(!live(n)||item?.id!==caseId)throw Error('환자가 변경됐습니다.');imageCache.set(key,r.dataUrl);return r.dataUrl;}).catch(e=>{if(imageCache.get(key)===task)imageCache.delete(key);throw e;});imageCache.set(key,task);return task;}
 async function addImages(files,kind){if(!files.length||busy||!edit())return;if(d.images.length+files.length>PHOTO_LIMIT){status('사진은 총 '+PHOTO_LIMIT+'장까지 첨부할 수 있습니다. 현재 '+d.images.length+'장입니다.');return;}const n=epoch;busy=true;buttons();let added=0,failed=[];try{for(const file of files){if(!live(n))break;try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('15MB 이하 JPG·PNG·WebP 필요');const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();let quality=.85,data=canvas.toDataURL('image/jpeg',quality);while(data.length>120000&&quality>.25){quality-=.1;data=canvas.toDataURL('image/jpeg',quality);}if(data.length>120000)throw Error('파일 크기를 줄여주세요');if(live(n)){d.images.push({id:uid(),kind,caption:'',dataUrl:data,includeInPrint:true});added++;changed();status('사진 준비 중 · '+added+'/'+files.length+'장');}}catch(e){failed.push(file.name+' · '+e.message);}}if(live(n))error=added+'장 첨부 완료 · 저장 전'+(failed.length?' / 첨부 실패: '+failed.join(', '):'');}finally{busy=false;if(live(n))render();}}
 function reviewChecklist(){const pendingLabs=d.labs.filter(r=>waiting(r.value)),unconfirmed=d.labs.filter(r=>needsReview(r)&&!waiting(r.value)),empty=d.labs.filter(r=>r.name&&!String(r.value||'').trim()),waitingExams=Object.entries(d.exams).filter(([,v])=>waiting(v)),photos=d.images.filter(im=>im.includeInPrint!==false),notes=Object.entries(d.exams).filter(([,v])=>v).length;return '<details class="hc-output-review" '+(unconfirmed.length||pendingLabs.length||waitingExams.length?'open':'')+'><summary>검토 상태 · 검사 확인 필요 '+unconfirmed.length+'개 · 결과 대기 '+(pendingLabs.length+waitingExams.length)+'개</summary><div class="hc-review-grid"><button data-review-jump="unconfirmed">검사 확인 필요 '+unconfirmed.length+'개</button><button data-review-jump="waiting">결과 대기 '+(pendingLabs.length+waitingExams.length)+'개</button><button data-review-jump="empty">결과 미입력 '+empty.length+'개</button><button data-review-jump="photos">보고서 사진 '+photos.length+' / 전체 '+d.images.length+'장</button><button data-review-jump="exams">검사 소견 '+notes+'항목</button><button data-review-jump="plans">소견·계획 '+workflowState(d,'summary')+' · 관리 항목 '+managementConfirmed(d).length+'개 확인</button></div><small>미검사·대기·미작성 항목은 정상 결과를 뜻하지 않습니다. 필요한 항목만 확인하세요.</small></details>';}
 function bindReviewChecklist(panel){panel.querySelectorAll('[data-review-jump]').forEach(b=>b.onclick=()=>{const type=b.dataset.reviewJump;if(type==='photos'){photoReturn='summary';photoFilter='';goStep('images');return;}if(type==='exams'){goStep('exams');return;}if(type==='plans'){panel.querySelector('[data-prose=overview]').focus();return;}const i=d.labs.findIndex(r=>type==='waiting'?waiting(r.value):type==='empty'?r.name&&!String(r.value||'').trim():needsReview(r)&&!waiting(r.value));if(i>=0){const key=labTab(d.labs[i]);labFilters[key]='all';additionalCategory='all';goStep(key,'[data-row="'+i+'"] [data-lab=value]');return;}if(type==='waiting'){const entry=Object.entries(d.exams).find(([,v])=>waiting(v));if(entry){const key=imageStep(entry[0])?entry[0]:'exams';goStep(key);requestAnimationFrame(()=>{const el=root.querySelector('[data-exam="'+entry[0]+'"]');if(el){const details=el.closest('details');if(details)details.open=true;el.scrollIntoView({block:'center'});el.focus();}});return;}}status('해당 항목이 없습니다.');});}
 function refreshManagementState(){if(!d)return;const valid=new Set(managementConfirmed(d).map(x=>x.id));root.querySelectorAll('[data-management-card]').forEach(card=>{const x=d.managementIssues?.[+card.dataset.managementCard];if(!x)return;const ok=valid.has(x.id);card.querySelector('[data-management-confirm]').checked=ok;card.querySelector('[data-management-state]').innerHTML=ok?managementBadge(x):'의료진 확인 전';if(!ok)card.open=true;card.refreshComparison?.();});const label=root.querySelector('[data-management-notice]');if(label)label.textContent=valid.size+'개 확인 · '+((d.managementIssues||[]).length-valid.size)+'개 검토 대기';managementSuggestionRefresh?.();}
 function attachManagementSuggestions(box,paint){
  const host=box.querySelector('[data-management-suggestions]');let version='';
  const refresh=()=>{
   if(!box.isConnected)return;const basis=managementBasis(d),candidates=managementCandidates(d).filter(x=>x.finding.trim());
   const next=JSON.stringify([basis,(d.managementIssues||[]).map(x=>[x.id,x.title,x.links])]);if(next===version)return;version=next;
   const keys=candidates.map(x=>JSON.stringify([basis,x.title,x.finding,x.action,x.timing]));
   for(const key of managementSuggestionChoices.keys())if(!keys.includes(key))managementSuggestionChoices.delete(key);
   host.innerHTML='<p class="hc-management-color-guide">관리 단계를 선택하고 수의사가 확인한 항목만 보고서에 색상으로 표시됩니다. 전체 검토 완료와는 별도입니다. 요약·공통 안내 수정은 확인 상태를 유지하며, 연결된 소견이 달라진 항목만 다시 확인합니다.</p>'+(candidates.length?'<h4>기존 소견에서 찾은 후보 · '+candidates.length+'개</h4><p class="hc-management-suggestion-hint">내용은 그대로 가져옵니다. 필요한 항목의 단계만 선택·확인하세요.</p>'+candidates.map((x,i)=>'<article class="hc-management-suggestion" data-management-suggestion="'+i+'"><div><strong>'+esc(x.title)+'</strong><details><summary>가져올 내용 보기</summary>'+[['소견',x.finding],['관리계획',x.action],['재검',x.timing]].filter(([,v])=>v).map(([label,value])=>'<p><b>'+label+'</b>'+esc(value)+'</p>').join('')+'</details></div><label>관리 단계<select data-management-suggest-status aria-label="'+esc(x.title)+' 관리 단계"><option value="">선택해주세요</option>'+Object.entries(managementStates).map(([key,label])=>'<option value="'+key+'" '+(managementSuggestionChoices.get(keys[i])===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label class="hc-check"><input type="checkbox" data-management-suggest-confirm>수의사 확인 · 보고서 반영</label><small data-management-suggest-feedback role="status"></small></article>').join(''):(d.managementIssues||[]).length?'':'<p class="hc-management-suggestion-hint">종합소견에 [관리 항목명]과 내용을 작성하면 후보가 여기에 표시됩니다. 관리 항목을 직접 추가할 수도 있습니다.</p>');
   host.querySelectorAll('[data-management-suggestion]').forEach(card=>{
    const i=+card.dataset.managementSuggestion,x=candidates[i],select=card.querySelector('select'),check=card.querySelector('input'),feedback=card.querySelector('[data-management-suggest-feedback]');
    select.onchange=()=>{if(!edit()||busy||pending||conflict||aiBusy)return;managementSuggestionChoices.set(keys[i],select.value);feedback.textContent='수의사 확인 전에는 보고서에 표시되지 않습니다.';};
    check.onchange=()=>{
     if(!edit()||busy||pending||conflict||aiBusy||g.CarestepClinicalRights&&!g.CarestepClinicalRights.approve()){check.checked=false;feedback.textContent='관리 단계 확인 권한이 필요합니다.';return;}
     const selected=managementSuggestionChoices.get(keys[i]);if(!managementStates[selected]){check.checked=false;feedback.textContent='관리 단계를 먼저 선택해주세요.';select.focus();return;}
     if(managementBasis(d)!==basis){check.checked=false;version='';refresh();status('소견 또는 검사 변경 · 새 후보를 확인해주세요.');return;}
     const current=managementCandidates(d).find(c=>c.title===x.title&&c.finding===x.finding&&c.action===x.action&&c.timing===x.timing);
     if(!current||(d.managementIssues||[]).length>=30){check.checked=false;version='';refresh();return;}
     d.managementIssues=[...(d.managementIssues||[]),{...current,status:selected,confirmed:true,basis}];managementSuggestionChoices.delete(keys[i]);changed(false);paint();
     const nextSelect=box.querySelector('[data-management-suggest-status]');if(nextSelect)nextSelect.focus({preventScroll:true});
    };
   });buttons();
  };refresh();return refresh;
 }

 function managementComparisonSignature(x){return JSON.stringify([managementBasis(d),managementSourceChanges(d,x)]);}
 function managementComparisonReady(x){return !managementSourceChanges(d,x).length||managementComparisons.get(x.id)===managementComparisonSignature(x);}
 function attachManagementComparison(card,x,paint){
  const host=card.querySelector('[data-management-comparison]');let version='';
  const refresh=()=>{
   const valid=managementConfirmed(d).some(y=>y.id===x.id),changes=managementSourceChanges(d,x),signature=managementComparisonSignature(x),ready=managementComparisonReady(x),next=JSON.stringify([valid,signature,ready]);if(next===version)return;version=next;
   if(valid||!changes.length){host.innerHTML='';return;}
   host.innerHTML='<section class="hc-management-compare"><h4>변경된 소견 비교</h4><p>현재 관리 항목은 그대로 유지됩니다. 각 항목의 반영 방법을 선택하세요.</p>'+changes.map((c,i)=>'<article><strong>'+c.label+'</strong>'+(c.reason?'<p class="hc-management-compare-note">'+esc(c.reason)+'</p>':'')+'<div class="hc-management-compare-columns"><label><span><input type="radio" name="management-compare-'+esc(x.id)+'-'+i+'" value="keep" data-management-source-choice="'+i+'"> 현재 내용 유지</span><p>'+esc(c.existing||'비어 있음')+'</p></label><label><span><input type="radio" name="management-compare-'+esc(x.id)+'-'+i+'" value="latest" data-management-source-choice="'+i+'" '+(c.value===null?'disabled data-management-ambiguous':'')+'> 변경된 소견 반영</span><p>'+esc(c.value===null?'제목을 구분한 뒤 다시 확인해주세요.':c.value||'비어 있음')+'</p></label></div></article>').join('')+'<button type="button" data-management-source-apply>선택 반영·비교 완료</button><p data-management-source-feedback role="status">'+(ready?'비교 완료 · 아래에서 관리 단계를 다시 확인해주세요.':'선택 반영 후에도 수의사 확인 전에는 관리 단계가 보고서에 표시되지 않습니다.')+'</p></section>';
   host.querySelector('[data-management-source-apply]').onclick=()=>{
    if(!edit()||busy||pending||conflict||aiBusy)return;
    if(signature!==managementComparisonSignature(x)){version='';refresh();return;}
    const picks=changes.map((c,i)=>host.querySelector('[data-management-source-choice="'+i+'"]:checked')?.value),feedback=host.querySelector('[data-management-source-feedback]');
    if(picks.some(v=>!v)){feedback.textContent='각 항목에서 현재 내용 유지 또는 변경된 소견 반영을 선택해주세요.';return;}
    changes.forEach((c,i)=>{
     if(picks[i]==='latest'&&c.value!==null){x[c.key]=c.replacement;if(c.extra!==null)x[c.extraKey]=c.extra;}
     x[c.sourceKey]=c.snapshot;
    });
    const parent=card.parentElement;x.confirmed=false;x.basis='';managementComparisons.set(x.id,managementComparisonSignature(x));changed(false);paint();
    const updated=[...parent?.querySelectorAll('[data-management-card]')||[]].find(c=>d.managementIssues[+c.dataset.managementCard]?.id===x.id);updated?.querySelector('[data-management-confirm]')?.focus({preventScroll:true});
   };
  };card.refreshComparison=refresh;refresh();
 }

 function attachManagementProseSync(card,x,{selected,reselect}){
  const disclosure=document.createElement('details');
  disclosure.className='hc-management-prose-sync';
  disclosure.innerHTML='<summary>종합소견·계획에 반영</summary><div data-management-prose-selection role="status"></div><div data-management-prose-preview></div><p data-management-prose-result role="status" tabindex="-1"></p>';
  disclosure.firstElementChild.id='hc-management-prose-'+x.id;
  card.querySelector('.hc-management-links').before(disclosure);
  const host=disclosure.querySelector('[data-management-prose-preview]'),result=disclosure.querySelector('[data-management-prose-result]');
  const notice=disclosure.querySelector('[data-management-prose-selection]');
  const signature=c=>JSON.stringify([c.title,c.before,c.body,c.adding,c.missingLink,c.reason]);
  let displayed=new Map(),applying=false;
  const announce=()=>{
   notice.textContent=reselect.size?'비교 내용이 바뀌어 선택을 해제했습니다. '+[...reselect].map(key=>texts[key]).join(' · '):'';
  };
  host.onchange=e=>{
   const key=e.target.dataset.managementProsePick;
   if(!key)return;
   if(!e.target.checked){selected.delete(key);return;}
   selected.set(key,displayed.get(key));
   if(reselect.delete(key)){
    e.target.closest('article').querySelector('[data-management-prose-changed]')?.remove();
    announce();
   }
  };
  function comparisonRow(c,checked){
   const mark=reselect.has(c.key)?'<p class="hc-management-compare-note" data-management-prose-changed>'+(c.reason?'내용 변경 · 선택 해제':'내용 변경 · 다시 선택')+'</p>':'';
   const heading='<strong>'+texts[c.key]+'</strong>';
   const picker=c.reason?heading:'<label class="hc-check"><input type="checkbox" data-management-prose-pick="'+c.key+'" '+(checked?'checked':'')+'>'+heading+'</label>';
   const warning=c.reason?'<p class="hc-management-compare-note">'+esc(c.reason)+'</p>':'';
   const existingLabel=c.adding?'기존 내용':'현재 문단';
   const newLabel=c.adding?(c.before?'기존 내용 맨 뒤에 추가':'첫 문단으로 추가'):'이 문단으로 바꾸기';
   const position=c.adding?'<p class="hc-management-compare-note">'+(c.missingLink?'이전에 연결한 제목을 찾을 수 없습니다.':'연결된 문단이 없습니다.')+'</p>':'';
   const longExisting=c.adding&&(c.before.length>180||c.before.split('\n').length>5);
   const comparison=c.next?position+'<div class="hc-management-compare-columns"><div><b>'+existingLabel+'</b><p'+(longExisting?' class="hc-management-prose-existing" tabindex="0"':'')+'>'+esc(c.before||(c.adding?'작성된 내용 없음':'비어 있음'))+'</p></div><div><b>'+newLabel+'</b><p>'+esc('['+c.title+']\n'+c.body)+'</p></div></div>':'';
   return '<article>'+picker+mark+warning+comparison+'</article>';
  }
  const refresh=()=>{
   if(!disclosure.open||applying)return;
   const changes=managementProseChanges(d,x),updated=new Map(changes.map(c=>[c.key,signature(c)]));
   if(host.childElementCount&&updated.size===displayed.size&&[...updated].every(([key,value])=>displayed.get(key)===value))return;
   for(const [key,previous] of selected){
    if(updated.has(key)&&updated.get(key)===previous)continue;
    selected.delete(key);reselect.add(key);
   }
   for(const key of reselect)if(!updated.has(key))reselect.delete(key);
   host.innerHTML=changes.length?'<section class="hc-management-compare" aria-label="종합소견·계획 비교">'+changes.map(c=>comparisonRow(c,selected.has(c.key))).join('')+(changes.some(c=>!c.reason)?'<button type="button" data-management-prose-apply>선택 반영</button>':'')+'</section>':'<p>반영할 새 소견이나 계획이 없습니다.</p>';
   displayed=updated;
   announce();
   const button=host.querySelector('[data-management-prose-apply]');
   if(button)button.onclick=()=>{
    if(!edit()||busy||pending||conflict||aiBusy)return;
    const picks=new Set([...host.querySelectorAll('[data-management-prose-pick]:checked')].map(e=>e.dataset.managementProsePick));
    const reportResult=message=>{result.textContent=message;result.focus();};
    if(!picks.size){reportResult('반영할 항목을 선택해주세요.');return;}
    const latest=managementProseChanges(d,x).filter(c=>!c.reason&&picks.has(c.key));
    if(latest.length!==picks.size||latest.some(c=>displayed.get(c.key)!==signature(c))){
     refresh();reportResult('내용이 바뀐 항목을 다시 비교해주세요.');return;
    }
    applying=true;
    x.confirmed=false;x.basis='';
    for(const c of latest){x[c.sourceKey]=c.snapshot;editProse(c.key,c.next);}
    applying=false;
    selected.clear();
    for(const input of host.querySelectorAll('[data-management-prose-pick]:checked'))input.checked=false;
    refresh();reportResult(latest.map(c=>texts[c.key]).join('·')+'에 반영했습니다.');
   };
   buttons();
  };
  disclosure.ontoggle=refresh;
  const refreshSource=card.refreshComparison;
  card.refreshComparison=()=>{refreshSource();refresh();};
 }

 function attachManagementAI(card,x,paint,recorded){
  const draft=managementAI?.recordId===item.id?managementAI.drafts.find(row=>row.id===x.id):null;
  const compareOnly=managementAI?.compareOnly,stale=!!draft&&managementAI.basis!==managementDraftBasis(d);
  for(const [key] of Object.entries(managementDraftFields)){
   if(!recorded?.has(key)&&!(draft&&!compareOnly&&(stale||!draft.fields[key])))continue;
   const input=card.querySelector('[data-management-field="'+key+'"]'),label=input?.closest('label');
   if(!label)continue;
   const hint=document.createElement('small');hint.dataset.managementAiMissing='';hint.className='hc-field-help';
   hint.textContent='수의사 확인 필요';hint.hidden=!!String(x[key]||'').trim();label.append(hint);
  }
  if(!draft)return;
  const box=document.createElement('div');
  const comparedValue=key=>String(x[key]||'');
  const rows=Object.entries(draft.fields).map(([key,field])=>{
   const original=comparedValue(key);
   const comparison=managementFieldComparison(key,original,field.text);
   return {key,field,original,...comparison,selectable:comparison.next!==null&&comparison.next!==original};
  });
  const auditedValueCurrent=key=>draft.auditInputs?.[key]===comparedValue(key);
  const originalLabs=auditedValueCurrent('finding')?d.labs.filter(r=>r.confirmed&&draft.missingLabIds?.includes(r.id)):[];
  const conflicts=(draft.conflicts||[]).filter(entry=>auditedValueCurrent(entry.field));
  const reasons=Object.entries(draft.fieldReasons).filter(([key,reason])=>!draft.fields[key]&&
   (reason==='unchanged'?auditedValueCurrent(key):reason==='conflicting_evidence'?!conflicts.some(entry=>entry.field===key)&&auditedValueCurrent(key):true));
  if(!rows.length&&!reasons.length&&!originalLabs.length&&!conflicts.length&&!stale)return;
  card.querySelector('[data-management-comparison]').after(box);
  if(stale){box.innerHTML='<p>검사 또는 연결된 관리 내용이 변경됐습니다. AI 초안을 다시 작성해주세요.</p>';return;}
  const differences=rows.filter(row=>row.selectable);
  const originalLabComparison=originalLabs.length?'<section class="hc-card-evidence" data-management-lab-comparison><strong>빠진 검사값 · 원본 검사 행 '+originalLabs.length+'개</strong>'+
   '<div class="hc-card-evidence-columns"><div><b>카드에 기록된 소견</b><p>'+esc(comparedValue('finding')||'미입력')+'</p></div>'+
   '<div><b>원본 검사 행</b><ul>'+originalLabs.map(row=>'<li><strong>'+esc(row.name)+'</strong> '+esc([row.value,row.unit].filter(Boolean).join(' '))+
    (row.reference?'<small>참고범위 '+esc(row.reference)+'</small>':'')+
    '<small>'+esc([row.date||d.date,row.group,row.source].filter(Boolean).join(' · '))+'</small>'+
    '<button type="button" data-management-lab-source="'+esc(row.id)+'">원본 검사 행 열기</button></li>').join('')+'</ul></div></div></section>':'';
  box.innerHTML='<details><summary>AI 관리 항목 초안·근거'+(differences.length?' · '+differences.length+'개 비교':'')+
   (originalLabs.length?' · 원본 검사 '+originalLabs.length+'개':'')+(conflicts.length?' · 수의사 확인 필요':'')+
   (reasons.length?' · '+reasons.length+'칸 제안 없음':'')+'</summary>'+
   conflicts.map(({field,quotes})=>'<section class="hc-card-evidence hc-card-conflict" data-management-ai-reason="conflicting_evidence">'+
    '<strong>'+esc(managementDraftFields[field])+' · 수의사 확인 필요</strong><p>내용이 다르게 기록돼 있습니다. 어느 내용이 현재 상태에 해당하는지 확인해주세요.</p>'+
    '<ul>'+quotes.map(quote=>'<li>'+esc(quote)+'</li>').join('')+'</ul></section>').join('')+originalLabComparison+
   rows.map(({key,field,label,current,proposed,next,selectable})=>'<div class="hc-ai-item"><strong>'+esc(label)+'</strong>'+
    (selectable?'<label class="hc-check"><input type=checkbox data-management-ai-pick="'+key+'">'+esc(label)+(compareOnly?' 비교 선택':'만 반영')+'</label>':'')+
    (selectable||next===null?'<div class="hc-ai-compare hc-ai-shared-scroll"><div><b>현재 내용</b><p>'+esc(current||'미입력')+'</p></div><div><b>AI 제안</b><p>'+esc(proposed)+'</p></div></div>':'')+
    (!selectable&&next!==null?'<small data-management-ai-reason="unchanged">변경 없음</small>':'')+
    (!selectable?'<p>'+esc(next===null?(key==='timing'?'권고 시점만 반영할 수 없어 선택에서 제외했습니다.':'기존 안내에서 바뀔 부분을 구분하기 어렵습니다. 입력칸에서 직접 비교해 수정해주세요.'):'기존과 같음 · '+proposed)+'</p>':'')+
    '<small>'+esc(field.source==='linked_summary_excerpt'?'연결된 종합소견 원문':field.source==='linked_summary'?'연결된 종합소견 근거':'기록 근거')+' · '+esc(field.evidence)+'</small></div>').join('')+
   (reasons.length?'<ul>'+reasons.map(([key,reason])=>'<li data-management-ai-reason="'+esc(reason)+'"><b>'+esc(managementDraftFields[key])+' · '+esc(managementDraftReasons[reason][0])+'</b><br><small>'+esc(managementDraftReasons[reason][1])+'</small></li>').join('')+'</ul>':'')+
   (differences.length&&!compareOnly?'<button type=button data-management-ai-apply>선택한 칸 반영</button><p role=status data-management-ai-feedback></p>':'')+'</details>';
  box.querySelectorAll('[data-management-lab-source]').forEach(button=>button.onclick=()=>{
   const index=d.labs.findIndex(row=>row.id===button.dataset.managementLabSource);
   if(index<0)return;
   goStep(labTab(d.labs[index]),'[data-row="'+index+'"] [data-lab=value]');
  });
  const apply=box.querySelector('[data-management-ai-apply]');if(!apply)return;
  apply.onclick=()=>{
   if(!edit()||busy||pending||conflict||managementAI?.recordId!==item.id||managementAI.compareOnly)return;
   const feedback=box.querySelector('[data-management-ai-feedback]');
   if(managementAI.basis!==managementDraftBasis(d)){feedback.textContent='기록이 변경됐습니다. AI 초안을 다시 작성해주세요.';return;}
   const keys=[...box.querySelectorAll('[data-management-ai-pick]:checked')].map(e=>e.dataset.managementAiPick);
   if(!keys.length){feedback.textContent='반영할 칸을 선택해주세요.';return;}
   const chosen=differences.filter(row=>keys.includes(row.key)&&row.original===comparedValue(row.key));
   if(!chosen.length){paint();status('현재 내용이 변경됐습니다. 비교창을 다시 확인해주세요.');return;}
   for(const row of chosen)x[row.key]=row.next;
   x.confirmed=false;x.basis='';changed(false);paint();
   status(chosen.length+'개 칸을 반영했습니다.'+(chosen.length<keys.length?' 도중에 직접 수정한 칸은 유지했습니다.':''));
  };
 }
 function attachManagementAICandidates(box,paint){
  if(managementAI?.recordId!==item.id||managementAI.basis!==managementDraftBasis(d))return;
  const candidates=managementAI.drafts.filter(x=>!x.id&&!d.managementIssues.some(issue=>issue.title===x.title||(issue.links||[]).some(link=>x.links.includes(link))));
  if(!candidates.length)return;
  const area=document.createElement('details');area.className='hc-ai-item';
  area.innerHTML='<summary>AI가 찾은 관리 항목 · '+candidates.length+'개</summary>'+candidates.map((x,i)=>'<article class="hc-ai-item"><strong>'+esc(x.title)+'</strong>'+
   Object.entries(managementDraftFields).map(([key,label])=>'<p><b>'+esc(label)+'</b> · '+esc(x.fields[key]?.text||'수의사 확인 필요')+'</p>').join('')+
   (x.fields.finding&&!managementAI.compareOnly?'<button type=button data-management-ai-add="'+i+'">관리 항목에 추가</button>':'')+'</article>').join('');
  box.querySelector('[data-management-suggestions]').before(area);
  area.querySelectorAll('[data-management-ai-add]').forEach(button=>button.onclick=()=>{
   if(!edit()||busy||pending||conflict||managementAI?.compareOnly||managementAI.basis!==managementDraftBasis(d)||d.managementIssues.length>=30)return;
   const draft=candidates[+button.dataset.managementAiAdd],id=uid();
   const x={id,title:draft.title,links:[...draft.links],status:'',confirmed:false,basis:''};
   for(const key of Object.keys(managementDraftFields))x[key]=draft.fields[key]?.text||'';
   d.managementIssues.push(x);draft.id=id;rememberManagementReviewFields(d,[draft]);managementAI.basis=managementDraftBasis(d);changed(false);paint();
   box.querySelector('[data-management-card="'+(d.managementIssues.length-1)+'"] [data-management-field=status]')?.focus({preventScroll:true});
  });
 }
 function attachManagementReviewList(panel,box){
  const details=document.createElement('details');details.className='hc-management-review-list';details.hidden=true;
  details.innerHTML='<summary><span data-management-review-count aria-live="polite"></span></summary><ul></ul>';
  panel.querySelector('.hc-summary-tools').after(details);
  const count=details.querySelector('[data-management-review-count]'),list=details.querySelector('ul');
  let previous='';
  list.onclick=event=>{
   const button=event.target.closest('[data-management-review-jump]');
   if(!button)return;
   const input=document.getElementById(button.dataset.managementReviewJump);
   if(!input||!box.contains(input))return;
   const card=input.closest('[data-management-card]');card.open=true;
   if(input.disabled){
    const label=input.closest('label');label.tabIndex=-1;label.focus({preventScroll:true});
   }else input.focus({preventScroll:true});
   input.scrollIntoView({block:'center'});
  };
  return ()=>{
   const cards=d.managementIssues||[],titles=cards.map(card=>String(card.title||'').trim());
   const rows=[...box.querySelectorAll('[data-management-ai-missing]:not([hidden])')].map(hint=>{
    const input=hint.closest('label').querySelector('[data-management-field]');
    const index=Number(input.closest('[data-management-card]').dataset.managementCard),title=titles[index];
    const name=title?(titles.indexOf(title)!==titles.lastIndexOf(title)?title+' ('+(index+1)+'번 항목)':title):'관리 항목 '+(index+1);
    return {id:input.id,name,field:managementDraftFields[input.dataset.managementField]};
   });
   const current=JSON.stringify(rows);
   if(previous===current)return;
   previous=current;
   details.hidden=!rows.length;
   count.textContent='수의사 확인 필요 '+rows.length+'칸';
   list.replaceChildren(...rows.map(row=>{
    const li=document.createElement('li'),button=document.createElement('button');
    button.type='button';button.id=row.id+'-review-jump';button.dataset.managementReviewJump=row.id;
    button.textContent=row.name+' · '+row.field;
    li.append(button);
    return li;
   }));
  };
 }
 function renderManagement(panel){
  const box=document.createElement('section');box.className='hc-management';box.dataset.managementEditor='';panel.querySelector('.hc-prose-nav').before(box);
  const refreshReviewList=attachManagementReviewList(panel,box);
  const paint=()=>{
   const list=d.managementIssues||[],valid=new Set(managementConfirmed(d).map(x=>x.id));box.classList.toggle('hc-management-empty',!list.length);
   for(const id of managementProseSelections.keys())if(!list.some(x=>x.id===id))managementProseSelections.delete(id);
   const examEvidence=reportExamEvidence(d);
   const evidence=[...Object.entries(exams).filter(([k])=>d.exams?.[k]).map(([k,l])=>['exam:'+k,l]),...d.labs.filter(r=>r.value).map(r=>['lab:'+r.id,r.name+' · '+r.value+' '+r.unit]),...d.images.map((im,i)=>['image:'+im.id,(kinds[im.kind]||'사진')+' '+(i+1)+' · '+(im.caption||'설명 없음')])];
   box.innerHTML='<div class="hc-management-heading"><div><h3>이번 검진 관리 항목</h3><p>소견에서 가져온 초안을 확인하고 관리 상태를 지정하세요. 확인한 항목은 요약·상세 검사에 함께 표시됩니다.</p></div><button type=button data-management-add>관리 항목 추가</button></div><p data-management-notice role=status>'+valid.size+'개 확인 · '+(list.length-valid.size)+'개 검토 대기</p><div data-management-suggestions></div>'+(examEvidence.length?'<details class="hc-exam-emphasis"><summary>보고서에서 강조할 검사 소견 선택</summary><p>한 항목을 선택한 뒤 우선 진료 또는 재검 상태로 확인하면 해당 결과만 강조됩니다.</p><label>검사 소견<select data-management-exam-pick><option value="">항목 선택</option>'+examEvidence.map((row,i)=>'<option value="'+i+'">'+esc(row.label+' · '+row.result)+'</option>').join('')+'</select></label><button type=button data-management-exam-add>관리 항목에 추가</button></details>':'')+list.map((x,i)=>'<details class="hc-management-card" data-management-card="'+i+'" '+(valid.has(x.id)?'':'open')+'><summary><strong>'+esc(x.title||'새 관리 항목')+'</strong> <span data-management-state>'+ (valid.has(x.id)?managementBadge(x):'의료진 확인 전')+'</span></summary><div data-management-comparison></div><div class="hc-fields"><label>관리 항목<input data-management-field=title maxlength=80 value="'+esc(x.title)+'" placeholder="예: 신장·요검사"></label><label>관리 상태<select data-management-field=status><option value="">의료진 선택</option>'+Object.entries(managementStates).map(([k,l])=>'<option value="'+k+'" '+(x.status===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label></div><div class="hc-management-fields">'+[['finding','확인한 소견'],['meaning','소견의 의미 · 선택'],['action','집에서 실천할 일'],['timing','재검 시점·날짜'],['tests','예정 검사·진료']].map(([k,l])=>'<label>'+l+'<textarea data-management-field="'+k+'" maxlength="'+(k==='tests'?2000:8000)+'" rows="2">'+esc(x[k]||'')+'</textarea></label>').join('')+'</div><details class="hc-management-links"><summary>관련 검사·사진 연결 · '+(x.links||[]).length+'개</summary><p>한 관리 항목에 관련 검사를 함께 연결할 수 있습니다.</p><div>'+evidence.map(([key,label])=>'<label class="hc-check"><input type=checkbox data-management-link="'+esc(key)+'" '+((x.links||[]).includes(key)?'checked':'')+'>'+esc(label)+'</label>').join('')+'</div></details><footer><label class="hc-check"><input type=checkbox data-management-confirm '+(valid.has(x.id)?'checked':'')+'>내용·관리 상태 확인 · 보고서 반영</label><button type=button data-management-remove>이 항목 제거</button><small data-management-feedback>'+(!valid.has(x.id)&&x.confirmed?'검사 또는 소견 변경 · 다시 확인해주세요.':'')+'</small></footer></details>').join('');
   managementSuggestionRefresh=attachManagementSuggestions(box,paint);
   attachManagementAICandidates(box,paint);
   const examAdd=box.querySelector('[data-management-exam-add]');if(examAdd)examAdd.onclick=()=>{if(!edit()||busy)return;const pick=box.querySelector('[data-management-exam-pick]').value,row=pick===''?null:examEvidence[+pick];if(!row)return;const existing=list.findIndex(x=>x.finding===row.line&&(x.links||[]).includes('exam:'+row.kind));if(existing>=0){const card=box.querySelector('[data-management-card="'+existing+'"]');card.open=true;card.scrollIntoView({block:'nearest'});return;}if(list.length>=30){status('관리 항목은 30개까지 작성할 수 있습니다.');return;}d.managementIssues=[...list,{id:uid(),title:row.label.slice(0,80),status:'',finding:row.line,meaning:'',action:'',timing:'',tests:'',links:['exam:'+row.kind],confirmed:false,basis:''}];changed(false);paint();box.querySelectorAll('[data-management-field=status]')[list.length].focus();};
   box.querySelector('[data-management-add]').onclick=()=>{if(!edit()||busy)return;if(list.length>=30){status('관리 항목은 30개까지 작성할 수 있습니다.');return;}d.managementIssues=[...list,{id:uid(),title:'',status:'',finding:'',meaning:'',action:'',timing:'',tests:'',links:[],confirmed:false,basis:''}];changed(false);paint();box.querySelectorAll('[data-management-field=title]')[list.length].focus();};
   const recordedReview=readManagementReviewFields(d);
   box.querySelectorAll('[data-management-card]').forEach(card=>{const x=d.managementIssues[+card.dataset.managementCard],check=card.querySelector('[data-management-confirm]');
    attachManagementComparison(card,x,paint);
    attachManagementAI(card,x,paint,recordedReview.get(x.id));
    // A normalized save can replace the chart objects while retaining the same issue IDs.
    const selection=managementProseSelections.get(x.id)||{selected:new Map(),reselect:new Set()};
    managementProseSelections.set(x.id,selection);
    attachManagementProseSync(card,x,selection);
    const invalidate=()=>{x.confirmed=false;x.basis='';check.checked=false;card.querySelector('[data-management-state]').textContent='의료진 확인 전';changed(false);};
    card.querySelectorAll('[data-management-field]').forEach(e=>{
     const field=e.dataset.managementField;
     e.id='hc-management-'+x.id+'-'+field;
     e.oninput=()=>{if(!edit()||busy)return;x[field]=e.value;const hint=e.closest('label')?.querySelector('[data-management-ai-missing]');if(hint)hint.hidden=!!e.value.trim();invalidate();if(field==='title')card.querySelector('summary strong').textContent=x.title||'새 관리 항목';if(hint||field==='title')refreshReviewList();};
    });
    card.querySelectorAll('[data-management-link]').forEach(e=>e.onchange=()=>{if(!edit()||busy)return;x.links=[...card.querySelectorAll('[data-management-link]:checked')].map(e=>e.dataset.managementLink);invalidate();});
    check.onchange=()=>{if(!edit()||busy||g.CarestepClinicalRights&&!g.CarestepClinicalRights.approve()){check.checked=false;status('관리 상태 확인은 임상 검토·확정 권한이 필요합니다.');return;}if(check.checked&&!managementComparisonReady(x)){check.checked=false;card.open=true;card.refreshComparison?.();card.querySelector('[data-management-feedback]').textContent='변경된 소견을 비교하고 선택한 뒤 확인해주세요.';card.querySelector('[data-management-comparison]').scrollIntoView({block:'nearest'});return;}if(check.checked&&(!x.title.trim()||!x.status||!x.finding.trim())){check.checked=false;card.querySelector('[data-management-feedback]').textContent='관리 항목·소견·관리 상태를 입력해주세요.';return;}x.confirmed=check.checked;x.basis=check.checked?managementBasis(d):'';changed(false);paint();};
    card.querySelector('[data-management-remove]').onclick=()=>{if(!edit()||busy)return;const removedIssue=copy(x),position=+card.dataset.managementCard;d.managementIssues.splice(position,1);changed(false);paint();const undo=document.createElement('button');undo.type='button';undo.textContent='방금 제거한 관리 항목 되돌리기';box.append(undo);undo.onclick=()=>{if(!edit()||busy||d.managementIssues.length>=30)return;d.managementIssues.splice(position,0,removedIssue);changed(false);paint();};};
   });refreshReviewList();buttons();
  };paint();
 }

 function aiReviewPanel(r=proposal?.review,automatic=false){if(!r)return '';const complete=r.status==='completed';
  const notes=Array.isArray(r.notes)?r.notes.slice(0,12):[],completed=Array.isArray(r.completedChecks)?r.completedChecks.slice(0,12):[],refs=(Array.isArray(r.references)?r.references:[]).filter(x=>{try{const u=new URL(x.url);return u.protocol==='https:'&&['www.aaha.org','www.iris-kidney.com','eclinpath.com'].includes(u.hostname)&&!u.username&&!u.password;}catch{return false;}});
  const time=Number.isFinite(r.elapsedMs)&&r.elapsedMs>=0?' · '+Math.ceil(r.elapsedMs/1000)+'초':'';
  return '<aside class="hc-ai-review" aria-label="AI 근거 대조"><strong>'+aiReviewTitle(r)+time+'</strong><p>AI 대조는 수의사의 최종 검토를 대신하지 않습니다. 초안 반영으로 관리 단계가 자동 확정되지는 않습니다.</p>'+(notes.length?'<details '+(!complete?'open':'')+'><summary>미해결 확인사항 '+notes.length+'개 · 보고서 제외</summary><ul>'+notes.map(x=>'<li><b>'+esc(texts[x.field]||'검토')+'</b><p>'+esc(x.note||'')+'</p>'+(x.evidenceQuote?'<blockquote>'+esc(x.evidenceQuote)+'</blockquote>':'')+'</li>').join('')+'</ul></details>':'')+(completed.length?'<details class="hc-ai-checked"><summary>AI 대조 완료 메모 '+completed.length+'개</summary><ul>'+completed.map(x=>'<li><b>'+esc(texts[x.field]||'대조')+'</b><p>'+esc(x.note||'')+'</p>'+(x.evidenceQuote?'<blockquote>'+esc(x.evidenceQuote)+'</blockquote>':'')+'</li>').join('')+'</ul></details>':'')+(refs.length?'<details><summary>참고 지침</summary><ul>'+refs.map(x=>'<li><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.title)+'</a></li>').join('')+'</ul></details>':'')+(!complete&&!automatic?'<label class="hc-check"><input type=checkbox data-ai-manual-review>AI 대조가 미완료된 초안을 검사 근거와 직접 비교했습니다.</label>':'')+'</aside>';
 }
 function aiHistoryNote(){const u=undoAI||{};return (a.demo?'체험 내역은 현재 화면에서만 유지됩니다.':u.storageUnavailable?'브라우저에 비교 내역을 보관하지 못했습니다. 기록 저장은 유지되며, 되돌리기는 현재 화면에서만 가능합니다.':u.persisted?'저장된 비교 내역은 같은 탭의 새로고침 후에도 유지됩니다. 탭을 닫거나 로그아웃하면 삭제됩니다.':'기록 저장이 완료되면 같은 탭의 새로고침 후에도 비교·되돌리기를 사용할 수 있습니다.');}
 function autoAppliedPanel(){if(!undoAI?.automatic)return '';const u=undoAI;return '<section class="hc-ai-applied-panel"><strong>'+(u.structured?'AI 소견·계획 빈칸 반영 · 수정 가능':'AI 요약·소견 반영 완료 · 수정 가능')+'</strong><details class="hc-ai-applied-comparison"><summary>반영 전 내용과 비교</summary><p>반영 전 원문과 생성 당시 AI 초안을 비교합니다. 이후 직접 수정한 내용은 아래 입력칸에 유지됩니다.</p>'+Object.entries(texts).map(([k,l])=>'<details class="hc-ai-item"><summary><strong>'+l+'</strong><span data-ai-edit-state="'+k+'">'+(undoFieldEdited(k)?'직접 수정됨 · 되돌려도 유지':u.values[k]===u.after[k]?'변경 없음':'반영 완료')+'</span></summary>'+aiComparisonHTML(k,u.values[k],u.after[k],true)+'</details>').join('')+'</details>'+(!proposal?.review?aiReviewPanel(u.review,true):'')+'<small class="hc-ai-history-note" role=status>'+aiHistoryNote()+'</small></section>';}
 function applyStructuredHealthcheck(r,basis,before,after){
  clearProposal();
  const drafts=checkedManagementDrafts(r.managementDrafts,d),checked=r.review?.status==='completed';
  if(!checked)for(const draft of drafts)draft.fields={};
  const source=d.aiSource,keys=Object.keys(texts),pendingKeys=keys.filter(key=>aiPlanFields[key]?
   aiSuggestedPlanBody(key,after[key]).trim()&&aiSuggestedPlanBody(key,after[key])!==aiPlanBody(key,before[key]):after[key]!==before[key]&&(!checked||!!before[key].trim()));
  const appliedKeys=keys.filter(key=>!aiPlanFields[key]&&checked&&!before[key].trim()&&!!after[key].trim());
  for(const key of appliedKeys)editManagementProse(d,key,after[key]);
  const filled=fillManagementDrafts(d,drafts);
  const reviewChanged=rememberManagementReviewFields(d,drafts);
  managementAI={recordId:item.id,basis:managementDraftBasis(d),drafts};
  if(checked&&r.managementSummaries?.length&&appliedKeys.length)d.managementSummaries=mergeManagementSummaries(d.managementSummaries,r.managementSummaries);
  if(pendingKeys.length){
   proposal={source:r.source,review:r.review,managementSummaries:r.managementSummaries,...Object.fromEntries(pendingKeys.map(key=>[key,after[key]]))};
   proposalBasis=basis;aiSelection=new Set();
  }
  undoAI=appliedKeys.length?{automatic:true,structured:true,edited:[],values:before,after:Object.fromEntries(keys.map(k=>[k,d[k]||''])),source,
   review:copy(r.review||null),proposal:copy({...r,...after}),basis,stale:false,selection:[],applied:[]}:null;
  if(filled||appliedKeys.length){changed(false);d.aiSource=r.source||'';}
  else if(reviewChanged){dirty=true;scheduleAutosave();}
  error=checked?'AI 초안 작성 완료 · 관리 항목 '+filled+'개 빈칸 반영'+(pendingKeys.length?' · 기존 내용은 비교에서 확인하세요.':'.'):
   aiReviewTitle(r.review)+' · 관리 항목은 수의사 확인이 필요합니다.';
 }
 function applyGenerated(r,chart,compareOnly){
  if(!edit()||conflict)throw Error(compareOnly?'편집 권한 또는 기록 상태가 변경됐습니다. 기존 작성 내용은 유지됩니다.':'편집 권한 또는 기록 상태가 변경되어 자동 반영하지 않았습니다. 기존 작성 내용은 유지됩니다.');
  const keys=Object.keys(texts);if(!r||keys.some(k=>typeof r[k]!=='string'||r[k].length>proseLimit(k)))throw Error('AI 초안 형식을 확인하지 못했습니다. 기존 작성 내용은 유지됩니다.');
  const basis=proposalContext(chart),structured=Array.isArray(r.managementDrafts);
  const stale=basis!==proposalContext(d)||structured&&managementDraftBasis(chart)!==managementDraftBasis(d);
  if(compareOnly){
   clearProposal();
   const draftKeys=keys.filter(key=>aiPlanFields[key]?
    aiSuggestedPlanBody(key,r[key]).trim()&&aiSuggestedPlanBody(key,r[key])!==aiPlanBody(key,d[key]):r[key]!==String(d[key]||''));
   proposal={compareOnly:true,review:r.review,...Object.fromEntries(draftKeys.map(key=>[key,r[key]]))};
   proposalBasis=basis;proposalStale=stale;aiSelection=new Set();
   managementAI={recordId:item.id,basis:managementDraftBasis(chart),drafts:checkedManagementDrafts(r.managementDrafts,chart),compareOnly:true};
   error='AI 비교 준비 완료 · 기록에 반영하지 않았습니다.';
   return;
  }
  if(stale){
   clearProposal();
   if(structured)managementAI={recordId:item.id,basis:managementDraftBasis(chart),drafts:checkedManagementDrafts(r.managementDrafts,chart)};
   proposal=r;proposalApplied=[];proposalBasis=basis;proposalStale=true;aiSelection=new Set();error='생성 중 검사 내용이 변경되어 자동 반영하지 않았습니다. 현재 결과와 비교해주세요.';return;
  }
  const before=Object.fromEntries(keys.map(k=>[k,d[k]||''])),after=Object.fromEntries(keys.map(k=>[k,r[k]])),source=d.aiSource;
  if(structured){applyStructuredHealthcheck(r,basis,before,after);return;}
  clearProposal();
  const pendingPlans=Object.keys(aiPlanFields).filter(key=>aiSuggestedPlanBody(key,after[key]).trim()&&aiSuggestedPlanBody(key,after[key])!==aiPlanBody(key,before[key]));
  if(pendingPlans.length){proposal={source:r.source,review:r.review,...Object.fromEntries(pendingPlans.map(key=>[key,after[key]]))};proposalBasis=basis;aiSelection=new Set();}
  for(const key of keys)if(!aiPlanFields[key])editManagementProse(d,key,after[key]);
  const applied=Object.fromEntries(keys.map(key=>[key,d[key]||'']));
  undoAI={automatic:true,edited:[],values:before,after:applied,source,review:copy(r.review||null),proposal:copy({...r,...after}),basis,stale:false,selection:[],applied:[]};
  changed(false);d.aiSource=r.source||'';
  error=r.review?.status==='incomplete'?'AI 초안을 작성했습니다. 근거 대조 미완료 항목을 확인해주세요.':'AI 요약·소견을 반영했습니다. 관리·재검 계획은 비교에서 선택해주세요.';
 }
 function renderSummary(panel){panel.className='hc-summary-panel';shownProposal=proposal;const follow=splitClinicalText(d.followup,['재검 날짜','예정 검사']);panel.innerHTML=reviewChecklist() +'<details class="hc-report-intro"><summary>이전 검사 비교·작성 안내</summary><p>표지·목차 다음에 핵심 요약과 상세 소견이 이어집니다.</p><button data-summary-previous '+(!item.patient_id?'disabled':'')+'>이전 검사 연결</button><div data-prior></div></details>'+ '<button data-action="ai">'+(proposal||undoAI?.automatic?'새 AI 초안 다시 작성':'AI 소견·관리계획 작성')+'</button><button type=button data-action="ai-compare">비교만 하기</button><p class="hc-ai-hint">전송 내용을 확인하면 초안 작성과 검사 근거 대조를 진행합니다. 근거가 있는 관리 항목 빈칸에 초안을 채웁니다. 이미 입력한 내용은 비교에서 선택해 반영할 수 있습니다.</p>'+aiProposalPanel()+(!proposal?.compareOnly?autoAppliedPanel():'')+(undoAI&&!proposal?.compareOnly?'<div class="hc-ai-undo-controls"><button data-action="undo-ai" aria-describedby="hc-ai-undo-count">'+(undoAI.structured?'방금 AI 소견·계획 반영 되돌리기':'방금 AI 반영 되돌리기')+'</button><span id="hc-ai-undo-count" data-ai-undo-count aria-live="polite"></span></div>':'')+'<nav class="hc-prose-nav" aria-label="소견 항목 이동">'+[['summary','종합소견'],['overview','핵심 요약'],['management','관리계획'],['followup','재검']].map(([k,l])=>'<button type=button data-prose-jump="'+k+'">'+l+'</button>').join('')+'</nav><div class="hc-summary-grid">'+Object.entries(texts).filter(([k])=>k!=='questions'&&k!=='followup').map(([k,l])=>'<section class="hc-prose-field"><div class="hc-prose-heading"><label for="hc-prose-'+k+'">'+l+'</label><button type=button data-expand-prose="'+k+'">확대 편집</button></div><small class="hc-field-help">'+({overview:'선택 입력 · 중요한 결과만 2~3문장으로 요약',summary:'종합소견 또는 확인한 관리 항목으로 작성하세요. 검사 결과의 의미와 추가 확인사항을 정리합니다.',management:'선택 입력 · 관리 항목에 적은 내용 외에 공통으로 안내할 내용'}[k]||'')+'</small><textarea id="hc-prose-'+k+'" data-prose="'+k+'" maxlength="'+(k==='overview'?1500:8000)+'" rows="'+(k==='overview'?3:5)+'">'+esc(d[k]||'')+'</textarea><small data-prose-count="'+k+'">'+(d[k]||'').length+' / '+(k==='overview'?1500:8000)+'자</small></section>').join('')+'<section class="hc-followup"><h3>재검 계획</h3><div class="hc-fields"><label>재검 날짜 · 선택<input type="date" id="hc-followup-date" data-followup-date value="'+esc(follow['재검 날짜']||'')+'"></label><label>예정 검사·진료<input id="hc-followup-tests" data-followup-tests value="'+esc(follow['예정 검사']||'')+'" placeholder="예: 혈액검사, 혈압 재측정"></label></div><div class="hc-prose-heading"><label for="hc-prose-followup">재검 추가 안내 · 선택</label><button type=button data-expand-prose="followup">확대 편집</button></div><textarea id="hc-prose-followup" data-prose="followup" maxlength="8000" rows="3">'+esc(follow.note)+'</textarea><small data-prose-count="followup">'+(d.followup||'').length+' / 8000자</small></section></div><details class="hc-review-notes"><summary>의료진 검토사항 · '+(d.questions?'내용 있음':'입력 없음')+' · 보고서 제외</summary><div class="hc-prose-heading"><label for="hc-prose-questions">내부 검토사항</label><button type=button data-expand-prose="questions">확대 편집</button></div><textarea id="hc-prose-questions" data-prose="questions" maxlength="8000" aria-label="의료진 검토사항" rows="4">'+esc(d.questions)+'</textarea><small data-prose-count="questions">'+(d.questions||'').length+' / 8000자</small></details>'+'<div class="hc-summary-vet">담당 수의사: '+esc(d.veterinarian||'미입력')+' <button data-vet-edit>변경</button></div><label class="hc-check"><input type="checkbox" data-review '+(d.reviewed?'checked':'')+'>검사·참고범위·종합소견·관리계획을 검토했습니다.</label><details class="hc-input-help"><summary>보고서 안내</summary><p>검사 설명·관리 안내는 보고서 미리보기에서 선택합니다. 사용자 추가 검사는 안내가 없을 수 있습니다.</p></details><div data-completion-check class="hc-completion-check"></div><div class="hc-summary-actions"><button data-action="complete" class="pt-primary">검토 완료</button><small>검토 완료 상태로 저장합니다.</small></div>';panel.querySelectorAll('[data-prose]').forEach(e=>e.oninput=()=>editProse(e.dataset.prose,e.value));panel.querySelectorAll('[data-followup-date],[data-followup-tests]').forEach(e=>e.oninput=()=>{const memo=panel.querySelector('[data-prose=followup]');memo.dispatchEvent(new Event('input'));});panel.querySelectorAll('[data-expand-prose]').forEach(b=>b.onclick=()=>expandProse(b.dataset.expandProse));panel.querySelectorAll('[data-prose]').forEach(fitProse);panel.querySelectorAll('[data-prose-count]').forEach(el=>el.dataset.nearLimit=(d[el.dataset.proseCount]||'').length>=(el.dataset.proseCount==='overview'?1350:7200));panel.querySelector('.hc-review-notes').addEventListener('toggle',()=>fitProse(panel.querySelector('[data-prose=questions]')));panel.querySelector('.hc-proposal')?.addEventListener('change',e=>{if(e.target.matches('[data-ai-pick]')){rememberProposal();updateAiSelection();}});updateAiSelection();const aiControls=document.createElement('details');aiControls.className='hc-ai-tools';aiControls.innerHTML='<summary>'+ (proposal||undoAI?.automatic?'AI 초안 다시 작성':'AI 초안 만들기') +'</summary><div class="hc-ai-start"></div>';aiControls.open=aiBusy;const aiButton=panel.querySelector('[data-action=ai]'),compareButton=panel.querySelector('[data-action=ai-compare]'),aiHint=compareButton.nextElementSibling;aiButton.before(aiControls);aiControls.querySelector('div').append(aiButton,compareButton);if(aiHint?.classList.contains('hc-ai-hint'))aiControls.querySelector('div').append(aiHint);const tools=document.createElement('div');tools.className='hc-summary-tools';panel.prepend(tools);tools.append(panel.querySelector('.hc-output-review'),panel.querySelector('.hc-report-intro'),aiControls);bindReviewChecklist(panel);panel.querySelector('[data-review]').onchange=e=>{d.reviewed=e.target.checked;refreshProgress();if(!d.reviewed&&d.clinicalStatus==='complete')d.clinicalStatus='amended';dirty=true;root.querySelector('[data-save-state]').textContent='변경 있음 · 자동 저장 대기';scheduleAutosave();updateCompletion();syncProse();syncSaveActions();};panel.querySelector('[data-summary-previous]').onclick=()=>void loadPriorList();showPrior(panel);attachFollowup(panel);Object.keys(texts).forEach(updateProseCount);panel.querySelector('[data-vet-edit]').onclick=()=>goStep('exams','[data-field=veterinarian]');renderManagement(panel);simplifySummary(panel);}

 function revealProse(el){for(let parent=el?.parentElement;parent&&parent!==root;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;if(el)fitProse(el);}
 function simplifySummary(panel){
  const fold=(section,key,label,value)=>{
   const details=document.createElement('details'),heading=document.createElement('summary');details.className='hc-optional-field';details.dataset.optionalField=key;details.open=!!String(value||'').trim();heading.textContent=label+' · 선택 입력';section.before(details);details.append(heading,section);
   details.addEventListener('toggle',()=>{if(details.open)section.querySelectorAll('[data-prose]').forEach(fitProse);});
   return details;
  };
  const grid=panel.querySelector('.hc-summary-grid'),main=panel.querySelector('[data-prose=summary]').closest('.hc-prose-field');grid.prepend(main);
  for(const key of ['overview','management']){const input=panel.querySelector('[data-prose="'+key+'"]'),section=input.closest('.hc-prose-field');fold(section,key,texts[key],d[key]);section.querySelector('.hc-prose-heading label').classList.add('hc-folded-label');}
  const note=panel.querySelector('[data-prose=followup]'),section=document.createElement('div'),heading=note.previousElementSibling,counter=note.nextElementSibling;heading.before(section);section.append(heading,note,counter);fold(section,'followup','재검 추가 안내',note.value);heading.querySelector('label').classList.add('hc-folded-label');
  const internal=panel.querySelector('.hc-review-notes');if(d.questions?.trim())internal.open=true;
  panel.querySelectorAll('[data-prose]').forEach(fitProse);
 }
 function aiProposalField(key,label){
  const plan=aiPlanFields[key];
  const check=plan?'':'<label class="hc-check hc-ai-select"><input type=checkbox data-ai-pick="'+key+'" '+((aiSelection?aiSelection.has(key):!d[key])?'checked':'')+'>'+label+(proposal.compareOnly?' 비교 선택':' 전체 반영')+'</label>';
  const comparison=plan?aiPlanComparisonHTML(key,d[key],proposal,aiSelection):aiComparisonHTML(key,d[key],proposal[key],false,proposal.compareOnly);
  return '<details class="hc-ai-item" '+(key==='overview'?'open':'')+'><summary><strong>'+label+'</strong><span>'+(plan?'문단별 비교':d[key]===proposal[key]?'변경 없음':d[key]?'수정 제안':'새 내용')+'</span></summary>'+check+'<div data-ai-comparison="'+key+'">'+comparison+'</div></details>';
 }
 function aiProposalPanel(){
  if(!proposal)return '';
  const compareOnly=proposal.compareOnly,fields=Object.keys(texts).filter(key=>Object.hasOwn(proposal,key));
  return '<section class="hc-proposal"'+(compareOnly?' data-ai-compare-only':'')+'><div class="hc-proposal-actions"><strong>'+(compareOnly?'AI 초안 비교 결과':'AI 제안 · 남은 항목')+'</strong><span data-ai-selection-count aria-live="polite"></span>'+
   (compareOnly?'':'<button data-action="apply-ai" class="pt-primary">선택한 내용 반영</button>')+'<button data-action="discard-ai">'+(compareOnly?'비교 결과 닫기':'남은 제안 버리기')+'</button></div>'+aiReviewPanel(proposal.review,compareOnly)+
   (proposalApplied.length?'<p class="hc-ai-applied">반영 완료: '+proposalApplied.map(key=>texts[key]).join(' · ')+'</p>':'')+
   (compareOnly?'<p>제안만 비교합니다. 빈칸과 작성한 내용, 검토 상태는 그대로입니다.</p>':'<p class="hc-ai-hint">미반영 제안은 이 창에서만 보관됩니다. 필요한 내용을 선택 반영한 후 저장해주세요.</p>')+
   '<div class="hc-ai-stale" data-ai-stale '+(proposalStale?'':'hidden')+'><p>검사·문진 내용이 변경되었습니다. 이 제안을 현재 내용과 다시 비교해주세요.</p>'+(compareOnly?'':'<label class="hc-check"><input type=checkbox data-ai-rechecked>변경된 입력과 AI 제안을 다시 비교했습니다.</label>')+'</div>'+
   (compareOnly?'':'<p class="hc-ai-hint">관리·재검 계획은 선택한 문단만 반영됩니다.</p>')+fields.map(key=>aiProposalField(key,texts[key])).join('')+'</section>';
 }
 function updateAiSelection(){const label=root.querySelector('[data-ai-selection-count]');if(label)label.textContent=root.querySelectorAll('[data-ai-pick]:checked').length+(proposal?.compareOnly?'개 비교 선택':'개 선택');}
 function applySelectedAI(){
  if(!proposal||proposal.compareOnly||!edit()||pending||conflict)return;
  if(proposal.review?.status==='incomplete'&&!root.querySelector('[data-ai-manual-review]')?.checked){
   status('AI 근거 대조가 미완료되었습니다. 검사 근거와 직접 비교한 후 확인에 체크해주세요.');root.querySelector('[data-ai-manual-review]')?.focus();return;
  }
  if(proposalStale&&!root.querySelector('[data-ai-rechecked]')?.checked){
   status('입력이 변경된 AI 제안입니다. 현재 검사와 다시 비교한 뒤 확인에 체크해주세요.');root.querySelector('[data-ai-rechecked]')?.focus();return;
  }
  const selected=new Set([...root.querySelectorAll('[data-ai-pick]:checked')].map(e=>e.dataset.aiPick));
  if(!selected.size){status('반영할 항목을 선택해주세요.');return;}
  const updates=[],overLimit=[];
  for(const key of Object.keys(texts).filter(key=>typeof proposal[key]==='string')){
   if(!aiPlanFields[key]){if(selected.has(key))updates.push({key,value:proposal[key]});continue;}
   const rows=aiPlanRows(key,d[key],proposal[key]).filter(row=>selected.has(row.id)&&['new','changed'].includes(row.status)&&!proposal.appliedPlanParts?.includes(row.id));
   if(!rows.length)continue;
   const value=mergeAiPlan(key,d[key],rows);
   if(value.length>proseLimit(key)){overLimit.push(texts[key]);continue;}
   updates.push({key,value,rows});
  }
  const limitMessage=overLimit.length?overLimit.join('·')+' 입력 한도를 넘는 문단은 반영하지 않았습니다.':'';
  if(!updates.length){status(limitMessage||'현재 내용이 변경됐습니다. 비교창을 다시 확인해주세요.');return;}
  undoAI={values:Object.fromEntries(updates.map(({key})=>[key,d[key]])),source:d.aiSource,proposal:copy(proposal),basis:proposalBasis,stale:proposalStale,selection:[...selected],applied:[...proposalApplied]};
  for(const {key,value,rows} of updates){
   const topics=rows?new Set(rows.map(row=>row.draft.title).filter(Boolean)):undefined;
   editManagementProse(d,key,value,topics);
   if(!proposalApplied.includes(key))proposalApplied.push(key);
   if(!rows){delete proposal[key];selected.delete(key);continue;}
   const done=proposal.appliedPlanParts??=[];
   for(const {id} of rows){done.push(id);selected.delete(id);}
   const remaining=aiPlanRows(key,d[key],proposal[key]);
   if(!remaining.some(row=>!done.includes(row.id)&&['new','changed','ambiguous','protected'].includes(row.status)))delete proposal[key];
  }
  changed(false);d.aiSource=proposalStale?'':proposal.source;aiSelection=selected;shownProposal=null;
  if(!Object.keys(texts).some(key=>Object.hasOwn(proposal,key)))clearProposal();
  if(limitMessage)error=limitMessage;
  render();
 }
 function summaryPhaseText(){return {preparing:'전송할 검사 내용 준비 중',reviewing:'전송 내용 확인 · 확인 후 AI 작성을 시작합니다',processing:'AI 초안 작성·검사 근거 대조 중'}[aiPhase]||'전송할 검사 내용 준비 중';}
 function summaryStage(phase){aiPhase=phase;status(summaryPhaseText());const box=root.querySelector('.hc-progress');if(box)box.textContent=summaryPhaseText()+' · 다른 검사 내용을 확인할 수 있습니다.';}
 async function generate(compareOnly=false){
  if(busy||!edit()||g.CarestepClinicalRights&&!g.CarestepClinicalRights.ai())return;
  if(proposal&&!g.confirm('새 초안을 작성하면 현재 AI 제안이 교체되며 추가 AI 사용량이 발생할 수 있습니다. 계속할까요?'))return;
  if(d.labs.some(needsReview)){status('검사값·단위·참고범위의 확인을 먼저 완료해주세요.');return;}
  if(d.images.some(im=>im.dataUrl&&!im.imageRevision)){
   if(compareOnly){status('저장되지 않은 사진이 있습니다. 사진을 포함하려면 기록을 먼저 저장해주세요.');return;}
   if(!await save())return;
  }
  const n=epoch;busy=true;aiBusy=true;aiPhase='preparing';render();summaryStage('preparing');
  try{
   await ensurePrior();if(!live(n))return;
   const chart=copy(d);chart.images=chart.images.map(({dataUrl,...im})=>im);
   const r=await request('/healthcheck-summary',{method:'POST',onAIStage:phase=>{if(live(n))summaryStage(phase);},body:{species:item.body.species,chart,consent:true,recordId:item.id,allowPending:true,includeManagementDrafts:true,explainManagementDrafts:true,compareManagementEvidence:true}});
   if(live(n))applyGenerated(r,chart,compareOnly);
  }catch(e){if(live(n))error=e.name==='AbortError'?'AI 전송을 취소했습니다. 기존 제안과 작성 내용은 유지됩니다.':e.message;}
  finally{busy=false;aiBusy=false;if(live(n))render();}
 }

 function fileQueueStatus(){const box=root.querySelector('[data-file-queue]');if(!box)return;box.innerHTML=fileQueue.map((f,i)=>'<div><button aria-pressed="'+(importState.preview===i)+'" data-file-preview-index="'+i+'">'+esc(f.file.name)+'</button> · '+esc(f.state==='done'?'읽기 완료':f.state==='reading'?'AI 읽는 중':f.state==='preparing'?'전송 준비 중':f.state==='reviewing'?'전송 확인 대기':f.state==='dateMismatch'?'검사일 확인 필요 · '+f.result.reportDate:f.state==='failed'?'실패 · '+f.error:'대기')+'</div>').join('');box.querySelectorAll('[data-file-preview-index]').forEach(b=>b.onclick=()=>previewFile(+b.dataset.filePreviewIndex,true));const read=root.querySelector('[data-action=read-file]'),remaining=fileQueue.filter(f=>!f.result).length;if(read)read.textContent=remaining?'남은 '+remaining+'개 파일 읽기 · 파일당 AI 사용':fileQueue.some(f=>f.state==='dateMismatch')?'읽기 완료 · 검사일 확인 필요':'모든 파일 읽기 완료';}
 function previewFile(i,reveal=false){importState.preview=i;const f=fileQueue[i];if(!f)return;if(fileURL)URL.revokeObjectURL(fileURL);fileURL=URL.createObjectURL(f.file);const preview=root.querySelector('[data-file-preview]');preview.replaceChildren();const el=document.createElement(f.file.type==='application/pdf'?'iframe':'img');el.src=fileURL;el.title='원본 검사 · '+f.file.name;preview.append(el);root.querySelector('[data-file-title]').textContent=f.file.name;if(reveal){preview.parentElement.open=true;importState.previewOpen=true;showImportPane('source');}fileQueueStatus();}
 function showImportPane(view){importState.pane=view;const workspace=root.querySelector('.hc-import-workspace');if(!workspace)return;workspace.dataset.importPane=view;root.querySelectorAll('[data-import-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.importView===view));if(view==='source')workspace.querySelector('details').open=true;}
 function importScreen(){rememberImport();importOpen=true;const panel=root.querySelector('[data-panel]');panel.className='';panel.innerHTML='<div class="hc-import"><p>같은 환자·검사일의 파일을 함께 선택하면 혈구·혈청생화학·요검사·추가 검사로 배치합니다.</p><label>전체 검사 PDF·사진 · 파일당 3MB 이하, 최대 10개<input data-lab-file type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp"></label><div data-file-queue></div><div data-date-holds></div><p>전송 전에 파일별로 식별정보를 확인합니다. 파일마다 AI 사용이 발생합니다.</p><button data-action="read-file">검사값·참고범위 읽기</button><div class="hc-import-view-switch" aria-label="파일 대조 화면"><button type=button data-import-view=results>검사 결과</button><button type=button data-import-view=source>원본 보기</button></div><div class="hc-import-workspace" data-import-pane=results><details class="hc-import-original" open><summary>원본 <span data-file-title></span></summary><div data-file-preview></div><button type=button data-import-return>검사 결과로 돌아가기</button></details><div data-import-results></div></div><div class="hc-import-navigation"><button data-action="cancel-import">입력으로 돌아가기 · 검토 내용 유지</button><button data-action="discard-import">파일 검토 취소</button></div></div>';panel.querySelectorAll('[data-import-view]').forEach(b=>b.onclick=()=>showImportPane(b.dataset.importView));panel.querySelector('[data-import-return]').onclick=()=>{showImportPane('results');const target=panel.querySelector('[data-import-source="'+importState.activeRow+'"]');target?.scrollIntoView({block:'center'});target?.focus({preventScroll:true});};showImportPane(importState.pane||'results');panel.querySelector('[data-lab-file]').onchange=async e=>{
 const input=e.target,files=[...input.files],n=epoch,seq=++fileSeq;if(!files.length||busy||!edit())return;
 const keepMessage=' 기존 파일 검토 내용은 유지됩니다.';
 if(files.length>10||files.some(f=>f.size>3000000||!['application/pdf','image/jpeg','image/png','image/webp'].includes(f.type))){input.value='';status('3MB 이하 PDF·JPG·PNG·WebP를 최대 10개 선택해주세요.'+keepMessage);return;}
 try{
  const result=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({file,data:reader.result,state:'ready'});reader.onerror=reader.onabort=()=>reject(Error('파일을 읽지 못했습니다. 다시 선택해주세요.'));reader.readAsDataURL(file);})));
  if(!live(n)||seq!==fileSeq||!edit())return;
  if(busy){input.value='';status('진행 중인 파일 처리가 끝난 뒤 새 파일을 선택해주세요. 기존 검토 내용은 유지됩니다.');return;}
  if(fileQueue.length&&!g.confirm('현재 파일 검토 내용을 버리고 준비된 새 파일로 교체할까요?')){input.value='';return;}
  closeFile();importOpen=true;fileQueue=result;fileData=result[0].data;fileName=result[0].file.name;importState.previewOpen=true;
  if(!panel.isConnected){if(screen==='record')render();return;}
  panel.querySelector('[data-import-results]').replaceChildren();panel.querySelector('[data-date-holds]').replaceChildren();fileQueueStatus();previewFile(0);panel.querySelector('.hc-import-original').open=true;status('파일 준비 완료 · 전송할 내용을 확인한 뒤 읽을 수 있습니다.');
 }catch(e){if(live(n)&&seq===fileSeq){input.value='';status(e.message+keepMessage);}}
};if(fileQueue.length){fileQueueStatus();previewFile(importState.preview||0);panel.querySelector('[data-file-preview]').parentElement.open=!!importState.previewOpen;}refreshImportResults();bind();attachUsage();bindNavigation();buttons();}
 async function readFile(){if(busy||!edit())return;if(!fileQueue.length){status('읽을 검사 파일을 선택해주세요.');return;}rememberImport();const targets=fileQueue.filter(f=>!f.result);if(!targets.length){refreshImportResults();status(fileQueue.some(f=>f.state==='dateMismatch')?'이미 읽은 결과를 보관 중입니다. 검사일을 원본과 확인해주세요. AI로 다시 전송하지 않습니다.':'모든 파일을 읽었습니다. 결과를 대조해 반영해주세요.');return;}importState.checked=false;busy=true;buttons();const n=epoch;let cancelled=false;try{for(const f of targets){if(!live(n))return;const fileStage=phase=>{if(!live(n))return;f.state=phase==='processing'?'reading':phase;fileQueueStatus();status(({preparing:'전송할 파일 준비 중',reviewing:'파일 전송 내용 확인',processing:'AI 검사 파일 읽는 중'}[phase]||'파일 준비 중')+' · '+(fileQueue.indexOf(f)+1)+' / '+fileQueue.length);};fileStage('preparing');try{const r=await request('/lab-import',{method:'POST',onAIStage:fileStage,body:{image:f.data,privacyConfirmed:true,mode:'healthcheck',recordId:item.id}});if(!live(n))return;f.result=r;f.originalReportDate=r.reportDate||'';f.state=importDateMismatch(f)?'dateMismatch':'done';f.error='';}catch(e){if(e.name==='AbortError'){f.state='ready';f.error='';cancelled=true;break;}f.state='failed';f.error=e.message;}}
 if(!live(n))return;refreshImportResults();const success=fileQueue.filter(f=>f.state==='done');if(cancelled)status(success.length?'파일 전송을 취소했습니다. 완료된 결과는 아래에서 대조·반영할 수 있습니다. 남은 파일만 다시 읽을 수 있습니다.':'파일 전송을 취소했습니다. 선택한 파일은 유지됩니다.');else if(fileQueue.some(f=>f.state==='failed'))status(fileQueue.find(f=>f.state==='failed').error+' · 일부 파일을 읽지 못했습니다. 성공한 결과는 유지됩니다. 위의 실패 사유를 확인한 뒤 남은 파일만 다시 읽을 수 있습니다.');else if(fileQueue.some(f=>f.state==='dateMismatch'))status('검사일이 다른 결과는 따로 보관했습니다. 현재 기록에는 반영되지 않습니다. 원본 날짜를 확인해주세요.');else status('파일 읽기 완료 · 검사 결과를 대조한 뒤 선택 반영해주세요.');
 }finally{void resourceUsage?.load();busy=false;if(live(n))buttons();}}
 function importDateMismatch(f){return !!f?.result?.reportDate&&f.result.reportDate!==d.date;}
 function refreshImportResults(){
  const box=root.querySelector('[data-import-results]');if(!box)return;
  for(const f of fileQueue)if(f.result){const state=importDateMismatch(f)?'dateMismatch':'done';if(f.state!==state)importState.checked=false;f.state=state;}
  const success=fileQueue.filter(f=>f.result&&!importDateMismatch(f));
  if(success.length){
   imported={reportDate:success.every(f=>f.result.reportDate)?d.date:'',warnings:success.flatMap(f=>f.result.warnings||[]),results:success.flatMap(f=>{
    if(!f.rows)f.rows=(f.result.results||[]).filter(v=>String(v.value??'').trim()).map(normalizedLab);
    for(const r of f.rows)importSources.set(r,fileQueue.indexOf(f));return f.rows;
   })};
   const uncertain=v=>!v.unit||!v.reference||d.labs.some(x=>sameLab(x,v,d.date));
   imported.results.sort((a,b)=>(importSources.get(a)-importSources.get(b))||Number(uncertain(b))-Number(uncertain(a)));renderImportResults();
  }else{imported=null;box.replaceChildren();}
  fileQueueStatus();renderDateHolds();
 }
 function renderDateHolds(){
  const box=root.querySelector('[data-date-holds]');if(!box)return;
  box.innerHTML=fileQueue.map((f,i)=>!importDateMismatch(f)?'':'<details class="hc-date-hold" data-date-hold="'+i+'"><summary>'+esc(f.file.name)+' · 검사일 확인 필요</summary><p>파일 검사일 '+esc(f.result.reportDate)+' · 현재 기록 '+esc(d.date)+'</p><p>읽은 결과는 이 창에서 보관하며 현재 기록에는 반영하지 않습니다. 실제로 다른 날짜의 검사라면 해당 검사일의 기록에서 입력해주세요. AI가 날짜를 잘못 읽은 경우에만 원본을 대조하여 아래 날짜를 정정하세요.</p><button type=button data-date-original="'+i+'">원본 보기</button><div class="hc-import-table"><table><thead><tr><th>검사</th><th>결과</th><th>단위</th><th>참고범위</th></tr></thead><tbody>'+(f.rows||f.result.results||[]).map(r=>'<tr>'+['name','value','unit','reference'].map(k=>'<td data-label="'+({name:'검사',value:'결과',unit:'단위',reference:'참고범위'}[k])+'">'+esc(r[k]??'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><label>원본에서 확인한 검사일<input type=date data-file-date="'+i+'" value="'+esc(f.result.reportDate)+'"></label><label class="hc-check"><input type=checkbox data-file-date-checked="'+i+'">AI가 읽은 날짜가 잘못되어 원본의 실제 검사일로 정정합니다.</label><button type=button data-file-date-save="'+i+'">원본 대조 후 날짜 정정</button><p data-file-date-status="'+i+'" role=status></p></details>').join('');
  box.querySelectorAll('[data-date-original]').forEach(b=>b.onclick=()=>previewFile(+b.dataset.dateOriginal,true));
  box.querySelectorAll('[data-file-date]').forEach(e=>e.oninput=()=>box.querySelector('[data-file-date-checked="'+e.dataset.fileDate+'"]').checked=false);
  box.querySelectorAll('[data-file-date-save]').forEach(b=>b.onclick=()=>{
   if(busy||!edit())return;const i=+b.dataset.fileDateSave,date=box.querySelector('[data-file-date="'+i+'"]').value,checked=box.querySelector('[data-file-date-checked="'+i+'"]').checked;
   if(!checked||!/^\d{4}-\d{2}-\d{2}$/.test(date)){box.querySelector('[data-file-date-status="'+i+'"]').textContent='원본의 검사일을 입력하고 대조 확인에 체크해주세요.';return;}
   rememberImport();importState.checked=false;fileQueue[i].result.reportDate=date;refreshImportResults();buttons();
   status(date===d.date?'날짜 정정 완료 · 결과는 아직 반영하지 않았습니다. 수치·참고범위를 대조한 뒤 선택 반영해주세요.':'날짜 정정 완료 · 현재 기록과 검사일이 달라 계속 따로 보관합니다.');
  });
 }
 function renderImportResults(){
const r=imported,emptyCount=0;const box=root.querySelector('[data-import-results]');box.innerHTML='<p>'+esc((r.warnings||[]).join(' · '))+'</p><p>원본 검사일 '+esc(r.reportDate||'확인 필요')+' · 현재 기록 '+esc(d.date)+'</p>'+(emptyCount?'<p>결과가 비어 있는 '+emptyCount+'개 항목은 제외했습니다.</p>':'')+'<label class="hc-check"><input type=checkbox data-import-review-only>단위·참고범위·중복 확인만 보기</label><label class="hc-check"><input type=checkbox data-import-all checked>전체 선택 / 해제</label><p data-import-preview role=status></p><div class="hc-import-table"><table><thead><tr><th>반영·원본</th><th>배치 위치</th><th>검사</th><th>결과</th><th>단위</th><th>참고범위</th></tr></thead><tbody>'+(r.results||[]).map((v,i)=>'<tr data-import-row="'+i+'"><td data-label="반영"><input type="checkbox" data-import-pick="'+i+'" checked aria-label="'+esc(v.name)+' 반영"><button type=button class="hc-import-source" data-import-source="'+i+'">원본 보기<small>'+esc(fileQueue[importSources.get(v)]?.file.name||'파일')+'</small></button></td><td data-label="배치 위치"><select data-import-group="'+i+'" aria-label="'+esc(v.name)+' 배치 위치">'+labGroups.map(g=>'<option '+(g===v.group?'selected':'')+'>'+esc(g)+'</option>').join('')+'</select></td>'+['name','value','unit','reference'].map(k=>'<td data-label="'+({name:'검사',value:'결과',unit:'단위',reference:'참고범위'}[k])+'"><input data-import-index="'+i+'" data-import-key="'+k+'" aria-label="'+esc(v.name+' '+k)+'" value="'+esc(v[k])+'">'+(k==='name'?'<small>원문: '+esc(v.originalName||v.name)+'</small>':'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><label>이미 있는 같은 검사 처리<select data-import-mode><option value="fill">빈 결과만 채우기 · 기존 값 유지</option><option value="replace">같은 검사 결과 교체</option><option value="append">별도 검사로 추가</option></select></label><p>동일 검사·검체 구분·검사일·검사실·단위 기준으로 비교합니다. 결과·단위·참고범위는 원본 그대로 유지합니다.</p><label class="hc-check"><input type="checkbox" data-import-checked>이 환자의 이번 검사일 결과이며, 선택한 수치·단위·참고범위를 원본과 대조했습니다.</label><button data-action="apply-import">선택 결과 반영</button>';box.querySelectorAll('[data-import-source]').forEach(b=>b.onclick=()=>{importState.activeRow=+b.dataset.importSource;previewFile(importSources.get(imported.results[importState.activeRow]),true);box.querySelectorAll('[data-import-row]').forEach(row=>row.classList.toggle('hc-source-active',+row.dataset.importRow===importState.activeRow));});box.querySelectorAll('[data-import-key]').forEach(e=>e.oninput=()=>{imported.results[+e.dataset.importIndex][e.dataset.importKey]=e.value;box.querySelector('[data-import-checked]').checked=false;updateImportPreview();});box.querySelectorAll('[data-import-group]').forEach(e=>e.onchange=()=>{imported.results[+e.dataset.importGroup].group=e.value;box.querySelector('[data-import-checked]').checked=false;updateImportPreview();});box.querySelectorAll('[data-import-pick],[data-import-mode]').forEach(e=>e.onchange=()=>{box.querySelector('[data-import-checked]').checked=false;updateImportPreview();});box.querySelector('[data-import-all]').onchange=e=>{box.querySelectorAll('[data-import-pick]').forEach(x=>x.checked=e.target.checked);box.querySelector('[data-import-checked]').checked=false;updateImportPreview();};box.querySelector('[data-import-review-only]').onchange=e=>{box.querySelectorAll('tbody tr').forEach((tr,i)=>{const v=imported.results[i],duplicate=d.labs.some(x=>sameLab(x,v,d.date))||imported.results.some((x,j)=>j!==i&&sameLab(x,v,d.date));tr.hidden=e.target.checked&&!!v.unit&&!!v.reference&&!duplicate;});};restoreImport();updateImportPreview();bind();status('배치 위치와 원본 결과를 대조하면 한 번에 반영할 수 있습니다.');}
 function updateImportPreview(){const box=root.querySelector('[data-import-results]');if(!box||!imported)return;const picks=[...box.querySelectorAll('[data-import-pick]:checked')].map(e=>imported.results[+e.dataset.importPick]),counts=importPreview(d.labs,picks,box.querySelector('[data-import-mode]').value,d.date);box.querySelector('[data-import-preview]').textContent='배치: 혈구검사 '+picks.filter(r=>labTab(r)==='cbc').length+'개 · 혈청생화학검사 '+picks.filter(r=>labTab(r)==='labs').length+'개 · 요검사 '+picks.filter(r=>labTab(r)==='urine').length+'개 · 추가 검사 '+picks.filter(r=>labTab(r)==='additional').length+'개 / 선택 '+picks.length+'개 · 새로 추가 '+counts.added+'개 · 기존 결과 반영 '+counts.replaced+'개 · 기존 값 유지 '+counts.kept+'개';const all=box.querySelector('[data-import-all]');all.checked=!!picks.length&&picks.length===imported.results.length;all.indeterminate=picks.length>0&&picks.length<imported.results.length;}
 function applyImport(){if(!imported||!root.querySelector('[data-import-checked]')?.checked){status('원본 대조를 확인해주세요.');return;}const selected=[...root.querySelectorAll('[data-import-pick]:checked')].map(e=>imported.results[+e.dataset.importPick]);if(!selected.length){status('반영할 검사를 선택해주세요.');return;}if(selected.some(r=>importDateMismatch(fileQueue[importSources.get(r)]))){rememberImport();importState.checked=false;refreshImportResults();status('검사일이 다른 결과는 현재 기록에 반영할 수 없습니다. 원본 날짜를 확인해주세요.');return;}if(selected.some(r=>!r.name.trim()||!String(r.value??'').trim())){status('검사명과 결과를 확인해주세요. 결과가 없는 항목은 선택을 해제해주세요.');return;}const merged=mergeLabs(d.labs,selected,root.querySelector('[data-import-mode]').value,d.date);if(merged.length>160){status('검사 결과는 160개 이하로 입력해주세요.');return;}if(labDefaultFingerprint(d.labs)!==labDefaultFingerprint(merged))fillUndo=null;d.labs=merged;changed();const kept=fileQueue.filter(f=>!f.result||importDateMismatch(f));closeFile();fileQueue=kept;error='검사 결과 반영 완료 · 혈구·혈청생화학·요검사·추가 검사에 분류했습니다. 저장 전'+(kept.length?' · 검사일 확인·미완료 파일 '+kept.length+'개는 파일 검토에 남겨두었습니다.':'');render();}
 async function print(){
  if(busy)return;if(fileQueue.length){status('미반영 검사 파일이 있습니다. 파일 검토를 이어서 반영하거나 취소한 뒤 미리보기를 열어주세요.');return;}
  const win=g.open('','_blank');if(!win){status('팝업을 허용해주세요.');return;}win.opener=null;
  if(dirty||pending){if(!edit()){win.close();status('저장되지 않은 변경이 있습니다. 편집 권한을 확인해주세요.');return;}win.document.write('<!doctype html><meta charset="utf-8"><p>작성 내용을 저장한 뒤 보고서를 준비합니다.</p>');win.document.close();if(!await save()){win.close();return;}if(win.closed)return;}
  const branding=copy(a.hospital?.()||{name:a.clinicName?.()||''});
  const n=epoch,chart=copy(d),patient={...item.patient,species:item.body.species},wanted=chart.images.filter(x=>x.includeInPrint!==false),loaded=new Map();
  let running=false,failed=[];let comparison=null;try{comparison=(await ensurePrior())?.chart||null;if((chart.comparisonRecordId||'')!==(d.comparisonRecordId||''))throw Error('비교 검사 선택이 변경됐습니다. 다시 출력해주세요.');}catch(e){win.close();status('비교 검사를 확인하지 못해 출력을 중단했습니다. '+e.message);return;}
  const valid=()=>!win.closed&&live(n);
  const show=()=>{if(!valid())return;win.document.open();win.document.write('<!doctype html><meta charset="utf-8"><title>건강검진 보고서 준비</title><style>body{font:16px/1.6 sans-serif;color:#183b40;padding:24px}button{font:inherit;padding:10px;margin:6px;border:1px solid #cbdad8;border-radius:8px;background:white;color:#183b40}</style><h1>보고서 준비</h1><p role="status">사진 '+loaded.size+' / '+wanted.length+'장 준비 완료'+(running?' · 불러오는 중…':'')+'</p>'+(failed.length&&!running?'<p>사진 '+failed.length+'장을 불러오지 못했습니다. 다시 시도하거나, 누락 표시를 남기고 출력할 수 있습니다.</p><button data-retry>실패한 사진만 다시 불러오기</button><button data-omit>실패한 사진 제외하고 미리보기</button>':'')+'<button data-cancel>취소</button>');win.document.close();win.document.querySelector('[data-cancel]').onclick=()=>win.close();const retry=win.document.querySelector('[data-retry]'),omit=win.document.querySelector('[data-omit]');if(retry)retry.onclick=()=>void load(failed);if(omit)omit.onclick=()=>finish(true);};
  const finish=omit=>{if(!valid()){if(!win.closed)win.close();return;}const images=wanted.filter(im=>loaded.has(im.id)).map(im=>({...im,dataUrl:loaded.get(im.id)}));let html=reportHTML(chart,patient,images,branding,{previous:comparison});if(omit&&failed.length)html=html.replace('</h1>','</h1><p class="draft">사진 '+failed.length+'장 불러오기 실패로 제외: '+failed.map(im=>esc((kinds[im.kind]||'사진')+' '+(wanted.findIndex(x=>x.id===im.id)+1)+(im.caption?' · '+reportSourceText(im.caption):''))).join(', ')+'</p>');const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));const cleanup=()=>URL.revokeObjectURL(url);win.addEventListener('load',()=>{if(win.location.href===url)cleanup();},{once:true});win.location.replace(url);if(a.demo){let attempts=0;const ready=()=>{if(!valid()||++attempts>300)return;try{if(win.location.href===url&&win.document.body?.dataset.reportReady==='true'){a.demoEvent?.('preview',{id:item?.id,patientId:item?.patient_id});return;}}catch{}setTimeout(ready,100);};setTimeout(ready,100);}setTimeout(cleanup,60000);};
  const load=async targets=>{if(running||!valid())return;running=true;const queue=[...targets],errors=[];failed=[];show();await Promise.all(Array.from({length:Math.min(3,queue.length)},async()=>{while(queue.length&&valid()){const im=queue.shift();try{const url=await imageURL(im);if(!url)throw Error('사진 없음');if(valid())loaded.set(im.id,url);}catch(e){errors.push(im);}if(valid())show();}}));running=false;failed=errors;if(!valid()){if(!win.closed)win.close();return;}if(failed.length)show();else finish(false);};
  await load(wanted);
 }

 function back(){if(busy)return;resourceUsage?.dispose();resourceUsage=null;photoObserver?.disconnect();screen='list';renderList();void listOpen();}
 function bind(){root.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{if(busy)return;switch(b.dataset.action){case 'resume':++epoch;screen=item.id?'record':'start';screen==='record'?render():renderStart();break;case 'new':begin();break;case 'refresh':void listOpen();break;case 'more':void listOpen(true);break;case 'back':back();break;case 'save':void save();break;case 'delete':void deleteRecord(item.id);break;case 'complete':void save(true);break;case 'addrow':if(d.labs.length<160){d.labs.push(row({name:step==='additional'?({stool:'분변검사',cytology:'세포검사'}[additionalCategory]||''):'',group:step==='urine'?'요검사':step==='cbc'?'CBC · 혈구검사':step==='labs'?'기타 혈액검사':({pressure:'혈압',cardiac:'심장표지자',endocrine:'호르몬검사',infection:'감염성 검사'}[additionalCategory]||'기타 검사')}));labFilters[step]='all';labSearch[step]='';changed();render();focusLab(d.labs.length-1);}break;case 'import':case 'resume-import':importScreen();break;case 'read-file':void readFile();break;case 'apply-import':applyImport();break;case 'cancel-import':rememberImport();importOpen=false;render();break;case 'discard-import':if(!fileQueue.length||g.confirm('아직 반영하지 않은 파일 검토 내용을 버릴까요?')){closeFile();error='';render();}break;case 'ai':void generate();break;case 'ai-compare':void generate(true);break;case 'apply-ai':applySelectedAI();break;case 'undo-ai':if(undoAI&&!proposal?.compareOnly){const plan=undoPlan();if(!plan.keys.length){updateUndoControls();break;}if(undoAI.automatic){const u=undoAI,kept=plan.kept;for(const k of plan.keys)editManagementProse(d,k,u.values[k]);d.aiSource=kept.length?'':u.source;proposal=u.proposal;proposalBasis=u.basis;proposalStale=proposalContext(d)!==u.basis;proposalApplied=[];aiSelection=null;undoAI=null;changed(false);error=kept.length?'AI 반영을 되돌렸습니다. 이후 직접 수정한 항목은 유지했습니다.':'AI 반영 전 내용으로 되돌렸습니다.';render();break;}for(const [key,value] of Object.entries(undoAI.values))editManagementProse(d,key,value);d.aiSource=undoAI.source;proposal=undoAI.proposal;proposalBasis=undoAI.basis;proposalStale=undoAI.stale;proposalApplied=undoAI.applied;aiSelection=new Set(undoAI.selection);undoAI=null;changed(false);render();}break;case 'discard-ai':clearProposal();render();break;case 'print':void print();break;}});}
 function context(){return item?{...item.patient,...d?.patient,name:item.patient.name,id:item.patient_id,species:item.body.species,weight:d?.weight}:null;}
 const onScroll=()=>{if(!d||screen!=='record')return;const top=scrollHost().scrollTop;if(!compact&&top>260)compact=true;else if(compact&&top<80)compact=false;root.classList.toggle('hc-scrolled',compact);};g.addEventListener('scroll',onScroll,true);const onComposition=e=>{composing=e.type==='compositionstart';if(!composing)scheduleAutosave();};root.addEventListener('compositionstart',onComposition);root.addEventListener('compositionend',onComposition);const clearInvalid=e=>e.target.removeAttribute?.('aria-invalid');root.addEventListener('input',clearInvalid);const before=e=>{if(dirty||fileQueue.length||proposal||proposalCache.size){e.preventDefault();e.returnValue='';}};g.addEventListener('beforeunload',before);
 return {open(){if(d&&screen==='record')render();else if(screen==='start')renderStart();else void listOpen();},openRecord,fromPatient:begin,fromConnection(c){return begin({...c.patient,entryDate:c.entryDate||c.date,connectionContext:c,...g.ClinicConnections.sexParts(c.patient),species:g.ClinicConnections.species(c.patient.species),connectionNote:c.revisitPurpose||(c.kind==='intake'?g.ClinicConnections.intakeNote(c.source):'')});},fromInpatient(source,p){begin({...p,weight:source?.body?.weight??p?.weight});},context,workspaceContext(){return item?{patient:context(),recordId:item.id,date:d.date,weight:d.weight,state:conflict?'conflict':error.startsWith('저장 실패')?'error':busy?'saving':dirty||fileQueue.length?'editing':'saved',clinicalStatus:d.clinicalStatus}:null;},leave(){return !busy&&!moveDialog;},sync(){if(!a.ready()||a.identity()!==scope){reset();scope=a.identity();root.replaceChildren();}else buttons();},dispose(){proposalCache.clear();reset();g.removeEventListener('beforeunload',before);g.removeEventListener('scroll',onScroll,true);root.removeEventListener('compositionstart',onComposition);root.removeEventListener('compositionend',onComposition);root.removeEventListener('input',clearInvalid);root.replaceChildren();}};
}
const api={managementBrief,managementSummaryKey,managementSummaryText,mergeManagementSummaries,radiographKeys,radiographValues,radiographText,radiographReport,editManagementProse,aiComparisonBlocks,managementSourceChanges,labDefaultsUndo,undoLabDefaults,labReviewLabel,labDisplayStatus,missingLabDefaults,applyMissingLabDefaults,extraLabDefaults,manualExtraPanels,manualLabDefaults,addManualLabs,untouchedManualDefault,reportSourceText,reportCellChunks,reportExamEvidence,reportExamHighlights,managementBasis,managementCandidates,managementConfirmed,managementParts,proseLimit,followupBudget,followupDate,emptyLabMatch,labMatchesSearch,proposalContext,mediaQueue,workflowState,splitClinicalText,joinClinicalText,additionalFamily,mount,blank,row,rangeStatus,reportHTML,reportSections,labComparison,reportLabGuides,mergeHealthcheck,nextWorkStep,stepBadge,proseDiff,labGroup,groupedLabs,canonicalName,normalizedLab,mergeLabs,importPreview,labTab,needsReview,patientDetail,PHOTO_LIMIT};if(typeof module==='object'&&module.exports)module.exports=api;else g.HealthcheckRecord=api;
})(typeof window==='undefined'?globalThis:window);
