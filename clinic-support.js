/* Clinic-owned consent snapshots and resource bookings. No public signing link. */
(function(g){'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const local=v=>v?new Date(new Date(v).getTime()+32400000).toISOString().slice(0,16):'';
 const day=()=>local(new Date()).slice(0,10),stamp=v=>v?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'—';
 const timeRange=(start,end)=>{const a=local(start),b=local(end);return a.slice(0,10)===b.slice(0,10)?a.slice(11)+' ~ '+b.slice(11):a.slice(5).replace('T',' ')+' ~ '+b.slice(5).replace('T',' ');};
 const labels={draft:'작성 중',signed:'서명 완료',void:'철회·사용 중지',deleted:'휴지통',booked:'예약',cancelled:'취소'};
 const sections=[['diagnosis','진단명·의심되는 질환 및 주요 증상'],['necessity','진료의 필요성'],['method','진료 방법·내용'],['risks','전형적으로 발생할 수 있는 후유증·부작용'],['precautions','진료 전후 주의사항과 관리 방법']];
 const consentKinds=[['surgery','내부 장기·뼈·관절 수술'],['transfusion','수혈'],['admission','입원 동의서'],['discharge','퇴원 동의서'],['euthanasia','안락사 동의서'],['other','그 외 진료']];
 const titles={surgery:'수술 동의서',transfusion:'수혈 동의서',admission:'입원 동의서',discharge:'퇴원 동의서',euthanasia:'안락사 동의서',other:'진료 동의서'};
 const typeFields={
  admission:{labels:['진단명·입원이 필요한 상태','입원 목적·예상 기간','입원 중 검사·치료·관찰 계획','입원 중 예상 위험·상태 변화','면회·연락·응급 상황 협의'],hints:['입원이 필요한 환자의 현재 상태를 작성하세요.','입원 목적과 예상 기간, 연장 여부를 설명하세요.','예정된 검사·치료와 관찰 범위, 추가 설명이 필요한 처치를 적으세요.','악화 가능성과 환자별 주의할 위험을 설명하세요.','연락 가능한 보호자·연락 방법, 면회, 상태 악화 시 연락 및 추가 진료 동의 절차를 적으세요.'],note:'입원 동의가 수술·수혈·안락사에 대한 일괄 동의를 뜻하지 않습니다. 필요한 진료는 별도로 설명하고 동의받으세요.',time:'입원 예정 일시',accept:'입원 계획과 주의사항을 설명받고 동의합니다.'},
  discharge:{labels:['진단명·퇴원 시 상태','퇴원 판단·잔여 문제','퇴원약·급여·상처·활동 관리','예상 경과·즉시 연락할 이상 징후','재진 일정·연락 방법·인계 사항'],hints:['퇴원 시 상태와 남아 있는 증상을 적으세요.','퇴원 판단과 추가 치료 필요성, 수의사 권고와 보호자 의사를 기록하세요.','약 이름·용법·기간, 식이·활동 제한과 가정 관리 방법을 적으세요.','회복 경과와 즉시 연락하거나 내원할 증상을 환자에 맞춰 설명하세요.','재진 날짜·예정 검사, 병원 연락처와 인계한 약·자료를 적으세요.'],note:'퇴원 동의는 치료 결과를 보장하거나 병원의 책임을 면제하는 문서가 아닙니다. 퇴원 전 상태와 가정 관리 계획을 함께 확인하세요.',time:'퇴원 예정 일시',accept:'퇴원 시 상태와 가정 관리·재진 계획을 설명받고 확인합니다.'},
  euthanasia:{labels:['진단명·현재 상태·예후','안락사 고려 사유·가능한 대안','진행 과정·고통 최소화 계획','예상 반응·회복 불가능성','보호자 입회·사후 인계 계획'],hints:['환자의 상태와 고통, 예후를 설명하세요.','치료·완화의료 등 가능한 대안과 각각의 한계, 안락사를 고려하는 이유를 적으세요.','담당 수의사가 환자별 진행 과정과 고통을 최소화하는 계획을 설명하세요. 약물·용량은 자동 작성하지 않습니다.','진행 중 나타날 수 있는 반응과 생명이 종료되어 되돌릴 수 없다는 점을 설명하세요.','보호자 입회 여부와 사후 인계·장례 관련 희망 및 연락 방법을 협의해 적으세요.'],note:'소유자 또는 적법하게 위임받은 사람인지 확인하고, 대안·회복 불가능성을 설명한 뒤 최종 의사를 확인하세요. 이 서식은 법정 중대진료 동의서를 대신하지 않습니다.',time:'시행 예정 일시',accept:'설명과 가능한 대안을 이해하고 안락사 시행에 동의합니다.'}
 };
 const sectionFields=b=>sections.map(([k,l],i)=>[k,typeFields[b.kind]?.labels[i]||l,typeFields[b.kind]?.hints[i]||'']);
 const legalConsent=b=>['surgery','transfusion'].includes(b.kind)&&b.generalAnesthesia;
 const specialConsent=b=>!!typeFields[b.kind];
 const patientReviewKeys=[...sections.map(([key])=>key),'cost'];
 // Reusable wording, not a diagnosis or a completed consent. Keep these texts in
 // the saved body and use the existing server-enforced review fields until confirmed.
 const consentPresetPrefix='carestep-consent-preset:',consentPresetRevision=3;
 const consentPresets={
  surgery:{name:'수술',fields:{
   necessity:'수술 목적·기대 효과와 가능한 대안: [입력: 현재 문제, 치료 목표, 대안 및 수술을 미룰 때의 예상 경과]\n수술 결과와 회복 과정은 반려동물의 상태와 치료 반응에 따라 달라질 수 있습니다.',
   method:'이번 수술의 내용: [입력: 수술명, 부위·좌우, 예정 범위]\n수술 계획을 변경해야 하는 경우에는 변경할 내용과 비용을 보호자에게 설명드리고 상의합니다.',
   risks:'수술 중이나 회복 과정에서 통증, 출혈, 감염, 상처가 늦게 아무는 문제 등이 생길 수 있습니다. 수술 종류와 반려동물이 기존에 앓고 있는 질환에 따라 위험이 달라질 수 있습니다.\n이번 수술에서 특히 주의할 위험과 재수술 가능성: [입력: 환자·수술별 위험]',
   precautions:'수술 전 준비와 수술 후 관리는 반려동물의 상태에 맞춰 안내드립니다.\n이번 환자의 준비·관리·재진 계획: [입력: 식사·약 사용, 상처·활동 관리, 즉시 연락할 증상, 재진 일정·연락 방법]'}},
  transfusion:{name:'수혈',fields:{
   necessity:'수혈이 필요한 이유와 기대하는 효과는 다음과 같습니다.\n현재 상태와 수혈 목적: [입력: 빈혈·출혈 등 현재 상태와 치료 목표]\n원인이 되는 질환의 치료 계획: [입력: 치료 계획]\n수혈 외에 선택할 수 있는 치료와 그 한계: [입력: 가능한 대안과 한계]',
   method:'사용할 혈액과 수혈 전 검사 계획은 다음과 같습니다.\n사용할 혈액제제(혈액 또는 혈액 성분): [입력: 제제 종류]\n수혈 전 상태 평가와 적합성 검사(수혈할 혈액이 맞는지 확인하는 검사): [입력: 검사·평가 계획]\n수혈 중에는 반려동물의 상태를 관찰합니다. 반응에 따라 수혈 속도를 조절하거나 중단하고, 추가 처치를 할 수 있습니다. 치료 계획이 달라지는 경우에는 변경할 내용과 비용을 설명드리고 상의합니다.',
   risks:'수혈 중이나 수혈 후에 발열, 알레르기 반응, 적혈구가 파괴되는 반응, 혈액량 증가에 따른 부담, 감염 전파 등의 문제가 생길 수 있습니다.\n반려동물의 상태를 고려해 특히 주의할 위험과 추가 수혈 가능성: [입력: 환자별 위험·예상 경과]',
   precautions:'수혈 후에는 안내드린 증상이 나타나는지 살펴봐 주세요.\n관찰할 증상과 즉시 병원에 연락해야 할 상황: [입력: 환자별 주의사항]\n다음 검사 일정과 연락 방법: [입력: 일정·연락처]\n완료된 검사와 결과: [입력: 완료된 혈액형·적합성·감염 관련 검사와 결과]\n시행하지 않는 권장 검사에 대한 안내: [입력: 해당 검사·이유·한계와 대안]'}},
  admission:{name:'입원',fields:{
   necessity:'입원을 권하는 이유와 예상 기간은 다음과 같습니다.\n입원이 필요한 상태와 치료 목표: [입력: 현재 상태·입원 목적]\n예상 입원 기간: [입력: 기간]\n입원 기간은 반려동물의 상태와 치료 반응에 따라 달라질 수 있습니다.',
   method:'입원 중에는 다음과 같은 검사·치료와 상태 관찰을 계획하고 있습니다.\n예정된 검사와 치료: [입력: 검사·치료 내용]\n상태를 확인하는 방법과 범위: [입력: 실제 관찰 계획]\n추가 진료나 입원 기간 연장이 필요하면 내용과 비용을 설명드리고 상의합니다. 입원에 동의하셨더라도 수술·수혈·안락사처럼 별도 설명과 동의가 필요한 절차는 따로 안내드립니다.',
   risks:'입원 치료 중에도 질환이 악화하거나 치료 반응에 따라 계획을 바꿔야 할 수 있습니다.\n현재 상태에서 예상되는 변화와 특히 주의할 위험: [입력: 환자별 위험]',
   precautions:'입원 중 연락과 응급 상황에 대한 안내입니다.\n야간·휴일에 근무하는 인력과 상태 변화 시 대응 방법: [입력: 실제 운영 방식]\n면회와 병원 연락 방법: [입력: 운영 안내]\n상태가 달라졌을 때 병원에서 연락드릴 보호자와 전화번호: [입력: 연락 정보]\n응급 상황에서의 진료와 다른 병원으로 옮겨야 할 경우의 계획: [입력: 보호자와 상의한 내용]'}},
  discharge:{name:'퇴원 안내·확인',fields:{
   necessity:'퇴원 시 상태와 이후 치료 계획은 다음과 같습니다.\n퇴원 판단의 이유와 아직 남아 있는 증상·문제: [입력: 판단 근거·남은 문제]\n추가 치료와 경과 확인 계획: [입력: 계획]\n치료를 마치기 전 퇴원을 요청하신 경우 함께 상의할 내용: [입력: 권고한 치료·퇴원 요청 이유·치료 중단 시 위험·대안 또는 해당 없음]',
   method:'집에서 사용할 약과 관리 방법은 다음과 같습니다.\n약 이름·사용 방법·사용 기간: [입력: 약물·용법·기간 또는 없음]\n식사·활동·상처 관리: [입력: 환자별 관리 방법]\n약은 안내받은 방법대로 사용해주세요. 약이나 관리 방법을 바꿔야 할 경우에는 병원에 문의해주세요.',
   risks:'퇴원 후 예상되는 회복 과정: [입력: 예상 경과]\n즉시 병원에 연락하거나 방문해야 할 증상: [입력: 환자별 주의할 증상]\n반려동물의 상태가 달라지면 다음 진료일까지 기다리지 말고 병원에 연락해주세요.',
   precautions:'다음 진료와 검사 일정: [입력: 일정]\n병원 연락처와 진료시간 외 연락 방법: [입력: 연락 방법]\n받아 가실 약·안내자료와 확인할 사항: [입력: 전달 내용]\n퇴원 후에도 안내드린 치료와 관리를 이어가고, 정해진 일정에 맞춰 상태를 확인받아 주세요.'}},
  euthanasia:{name:'안락사',fields:{
   necessity:'안락사를 고려하는 이유와 다른 선택지를 함께 설명드립니다.\n현재의 고통, 앞으로 예상되는 상태와 담당 수의사의 판단: [입력: 환자별 상태와 판단]\n현재 치료를 계속하는 방법, 통증과 불편을 줄이는 치료·돌봄 등 다른 선택지와 한계: [입력: 가능한 대안과 한계]',
   method:'진행 과정과 고통·불안을 줄이기 위한 계획: [입력: 담당 수의사의 환자별 설명]\n보호자께서 충분히 질문하고 설명을 들으실 수 있도록 안내드립니다. 시행 전에는 보호자의 최종 의사를 다시 확인합니다.',
   risks:'진행 중 나타날 수 있는 반응: [입력: 환자별 과정·반응 설명]\n안락사는 반려동물의 생명을 종료하는 절차이며, 시행 후에는 되돌릴 수 없습니다.',
   precautions:'동의하시는 분이 동물의 소유자인지, 또는 소유자로부터 동의 권한을 위임받으셨는지 확인합니다.\n진행 중 보호자께서 함께 계실지 여부: [입력: 입회 여부]\n안락사 후 반려동물을 모셔 갈 분·장례 계획·연락 방법: [입력: 보호자와 상의한 내용]\n시행 여부와 이후 절차는 보호자의 뜻을 확인한 뒤 결정합니다.'}},
  other:{name:'검사·처치',fields:{
   necessity:'검사·처치를 권하는 이유와 기대하는 효과는 다음과 같습니다.\n확인하거나 치료하려는 문제: [입력: 진단명·의심되는 상태]\n검사·처치명과 목적: [입력: 검사·처치명·확인하려는 내용 또는 치료 목표]\n다른 선택지와 그 한계: [입력: 가능한 대안과 한계]',
   method:'예정된 검사·처치의 방법과 범위: [입력: 시행 부위·방법·범위]\n추가 검사나 처치가 필요한 경우에는 내용과 비용을 설명드리고 상의합니다.',
   risks:'검사를 하더라도 원인이 명확히 밝혀지지 않을 수 있으며, 추가 검사나 치료가 필요할 수 있습니다.\n이번 검사·처치에서 생길 수 있는 문제와 반려동물의 상태를 고려해 특히 주의할 위험: [입력: 검사·처치별 위험]',
   precautions:'검사·처치 전 준비사항: [입력: 준비 방법]\n검사·처치 후 관리 방법: [입력: 관리 방법]\n즉시 병원에 연락해야 할 증상: [입력: 주의할 증상]\n다음 안내 일정과 연락 방법: [입력: 일정·연락처]'}}
 };
 const consentAnesthesiaHeading='마취·진정 설명 (기본 문구 2026-11-18)';
 const consentLegacyAnesthesiaMethod='검사·처치·수술에 필요한 마취·진정 계획을 설명드립니다.\n마취·진정 방법: [입력: 실제 계획]\n시행 전 상태 평가와 검사: [입력: 평가·검사 계획]\n마취·회복 중 상태 관찰과 통증을 줄이기 위한 계획: [입력: 실제 계획]';
 const consentAnesthesiaFields={
  method:'검사·처치·수술에 필요한 마취·진정 계획을 설명드립니다.\n마취 방법·사전 평가·관찰 계획: [입력: 마취 방법, 평가·검사, 마취·회복 중 관찰·통증 관리 계획]',
  risks:'마취·진정 중이나 회복 과정에서 호흡이나 혈액순환의 이상, 체온 변화, 회복 지연 등이 생길 수 있습니다. 심한 경우에는 생명이 위태로워질 수 있습니다.\n반려동물의 상태를 고려해 특히 주의할 위험: [입력: 환자별 위험요인]',
  precautions:'마취·진정 전후에는 안내받은 식사·물 섭취·약 사용 방법을 따라주세요.\n준비사항과 회복 중 관리 방법: [입력: 환자별 안내]\n사전 검사를 하더라도 모든 위험을 미리 알거나 예방할 수는 없습니다.\n권장 검사 중 시행하지 않는 항목이 있는 경우의 이유, 확인하기 어려운 점과 다른 선택지: [입력: 상의한 내용 또는 해당 없음]'
 };
 // Editable common plans based on AAHA 2020; no patient findings, doses or fixed fasting periods.
 const consentAnesthesiaPlans={
  general:{method:'문진·신체검사와 필요한 사전 검사로 현재 상태와 마취 위험을 평가하고, 상태에 맞는 약물과 방법으로 전신마취를 진행합니다.\n기도를 확보하고 산소 공급·환기를 관리하며, 마취 중 호흡·혈중 산소·이산화탄소·심박·혈압·체온 등 상태를 관찰합니다.\n환자 상태와 시술에 맞춰 통증을 조절하고, 회복기에도 호흡·순환·체온·의식과 통증을 확인합니다.',precautions:'금식·음수·기존 약 사용은 나이와 질환, 진료 일정에 맞춰 개별 안내합니다. 회복 중에는 보온과 상태 관찰을 지속하며, 충분히 회복한 뒤 상태에 맞춰 물과 식사를 재개합니다.\n귀가 후 호흡곤란, 심한 처짐, 반복 구토, 조절되지 않는 통증 등 이상이 있으면 병원에 바로 연락합니다.'},
  sedation:{method:'문진·신체검사와 필요한 사전 검사로 현재 상태와 진정 위험을 평가하고, 상태와 시술에 맞춰 진정 방법과 깊이를 조절합니다.\n진정 중 호흡·산소화·순환·체온과 진정 깊이를 관찰하고, 필요 시 산소 공급과 기도·호흡 보조에 대응합니다.\n통증이 예상되는 시술에는 적절한 통증 관리를 병행하고, 회복기에도 의식·호흡·순환과 통증을 확인합니다.',precautions:'식사·물 섭취와 기존 약 사용은 진정 깊이와 환자 상태에 맞춰 개별 안내합니다. 회복 중 보온과 상태 관찰을 지속하며, 충분히 회복한 뒤 물과 식사를 재개합니다.\n귀가 후 호흡곤란, 심한 처짐, 반복 구토, 조절되지 않는 통증 등 이상이 있으면 병원에 바로 연락합니다.'}
 };
 function consentAnesthesiaDefaults(b,template){
  const defaults=consentAnesthesiaPlans[consentAnesthesiaPlan(b)];if(!defaults||specialConsent(b))return [];
  const changes=[];for(const key of ['method','precautions']){const model=consentDraftModel(b,key),rows=model?.anesthesia,targets=Array.isArray(rows)?rows.filter(r=>r.token&&r.enabled&&!r.optional):[];if(targets.length!==1||targets[0].value.trim())continue;const saved=String(template?.body?.[key]||'').trim();targets[0].value=saved||defaults[key];const after=consentDraftText(model);if(after.length<=consentLimit(key))changes.push({key,after});}return changes;
 }
 const consentPresetReferences=[
  ['수의사법·설명 및 비용 고지','https://www.law.go.kr/LSW/lsInfoR.do?ancYnChk=0&chrClsCd=010202&efYd=20261113&lsiSeq=285929'],
  ['시행규칙·범위 및 법정 서식','https://law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lspttninfSeq=176521'],
  ['대한수의사회 공개 권고 양식','https://www.kvma.or.kr/kvma_info?name=0&num=1120&pagenum=1&tbl=0'],
  ['AAHA 마취·모니터링 지침 · 기본 계획 근거','https://www.aaha.org/wp-content/uploads/2020/02/anesthesia_and_monitoring_guidelines_final.pdf'],
  ['AAHA 마취 설명 지침','https://www.aaha.org/resources/2020-aaha-anesthesia-and-monitoring-guidelines-for-dogs-and-cats/phase-1-preanesthesia/step-2-client-education/'],
  ['ISFM 고양이 수혈 지침·공개 초록','https://pubmed.ncbi.nlm.nih.gov/33896248/'],
  ['AAHA/IAAHPC 임종 관리 지침','https://www.aaha.org/resources/2016-aaha-iaahpc-end-of-life-care-guidelines/end-of-life-event/'],
  ['RCVS 설명·동의 지침','https://www.rcvs.org.uk/veterinary-professionals/conduct-and-guidance/supporting-guidance/11-communication-and-consent']
 ];
 const consentHasPlaceholder=value=>/\[입력\s*:[^\]]*\]/.test(String(value||''));
 const consentPresetSource=kind=>({sourceId:consentPresetPrefix+kind,title:'CARESTEP 기본 문구 · '+consentPresets[kind].name+(kind==='surgery'?' (2026-11-20)':' (2026-11-18)'),revision:kind==='surgery'?4:consentPresetRevision});
 // An appended anesthesia title does not change an approved procedure's source identity.
 const isConsentPresetSource=source=>!!source&&(source.sourceId?String(source.sourceId).startsWith(consentPresetPrefix):String(source.title||'').includes(consentAnesthesiaHeading));
 function untouchedConsentPreset(b,key){const x=b.explanationSources?.[key];return x?.sourceId===consentPresetPrefix+b.kind&&x.revision===(b.kind==='surgery'?4:consentPresetRevision)&&String(b[key]||'').trim()===consentPresetText(b.kind,key)&&x.text===consentPresetText(b.kind,key);}
 function seedConsentPreset(b){const preset=consentPresets[b.kind];if(!preset)return b;b.explanationSources={...b.explanationSources};const review=new Set(b.patientReviewFields||[]);for(const key of Object.keys(preset.fields)){const value=consentPresetText(b.kind,key);if(String(b[key]||'').trim())continue;b[key]=value;b.explanationSources[key]={...consentPresetSource(b.kind),text:value,context:explanationContext(b)};review.add(key);}b.patientReviewFields=[...review];return b;}

 const consentOptionalLines=[
  ['surgery','method','조직검사나 추가 절제 등 별도로 상의할 사항:','조직검사·추가 절제 등 별도 협의가 필요함'],
  ['discharge','necessity','치료를 마치기 전 퇴원을 요청하신 경우 함께 상의할 내용:','치료 완료 전 보호자가 퇴원을 요청함'],
  ['transfusion','precautions','완료된 검사와 결과:','이미 완료된 검사 결과가 있음'],
  ['transfusion','precautions','시행하지 않는 권장 검사에 대한 안내:','시행하지 않는 권장 검사가 있음'],
  ['other','risks','검사를 하더라도','이번 진료에 검사가 포함됨'],
  ['anesthesia','precautions','권장 검사 중 시행하지 않는 항목이 있는 경우','시행하지 않는 권장 검사가 있음']
 ];
 const consentNoMedication=value=>/^(?:없음|약 없음|퇴원약 없음|처방 없음|처방약 없음)$/.test(String(value||'').trim());
 const consentEscapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 function consentDraftRows(template,kind,key){return template.split('\n').map(line=>{const match=line.match(/\[입력\s*:\s*([^\]]*)\]/),optional=consentOptionalLines.find(x=>x[0]===kind&&x[1]===key&&line.startsWith(x[2]));return {medicationAdvice:kind==='discharge'&&key==='method'&&line.startsWith('약은 안내받은'),line,prefix:match?line.slice(0,match.index):line,suffix:match?line.slice(match.index+match[0].length):'',token:match?.[0]||'',hint:match?.[1]||'',label:match?line.slice(0,match.index).replace(/:\s*$/,''):line,optional:optional?.[3]||'',enabled:!optional,value:''};});}
 function consentDraftParse(template,text,kind,key){const rows=consentDraftRows(template,kind,key);let pattern='^';for(const row of rows){const part=consentEscapeRegex(row.prefix)+(row.token?'([\\s\\S]*?)'+consentEscapeRegex(row.suffix):'')+'\\n';pattern+=row.optional||row.medicationAdvice?'('+part+')?':part;}const match=(text+'\n').match(new RegExp(pattern+'$'));if(!match)return null;let i=1;for(const row of rows){if(row.optional||row.medicationAdvice){const included=match[i++]!==undefined;if(row.optional)row.enabled=included;}if(row.token){const value=match[i++];row.value=value===row.token||value==null?'':value;}}return rows;}
 function consentDraftRender(rows){const noMedication=rows.some(r=>r.label==='약 이름·사용 방법·사용 기간'&&consentNoMedication(r.value));return rows.filter(r=>(!r.optional||r.enabled)&&!(r.medicationAdvice&&noMedication)).map(r=>r.token?r.prefix+(r.value.trim()||r.token)+r.suffix:r.line).join('\n');}
 function consentPresetText(kind,key){return consentDraftRender(consentDraftRows(consentPresets[kind].fields[key],kind,key));}
 function consentDraftModel(b,key){const raw=String(b[key]||''),nonePlan=raw.startsWith('선택한 마취 계획: 마취·진정 없음\n')?'선택한 마취 계획: 마취·진정 없음\n':'',text=nonePlan?raw.slice(nonePlan.length):raw,source=b.explanationSources?.[key];const currentPreset=isConsentPresetSource(source)&&source.revision===(b.kind==='surgery'?4:consentPresetRevision);const at=text.indexOf(consentAnesthesiaHeading),plan=text.match(/선택한 마취 계획: (전신마취|진정)\n/),base=(at<0?text:text.slice(0,at).replace(/선택한 마취 계획: (전신마취|진정)\n?$/,'').trimEnd()),extra=at<0?'':text.slice(at+consentAnesthesiaHeading.length).trimStart();const template=currentPreset?consentPresets[b.kind]?.fields[key]:!isConsentPresetSource(source)&&source?.text&&consentHasPlaceholder(source.text)?(b.kind==='surgery'&&key==='method'?consentSurgerySourceText(source.text,raw):source.text).replace(/^선택한 마취 계획: 마취·진정 없음\n/,'').split(consentAnesthesiaHeading)[0].replace(/선택한 마취 계획: (전신마취|진정)\n?$/,'').trimEnd():null;const rows=template?consentDraftParse(template,base,currentPreset?b.kind:'approved',key):null,anesthesia=extra&&consentAnesthesiaFields[key]?(consentDraftParse(consentAnesthesiaFields[key],extra,'anesthesia',key)||(key==='method'?consentDraftParse(consentLegacyAnesthesiaMethod,extra,'anesthesia',key):null)):null;if(!rows&&!anesthesia)return null;return {nonePlan,base:rows||base,anesthesia:anesthesia||extra,hasAnesthesia:at>=0,plan:plan?.[0]||''};}
 function consentDraftText(model){const base=Array.isArray(model.base)?consentDraftRender(model.base):model.base,extra=Array.isArray(model.anesthesia)?consentDraftRender(model.anesthesia):model.anesthesia;return (model.nonePlan||'')+[base,model.hasAnesthesia?(model.plan||'')+consentAnesthesiaHeading+'\n'+extra:''].filter(Boolean).join('\n\n');}
 function consentDraftNeedsFullEditor(model){return !!model&&['base','anesthesia'].some(part=>Array.isArray(model[part])?model[part].some(row=>consentHasPlaceholder(row.prefix)||consentHasPlaceholder(row.suffix)):consentHasPlaceholder(model[part]));}
 const consentLimit=name=>['method','risks','precautions'].includes(name)?6000:['guardianPhone','guardianAddress','hospitalAddress','patientNotes','diagnosis','necessity','cost','emergencyReason'].includes(name)?2000:200;
 const field=(name,label,value='',type='text',required=false)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'"'+(required?' required':'')+' maxlength="2000"></label>';
 const area=(name,label,value='')=>'<label class="su-wide">'+label+'<textarea name="'+name+'" rows="3" maxlength="6000">'+esc(value)+'</textarea></label>';
 const check=(name,label,checked=false)=>'<label class="su-check"><input type="checkbox" name="'+name+'"'+(checked?' checked':'')+'>'+label+'</label>';
 function educationSections(t,kind){const blocks=[],add=(title,value,target='')=>{const text=(Array.isArray(value)?value.filter(x=>typeof x==='string').join('\n'):typeof value==='string'?value:'').trim();if(text)blocks.push({title:String(title||'설명'),text,target:kind==='euthanasia'?'':target});};add('자료 개요',t.description);for(const section of t.sections||[]){if(!Array.isArray(section))continue;const [title,value]=section,h=String(title||'');let target='';if(/필요성|목적|적응증/.test(h))target='necessity';else if(/합병증|부작용|예상 위험/.test(h))target='risks';else if(/수술 방법|시술 방법|진료 방법|검사 과정|진행 과정/.test(h))target='method';else if(/관리|주의|재검|재진|활동|운동|상처|투약|식사|급여|퇴원|연락|준비/.test(h))target=kind==='discharge'&&!/재검|재진|연락/.test(h)?'method':'precautions';add(h,value,target);}add('즉시 병원에 연락할 위험 신호',t.redFlags,kind==='discharge'?'risks':'precautions');return blocks;}
 // Match only named topics, not words from arbitrary clinical paragraphs.
 const explanationContext=b=>JSON.stringify([b.kind||'',b.patientId||'',b.patientName||'',b.species||'',b.title||'']);
 const consentTopic=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\[[^\]]*\]/g,' ').replace(/진료\s*프로토콜|보호자\s*(?:교육|안내)?자료|동의서|회복관리|수술\s*후|수술|시술|검사|치료|진료|안내|강아지|고양이|반려견|반려묘|입원|퇴원|전신마취|프로토콜|관리|교육|dog|cat|canine|feline/gi,' ').replace(/[^가-힣a-z0-9]+/g,' ').trim();
 const consentSpecies=value=>{const s=String(value||'').toLowerCase(),dog=/강아지|반려견|\bdog\b|\bcanine\b|(?:^|[·\s])개(?:$|[·\s])/.test(s),cat=/고양이|반려묘|\bcat\b|\bfeline\b/.test(s);return /both|공통/.test(s)||dog&&cat?'both':dog?'dog':cat?'cat':'';};
 // Short names must occur within a word: 비장 must not match 변비 + 장기.
 function consentNameMatches(value,query){const name=consentTopic(value),q=consentTopic(query),compact=q.replace(/\s/g,'');if(compact.length<2)return false;const words=name.split(/\s+/);return compact.length<=3?words.some(w=>w.includes(compact)):name.replace(/\s/g,'').includes(compact);}
 const consentKindPriority=(kind,current)=>kind===current?3:['surgery','other'].includes(current)&&['surgery','other'].includes(kind)?2:0;
 function rankConsentSources(items,query,species,currentKind){
  const topic=consentTopic(query),q=topic.replace(/\s/g,''),tokens=topic.split(/\s+/).filter(t=>t.length>=2);
  const animal=consentSpecies(species)||consentSpecies(query);
  const search=g.CarestepConsentSearch,abbreviation=search?.isAbbreviation(query);
  if(q.length<2||(!tokens.length&&!abbreviation))return [];
  return items.map(item=>{
   const sp=consentSpecies(item.species)||consentSpecies(item.title);
   if(animal&&sp&&animal!=='both'&&sp!=='both'&&animal!==sp)return null;
   const names=[item.disease||item.body?.disease,item.title,item.procedure];
   const matchesByName=abbreviation?search.inNames(item,query):names.some(n=>consentNameMatches(n,query))||tokens.every(t=>names.some(n=>consentNameMatches(n,t)));
   if(!matchesByName&&!search?.matches(item,query))return null;
   const [disease,title,procedure]=names.map(n=>consentTopic(n).replace(/\s/g,''));
   const score=(disease===q?120:procedure===q?110:title===q?90:consentNameMatches(names[0],query)?80:70)+(item.sourceKind==='hospital'?2:0);
   return {item,score,speciesKnown:!!sp};
  }).filter(Boolean).sort((a,b)=>consentKindPriority(b.item.kind,currentKind)-consentKindPriority(a.item.kind,currentKind)||b.score-a.score||String(a.item.title).localeCompare(String(b.item.title)));
 }
 function consentAnesthesiaPlan(b){const method=String(b.method||''),explicit=method.match(/선택한 마취 계획: (전신마취|진정|마취·진정 없음)/)?.[1];if(b.generalAnesthesia)return explicit&&explicit!=='전신마취'?'review':'general';if(explicit==='전신마취')return 'review';if(explicit==='진정')return 'sedation';if(explicit==='마취·진정 없음')return 'none';return [b.method,b.risks,b.precautions].some(v=>/마취|진정/.test(String(v||'')))?'review':'none';}

 // Match names only; never infer a treatment from a diagnosis or copy patient data into shared sources.
 const consentProcedureName=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/동의서|설명서|설명|[\s·,()（）\-]/g,'').trim();
 function consentExactProcedure(source,query){const q=consentProcedureName(query),p=consentProcedureName(source.procedure),d=consentProcedureName(source.disease);return !!q&&!!p&&q===p&&(!d||q!==d);}
 function consentChangeLimits(changes){return changes.filter(c=>typeof c.after==='string'&&c.after.length>consentLimit(c.key)).map(c=>({key:c.key,length:c.after.length,limit:consentLimit(c.key)}));}
 function consentTemplateBody(b){const body=Object.fromEntries(['kind','title','generalAnesthesia','diagnosis','necessity','method','risks','precautions','cost'].map(k=>[k,b[k]??'']));for(const [key] of sections){const m=consentDraftModel(b,key);if(!m)continue;for(const part of ['base','anesthesia'])if(Array.isArray(m[part]))for(const row of m[part])if(row.token)row.value='';body[key]=consentDraftText(m);}return body;}
 // Content fingerprints identify a template version independently of unrelated shared preference edits.
 function consentTemplateFingerprint(value){let a=2166136261,b=5381;for(const c of value){a=Math.imul(a^c.codePointAt(0),16777619);b=Math.imul(b,33)^c.codePointAt(0);}return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');}
 function consentTemplateOrigin(t,key){return sections.some(([k])=>k===key)?{sourceId:'carestep-consent-template:'+t.body.kind+':'+consentTemplateFingerprint(t.name),variantId:consentTemplateFingerprint(JSON.stringify([t.name,t.species||'unknown',['kind','title','generalAnesthesia','diagnosis','necessity','method','risks','precautions','cost'].map(k=>t.body[k]??'')])),title:'병원 서식 · '+t.name,revision:1}:undefined;}
 function consentLookupQuery(b,explicit=''){const title=String(b.title||'').trim(),generic=Object.values(titles).some(t=>t.replace(/\s/g,'')===title.replace(/\s/g,''));return explicit.trim()||(!generic&&consentTopic(title).replace(/\s/g,'').length>=2?title:'')||(!String(b.diagnosis||'').includes('[환자별 진단 확인 필요]')?String(b.diagnosis||'').split('\n')[0].trim():'');}
 function consentTemplateSpeciesLabel(t){return ({dog:'강아지',cat:'고양이',both:'강아지·고양이 공통'})[t.species]||'동물종 미지정 · 확인 필요';}
 function consentTemplateMatches(t,species){const animal=consentSpecies(species);return !animal||animal==='both'||!['dog','cat'].includes(t.species)||t.species===animal;}
 function consentTemplateRank(t,species){return t.species===consentSpecies(species)?0:t.species==='both'?1:2;}
 function consentSameSource(b,origin,key){const old=b.explanationSources?.[key];return !!(old&&origin&&old.sourceId===origin.sourceId&&(old.variantId||'')===(origin.variantId||'')&&(old.revision||0)===(origin.revision||0)&&old.context===explanationContext(b));}
 const anesthesiaPresetNames={general:'병원 마취 기본 계획 · 전신마취',sedation:'병원 마취 기본 계획 · 진정'};
 const isAnesthesiaPreset=t=>Object.values(anesthesiaPresetNames).includes(t?.name)&&t?.body?.title===t.name;
 function consentSuggestedTemplates(templates,query,species){const q=consentTopic(query).replace(/\s/g,'');if(q.length<2)return [];return templates.map((t,index)=>({t,index})).filter(x=>!isAnesthesiaPreset(x.t)).map(({t,index})=>({item:{id:'template-'+index,title:t.name,procedure:t.body.title,kind:t.body.kind,disease:'',species:t.species||'unknown',sourceKind:'template'},index})).filter(x=>consentTemplateMatches(x.item,species)&&[x.item.title,x.item.procedure].some(v=>consentNameMatches(v,query))).sort((a,b)=>consentTemplateRank(a.item,species)-consentTemplateRank(b.item,species));}
 const consentOperations=[['emergencyContact','응급·야간 연락','진료 시간, 연락처, 진료시간 외 연락·이송 안내'],['inpatientUpdates','입원 경과 안내','면회 안내, 경과 안내 시각·빈도, 연락 방법, 담당 역할, 상태 변화 시 연락'],['serviceScope','시행·의뢰 범위','원내 시행 가능 범위, 야간 감시, 의뢰 절차'],['standardProcedures','표준절차·담당','승인된 원내 절차의 이름·버전, 적용 범위와 담당 역할']];
 function consentOperationKey(label){const mapped={'야간·휴일에 근무하는 인력과 상태 변화 시 대응 방법':'serviceScope','면회와 병원 연락 방법':'inpatientUpdates','병원 연락처와 진료시간 외 연락 방법':'emergencyContact'};return mapped[label]||consentOperations.find(([,name])=>label==='병원 운영 · '+name)?.[0]||'';}
 function consentOperationReuse(label,operations){const key=consentOperationKey(label),value=String(operations?.[key]||'').trim();return key&&value?{label:'병원 설정 가져오기 · 확인 후 적용',value}:null;}
 function consentPatientQuestion(raw,kind){
  let label=String(raw).replace(/[\[\]\n\r]/g,' ').trim();
  if(kind==='surgery'){
   label=label.replace(/^수술 전 환자별 마취 적합성과 실제 수술 범위$/,'수술 전 환자별 마취 적합성');
   label=label.replace(/^(환자별 확정 계획\s*·\s*)실제 진료·수술 범위,\s*/,'$1');
  }
  return label;
 }
 function consentSourceTitle(source){return [source.title,source.procedure].map(x=>String(x||'').trim()).find(x=>x&&x.length<=200)||'';}

 // Only exact questions or deliberately equivalent labels share an answer.
 // Compound clinical questions keep their own input and remain reviewable.
 function consentQuestionIdentity(label){const n=String(label||'').replace(/[\s·:,.]/g,'').replace(/(?:를|을)?(?:확인해주세요|확인필요|확인합니다|확인|입력)[.!]?$/,'');return ({수술부위:'site',수술부위좌우:'site',부위좌우:'site',실제수술범위:'scope',예정수술범위:'scope',수술범위:'scope',환자별진료범위:'scope',다음진료일정:'followup',재검일정:'followup',재진일정:'followup'})[n]||'exact:'+n;}
 function consentCandidateTitle(item){const disease=String(item.disease||'').trim();if(disease&&disease.length<=55&&!/[。!?\n]/.test(disease))return disease;const intro=disease.match(/^(.{2,35}?)(?:은|는)\s/);if(intro)return intro[1];return String(item.title||item.procedure||'진료 설명').trim();}
 // Remove only untouched, generated supplementary questions in surgery drafts.
 // Answers, custom placeholders, core site/scope fields and signed snapshots are preserved.
 function consentOptionalSurgeryRows(value,keepLabels){
  const removed=[],text=String(value||'').replace(/(^|\r?\n)(이번 환자에서 확인한 내용|이번 진료에 적용할 병원 운영 안내)(\r?\n)([\s\S]*?)(?=\r?\n\r?\n|$)/g,(whole,prefix,title,eol,body)=>{
   const rows=body.split(/(?<=\n)/),kept=[];let changed=false;
   for(const row of rows){const line=row.replace(/\r?\n$/,''),m=line.match(/^(.+?):\s*\[입력:\s*(확인 내용 또는 해당 없음과 사유|병원 설정을 확인해 적용하거나 이번 진료의 안내를 직접 입력)\]\s*$/),label=m?.[1].trim(),core=label&&['site','scope'].includes(consentQuestionIdentity(label));
    if(m&&!core&&!keepLabels?.has(label)){removed.push(label);changed=true;}else kept.push(row);
   }
   if(!changed)return whole;const rest=kept.join('').replace(/\r?\n$/,'');return rest.trim()?prefix+title+eol+rest:'';
  });return {text,removed};
 }
 function consentSurgerySourceText(source,method){const labels=new Set(String(method||'').split(/\r?\n/).map(line=>line.split(':')[0].trim()));return consentOptionalSurgeryRows(source,labels).text;}
 function consentPatientMethod(text,source){if(!text)return text;const checks=[],seen=new Set(),generic=new Set(['수술부위','수술부위좌우','부위좌우','좌우','수술좌우','수술범위','진료범위','실제시행범위','실제수술범위','예정수술범위','수술부위좌우와실제시행범위']);for(const raw of source.patientChecks||[]){const label=consentPatientQuestion(raw,source.kind),identity=label.toLowerCase().replace(/[\s·:,.]/g,''),basic=identity.replace(/^(환자별|이번환자에서|이번환자의)/,'').replace(/(?:를|을)?(?:확인합니다|확인해주세요|확인필요|확인|입력|선택)[.!]?$/,'');if(!label||seen.has(identity)||source.kind==='surgery'&&generic.has(basic))continue;seen.add(identity);checks.push(label);}const rows=source.kind==='surgery'?['수술 부위·좌우: [입력: 좌·우·양측 또는 부위 직접 입력]','실제 수술 범위: [입력: 이번 환자의 시행 범위]']:[];rows.push(...checks.filter(x=>source.kind!=='surgery'&&!consentOperationKey(x)).map(x=>x+': [입력: 확인 내용 또는 해당 없음과 사유]'));const hospital=checks.filter(x=>source.kind!=='surgery'&&consentOperationKey(x)).map(x=>x+': [입력: 병원 설정을 확인해 적용하거나 이번 진료의 안내를 직접 입력]');return text+(rows.length?'\n\n이번 환자에서 확인한 내용\n'+rows.join('\n'):'')+(hospital.length?'\n\n이번 진료에 적용할 병원 운영 안내\n'+hospital.join('\n'):'');}
 function relatedConsentSources(a,b){if(a.sourceKind==='prepared'||b.sourceKind==='prepared')return a.sourceKind===b.sourceKind&&a.id===b.id&&a.variantId===b.variantId;if(a===b)return true;if(a.sourceContentId&&(a.sourceContentId===b.id||a.sourceContentId===b.sourceContentId)||b.sourceContentId===a.id)return true;const da=consentTopic(a.disease||a.body?.disease).replace(/\s/g,''),db=consentTopic(b.disease||b.body?.disease).replace(/\s/g,'');return !!da&&da===db;}
 function consentSourceCompatible(source,kind){return source.kind===kind||source.sourceKind==='prepared'&&['surgery','other'].includes(source.kind)&&['surgery','other'].includes(kind);}
 function consentSourceFields(source,kind){if(source.sourceKind==='prepared'){if(!consentSourceCompatible(source,kind))return {};return Object.fromEntries(sections.filter(([k])=>source.fields?.[k]?.text).map(([k])=>[k,(k==='diagnosis'?'[환자별 진단 확인 필요] ':'')+source.fields[k].text]));}const fields={},put=(key,text)=>{text=String(text||'').trim();if(text)(fields[key]??=[]).push(text);},b=source.body||{},special=kind==='euthanasia';
  if(source.sourceKind==='education'){
   for(const x of educationSections(source,kind))if(x.target)put(x.target,x.title+'\n'+x.text);
   // Explicit headings can contribute; a generic overview is not a diagnosis or indication.
   for(const [heading,lines] of source.sections||[]){const h=String(heading),text=Array.isArray(lines)?lines.join('\n'):lines;if(/진료의 필요성|치료 목적|수술 목적|적응증/.test(h))put('necessity',h+'\n'+text);if(/합병증|부작용/.test(h)&&!special)put('risks',h+'\n'+text);}
  }else{
   if(b.disease)put('diagnosis','[환자별 진단 확인 필요] '+b.disease);
   if(b.summary&&!special)put('necessity','적용·제외 조건\n'+b.summary);
   for(const step of b.steps||[]){const title=String(step.title||''),detail=String(step.detail||''),text=title+'\n'+detail;if(!detail.trim())continue;
    if(/합병증|부작용|예상 위험|회복 불가능/.test(title)){put('risks',text);continue;}
    if(/필요성|목적|적응증|고려 사유|가능한 대안/.test(title)){put('necessity',text);continue;}
    if(special){if(/안락사.*(?:진행|과정|방법)|고통 최소화/.test(title))put('method',text);else if(/입회|사후 인계|장례/.test(title))put('precautions',text);continue;}
    if(['tests','treatment'].includes(step.stage)||/수술 방법|시술 방법|진료 방법|진행 과정/.test(title))put('method',text);
    else if(['monitoring','recheck'].includes(step.stage)||/주의사항|보호자|가정 관리/.test(title))put('precautions',text);
    const risks=detail.split(/\n+/).filter(line=>/부작용|합병증|예상 위험|위험성/.test(line));if(risks.length)put('risks',title+'\n'+risks.join('\n'));
   }
  }
  const label=source.title||b.title||'자료',version=source.version||source.revision;return Object.fromEntries(Object.entries(fields).map(([key,parts])=>[key,[...new Set(parts)].join('\n\n')+'\n\n참고 자료: '+label+(version?' · v'+version:'')]));
 }
 function svg(strokes){return '<svg viewBox="0 0 600 160" role="img" aria-label="서명">'+(strokes||[]).map(s=>'<polyline points="'+s.map(p=>(Number(p[0])*600).toFixed(2)+','+(Number(p[1])*160).toFixed(2)).join(' ')+'" fill="none" stroke="#123e49" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>').join('')+'</svg>';}
 function consentTimeIssue(b,now=Date.now()){
  const key=b.emergency?'emergencyAt':'plannedAt',raw=b[key],at=raw?Date.parse(/T\d{2}:\d{2}$/.test(raw)?raw+':00+09:00':raw):NaN;
  if(!Number.isFinite(at))return {key,label:b.emergency?'실제 응급진료 일시를 입력해주세요':'진료 예정 일시를 입력해주세요'};
  if(b.emergency&&at>now)return {key,label:'실제 응급진료 일시가 미래로 입력되었습니다',detail:'실제로 시행한 일시를 확인해주세요.'};
  if(!b.emergency&&at<now)return {key,label:'진료 예정 시각이 지났습니다',detail:'일정이 지연되어 아직 시행 전이면 변경된 예정 일시를 입력하세요. 이미 시행했다면 시간을 미래로 바꾸지 말고 실제 시행 상황에 맞는 기록 절차를 확인해주세요. 응급진료 후 동의는 실제 응급진료 일시와 사후 설명 사유를 기록합니다.'};
  return null;
 }
 function consentPageIdentity(d){const b=d.body||{},signed=d.signedAt&&Number.isFinite(Date.parse(d.signedAt)),care=b.emergency?b.emergencyAt:b.plannedAt,date=signed?'동의일 '+local(d.signedAt).slice(0,10):care?(b.emergency?'진료일 ':'예정일 ')+care.slice(0,10):'진료일 미기재';return [date,b.patientName,b.chartNumber,b.title].filter(Boolean).join(' · ');}
 function consentPrintTitle(d){const safe=v=>String(v||'').normalize('NFKC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g,' ').replace(/\s+/g,' ').trim().replace(/[. ]+$/g,'').slice(0,80),at=d.signedAt||d.updatedAt,when=at&&Number.isFinite(Date.parse(at))?local(at).slice(0,10):day();return [safe(d.body.patientName)||'환자 미입력',safe(d.body.title)||'동의서',when].join('_');}
 function consentHTML(d,screen=false){const original=g.SurgeryConsentForm.documentHTML(d,{screen,stamp,svg,sources:consentSourcesHTML(d.body),legal:legalConsent(d.body)});return screen&&d.body.annotations?g.ConsentInk.documentHTML(d,{svg,original}):original;}
 function consentSourcesHTML(b){const names=[...new Set(Object.values(b.explanationSources||{}).map(x=>x.title+(x.revision?' · v'+x.revision:'')+(x.reviewedBy?' · 검토 '+x.reviewedBy:'')))];return names.length?'<aside class="su-source-footer"><b>설명 참고 자료</b><p>'+names.map(esc).join('<br>')+'</p></aside>':'';}
 function signature(canvas,onChange,canStart=()=>true){const ctx=canvas.getContext('2d');let strokes=[],stroke=null;canvas.width=1200;canvas.height=320;const draw=()=>{ctx.clearRect(0,0,1200,320);ctx.strokeStyle='#123e49';ctx.lineWidth=4;ctx.lineCap='round';for(const line of strokes){ctx.beginPath();line.forEach((p,i)=>i?ctx.lineTo(p[0]*1200,p[1]*320):ctx.moveTo(p[0]*1200,p[1]*320));ctx.stroke();}};const point=e=>{const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];};canvas.onpointerdown=e=>{if(e.button!==0||stroke||!canStart())return;e.preventDefault();canvas.setPointerCapture(e.pointerId);stroke=[point(e)];strokes.push(stroke);};canvas.onpointermove=e=>{if(!stroke)return;if(stroke.length<1500){stroke.push(point(e));draw();}};canvas.onpointerup=canvas.onpointercancel=()=>{if(stroke){if(stroke.length<2)strokes.pop();stroke=null;onChange();draw();}};return {value:()=>strokes,clear(){strokes=[];stroke=null;draw();onChange();}};}
 const resourceKinds=[['surgery','수술실'],['ultrasound','초음파실'],['equipment','장비 예약'],['other','기타 공간']];
 const shiftDay=(date,amount)=>new Date(Date.parse(date+'T00:00:00Z')+amount*86400000).toISOString().slice(0,10);
 const unknownBookingFacilityStatus='상태 확인 필요';
 const validDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00+09:00'));
 const minuteLabel=(value,date)=>{const v=local(value);return v===shiftDay(date,1)+'T00:00'?'24:00':v.slice(0,10)===date?v.slice(11):v.slice(5).replace('T',' ');};
 // Only actual reservation times occupy the timetable; legacy buffers are ignored.
 function filterBookingItems(items,{query='',staffId=''}={}){const q=String(query).trim().toLocaleLowerCase('ko-KR');return items.filter(b=>(!q||[b.body.patientName,b.body.title].filter(Boolean).join(' ').toLocaleLowerCase('ko-KR').includes(q))&&(!staffId||(b.body.staffIds||[]).includes(staffId)));}
 function bookingSchedule(date,resources,bookings,filter={}){
  const start=Date.parse(date+'T00:00:00+09:00'),end=start+86400000,all=resources.filter(r=>(!r.deleted&&(r.active||filter.includeInactive))||bookings.some(b=>(b.body.resourceIds||[]).includes(r.id)&&Date.parse(b.startAt)<end&&Date.parse(b.endAt)>start)).map(r=>({...r,kind:resourceKinds.some(([k])=>k===r.kind)?r.kind:'other'}));
  for(const b of bookings.filter(b=>Date.parse(b.startAt)<end&&Date.parse(b.endAt)>start))for(const r of b.body.resources||[])if(!all.some(x=>x.id===r.id))all.push({...r,kind:resourceKinds.some(([k])=>k===r.kind)?r.kind:'other',active:0,statusUnknown:true});
  const columns=[];
  for(const [kind,label] of resourceKinds){if(filter.kind&&filter.kind!==kind)continue;const group=all.filter(r=>r.kind===kind&&(!filter.resourceId||r.id===filter.resourceId));if(group.length)columns.push(...group);else if(!filter.resourceId&&kind!=='other')columns.push({id:'',kind,name:label,active:0,placeholder:true});}
  const relevant=filterBookingItems(bookings,filter).filter(b=>Number.isFinite(Date.parse(b.startAt))&&Date.parse(b.endAt)>Date.parse(b.startAt));
  const periods=columns.map(r=>relevant.filter(b=>b.status!=='cancelled'&&(b.body.resourceIds||[]).includes(r.id)).map(b=>{const st=Date.parse(b.startAt),en=Date.parse(b.endAt);return {booking:b,start:st,end:en,from:st,to:en};}).filter(x=>x.from<end&&x.to>start).sort((a,b)=>a.start-b.start||a.booking.id.localeCompare(b.booking.id)));
  const rows=Array.from({length:24},(_,hour)=>{const from=start+hour*3600000,to=from+3600000;return {hour,label:String(hour).padStart(2,'0')+':00',cells:periods.map(list=>list.filter(x=>x.from<to&&x.to>from).map(x=>({...x,phase:'booked',continued:x.start<from})))};});
  const ids=new Set(columns.filter(r=>r.id).map(r=>r.id)),cancelled=relevant.filter(b=>b.status==='cancelled'&&Date.parse(b.startAt)<end&&Date.parse(b.endAt)>start&&(b.body.resourceIds||[]).some(id=>ids.has(id)));
  const occupancy=columns.map(r=>bookings.filter(b=>b.status!=='cancelled'&&(b.body.resourceIds||[]).includes(r.id)&&Date.parse(b.startAt)<end&&Date.parse(b.endAt)>start).map(b=>({booking:b,start:Date.parse(b.startAt),end:Date.parse(b.endAt)})));
  return {columns,rows,periods,occupancy,start,end,cancelled,totalCount:bookings.filter(b=>b.status!=='cancelled'&&Date.parse(b.startAt)<end&&Date.parse(b.endAt)>start).length,count:new Set(periods.flat().map(x=>x.booking.id)).size};
 }
 function bookingDraft(date,hour=9,resourceId=''){
  const start=Date.parse(date+'T00:00:00+09:00')+Math.round(hour*60)*60000;
  return {body:{title:'',resourceIds:resourceId?[resourceId]:[],staffIds:[]},startAt:new Date(start).toISOString(),endAt:new Date(start+3600000).toISOString()};
 }
 function bookingConflicts(selection,items){const start=Date.parse(selection.startAt),end=Date.parse(selection.endAt);if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return [];return items.filter(b=>b.id!==selection.id&&b.status!=='cancelled'&&Date.parse(b.startAt)<end&&Date.parse(b.endAt)>start&&((b.body.resourceIds||[]).some(id=>(selection.resourceIds||[]).includes(id))||(b.body.staffIds||[]).some(id=>(selection.staffIds||[]).includes(id))));}
 function nextBookingOpening(selection,items,until,allowStart=false){
  const start=Date.parse(selection.startAt),end=Date.parse(selection.endAt),duration=end-start,limit=Date.parse(until);
  if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(limit)||limit<end)return '';
  const blocks=bookingConflicts({...selection,endAt:until},items).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt));
  let candidate=start;
  for(const block of blocks){
   if(candidate+duration<=Date.parse(block.startAt))break;
   candidate=Math.max(candidate,Date.parse(block.endAt));
  }
  return (allowStart||candidate>start)&&candidate+duration<=limit?new Date(candidate).toISOString():'';
 }
 function freePeriods(periods,from,to){let cursor=from;const free=[];for(const p of periods.filter(p=>p.start<to&&p.end>from).sort((a,b)=>a.start-b.start)){if(p.start>cursor)free.push([cursor,Math.min(p.start,to)]);cursor=Math.max(cursor,p.end);if(cursor>=to)break;}if(cursor<to)free.push([cursor,to]);return free;}
 function bookingListHTML(model){const items=[...new Map(model.periods.flat().map(x=>[x.booking.id,x.booking])).values()].sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt)||a.id.localeCompare(b.id));return '<div class="su-day-list" aria-label="당일 예약 목록">'+(items.map(b=>'<button type="button" class="su-day-row" data-booking="'+esc(b.id)+'"><strong>'+esc(timeRange(b.startAt,b.endAt))+'</strong><span><b>'+esc(b.body.patientName||'환자 미연결')+'</b><span>'+esc(b.body.title)+'</span><small>시설·장비: '+esc((b.body.resources||[]).map(r=>r.name).join(' · ')||'확인 필요')+'<br>담당자: '+esc((b.body.staffNames||[]).join(' · ')||'미지정')+'</small></span></button>').join('')||'<p class="su-empty">'+(model.totalCount>0?'검색·필터 조건에 맞는 예약이 없습니다.':'선택한 날짜에 예약이 없습니다.')+'</p>')+'</div>';}
 function timetableHTML(date,model,{editable=false,complete=true,now=Date.now()}={}){
  const groups=resourceKinds.map(([kind,label])=>({kind,label,columns:model.columns.filter(r=>r.kind===kind)})).filter(g=>g.columns.length),count=model.columns.length;
  const heads=groups.map(g=>'<div class="su-kind-heading su-kind-'+g.kind+'" style="grid-column:span '+g.columns.length+'">'+g.label+'</div>').join('');
  const axes=Array.from({length:24},(_,h)=>'<div class="su-axis-label" data-hour="'+h+'" style="top:'+h*96+'px">'+String(h).padStart(2,'0')+':00</div>').join('');
  const lanes=model.columns.map((r,i)=>{
   const periods=model.periods[i],occupied=model.occupancy?.[i]||periods,slots=Array.from({length:48},(_,n)=>{const from=model.start+n*1800000,to=from+1800000;if(!editable||!complete||!r.active)return '<div class="su-half-line" style="top:'+n*48+'px"></div>';return '<div class="su-half-line" style="top:'+n*48+'px"></div>'+freePeriods(occupied,from,to).map(([st,en])=>{const minute=(st-model.start)/60000,label=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(Math.floor(minute%60)).padStart(2,'0'),next=occupied.filter(p=>p.start>=en).sort((a,b)=>a.start-b.start)[0];return '<button type="button" class="su-half-slot" style="top:'+minute*1.6+'px;height:'+((en-st)/60000*1.6)+'px" data-slot-hour="'+minute/60+'" data-slot-max="'+(next?(next.start-st)/60000:0)+'" data-slot-resource="'+esc(r.id)+'" aria-label="'+esc(r.name)+' '+label+' 시작 예약 추가"><span>+ '+label+'</span></button>';}).join('');}).join('');
   const cards=periods.map(x=>{const b=x.booking,from=Math.max(x.start,model.start),to=Math.min(x.end,model.end),height=(to-from)/60000*1.6,phase=x.start<=now&&now<x.end?'예약 시간 중':x.start<model.start?'전날부터':x.end>model.end?'익일까지':'',title=timeRange(b.startAt,b.endAt)+' · '+b.body.title+' · '+(b.body.patientName||'환자 미연결')+' · '+((b.body.staffNames||[]).join(' · ')||'담당자 미지정');return '<button type="button" class="su-time-booking su-kind-'+r.kind+(height<100?' su-short-booking':'')+(height<32?' su-tiny-booking':'')+'" data-booking="'+esc(b.id)+'" style="top:'+((from-model.start)/60000*1.6)+'px;height:'+height+'px" title="'+esc(title)+'" aria-label="'+esc(title+(phase?' · '+phase:''))+'"><span class="su-time-label"><strong>'+esc(timeRange(b.startAt,b.endAt))+'</strong>'+(phase?'<span class="su-time-state" data-cs-state="'+(phase==='예약 시간 중'?'current':'neutral')+'">'+phase+'</span>':'')+'</span><div class="su-card-identity"><b class="su-card-patient">'+esc(b.body.patientName||'환자 미연결')+'</b><small class="su-card-staff">'+esc((b.body.staffNames||[]).join(' · ')||'담당자 미지정')+'</small></div><span class="su-card-title">'+esc(b.body.title||'수술·검사명 미입력')+'</span><span class="su-card-tiny-summary">'+esc([b.body.patientName||'환자 미연결',(b.body.staffNames||[]).join(' · ')||'담당자 미지정',b.body.title||'수술·검사명 미입력'].join(' · '))+'</span></button>';}).join('');
   const ghosts=occupied.filter(x=>!periods.some(p=>p.booking.id===x.booking.id)).map(x=>'<div class="su-filtered-booking" style="top:'+((Math.max(x.start,model.start)-model.start)/60000*1.6)+'px;height:'+((Math.min(x.end,model.end)-Math.max(x.start,model.start))/60000*1.6)+'px" title="검색 조건으로 숨겨진 예약">예약 있음</div>').join('');
   return '<div class="su-time-lane'+(!r.active?' su-inactive-lane':'')+'" data-schedule-resource="'+esc(r.id)+'">'+slots+ghosts+cards+'</div>';
  }).join('');
  return '<div class="su-timetable-wrap" role="region" aria-label="'+date+' 시설·장비 24시간 예약표" tabindex="0"><div class="su-timetable" style="--su-columns:'+count+'"><div class="su-time-head"><div class="su-head-axis">시간</div>'+heads+model.columns.map(r=>'<div class="su-resource-heading su-kind-'+r.kind+'">'+(r.placeholder?'<span>'+esc(resourceKinds.find(([k])=>k===r.kind)?.[1]||'기타')+' 미등록</span>':'<b>'+esc(r.name)+'</b>'+(!r.active?'<small>'+(r.deleted?'삭제됨':r.statusUnknown?unknownBookingFacilityStatus:'사용 중지')+'</small>':'')+(editable&&complete&&r.active?'<button type="button" data-add-resource="'+esc(r.id)+'" aria-label="'+esc(r.name)+' 예약 추가">+</button>':''))+'</div>').join('')+'</div><div class="su-time-body"><div class="su-time-axis">'+axes+'</div>'+lanes+(date===day()?'<div class="su-now-line" style="top:'+((now-model.start)/60000*1.6)+'px"><span>현재</span></div>':'')+'</div><div class="su-time-end">24:00 · 다음 날 00:00</div></div></div>';
 }
 function mount(root,a,mode){let identity=a.identity(),seq=0,busy=false,dirty=false,disposed=false,doc=null,consents=[],next='',status='active',date=day(),displayedBookingDate=date,resources=[],members=[],bookings=[],booking=null,resourceFilter='',bookingKind='',bookingsComplete=true,search='',signatures={},panelOpen=false,panelFocus=null,lastDuration=60,newDuration=60,cancelLock=null,pendingTemplate=null,lastStart='',recentStaff=[],viewMode='timetable',includeInactive=false,feedback='',syncMessage='',lastChecked='',refreshEpoch=0,preflightEpoch=0,preflightTimer=null,lastSaved=null,bookingQuery='',bookingStaff='',staleBooking=false,latestPreview=false,feedbackTimer=null,saveLock=null,conflictItems=[],checkedBookingSelection='',filtersOpen=false,bookingBaseline='',savedReloadDate='',savedReloadKind='saved',consentKind='',consentFrom='',consentTo='',consentScan=false,consentStop=false,consentNotice='',consentBaseline='',educationItems=[],educationBlocks=[],educationSelection=null,autoCandidates=[],autoApplied=[],autoWarnings=[],sharedPrefs=null,prefsError='',prefsPending=null,prefsAt=0,prefsEpoch=0,searchTimer=null,searchEpoch=0,pendingReplacement=null,pendingRepeat=null,consentKindPreview=null,consentLoadEpoch=0,pendingConsentLeave=null,lastDeletedConsent=null,consentSignTimer=null,consentListState=null;let pendingBookingCreate=null,nextTimeRead=null,inkEditor=null,bookingMembersPending=null,bookingMembersAt=0,bookingMembersError='';const consentKindsById=new Map();const templateDrafts=new Map();const printFrames=new Set(),schedulePositions=new Map();
 const alive=()=>!disposed&&a.ready()&&identity===a.identity();const canEdit=()=>a.can(mode==='consents'?'records.edit':'operations.manage');const canSign=()=>a.can('records.edit')&&a.can('clinical.approve');
 const canVoidConsent=()=>canSign()&&doc?.status==='signed'&&!isDeletedConsent(doc);
 const request=(path,method='GET',body,signal)=>a.request('/practice/support/'+path,{method,...(signal?{signal,freshRead:true}:{}),...(method==='GET'?{}:{body:JSON.stringify(body)})});
 function writeNotice(node,message,state){
  node.textContent=message;
  if(message)node.dataset.csState=state;else delete node.dataset.csState;
 }
 const error=(message,state='error')=>{
  if(!alive())return;
  for(const node of root.querySelectorAll('[data-su-message],[data-panel-message]'))writeNotice(node,message,state);
 };
 const bookingListNoticeHTML='<p class="su-small" data-booking-list-notice role="status" aria-live="polite" hidden></p>';
 function bookingListNotice(message,state='error',bookingReadDate=''){
  if(!alive())return;
  for(const node of root.querySelectorAll('[data-booking-list-notice]')){
   writeNotice(node,message,state);
   node.hidden=!message;
   if(bookingReadDate)node.dataset.bookingReadError=bookingReadDate;else delete node.dataset.bookingReadError;
  }
 }
 function shell(){root.className='su'+(mode==='bookings'?' su-bookings':' su-consents');root.setAttribute('aria-label',mode==='bookings'?'수술·검사 일정':'진료 동의서');const embedded=document.getElementById('viewTitle')&&root.closest('#practiceRoot');root.classList.toggle('su-embedded-bookings',!!embedded);root.innerHTML='<header class="su-heading">'+(embedded?'':'<div><h2>'+ (mode==='consents'?'진료 동의서':'수술·검사 일정')+'</h2><p>'+(mode==='consents'?'진료 내용을 설명하고 보호자·수의사의 서명을 함께 보관합니다.':'날짜와 시간을 선택해 예약하세요.')+'</p></div>')+(mode==='consents'?'<div class="su-actions"><button data-act="refresh">새로고침</button><button data-act="consent-operations">병원 운영 설정</button>'+(canEdit()?'<button class="su-primary" data-act="new">새 동의서</button>':'')+'</div>':'')+'</header><p role="status" aria-live="polite" data-su-message></p>'+(mode==='bookings'?bookingListNoticeHTML:'')+'<div data-consent-feedback hidden></div><div data-su-body></div>';}
 const pane=()=>root.querySelector('[data-su-body]');
 function lockConsentHeading(){if(mode!=='consents')return ()=>{};const states=[...root.querySelectorAll('.su-heading .su-actions button')].map(el=>({el,disabled:el.disabled,text:el.textContent}));for(const {el} of states){el.disabled=true;if(el.dataset.act==='new')el.textContent='불러오는 중…';}return ()=>{for(const {el,disabled,text} of states)if(el.isConnected){el.disabled=disabled;el.textContent=text;}};}
 let pendingRead=null,pendingConsentSign=null,closedConsentDraft=null,bookingFacilitiesRead=null,bookingBoardRefresh=null;
 let bookingCatalogConfirmed=false;
 let lastBookingInput=null,bookingReturnInput=null;
 const bookingRefreshFailures={facilities:false,bookings:false};
 let consentResultsKey='',consentListRetry=null;
 async function run(fn,{readOnly=false,bookingList=false}={}){
  if(busy||!alive())return;
  const read=readOnly?new AbortController():null;
  if(read){pendingRead=read;read.bookingList=bookingList;}
  const current=()=>alive()&&(!read||pendingRead===read&&!read.signal.aborted);
  busy=true;const unlockHeading=lockConsentHeading();root.setAttribute('aria-busy','true');root.classList.add('su-busy');
  if(mode==='bookings')root.querySelectorAll('[data-filter]').forEach(e=>e.disabled=true);
  const report=bookingList?bookingListNotice:error;
  report(bookingList?'일정을 불러오는 중…':'처리 중…','neutral');
  const finish=()=>{busy=false;unlockHeading();root.removeAttribute('aria-busy');root.classList.remove('su-busy');
   if(mode==='bookings'&&alive()){root.querySelectorAll('[data-filter]').forEach(e=>e.disabled=false);syncBookingDirty();syncResourceDirty();}};
  if(read)read.finish=finish;
  try{const value=read?await fn(current,read.signal):await fn();if(current()&&(mode!=='consents'||root.querySelector('[data-su-message]')?.textContent==='처리 중…'))report('');return current()?value:false;}
  catch(e){if(current()){
   const bookingRead=read?.bookingReadError;
   report(e?.message||'처리하지 못했습니다. 입력은 유지됩니다. 다시 시도해주세요.','error',bookingRead&&bookingRead.error===e?bookingRead.target:'');
  }}
  finally{
   if(!read||pendingRead===read){
    if(read)pendingRead=null;
    finish();
    if(read?.queuedBookingSearch)resumeQueuedBookingSearch(read.queuedBookingSearch);
   }
  }
 }
 function cancelRead(){
  const read=pendingRead;if(!read)return;
  pendingRead=null;read.abort();seq++;searchEpoch++;g.clearTimeout(searchTimer);read.finish();
  if(read.bookingList)bookingListNotice('');
  else if(root.querySelector('[data-su-message]')?.textContent==='처리 중…')error('');
 }
 function leave(resume){if(inkEditor?.isOpen()&&!inkEditor.close())return false;syncBookingDirty();syncResourceDirty();if(busy&&!pendingRead)return false;if(mode==='consents'&&dirty&&typeof resume==='function'){cancelRead();offerConsentLeave(resume);return false;}if(dirty&&!g.confirm('저장하지 않은 입력 또는 서명이 있습니다. 입력을 버리고 이동할까요?'))return false;if(mode==='bookings')rememberBookingInput();if(!pendingRead?.bookingRefresh?.facilitiesPending||!root.querySelector('[data-booking-view]'))cancelRead();cancelNextTimeRead();cancelBookingFacilitiesRead();dirty=false;return true;}
 function trackBookingInput({target}){
  if(target.matches('input:not([type=hidden],[type=button],[type=submit],[type=reset],[type=image]),textarea,select')&&target.closest('[data-booking-form]'))lastBookingInput=target;
 }
 function rememberBookingInput(){
  const input=lastBookingInput;
  bookingReturnInput=null;
  if(!input||!root.contains(input))return;
  const start=input.selectionStart;
  const selection=Number.isInteger(start)?{start,end:input.selectionEnd,direction:input.selectionDirection}:null;
  bookingReturnInput={input,selection};
 }
 function restoreBookingInput(){
  if(!bookingReturnInput||!bookingVisible())return;
  const {input,selection}=bookingReturnInput;
  bookingReturnInput=null;
  if(!canEdit()||!root.contains(input)||input.readOnly||input.matches(':disabled')||!input.getClientRects().length)return;
  const focused=root.ownerDocument.activeElement;
  if(focused&&(root.contains(focused)||focused.isContentEditable||focused.matches('input,textarea,select')||focused.closest('dialog[open]')))return;
  input.focus({preventScroll:true});
  if(selection&&Number.isInteger(input.selectionStart))input.setSelectionRange(selection.start,selection.end,selection.direction);
 }
 function bookingMemberStatus(){
  const host=root.querySelector('[data-booking-member-status]');if(!host)return;
  host.replaceChildren();host.textContent=bookingMembersPending?'담당자 목록 확인 중…':bookingMembersError;
  if(bookingMembersError){const b=document.createElement('button');b.type='button';b.textContent='담당자 다시 조회';b.onclick=()=>void loadBookingMembers(true);host.append(b);}
 }
 function syncBookingMembers(){
  if(!alive()||mode!=='bookings')return;const select=root.querySelector('[data-booking-staff]');if(select)select.innerHTML=bookingStaffOptions();
  refreshBookingOptions();if(root.querySelector('[data-booking-view]')&&!busy)renderBookingView();bookingMemberStatus();
 }
 async function loadBookingMembers(force=false){
  if(bookingMembersPending)return bookingMembersPending;if(!force&&bookingMembersAt&&Date.now()-bookingMembersAt<30000)return;
  bookingMembersError='';const task=Promise.resolve().then(()=>a.request('/members')).then(r=>{if(alive()){members=(r.members||[]).filter(m=>m.status==='active');bookingMembersAt=Date.now();}},()=>{if(alive())bookingMembersError='담당자 목록 조회 실패 · 기존 선택은 유지됩니다.';});
  bookingMembersPending=task;bookingMemberStatus();try{await task;}finally{if(bookingMembersPending===task){bookingMembersPending=null;syncBookingMembers();}}
 }
 async function load(append=false,signal){const n=++seq;if(mode==='consents'){if(!alive()||n!==seq)return;a.preloadConsentSources?.();const list=loadConsentSearch(append,signal);if(append){await list;return;}const roster=(async()=>{try{const r=await a.request('/members');if(alive())consentMembers=(r.members||[]).filter(m=>m.status==='active'&&['owner','admin','vet'].includes(m.role));}catch{if(alive())consentMembers=[];}})();// The list is usable while optional settings and the staff roster finish.
 void loadConsentPrefs({force:false}).catch(e=>{if(!signal?.aborted)error(e);});void roster;await list;}else{const requestedDate=date;if(!root.querySelector('[data-booking-view]')){await loadFirstBookingView(requestedDate,n,signal);return;}let r;try{r=await readBookingBoard(requestedDate,signal);}catch(e){if(alive()&&n===seq&&!signal?.aborted){date=displayedBookingDate;if(root.querySelector('.su-timetable'))listBookings();}throw e;}if(!alive()||n!==seq||signal?.aborted)return;displayedBookingDate=date;lastChecked=local(new Date()).slice(11);savedReloadDate='';syncMessage='';bookingRefreshFailures.facilities=bookingRefreshFailures.bookings=false;bookingListNotice('');staleBooking=false;resources=r[0].items;bookingCatalogConfirmed=true;bookings=[...new Map(r[1].items.map(b=>[b.id,b])).values()];bookingsComplete=!r[1].truncated;booking=null;panelOpen=false;listBookings();bookingMemberStatus();}}
 function consentStage(stage){pendingConsentSign=null;closedConsentDraft=null;g.clearInterval(consentSignTimer);consentSignTimer=null;root.querySelector('.su-heading').hidden=stage!=='list';const feedback=root.querySelector('[data-consent-feedback]');if(feedback)feedback.hidden=stage!=='list'||!feedback.childElementCount;}
 function consentProgress(stage){return '<ol class="su-consent-progress" aria-label="동의서 진행 단계">'+['작성','검토·서명','완료'].map((x,i)=>'<li'+(i===stage?' aria-current="step"':'')+'>'+x+'</li>').join('')+'</ol>';}
 function consentListKey(){return JSON.stringify([search.trim(),status,consentKind,consentFrom,consentTo]);}
 function isTestConsentTitle(title){return String(title||'').trimStart().startsWith('[테스트]');}
 function rememberConsentList(id=''){if(!root.querySelector('[data-consent-list]'))return;const scrolls=[];for(let n=root;n&&n!==document.scrollingElement;n=n.parentElement)if(n.clientHeight&&n.scrollHeight>n.clientHeight+1)scrolls.push({node:n,top:n.scrollTop,left:n.scrollLeft});const anchor=[...root.querySelectorAll('[data-consent]')].find(n=>id?n.dataset.consent===id:n.getBoundingClientRect().bottom>0);consentListState={key:consentListKey(),items:consents.slice(),next,notice:consentNotice,retry:consentListRetry,scrolls,x:g.scrollX,y:g.scrollY,anchor:anchor?.dataset.consent||'',anchorTop:anchor?.getBoundingClientRect().top};}
 function consentListSummary(d){return {id:d.id,deleted:isDeletedConsent(d),status:d.status,revision:d.revision,updatedAt:d.updatedAt,kind:d.body.kind,patientName:d.body.patientName,guardianName:d.body.guardianName,title:d.body.title,chartNumber:d.body.chartNumber};}
 function consentInList(d){const b=d.body,updated=local(d.updatedAt).slice(0,10),query=search.trim().toLowerCase(),deleted=isDeletedConsent(d);return (status==='deleted'?deleted:!deleted&&(status==='active'?d.status!=='void':!status||d.status===status))&&(!consentKind||b.kind===consentKind)&&(!consentFrom||updated>=consentFrom)&&(!consentTo||updated<=consentTo)&&(!query||[b.patientName,b.guardianName,b.title,b.chartNumber].join(' ').toLowerCase().includes(query));}
 function restoreConsentViewport(saved){for(const x of saved.scrolls)if(x.node.isConnected){x.node.scrollTop=x.top;x.node.scrollLeft=x.left;}g.scrollTo({top:saved.y,left:saved.x,behavior:'instant'});const anchor=[...root.querySelectorAll('[data-consent]')].find(n=>n.dataset.consent===saved.anchor);if(anchor&&Number.isFinite(saved.anchorTop)){const delta=anchor.getBoundingClientRect().top-saved.anchorTop,scroller=saved.scrolls.find(x=>x.node.isConnected);if(scroller)scroller.node.scrollTop+=delta;else g.scrollBy({top:delta,left:0,behavior:'instant'});}const focus=anchor||root.querySelector('[data-filter=search]');focus?.focus({preventScroll:true});}
 async function returnConsentList(fresh,signal){
  const saved=consentListState,current=fresh||doc;
  if(!saved||saved.key!==consentListKey()){await load(false,signal);return;}
  const n=++seq,epoch=++searchEpoch;
  g.clearTimeout(searchTimer);
  const confirmed=closedConsentDraft?.id===current?.id?closedConsentDraft:null;
  let latest=fresh,warning='';
  if(!latest&&current?.id){
   try{
    latest=(await request('consents/'+current.id,'GET',undefined,signal)).document;
   }catch{
    if(!alive())return;
    warning='열었던 문서를 갱신하지 못했습니다. 새로고침해주세요.';
   }
   // Keep the confirmed status when the refresh failed or returned an older revision.
   if(confirmed&&(!latest||latest.revision<confirmed.revision))latest=confirmed;
  }
  if(!alive()||n!==seq||epoch!==searchEpoch)return;
  consents=saved.items.slice();
  if(latest){
   const i=consents.findIndex(x=>x.id===latest.id),matches=consentInList(latest);
   if(i>=0){
    if(matches)consents[i]=consentListSummary(latest);
    else consents.splice(i,1);
   }else if(matches)consents.unshift(consentListSummary(latest));
  }
  next=saved.next;consentResultsKey=saved.key;consentNotice=warning||saved.notice;
  consentListRetry=warning?{key:saved.key,append:false}:saved.retry;
  consentScan=false;doc=null;
  listConsents();restoreConsentViewport(saved);
  consentListState={...saved,items:consents.slice(),notice:consentNotice,retry:consentListRetry};
 }
 function listConsents(){consentStage('list');pane().innerHTML='<form class="su-consent-filters" data-consent-search><label>동의서 검색<input data-filter="search" placeholder="환자·보호자·진료명·차트번호" value="'+esc(search)+'"></label><label>상태<select data-filter="status"><option value="active"'+(status==='active'?' selected':'')+'>사용 중지 제외</option><option value=""'+(!status?' selected':'')+'>전체</option>'+['draft','signed','void','deleted'].map(k=>'<option value="'+k+'"'+(status===k?' selected':'')+'>'+labels[k]+'</option>').join('')+'</select></label><button type="submit" class="su-primary">검색</button><button type="button" data-act="reset-consent-search">초기화</button><details class="su-consent-filter-details"><summary>상세 필터'+(consentKind||consentFrom||consentTo?' · 적용 중':'')+'</summary><div class="su-grid"><label>종류<select data-consent-kind><option value="">전체</option>'+consentKinds.map(([k,l])=>'<option value="'+k+'"'+(consentKind===k?' selected':'')+'>'+l+'</option>').join('')+'</select></label><label>수정일 시작<input type="date" data-consent-from value="'+esc(consentFrom)+'"></label><label>수정일 종료<input type="date" data-consent-to value="'+esc(consentTo)+'"></label></div></details><button type="button" data-act="stop-consent-search" hidden>검색 중지</button></form><p class="su-small" data-consent-scope role="status"></p><button type="button" data-act="retry-consent-list" hidden>목록 다시 조회</button><div data-consent-list></div><button data-act="more" hidden>더 보기</button>';pane().querySelector('form').onsubmit=e=>{e.preventDefault();queueConsentSearch(true);};renderConsentRows();}
 function renderConsentRows(){const host=root.querySelector('[data-consent-list]');if(!host)return;const key=consentListKey(),retry=consentListRetry?.key===key,hasResults=consentResultsKey===key;host.innerHTML=consents.map(x=>'<div class="su-consent-list-item"><button type="button" class="su-listrow" data-consent="'+esc(x.id)+'"><span><b>'+esc(x.patientName||'환자 미입력')+'</b> · '+esc(x.title||'제목 미입력')+'<small>보호자 '+esc(x.guardianName||'미입력')+' · 수정 '+stamp(x.updatedAt)+'</small></span><span class="su-badge">'+(x.deleted?'휴지통':labels[x.status]+(x.status==='draft'&&canEdit()?' · 이어 쓰기':''))+'</span></button>'+(!x.deleted&&x.status==='signed'&&canSign()&&isTestConsentTitle(x.title)?'<button type="button" data-consent-list-void="'+esc(x.id)+'">테스트 정리</button>':'')+(!x.deleted&&x.status==='draft'&&canEdit()?'<button type="button" class="su-danger" data-consent-list-delete="'+esc(x.id)+'" aria-label="'+esc(x.patientName||'환자 미입력')+' 동의서 초안 삭제">삭제</button>':'')+'</div>').join('')||'<p class="su-empty">'+(consentScan?'전체 동의서에서 찾는 중…':retry&&!hasResults?'목록을 불러오지 못했습니다.':status==='deleted'?'삭제한 초안이 없습니다.':'검색 조건에 맞는 동의서가 없습니다.')+'</p>';const summary=retry?(hasResults?'마지막 조회 · '+consents.length+'건':''):(consentScan?'전체 검색 중 · ':next?'검색 결과 · ':'전체 조회 완료 · ')+consents.length+'건';root.querySelector('[data-consent-scope]').textContent=[summary,consentNotice].filter(Boolean).join(' · ');root.querySelector('[data-act=retry-consent-list]').hidden=!retry||consentScan;root.querySelector('[data-act=more]').hidden=!next||consentScan;root.querySelector('[data-act=stop-consent-search]').hidden=!consentScan;}
 function queueConsentSearch(immediate=false){g.clearTimeout(searchTimer);searchEpoch++;searchTimer=g.setTimeout(()=>{void loadConsentSearch(false).catch(error);},immediate?0:350);}
 async function loadConsentSearch(append=false,signal){
  g.clearTimeout(searchTimer);
  const epoch=++searchEpoch,n=++seq,key=consentListKey();
  if(!root.querySelector('[data-consent-search]'))listConsents();
  if(consentFrom&&consentTo&&consentFrom>consentTo)throw Error('수정일 종료를 시작 이후로 선택하세요.');
  if(append&&consentResultsKey!==key)append=false;
  const keepList=!append&&consentResultsKey===key;
  if(!append&&!keepList){consents=[];next='';consentListState=null;consentResultsKey='';}
  doc=null;consentNotice='';consentListRetry=null;consentScan=true;consentStop=false;
  root.querySelector('[data-act=stop-consent-search]').disabled=false;
  renderConsentRows();
  const current=()=>alive()&&epoch===searchEpoch&&n===seq&&!signal?.aborted&&root.querySelector('[data-consent-search]');
  const full=!!(search.trim()||consentKind||consentFrom||consentTo),seen=new Set();
  let items=append?consents:[],cursor=append?next:'';
  const publish=()=>{consents=items;next=cursor;consentResultsKey=key;};
  try{
   do{
    if(seen.has(cursor))throw Error('목록 조회가 반복되었습니다. 다시 검색해주세요.');
    seen.add(cursor);
    const r=await request('consents?'+new URLSearchParams({status:status==='active'?'':status,before:cursor,q:search.trim(),kind:consentKind,from:consentFrom,to:consentTo}),'GET',undefined,signal);
    if(!current())return;
    items=[...new Map([...items,...r.items.filter(x=>status!=='active'||x.status!=='void')].map(x=>[x.id,x])).values()];
    cursor=r.next||'';
    if(!keepList){publish();renderConsentRows();}
   }while(cursor&&(full||!items.length)&&!consentStop);
   publish();
   if(!append)consentListState=null;
   if(consentStop)consentNotice='검색 중지 · 더 보기로 이어서 조회할 수 있습니다.';
  }catch(e){
   if(!current())return;
   const denied=[401,403].includes(Number(e.status||e.statusCode));
   if(denied){consents=[];next='';consentListState=null;consentResultsKey='';}
   consentListRetry={key,append:append&&!denied};
   consentNotice=denied?'목록 조회 권한을 확인할 수 없습니다.':'목록을 조회하지 못했습니다.';
   throw e;
  }finally{
   if(current()){consentScan=false;renderConsentRows();}
  }
 }
 async function searchAllConsents(){return loadConsentSearch(false);}
 function consentSnapshot(body){
  if(!body&&!root.querySelector('[data-consent-form]'))return '';
  const b=body||readConsent();
  return JSON.stringify(Object.keys(b).filter(k=>k!=='signatures'&&k!=='confirmations').sort().map(k=>[k,b[k]]));
 }
 function updateConsentDraftSave(){
  const save=root.querySelector('[data-act=save-consent-draft]');
  if(save)save.disabled=!!doc?.id&&!dirty;
 }
 function consentStatus(message){root.querySelectorAll('[data-consent-save-status]').forEach(n=>n.textContent=message);}
 function syncConsentDirty(){if(mode!=='consents'||!root.querySelector('[data-consent-form]'))return;const picker=root.querySelector('[data-consent-template-picker]'),animal=readConsent().species;if(picker&&picker.dataset.species!==animal){refreshConsentTemplatePicker();picker.dataset.species=animal;}invalidateConsentEducation();dirty=consentSnapshot()!==consentBaseline;updateConsentDraftSave();refreshConsentDraftComparison(root.querySelector('[data-consent-form]'));updateConsentReadiness();const issues=root.querySelector('[data-consent-issues]');if(issues&&!issues.hidden)showConsentIssues(consentMissing(readConsent(),false),false);const confirm=root.querySelector('[data-act=confirm-auto-diagnosis]');if(confirm)confirm.hidden=!root.querySelector('[name=diagnosis]').value.includes('[환자별 진단 확인 필요]');consentStatus(dirty?'저장하지 않은 변경':doc.id?'저장된 초안':'새 동의서');}
 function consentDoctorSummary(){const b=readConsent(),details=root.querySelector('[data-consent-doctor-fields]');if(!details)return;details.querySelector('summary').textContent=b.doctorName&&b.licenseNumber?'설명 수의사 · '+b.doctorName+' · '+b.licenseNumber+' · 수정':'수의사 성명·면허번호 입력';const select=root.querySelector('[data-consent-doctor]'),i=consentDoctorChoices().findIndex(x=>x.name===b.doctorName&&x.license===b.licenseNumber);select.value=i<0?'':String(i);}
 const draftEditors=new Map();let sharedDraftInputs=new Map();
 function consentArea(key,label,hint,b){if(!consentPresets[b.kind]?.fields[key])return area(key,label,b[key]).replace('<textarea ','<textarea placeholder="'+esc(hint)+'" ');return '<section class="su-wide su-consent-field" aria-labelledby="consent-heading-'+key+'"><header class="su-field-heading"><label id="consent-heading-'+key+'" for="consent-'+key+'">'+esc(label)+'</label><small class="su-required">서명 전 필수</small></header><div data-draft-editor="'+key+'"></div><details class="su-draft-preview" data-draft-preview="'+key+'" hidden><summary>동의서에 들어갈 설명 미리보기</summary><p></p></details><details data-draft-full="'+key+'" open><summary>문장 수정</summary><textarea id="consent-'+key+'" name="'+key+'" rows="3" maxlength="'+consentLimit(key)+'">'+esc(b[key]||'')+'</textarea></details></section>';}
 const consentSideLabel=label=>/^(수술 부위|수술 부위·좌우)$/.test(label);
 function consentSideUI(key,part,index,row){if(!consentSideLabel(row.label))return '';return '<select data-draft-side="'+key+'" data-part="'+part+'" data-index="'+index+'" aria-label="수술 부위 좌우 선택"><option value="">좌우 선택</option>'+['좌측','우측','양측','해당 없음','직접 입력'].map(x=>'<option value="'+x+'">'+x+'</option>').join('')+'</select>';}
 function changeConsentSide(select){const key=select.dataset.draftSide,input=root.querySelector('[data-draft-input="'+key+'"][data-part="'+select.dataset.part+'"][data-index="'+select.dataset.index+'"]');if(!input)return;const next=select.value;if(next==='직접 입력'||!next){input.focus();return;}const rest=input.value.replace(/^(좌측|우측|양측|해당 없음)(?:\s*·\s*|\s*$)/,'').trim();input.value=next+(rest?' · '+rest:'');changeDraftInput(input);refreshDraftEditors();input.focus({preventScroll:true});}
 function refreshDraftEditors(){const b=readConsent();for(const [key] of sections){const host=root.querySelector('[data-draft-editor="'+key+'"]'),full=root.querySelector('[data-draft-full="'+key+'"]');if(!host||!full)continue;const text=String(b[key]||''),prior=draftEditors.get(key),provenance=JSON.stringify([b.explanationSources?.[key]?.sourceId,b.explanationSources?.[key]?.revision]),cached=prior?.text===text&&prior.provenance===provenance,model=cached?prior.model:consentDraftModel(b,key),preview=root.querySelector('[data-draft-preview="'+key+'"]');preview.hidden=!model;if(model)preview.querySelector('p').innerHTML=esc(text).replace(/\[입력\s*:[^\]]*\]/g,m=>'<mark>'+m+'</mark>');if(!cached){draftEditors.set(key,{text,model,provenance});host.replaceChildren();const approved=!!b.explanationSources?.[key]&&!isConsentPresetSource(b.explanationSources[key])&&text.trim()&&!consentHasPlaceholder(text);full.querySelector('summary').hidden=!model&&!approved;full.querySelector('summary').textContent=approved?'적용된 설명 보기·수정':'문장 수정';if(!model){if(!approved||!prior||prior.provenance!==provenance)full.open=!approved;continue;}if(consentDraftNeedsFullEditor(model)){full.open=true;full.querySelector('summary').textContent='남은 입력 항목 직접 작성';}else if(!prior||prior.provenance!==provenance)full.open=false;host.innerHTML=['base','anesthesia'].map(part=>Array.isArray(model[part])?'<div class="su-draft-inputs" data-draft-part="'+part+'">'+model[part].map((row,index)=>{const id=key+'-'+part+'-'+index,medication=b.kind==='discharge'&&key==='method'&&part==='base'&&row.label==='약 이름·사용 방법·사용 기간';return (row.optional?'<label class="su-check"><input type="checkbox" data-draft-option="'+key+'" data-part="'+part+'" data-index="'+index+'"'+(row.enabled?' checked':'')+'>'+esc(row.optional)+'</label>':'')+(row.token?'<label data-draft-row="'+id+'"'+(!row.enabled?' hidden':'')+'>'+esc(row.label)+(medication?'<select data-discharge-medication aria-label="퇴원약 여부"><option value="">퇴원약 여부 선택</option><option value="yes">퇴원약 있음</option><option value="none">퇴원약 없음</option></select>':'')+consentSideUI(key,part,index,row)+'<textarea rows="2" data-draft-input="'+key+'" data-part="'+part+'" data-index="'+index+'" maxlength="'+consentLimit(key)+'" placeholder="'+esc(row.hint)+'">'+esc(row.value)+'</textarea><span data-draft-reuse="'+id+'"></span></label>':'');}).join('')+'</div>':'').join('');}for(const part of ['base','anesthesia'])if(Array.isArray(model?.[part]))model[part].forEach((row,index)=>{const holder=host.querySelector('[data-draft-reuse="'+key+'-'+part+'-'+index+'"]'),reuse=part==='base'?consentKnownInfo(b,key,row):null;if(holder){const operationKey=part==='base'?consentOperationKey(row.label):'',missing=operationKey&&!String(consentPrefs().operations?.[operationKey]||'').trim();holder.innerHTML=(reuse?'<button type="button" data-reuse-info="'+key+'" data-index="'+index+'">'+esc(reuse.label)+'</button>':'')+(operationKey?'<span class="su-operation-hint su-small">'+(prefsError?'병원 설정을 확인하지 못했습니다.':missing?'병원 설정 미등록 · 이번 동의서에 직접 입력할 수 있습니다.':'병원 공통 안내 · 적용 전 내용을 확인하세요.')+' <button type="button" data-act="consent-operations" data-operation-target="'+operationKey+'">'+(sharedPrefs?.canManage?'병원 운영 설정 열기':'병원 운영 설정 보기')+'</button></span>':'');}});for(const select of host.querySelectorAll('[data-draft-side]')){const row=model?.[select.dataset.part]?.[Number(select.dataset.index)],match=row?.value.match(/^(좌측|우측|양측|해당 없음)(?:\s*·|$)/);select.value=match?match[1]:row?.value?'직접 입력':'';}for(const input of host.querySelectorAll('[data-draft-input]')){const row=model?.[input.dataset.part]?.[Number(input.dataset.index)];if(row&&input.dataset.part==='base')g.SurgeryConsentForm?.addChoices(input,g.SurgeryConsentForm.entryChoices(b.kind,key,row.label));}const medication=host.querySelector('[data-discharge-medication]');if(medication){const row=model.base.find(r=>r.label==='약 이름·사용 방법·사용 기간'),none=consentNoMedication(row.value);medication.value=none?'none':row.value?'yes':'';host.querySelector('[data-draft-input=method][data-index="'+model.base.indexOf(row)+'"]').hidden=none;}}}
 function changeDraftInput(n){const key=n.dataset.draftInput||n.dataset.draftOption,entry=draftEditors.get(key),row=entry?.model?.[n.dataset.part]?.[Number(n.dataset.index)];if(!row)return;const id=key+'-'+n.dataset.part+'-'+n.dataset.index,targets=!n.dataset.draftOption&&sharedDraftInputs.get(id)||[{key,part:n.dataset.part,index:Number(n.dataset.index),row,entry}];if(n.dataset.draftOption)row.enabled=n.checked;else for(const t of targets)t.row.value=n.value;const changed=[...new Set(targets.map(t=>t.key))],values=changed.map(k=>({key:k,value:consentDraftText(draftEditors.get(k).model)}));for(const x of values){root.querySelector('[name="'+x.key+'"]').value=x.value;draftEditors.get(x.key).text=x.value;}for(const t of targets){const input=root.querySelector('[data-draft-input="'+t.key+'"][data-part="'+t.part+'"][data-index="'+t.index+'"]');if(input)input.value=t.row.value;}const holder=root.querySelector('[data-draft-row="'+id+'"]');if(holder)holder.hidden=!row.enabled;doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),...changed])];syncConsentDirty();}

 function consentInputRows(){const result=[];for(const [key,entry] of draftEditors)for(const part of ['base','anesthesia'])if(Array.isArray(entry.model?.[part]))entry.model[part].forEach((row,index)=>{if(row.token&&row.enabled)result.push({key,part,index,row,entry,id:key+'-'+part+'-'+index});});return result;}
 function organizeConsentInputs(){
  const rows=consentInputRows(),groups=new Map();sharedDraftInputs=new Map();
  root.querySelectorAll('[data-shared-answer]').forEach(n=>n.remove());
  for(const t of rows){const label=root.querySelector('[data-draft-row="'+t.id+'"]');if(!label)continue;label.hidden=false;const id=t.key+':'+t.part+':'+consentQuestionIdentity(t.row.label);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(t);}
  for(const list of groups.values()){if(list.length<2||new Set(list.map(t=>t.row.value)).size!==1||list.some(t=>t.row.optional))continue;for(const t of list)sharedDraftInputs.set(t.id,list);for(const t of list.slice(1))root.querySelector('[data-draft-row="'+t.id+'"]').hidden=true;const note=document.createElement('small');note.dataset.sharedAnswer='';note.textContent='같은 내용 '+list.length+'곳에 함께 반영';root.querySelector('[data-draft-row="'+list[0].id+'"]').append(note);}
  for(const [key] of draftEditors){const host=root.querySelector('[data-draft-editor="'+key+'"]');if(!host)continue;const operations=rows.filter(t=>t.key===key&&t.part==='base'&&consentOperationKey(t.row.label));let box=host.querySelector('[data-operation-group]');if(!operations.length){box?.remove();continue;}if(!box){box=document.createElement('details');box.dataset.operationGroup='';box.className='su-operation-group';box.innerHTML='<summary></summary><p class="su-small">등록된 병원 안내는 빈 칸에만 적용하며, 이번 환자에 맞게 수정할 수 있습니다.</p><div class="su-actions"><button type="button" data-act="preview-operation-batch">병원 설정 확인·일괄 적용</button><button type="button" data-act="consent-operations">병원 운영 설정</button></div><div class="su-draft-inputs"></div>';host.append(box);}const missing=operations.filter(t=>!t.row.value.trim()||consentHasPlaceholder(t.row.value));box.querySelector('summary').textContent='병원 공통 안내 · '+(missing.length?'입력 '+missing.length+'개':'입력됨 · 확인/수정');if(box.dataset.initialized!=='true'){box.open=!!missing.length;box.dataset.initialized='true';}for(const t of operations){const label=host.querySelector('[data-draft-row="'+t.id+'"]');const target=box.querySelector('.su-draft-inputs');if(label&&label.parentElement!==target)target.append(label);}}
 }
 async function previewShortOperations(){
  const form=root.querySelector('[data-consent-form]'),snapshot=consentSnapshot();await loadConsentPrefs();if(!alive()||!form.isConnected)return;if(!sharedPrefs){error('병원 설정을 불러오지 못했습니다. 기존 입력은 유지됩니다.');return;}if(snapshot!==consentSnapshot()){error('작성 내용이 변경되었습니다. 다시 확인해주세요.','attention');return;}
  const combined=g.SurgeryConsentForm.combinedOperationModels(form,readConsent()),empty=combined.flatMap(field=>field.rows.map(row=>({field,row,label:row.label})));
  for(const n of form.querySelectorAll('[data-short-part=base]'))if(!n.closest('label').hidden&&!n.value.trim()&&consentOperationKey(n.dataset.rowLabel))empty.push({n,label:n.dataset.rowLabel});
  const operations=consentPrefs().operations,available=empty.map(entry=>({...entry,value:String(operations?.[consentOperationKey(entry.label)]||'').trim()})).filter(entry=>entry.value),missing=empty.length-available.length;
  if(!available.length){error(missing?'해당 병원 설정이 미등록입니다. 직접 입력하거나 병원 운영 설정에서 등록해주세요.':'적용할 빈 항목이 없습니다. 직접 입력한 안내는 유지됩니다.',missing?'attention':'neutral');return;}
  const revision=sharedPrefs.revision,choice=await consentDecision('병원 공통 안내 확인',available.map(x=>x.label+'\n'+x.value).join('\n\n')+(missing?'\n미등록 '+missing+'개는 직접 입력해야 합니다.':'')+'\n빈칸에만 적용합니다. 이번 환자에게 맞는지 확인해주세요.',[['cancel','취소'],['apply','확인한 안내 적용']]);
  if(choice!=='apply'||!alive()||!form.isConnected)return;if(snapshot!==consentSnapshot()||revision!==sharedPrefs?.revision){error('작성 내용이나 병원 설정이 변경되었습니다. 다시 확인해주세요.','attention');return;}
  // Validate every projected field before applying any value to the draft.
  const projected=new Map(),changed=new Set(),body=readConsent();
  for(const {n,field,row,value} of available){
   if(field){row.value=value;changed.add(field);continue;}
   const key=n.dataset.shortKey,model=projected.get(key)||consentDraftModel(body,key);
   if(!Array.isArray(model?.base)){error('입력 구조가 변경되었습니다. 개별 항목에서 불러와주세요.');return;}
   for(const answer of model.base)if(answer.token&&answer.enabled&&!answer.value.trim()&&consentQuestionIdentity(answer.label)===consentQuestionIdentity(n.dataset.rowLabel))answer.value=value;
   projected.set(key,model);
  }
  const combinedChanges=[...changed].map(({input,key,model})=>{
   const text=model.render(),fullText=input.name?text:g.SurgeryConsentForm.replace(body[key],'base',text);
   return {input,key,text,fullText};
  });
  if([...projected].some(([key,model])=>consentDraftText(model).length>consentLimit(key))||
     combinedChanges.some(({key,fullText})=>fullText.length>consentLimit(key))){
   error('병원 안내를 적용하면 설명 길이 한도를 넘습니다. 기존 입력은 유지됩니다.');return;
  }
  for(const {input,text} of combinedChanges){input.value=text;input.dispatchEvent(new Event('input',{bubbles:true}));}
  for(const {n,value} of available){if(!n)continue;n.value=value;n.dispatchEvent(new Event('input',{bubbles:true}));}error(available.length+'개 병원 안내를 반영했습니다. 이번 환자에게 맞는지 확인해주세요.','attention');
 }
 async function previewOperationBatch(){if(root.querySelector('form.su-surgery-form'))return previewShortOperations();
  const form=root.querySelector('[data-consent-form]'),snapshot=consentSnapshot();await loadConsentPrefs();if(!alive()||!form.isConnected)return;if(prefsError){error('병원 설정을 불러오지 못했습니다. 기존 입력은 유지했습니다. 다시 시도해주세요.');return;}if(snapshot!==consentSnapshot()){error('작성 내용이 바뀌었습니다. 병원 설정 적용을 다시 열어주세요.','attention');return;}
  const rows=consentInputRows().filter(t=>t.part==='base'&&consentOperationKey(t.row.label)),available=rows.filter(t=>!t.row.value.trim()&&String(consentPrefs().operations?.[consentOperationKey(t.row.label)]||'').trim()).map(t=>({...t,value:consentPrefs().operations[consentOperationKey(t.row.label)]}));
  const missing=rows.filter(t=>!t.row.value.trim()&&!String(consentPrefs().operations?.[consentOperationKey(t.row.label)]||'').trim());
  if(!available.length){error(missing.length?'해당 병원 설정이 미등록입니다. 병원 운영 설정에서 등록하거나 이번 동의서에 직접 입력해주세요.':'적용할 빈 항목이 없습니다. 직접 입력한 안내는 유지됩니다.',missing.length?'attention':'neutral');return;}
  const revision=sharedPrefs.revision,choice=await consentDecision('병원 공통 안내 확인',available.map(t=>t.row.label+'\n'+t.value).join('\n\n')+(missing.length?'\n\n미등록 '+missing.length+'개는 직접 입력해야 합니다.':'')+'\n\n빈 항목만 채웁니다. 직접 작성한 내용은 유지됩니다.',[['cancel','취소'],['apply','확인한 안내 적용']]);
  if(choice!=='apply'||!alive()||!form.isConnected)return;if(snapshot!==consentSnapshot()||revision!==sharedPrefs?.revision){error('작성 내용이나 병원 설정이 변경되었습니다. 다시 확인해주세요.','attention');return;}
  const models=new Map();for(const t of available){if(!models.has(t.key))models.set(t.key,JSON.parse(JSON.stringify(t.entry.model)));models.get(t.key)[t.part][t.index].value=t.value;}
  const values=[...models].map(([key,model])=>({key,model,text:consentDraftText(model)}));if(values.some(x=>x.text.length>consentLimit(x.key))){error('적용할 안내가 글자 수 한도를 넘습니다. 병원 설정을 줄이거나 개별 입력해주세요.');return;}
  for(const x of values){root.querySelector('[name="'+x.key+'"]').value=x.text;draftEditors.delete(x.key);}doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),...values.map(x=>x.key)])];syncConsentDirty();error(available.length+'개 병원 공통 안내를 반영했습니다. 이번 환자에 맞는지 최종 검토해주세요.','attention');
 }
 function consentKnownInfo(b,key,row){const operation=consentOperationReuse(row.label,consentPrefs().operations);if(operation&&!row.value.trim())return operation;const value=row.value.trim();if(b.kind==='other'&&key==='necessity'&&!value){if(row.label==='확인하거나 치료하려는 문제'&&b.diagnosis?.trim()&&!consentHasPlaceholder(b.diagnosis))return {label:'입력한 진단명 사용',value:b.diagnosis.trim()};if(row.label==='검사·처치명과 목적'&&b.title?.trim()&&!Object.values(titles).includes(b.title.trim()))return {label:'입력한 진료명 사용',value:b.title.trim()+' · 목적: [입력: 확인하려는 내용 또는 치료 목표]'};}if(b.kind==='surgery'&&key==='precautions'&&row.label==='이번 환자의 준비·관리·재진 계획'&&!value){const model=consentDraftModel(b,'precautions'),care=Array.isArray(model?.anesthesia)&&model.anesthesia.find(r=>r.token&&r.enabled&&r.value.trim()&&!consentHasPlaceholder(r.value));if(care)return {label:'입력한 마취 준비·관리 가져오기',value:care.value.trim()+'\n수술별 관리·재진: [입력: 상처·활동 관리, 재진 계획]'};}const phone=String(b.hospitalPhone||'').trim();if(b.kind==='surgery'&&key==='method'&&['수술명','이번 수술의 내용'].includes(row.label)&&!value&&b.title?.trim()&&!Object.values(titles).includes(b.title.trim()))return {label:'입력한 수술명 사용',value:b.title.trim()+(row.label==='이번 수술의 내용'?' · [입력: 부위·좌우와 예정 범위]':'')};if(b.kind==='admission'&&key==='precautions'&&row.label.includes('연락드릴 보호자')&&!value&&b.guardianName?.trim()&&b.guardianPhone?.trim())return {label:'보호자 연락처 사용',value:b.guardianName.trim()+' · '+b.guardianPhone.trim()};if(key!=='precautions'||!phone||value.includes(phone))return null;let placeholder='';if(row.label.includes('일정과 연락 방법'))placeholder='[입력: 다음 진료·검사 일정]';else if(b.kind==='admission'&&row.label==='면회와 병원 연락 방법')placeholder='[입력: 면회 안내]';else if(b.kind==='discharge'&&row.label==='병원 연락처와 진료시간 외 연락 방법')placeholder='진료시간 외 연락 방법: [입력: 연락 방법]';else return null;return {label:'병원 연락처 넣기',value:(value||placeholder)+' · 병원 전화: '+phone};}
 function reuseConsentInfo(button){const key=button.dataset.reuseInfo,index=Number(button.dataset.index),row=draftEditors.get(key)?.model?.base?.[index],info=row&&consentKnownInfo(readConsent(),key,row),input=root.querySelector('[data-draft-input="'+key+'"][data-part=base][data-index="'+index+'"]');if(!info||!input)return;input.value=info.value;changeDraftInput(input);input.focus({preventScroll:true});}
 async function changeDischargeMedication(select){const entry=draftEditors.get('method'),index=entry?.model?.base?.findIndex(r=>r.label==='약 이름·사용 방법·사용 기간'),row=entry?.model?.base?.[index];if(!row)return;const none=consentNoMedication(row.value),next=select.value,input=root.querySelector('[data-draft-input=method][data-part=base][data-index="'+index+'"]');if(next==='none'&&row.value.trim()&&!none){const choice=await consentDecision('퇴원약을 없음으로 바꿀까요?','입력한 퇴원약 내용과 복약 안내가 동의서에서 제외됩니다.',[['cancel','유지'],['none','퇴원약 없음',true]]);if(choice!=='none'||!select.isConnected){if(select.isConnected)select.value='yes';return;}}if(next==='none')input.value='없음';else if(none||next==='')input.value='';changeDraftInput(input);if(next==='yes'){select.value='yes';input.focus({preventScroll:true});}}
 function consentReviewKeys(b){return patientReviewKeys.filter(key=>(b.patientReviewFields||[]).includes(key)||b.explanationSources?.[key]&&b.explanationSources[key].context!==explanationContext(b));}
 function refreshClinicalReview(){const host=root.querySelector('[data-clinical-review]');if(!host)return;const b=readConsent(),keys=consentReviewKeys(b),signature=JSON.stringify(keys.map(k=>[k,!!String(b[k]||'').trim(),consentHasPlaceholder(b[k])]));if(host.dataset.state===signature)return;host.dataset.state=signature;host.hidden=!keys.length;host.innerHTML='<h3>최종 검토할 설명</h3><p class="su-small">아래 ‘검토·서명으로’에서 전문을 확인합니다.</p><div class="su-actions">'+keys.map(key=>'<button type="button" data-review-field="'+key+'" data-consent-issue="'+key+'">'+esc(consentFieldLabel(key))+'</button>').join('')+'</div>';}
 async function confirmClinicalReview(){if(root.querySelector('[data-consent-form]'))return saveConsent(true);if(!canEdit()||doc.status!=='draft'||doc.deleted)return;const missing=consentMissing(doc.body,false);if(missing.length){showConsentIssues(missing);return;}const body={...doc.body,explanationSources:{...doc.body.explanationSources},patientReviewFields:[]};for(const [key,source] of Object.entries(body.explanationSources))body.explanationSources[key]={...source,context:explanationContext(body)};const unlock=consentLock(pane());try{const r=await request('consents/'+doc.id,'POST',{body,revision:doc.revision});if(!alive())return;doc=r.document;dirty=false;reviewConsent();root.querySelector('.su-sign-panel')?.scrollIntoView({block:'start'});error('작성 내용 검토를 완료했습니다. 설명·동의와 서명을 진행해주세요.','complete');}catch(e){error('검토 완료를 저장하지 못했습니다. 내용을 유지했으니 다시 시도해주세요. '+e.message);}finally{unlock();}}
 function consentLoaderUI(b){return '<section class="su-explanation-loader"><div class="su-loader-tabs" role="group" aria-label="설명 자료 선택"><button type="button" data-loader-tab="disease" aria-pressed="true">질환·수술</button><button type="button" data-loader-tab="template" aria-pressed="false">병원 서식</button><button type="button" data-loader-tab="education" aria-pressed="false">교육자료</button></div><div data-loader-panel="disease">'+consentAutoUI()+'</div><div data-loader-panel="template" hidden><div data-consent-template-picker>'+consentTemplatePicker(b)+'</div><div data-consent-import-tools>'+consentTools(b)+'</div></div><div data-loader-panel="education" hidden>'+consentEducationUI()+'</div><div data-consent-auto-status role="status" tabindex="-1"></div><div data-consent-auto-choices></div><div data-consent-kind-preview></div><div data-consent-replacement></div><button type="button" data-act="undo-consent-auto" hidden>최근 적용 취소</button>'+consentPresetUI(b)+'</section>';}
 function selectConsentLoader(name){if(name==='template'){const tools=root.querySelector('[data-consent-import-tools]');if(tools&&!tools.closest('[data-loader-panel=template]')){root.querySelector('[data-act=manage-consent-templates]')?.click();return;}}clearConsentCandidates();for(const n of root.querySelectorAll('[data-loader-tab]'))n.setAttribute('aria-pressed',String(n.dataset.loaderTab===name));for(const n of root.querySelectorAll('[data-loader-panel]'))n.hidden=n.dataset.loaderPanel!==name;if(name==='education'&&!educationItems.length)run(loadConsentEducation);}
 function anesthesiaPlan(b){return consentAnesthesiaPlan(b);}
 function consentAnesthesiaUI(b){return '<label>마취·진정 계획<select data-anesthesia-plan>'+[['none','마취·진정 없음'],['sedation','진정'],['general','전신마취'],...(anesthesiaPlan(b)==='review'?[['review','마취·진정 계획 확인 필요']]:[])].map(([v,label])=>'<option value="'+v+'"'+(v===anesthesiaPlan(b)?' selected':'')+'>'+label+'</option>').join('')+'</select></label><input type="checkbox" name="generalAnesthesia" hidden'+(b.generalAnesthesia?' checked':'')+'><p class="su-small su-wide" data-anesthesia-notice></p>';}
 function refreshAnesthesiaNotice(){refreshAnesthesiaPresetStatus();const n=root.querySelector('[data-anesthesia-plan]'),notice=root.querySelector('[data-anesthesia-notice]');if(!n||!notice)return;const b=readConsent(),plan=anesthesiaPlan(b);if(plan==='review'&&!n.querySelector('[value=review]'))n.add(new Option('마취·진정 계획 확인 필요','review'));n.value=plan;notice.classList.toggle('su-warning',plan==='review');notice.setAttribute('role','status');notice.textContent=plan==='review'?'불러온 설명에 마취·진정 내용이 있습니다. 실제 계획을 선택하고 설명과 일치하는지 확인해주세요.':plan!=='none'&&!b.method?.includes(consentAnesthesiaHeading)?'선택한 마취 계획의 기본 설명이 없습니다. ':'';if(notice.textContent&&plan!=='review'){const button=document.createElement('button');button.type='button';button.dataset.act='add-consent-anesthesia';button.textContent='마취 기본 설명 채우기';notice.append(button);}notice.hidden=!notice.textContent;}
 async function changeAnesthesiaPlan(next){const form=root.querySelector('[data-consent-form]'),b=readConsent(),prior=anesthesiaPlan(b),select=root.querySelector('[data-anesthesia-plan]');select.value=prior;if(next==='review')return;if(['general','sedation'].includes(next)&&!['general','sedation'].includes(prior)){const snapshot=consentSnapshot();await loadConsentPrefs({force:false});if(!alive()||!form.isConnected||snapshot!==consentSnapshot())return;}if(next==='none'&&[b.method,b.risks,b.precautions].some(x=>String(x||'').includes(consentAnesthesiaHeading))){const choice=await consentDecision('마취·진정 설명을 제외할까요?','마취·진정 항목에 작성한 내용도 함께 제외됩니다. 수술·검사 등 기존 진료 설명은 유지됩니다.',[['cancel','계획 유지'],['remove','마취·진정 설명 제외',true]]);if(choice!=='remove'||!form.isConnected)return;for(const key of ['method','risks','precautions']){const n=form.elements[key];n.value=n.value.split(consentAnesthesiaHeading)[0].trimEnd().replace(/\n?선택한 마취 계획: (전신마취|진정)\s*$/,'').trimEnd();const source=doc.body.explanationSources?.[key];if(source){if(source.sourceId===consentPresetPrefix+'anesthesia')delete doc.body.explanationSources[key];else{source.title=source.title.split(' + '+consentAnesthesiaHeading)[0];source.text=n.value;}}doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),key])];}form.elements.generalAnesthesia.checked=false;syncConsentDirty();return;}if(next==='none'){if(prior==='review'){const choice=await consentDecision('마취·진정 없이 진행하나요?','설명에 마취·진정 내용이 남아 있습니다. 실제 계획이 없는 경우에만 확인하고, 관련 설명을 환자에게 맞게 검토해주세요.',[['cancel','돌아가기'],['none','마취·진정 없음 확인']]);if(choice!=='none'||!form.isConnected)return;const before=form.elements.method.value,after='선택한 마취 계획: 마취·진정 없음\n'+before;if(blockConsentLength([{key:'method',after}]))return;form.elements.method.value=after;doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),'method','risks','precautions'])];}form.elements.generalAnesthesia.checked=false;syncConsentDirty();return;}
  const label=next==='general'?'전신마취':'진정',changes=[];for(const key of ['method','risks','precautions']){const before=form.elements[key].value;let after=before;if(!after.includes(consentAnesthesiaHeading)){const text=consentDraftRender(consentDraftRows(consentAnesthesiaFields[key],'anesthesia',key));after=[after,consentAnesthesiaHeading+'\n'+text].filter(Boolean).join('\n\n');}if(key==='method'){after=after.replace(/\n?선택한 마취 계획: (전신마취|진정|마취·진정 없음)\s*/g,'\n');after=after.replace(consentAnesthesiaHeading,'선택한 마취 계획: '+label+'\n'+consentAnesthesiaHeading);}if(after.length>consentLimit(key)){error(consentFieldLabel(key)+' · 마취 설명을 추가하면 글자 수를 초과합니다. 내용을 줄여주세요.');return;}const source=b.explanationSources?.[key];if(after!==before)changes.push({key,before,after,appendOnly:true,needsReview:true,source:{...source,sourceId:source?.sourceId||consentPresetPrefix+'anesthesia',title:[source?.title,consentAnesthesiaHeading].filter(Boolean).join(' + ').slice(0,300),revision:source?.revision||consentPresetRevision}});}if(b.generalAnesthesia!==(next==='general'))changes.push({key:'generalAnesthesia',before:b.generalAnesthesia,after:next==='general',appendOnly:true});if(['general','sedation'].includes(prior)&&prior!==next){const selected=await compareAnesthesiaChange(next,changes);if(!selected)return;}else{const candidate={...b,...Object.fromEntries(changes.map(c=>[c.key,c.after]))},template=sharedPrefs&&anesthesiaPreset(consentPrefs(),next);for(const x of consentAnesthesiaDefaults(candidate,template)){const c=changes.find(c=>c.key===x.key);if(c)c.after=x.after;else changes.push({key:x.key,before:b[x.key],after:x.after,appendOnly:true,needsReview:true,source:b.explanationSources?.[x.key]});}}proposeConsentReplacement(changes,{origin:label+' 설명'});refreshAnesthesiaNotice();}
 function consentAutoUI(){return '<section class="su-consent-auto" data-consent-auto><label>질환명·예정 수술명·약칭<input data-consent-auto-query maxlength="200" autocomplete="off" placeholder="예: 슬개골 탈구, 결장 아전절제, FORL"></label><button type="button" data-act="auto-consent-fill" class="su-primary">설명 찾기</button><button type="button" data-act="refresh-consent-sources">설명 목록 새로고침</button></section>';}
 function consentPresetUI(b){return '<section class="su-consent-presets" data-consent-presets hidden><div class="su-actions"><span data-preset-status role="status"></span><button type="button" data-act="fill-consent-preset">기본 문구 채우기</button></div></section>';}
 function consentHelpUI(){return '<details class="su-consent-help" data-consent-help><summary>작성 도움말·참고 근거</summary><p class="su-small">각 입력칸의 설명을 직접 수정할 수 있습니다. [입력: …] 부분은 이번 환자의 내용으로 바꿔주세요. 질환·수술 설명과 병원 서식은 적용할 내용을 선택할 수 있습니다. 기본 문구 채우기는 빈 설명에만 적용됩니다.</p><p class="su-small">CARESTEP 재작성 문구입니다. 학회가 승인한 서식은 아니며, 해외 지침은 임상 참고자료입니다. 법정 중대진료의 설명·서명 절차를 대체하지 않습니다.</p><ul>'+consentPresetReferences.map(([label,url])=>'<li><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a></li>').join('')+'</ul></details>';}
 function refreshPresetStatus(){const b=readConsent(),empty=Object.keys(consentPresets[b.kind].fields).filter(key=>!String(b[key]||'').trim()),host=root.querySelector('[data-consent-presets]');if(!host)return;host.hidden=!empty.length;host.querySelector('[data-preset-status]').textContent=empty.length?'빈 설명 '+empty.length+'개':'';host.querySelector('[data-act=fill-consent-preset]').hidden=!empty.length;}
 function fillConsentPreset(){const b=readConsent(),changes=Object.entries(consentPresets[b.kind].fields).filter(([key])=>!String(b[key]||'').trim()).map(([key])=>({key,before:b[key]||'',after:consentPresetText(b.kind,key),source:consentPresetSource(b.kind),needsReview:true}));if(!changes.length){error('기본 문구가 이미 적용되어 있습니다.','neutral');return;}proposeConsentReplacement(changes,{origin:'기본 문구 · '+consentPresets[b.kind].name});}

 function clearConsentPending(){consentLoadEpoch++;pendingReplacement=null;pendingRepeat=null;consentKindPreview=null;root.querySelector('[data-consent-kind-preview]')?.replaceChildren();root.querySelector('[data-consent-replacement]')?.replaceChildren();root.querySelector('[data-consent-auto-status]')?.replaceChildren();}
 function clearConsentCandidates(){clearConsentPending();autoCandidates=[];root.querySelector('[data-consent-auto-choices]')?.replaceChildren();}
 function autoConsentQuery(){return consentLookupQuery(readConsent(),root.querySelector('[data-consent-auto-query]')?.value||'');}
 function autoConsentContext(){const b=readConsent();return JSON.stringify([consentLoadEpoch,doc.id,b.patientId,b.patientName,b.species,b.kind,b.title,b.diagnosis,autoConsentQuery()]);}
 function currentConsentTemplate(reference,{latest=false}={}){
  return consentPrefs().templates.find(t=>{
   if(isAnesthesiaPreset(t))return false;
   const current=consentTemplateOrigin(t,'method');
   return current.sourceId===reference.sourceId&&(latest||current.variantId===reference.variantId);
  });
 }
 const consentTemplateSeen=new Map();
 function rememberConsentTemplates(templates=[]){
  for(const t of templates){
   if(isAnesthesiaPreset(t))continue;
   const {sourceId,variantId}=consentTemplateOrigin(t,'method');
   if(!consentTemplateSeen.has(sourceId))consentTemplateSeen.set(sourceId,variantId);
  }
 }
 function consentTemplateWasUpdated(template){
  const seen=consentTemplateSeen.get(template.sourceId);
  return seen!==undefined&&seen!==template.variantId;
 }
 function consentSearchCandidates(query,b,items){
  const animal=consentSpecies(b.species)||consentSpecies(query);
  const knownSpecies=item=>consentSpecies(item.species)||(item.sourceKind==='template'?'':consentSpecies(item.title));
  const speciesOrder=item=>{const known=knownSpecies(item);return animal&&known===animal?0:known==='both'?1:known?2:3;};
  const templates=consentPrefs().templates;
  const saved=consentSuggestedTemplates(templates,query,animal||b.species).map(({item,index})=>({item,templateOrigin:consentTemplateOrigin(templates[index],'method')}));
  const candidates=[...saved,...rankConsentSources(items,query,b.species,b.kind)];
  const unique=new Map();
  for(const entry of candidates){
   const item=entry.item,id=JSON.stringify([item.sourceKind,item.id,item.variantId||'']);
   if(!unique.has(id))unique.set(id,{...entry,species:knownSpecies(item),exact:consentExactProcedure(item,query)});
  }
  return [...unique.values()].sort((x,y)=>
   consentKindPriority(y.item.kind,b.kind)-consentKindPriority(x.item.kind,b.kind)||
   speciesOrder(x.item)-speciesOrder(y.item)||Number(y.exact)-Number(x.exact)||(y.score||0)-(x.score||0)||
   String(x.item.title||'').localeCompare(String(y.item.title||''),'ko'));
 }
 function consentCandidateSpecies(entry){return ({dog:'강아지',cat:'고양이',both:'개·고양이 공통'})[entry.species]||'동물종 확인 필요';}
 function consentCandidateSource(item){return item.sourceKind==='template'?'병원 서식':'승인 설명';}
 function consentProcedureLabel(item){return String(item.procedure||'').trim()||String(item.title||'').trim()||consentCandidateTitle(item);}
 function drawConsentCandidates(query,b){
  const host=root.querySelector('[data-consent-auto-choices]');
  const matching=[],other=[],animal=consentSpecies(b.species)||consentSpecies(query);
  autoCandidates.forEach((entry,index)=>{
   const {item,exact}=entry,kind=titles[item.kind]||'진료 설명',compatible=item.kind===b.kind;
   const title=consentProcedureLabel(item),source=consentCandidateSource(item);
   const sourceName=item.sourceKind==='template'&&item.title!==title?item.title:'';
   const updated=entry.templateOrigin&&consentTemplateWasUpdated(entry.templateOrigin);
   const action=compatible&&!updated?'이 설명 불러오기':'미리보기';
   const card='<article class="su-source-choice"><button type="button" data-consent-auto-choice="'+index+'"><span class="su-choice-info"><b>'+esc(title)+'</b><small><span class="su-choice-source">'+esc(source)+'</span> '+esc([consentCandidateSpecies(entry),kind,exact?'처치명 일치':'',updated?'서식 변경됨':'',sourceName].filter(Boolean).join(' · '))+'</small></span><span class="su-choice-action">'+action+'</span></button></article>';
   (compatible&&(!animal||entry.species)?matching:other).push(card);
  });
  const more=(label,cards,open=false)=>cards.length?'<details class="su-source-more"'+(open?' open':'')+'><summary>'+label+' '+cards.length+'개</summary>'+cards.join('')+'</details>':'';
  host.innerHTML='<h4>'+esc(query)+' 검색 결과</h4>'+
   (matching.length?'<p class="su-small">'+esc(titles[b.kind])+'에 맞는 설명</p>'+matching.slice(0,3).join('')+more('같은 종류 더 보기',matching.slice(3)):'')+
   more('다른 종류·관련 설명',other,!matching.length);
 }
 async function readConsentSourceList(force){
  try{return a.consentSources?await a.consentSources({force}):{items:[],warnings:[]};}
  catch(e){return {items:[],failed:true,warnings:['승인 설명 조회 실패 · 다시 찾기로 재시도할 수 있습니다. '+e.message]};}
 }
 function showConsentSearchResults(query,result){
  const b=readConsent();
  autoCandidates=consentSearchCandidates(query,b,result.items||[]);
  autoWarnings=[...(result.warnings||[]),...(prefsError?['병원 서식 조회 실패 · 설명 찾기로 다시 시도할 수 있습니다.']:[])];
  const warnings=autoWarnings.length?' · '+autoWarnings.join(' · '):'';
  root.querySelector('[data-consent-auto-status]').textContent=(autoCandidates.length?'설명 '+autoCandidates.length+'개':'일치하는 설명이 없습니다. 질환·수술명과 동물종을 확인해주세요.')+warnings;
  if(autoCandidates.length)drawConsentCandidates(query,b);
 }
 async function autoFillConsent({force=false}={}){
  clearConsentCandidates();
  const form=root.querySelector('[data-consent-form]'),notice=root.querySelector('[data-consent-auto-status]'),query=autoConsentQuery(),key=autoConsentContext();
  if(consentTopic(query).replace(/\s/g,'').length<2){notice.textContent='구체적인 질환명이나 수술명을 입력해주세요. 예: 슬개골 탈구';return;}
  notice.textContent='설명을 찾는 중…';
  rememberConsentTemplates(sharedPrefs?.templates);
  const [result]=await Promise.all([readConsentSourceList(force),refreshConsentPreferences(form)]);
  if(!alive()||!form.isConnected)return;
  rememberConsentTemplates(sharedPrefs?.templates);
  if(key!==autoConsentContext()){notice.textContent='진료명·환자 정보가 바뀌었습니다. 다시 찾아주세요.';return;}
  showConsentSearchResults(query,result);
 }
 async function readConsentCandidatePreview(entry,form,key){
  const item=entry.item,template=entry.templateOrigin?currentConsentTemplate(entry.templateOrigin):null;
  if(item.sourceKind==='template'&&(!template||template.name!==item.title||template.body.kind!==item.kind||!consentTemplateMatches(template,readConsent().species)))throw Error('병원 서식이 바뀌었습니다. 다시 찾아주세요.');
  const source=template?item:await a.consentSourceDocument(item);
  if(!alive()||!form.isConnected||key!==autoConsentContext())return null;
  const current=readConsent();
  if(source.kind!==item.kind||!template&&!rankConsentSources([source],autoConsentQuery(),current.species).length)throw Error('자료의 대상이나 내용이 바뀌었습니다. 다시 찾아주세요.');
  const fields=template?Object.fromEntries(sections.filter(([key])=>template.body[key]).map(([key])=>[key,template.body[key]])):consentSourceFields(source,source.kind);
  if(!template&&fields.method)fields.method=consentPatientMethod(fields.method,source);
  const signature=JSON.stringify([source.id,source.variantId,source.revision,source.title,source.procedure,source.species,fields]);
  return {source,fields,signature};
 }
 function renderConsentKindPreview(index,key,detail,keepInputFocus=false){
  const entry=autoCandidates[index],item=entry.item,current=readConsent();
  const host=root.querySelector('[data-consent-kind-preview]'),notice=root.querySelector('[data-consent-auto-status]');
  const changes=consentPreviewChanges(detail);
  const visible=new Set(changes.filter(c=>!c.unavailable).map(c=>c.key));
  const ready=visible.size>0,excluded=consentExclusionReasons(changes,{kind:item.kind});
  consentKindPreview={index,key,signature:detail.signature};
  host.innerHTML='<section class="su-source-preview"><h4 tabindex="-1">'+esc(consentProcedureLabel(detail.source))+' · 미리보기</h4>'+
   '<p class="su-small">'+esc([titles[item.kind],consentCandidateSpecies(entry),consentCandidateSource(item)].join(' · '))+'</p>'+
   '<p>현재 '+esc(titles[current.kind])+' 초안을 유지한 채 설명을 보고 있습니다.</p>'+
   (ready?'<div class="su-source-preview-body">'+sectionFields({kind:item.kind}).filter(([key])=>visible.has(key)).map(([key,label])=>'<section><h5>'+esc(label)+'</h5><p>'+esc(detail.fields[key])+'</p></section>').join('')+'</div>':'<p>불러올 설명이 없습니다.</p>')+
   (excluded.length?'<div data-preview-exclusions class="su-warning" role="group" aria-labelledby="su-preview-exclusion-title" aria-describedby="su-preview-exclusion-list" tabindex="-1"><p id="su-preview-exclusion-title">글자 수 한도로 제외된 항목</p><ul id="su-preview-exclusion-list">'+consentExclusionItems(excluded)+'</ul></div>':'')+
   '<div class="su-actions">'+(ready?'<button type="button" data-act="use-consent-source-kind" class="su-primary">'+esc(titles[item.kind])+' 새로 작성</button>'+
   (consentSourceCompatible(item,current.kind)?'<button type="button" data-act="use-consent-source-current">현재 동의서에 설명 불러오기</button>':''):'')+
   '<button type="button" data-act="close-consent-source-preview">미리보기 닫기</button></div></section>';
  notice.textContent=excluded.length?(ready?'글자 수 한도를 넘은 항목은 제외됩니다.':'글자 수 한도 내에서 불러올 설명이 없습니다.'):'';
  if(keepInputFocus)return;
  if(!ready&&excluded.length)focusConsentNotice(host.querySelector('[data-preview-exclusions]'));
  else{host.querySelector('h4').focus({preventScroll:true});host.scrollIntoView({block:'nearest'});}
 }
 async function chooseConsentCandidate(index){
  clearConsentPending();
  const selected=autoCandidates[index],current=readConsent();
  if(!selected||!canEdit())return;
  if(selected.item.kind===current.kind){
   if(selected.item.sourceKind==='template'){
    const template=currentConsentTemplate(selected.templateOrigin);
    if(!template){root.querySelector('[data-consent-auto-status]').textContent='병원 서식이 변경되었습니다. 설명을 다시 찾아주세요.';return;}
    await applySuggestedTemplate(template,{reviewUpdated:consentTemplateWasUpdated(selected.templateOrigin),searchChoice:selected});
   }else await applyAutoConsentSource(index);
   return;
  }
  const form=root.querySelector('[data-consent-form]'),key=autoConsentContext(),notice=root.querySelector('[data-consent-auto-status]');
  const editingWhileLoading=watchConsentInput(form);
  notice.textContent='설명 원문 확인 중…';
  try{
   const detail=await readConsentCandidatePreview(selected,form,key);
   if(detail)renderConsentKindPreview(index,key,detail,editingWhileLoading());
  }catch(e){if(alive()&&form.isConnected&&key===autoConsentContext())notice.textContent='설명을 열지 못했습니다. 같은 결과를 눌러 다시 확인해주세요. '+e.message;}
 }
 function focusConsentSearchChoice(index){
  const button=root.querySelector('[data-consent-auto-choice="'+index+'"]');
  const target=button?.closest('details:not([open])')?.querySelector('summary')||button;
  target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function closeConsentKindPreview(){
  const index=consentKindPreview?.index;
  clearConsentPending();
  if(index!==undefined)focusConsentSearchChoice(index);
 }
 async function useConsentKindPreview(useCurrent=false){
  const preview=consentKindPreview,form=root.querySelector('[data-consent-form]');
  if(!preview||!form||!canEdit()||preview.key!==autoConsentContext())return;
  const entry=autoCandidates[preview.index],kind=entry.item.kind,query=autoConsentQuery(),body=readConsent();
  if(useCurrent&&!consentSourceCompatible(entry.item,body.kind))return;
  const snapshot=consentSnapshot(body),hasContent=hasConsentKindContent(body)||!!doc.id&&hasConsentKindContent(doc.body);
  const preserve=hasContent&&(!doc.id||snapshot!==consentBaseline);
  if(!useCurrent&&hasContent){
   const choice=await confirmConsentKindChange(kind,body,preserve);
   if(choice!=='open'||!alive()||!form.isConnected||!canEdit()||preview.key!==autoConsentContext()||snapshot!==consentSnapshot())return;
  }
  const notice=root.querySelector('[data-consent-auto-status]'),editingWhileLoading=watchConsentInput(form);
  if(entry.templateOrigin){
   await refreshConsentPreferences(form);
   if(!alive()||!form.isConnected||preview.key!==autoConsentContext()||snapshot!==consentSnapshot())return;
   if(!sharedPrefs){notice.textContent='최신 병원 서식을 확인하지 못했습니다. 현재 초안은 유지됩니다. 다시 시도해주세요.';return;}
  }
  let detail;
  try{detail=await readConsentCandidatePreview(entry,form,preview.key);}
  catch(e){if(alive()&&form.isConnected&&preview.key===autoConsentContext())notice.textContent='최신 설명을 확인할 수 없습니다. 현재 초안은 유지됩니다. '+e.message;return;}
  if(!detail||!alive()||!canEdit()||!form.isConnected||preview.key!==autoConsentContext()||snapshot!==consentSnapshot())return;
  if(detail.signature!==preview.signature){
   renderConsentKindPreview(preview.index,preview.key,detail,editingWhileLoading());
   notice.textContent='설명이 변경되었습니다. 최신 내용을 다시 확인해주세요.';
   return;
  }
  if(!consentPreviewChanges(detail).some(c=>!c.unavailable))return;
  if(useCurrent){clearConsentPending();await applyAutoConsentSource(preview.index,detail.source);return;}
  if(preserve){
   try{if(!await saveConsent(false))return;}
   catch(e){if(alive()&&form.isConnected)notice.textContent='현재 초안을 저장하지 못했습니다. 입력을 유지했으니 같은 화면에서 다시 시도해주세요.';throw e;}
   if(!alive()||!canEdit()||!form.isConnected)return;
  }
  const template=entry.templateOrigin?currentConsentTemplate(entry.templateOrigin):null;
  if(entry.item.sourceKind==='template'&&!template){notice.textContent='병원 서식이 변경되었습니다. 설명을 다시 찾아주세요.';return;}
  const next=consentBodyForKind(kind,body);
  next.plannedAt='';
  doc={status:'draft',body:next};editConsent();dirty=true;
  root.querySelector('[data-consent-auto-query]').value=query;
  autoCandidates=[entry];
  if(template)await applySuggestedTemplate(template);
  else await applyAutoConsentSource(0,detail.source);
 }
 function suggestedConsentTemplateFields(template){
  const candidates=sections.filter(([key])=>template.body[key]).map(([key])=>({
   key,after:key==='diagnosis'?'[환자별 진단 확인 필요] '+template.body[key].replace(/^\[환자별 진단 확인 필요\]\s*/, ''):template.body[key],
   needsReview:true,source:consentTemplateOrigin(template,key)
  }));
  if(template.body.title)candidates.unshift({key:'title',after:template.body.title,defaultTitleOnly:true});
  return candidates;
 }
 function applySuggestedTemplate(template,{reviewUpdated=false,searchChoice=null}={}){
  clearConsentPending();
  const b=readConsent(),form=root.querySelector('[data-consent-form]');
  if(!template||isAnesthesiaPreset(template)||template.body.kind!==b.kind||!checkConsentTemplateSpecies(template,b))return;
  return proposeConsentTemplate(template,suggestedConsentTemplateFields(template),{origin:'병원 서식 · '+template.name,reviewUpdated,searchChoice,warnings:['동물종·진료 범위·개별 위험을 확인해주세요. 비용과 마취 계획은 현재 입력을 유지합니다.']},form,b);
 }
 function approvedConsentCandidates(sources,results,query,body,warnings){
  const chosen=sources[0],fields=new Map(),animal=consentSpecies(body.species)||consentSpecies(query);
  for(let i=0;i<results.length;i++){
   const result=results[i];
   if(result.status==='rejected'){warnings.push(sources[i].title+' 본문 조회 실패');continue;}
   const source=result.value,sourceAnimal=consentSpecies(source.species)||consentSpecies(source.title);
   const linked=i>0&&relatedConsentSources(chosen,{...sources[i],...source});
   const speciesMismatch=animal&&sourceAnimal&&animal!=='both'&&sourceAnimal!=='both'&&animal!==sourceAnimal;
   if(source.sourceKind==='prepared'&&!consentSourceCompatible(source,body.kind)){warnings.push('승인 설명의 동의서 종류가 현재 동의서와 다릅니다.');if(i===0)return [];continue;}
   if(speciesMismatch||!linked&&!rankConsentSources([source],query,body.species).length){warnings.push(source.title+' 내용 변경 · 제외');if(i===0)return [];continue;}
   const origin={sourceId:source.id,variantId:source.variantId,title:source.title,revision:source.revision||0,reviewedBy:source.reviewedBy||'',reviewedAt:source.reviewedAt||''};
   for(const [key,value] of Object.entries(consentSourceFields(source,body.kind)))if(!fields.has(key)){
    const after=key==='method'&&source.sourceKind==='prepared'?consentPatientMethod(value,source):value;
    fields.set(key,{key,after,source:origin});
   }
   if(i===0){const after=consentSourceTitle(source);if(after)fields.set('title',{key:'title',after,defaultTitleOnly:true});}
  }
  const title=fields.get('title');fields.delete('title');
  return title?[title,...fields.values()]:[...fields.values()];
 }
 async function applyAutoConsentSource(index,verified){
  const form=root.querySelector('[data-consent-form]'),notice=root.querySelector('[data-consent-auto-status]'),key=autoConsentContext(),entry=autoCandidates[index],chosen=entry?.item;
  if(!chosen)return;
  const searchChoice=root.querySelector('[data-consent-auto-choice="'+index+'"]')?entry:null,query=autoConsentQuery(),body=readConsent();
  if(!rankConsentSources([chosen],query,body.species).length){notice.textContent='검색 조건이 바뀌었습니다. 다시 찾아주세요.';return;}
  if(chosen.sourceKind==='prepared'&&!consentSourceCompatible(chosen,body.kind)){notice.textContent='동의서 종류가 바뀌었습니다. 다시 찾아주세요.';return;}
  const sources=[chosen],kinds=new Set([chosen.sourceKind]);
  for(const {item} of autoCandidates){if(sources.length>=3)break;if(!kinds.has(item.sourceKind)&&relatedConsentSources(chosen,item)){sources.push(item);kinds.add(item.sourceKind);}}
  const editingWhileLoading=watchConsentInput(form);
  notice.textContent='최신 공개 자료의 내용을 확인하는 중…';
  try{
   const results=await Promise.allSettled(sources.map((source,i)=>i===0&&verified?Promise.resolve(verified):a.consentSourceDocument(source)));
   if(!alive()||!form.isConnected)return;
   if(key!==autoConsentContext()){notice.textContent='진료명·환자 정보가 바뀌었습니다. 다시 찾아주세요.';return;}
   if(results[0].status==='rejected')throw results[0].reason;
   const warnings=[...autoWarnings],current=readConsent(),approved={sources,query};
   const candidates=approvedConsentCandidates(sources,results,query,current,warnings);
   const options={warnings,origin:'승인 설명',searchChoice,approved,keepInputFocus:editingWhileLoading()};
   if(candidates.some(c=>c.key!=='title'&&consentSameSource(current,c.source,c.key))){showConsentRepeat(candidates,options);return;}
   const changes=currentConsentChanges(candidates,form,current,{includeUnchanged:true});
   proposeConsentReplacement(changes,options);
  }catch(e){if(alive()&&form.isConnected)notice.textContent='자료를 적용하지 못했습니다. 입력은 유지됩니다. '+e.message;}
 }
 const consentValue=n=>n.type==='checkbox'?n.checked:n.value;
 const putConsentValue=(n,v)=>{if(n.type==='checkbox')n.checked=!!v;else n.value=v;};
 function consentFieldLabel(key,b=readConsent()){return sectionFields(b).find(([k])=>k===key)?.[1]||({title:'진료명·동의서 제목',generalAnesthesia:'전신마취',cost:'예상 진료비·비용 변동 안내'})[key]||key;}
 function blockConsentLength(changes){
  const invalid=consentChangeLimits(changes);
  if(!invalid.length)return false;
  pendingReplacement=null;
  root.querySelector('[data-consent-replacement]')?.replaceChildren();
  const message='설명을 적용하지 않았습니다. '+invalid.map(x=>consentFieldLabel(x.key)+' '+x.length.toLocaleString()+' / '+x.limit.toLocaleString()+'자 ('+(x.length-x.limit).toLocaleString()+'자 초과)').join(' · ')+'. HQ 설명·환자별 질문 또는 병원 서식을 줄인 뒤 다시 찾아주세요. 현재 입력은 모두 유지됩니다.';
  const notice=root.querySelector('[data-consent-auto-status]');
  notice.textContent=message;
  error(message);
  focusConsentNotice(notice);
  return true;
 }
 function refreshConsentReplacementSelection(){
  const panel=root.querySelector('[data-consent-replacement]'),button=panel?.querySelector('[data-act=apply-consent-replacement]');
  if(!button)return;
  const active=pendingReplacement,blocked=!!active?.approvalUnavailable;
  const available=!!panel.querySelector('[data-replace-field]:not(:disabled)');
  panel.querySelector('[data-replace-heading]').textContent=available?'바꿀 항목 선택':active?.reapply?'재적용할 변경사항이 없습니다.':'적용할 변경사항이 없습니다.';
  panel.querySelector('[data-replace-guidance]').hidden=!available;
  button.disabled=blocked||!panel.querySelector('[data-replace-field]:checked:not(:disabled)');
  panel.querySelector('[data-replace-unavailable]').hidden=!blocked;
  panel.querySelector('[data-act=refresh-consent-comparison-sources]').hidden=!blocked;
  const readError=panel.querySelector('[data-replace-apply-error] p'),reselect=panel.querySelector('[data-replace-reselect]');
  reselect.hidden=!readError||blocked||!available||!button.disabled;
  if(readError){
   const instruction=!button.disabled?'다시 적용을 눌러주세요.':available?'반영할 항목을 다시 선택한 뒤 적용해주세요.':'현재 반영할 항목이 없습니다.';
   const message=readError.dataset.readError+' '+instruction;
   if(readError.textContent!==message)readError.textContent=message;
  }
  const excluded=panel.querySelector('[data-replace-exclusions]');
  const reasons=consentExclusionReasons(active?.changes||[]);
  const reasonKey=JSON.stringify(reasons);
  if(excluded.dataset.reasons!==reasonKey){
   excluded.dataset.reasons=reasonKey;
   excluded.hidden=!reasons.length;
   excluded.querySelector('ul').innerHTML=consentExclusionItems(reasons);
  }
  const list=panel.querySelector('[data-replace-updates]'),keys=[...panel.querySelectorAll('[data-replace-field]:not(:disabled)')]
   .map(n=>n.dataset.replaceField).filter(key=>active?.updatedFields.has(key));
  const signature=keys.join(',');
  if(list.dataset.fields===signature)return;
  list.dataset.fields=signature;
  list.hidden=!keys.length;
  list.querySelector('[data-replace-update-links]').innerHTML=keys.map(key=>'<button type="button" data-jump-consent-replacement="'+esc(key)+'">'+esc(consentFieldLabel(key))+'</button>').join('');
 }
 const consentReplacementText=v=>typeof v==='boolean'?(v?'포함':'포함하지 않음'):v||'비어 있음';
 function normalizedConsentChanges(changes,kind){
  return kind==='surgery'?changes.map(c=>c.key==='method'?{...c,after:consentOptionalSurgeryRows(c.after).text}:c):changes;
 }
 function markConsentLengthExclusions(changes){
  const limits=new Map(consentChangeLimits(changes).map(c=>[c.key,c]));
  return changes.map(c=>limits.has(c.key)?{...c,overLimit:limits.get(c.key),unavailable:true}:c);
 }
 function consentExclusionReasons(changes,b){
  return changes.filter(c=>c.overLimit).map(c=>{
   const {length,limit}=c.overLimit;
   return {label:consentFieldLabel(c.key,b),limit:limit.toLocaleString(),excess:(length-limit).toLocaleString()};
  });
 }
 function consentExclusionItems(reasons){
  return reasons.map(({label,limit,excess})=>'<li><span class="su-exclusion-label">'+esc(label)+'</span> '+
   '<span class="su-exclusion-counts"><span>한도 '+esc(limit)+'자</span> <span>'+esc(excess)+'자 초과</span></span></li>').join('');
 }
 const consentInputEdits=new WeakMap();
 function watchConsentInput(form){
  const initial=form.ownerDocument.activeElement;
  const initialValue=initial?.value??initial?.textContent;
  const start=initial?.selectionStart,end=initial?.selectionEnd;
  const edits=consentInputEdits.get(initial);
  return ()=>{
   const active=form.ownerDocument.activeElement;
   if(!form.contains(active))return false;
   const textInput=active.matches('input:enabled:not([readonly])')&&/^(text|search|tel|url|email|password|number|date|datetime-local|time|month|week)$/.test(active.type);
   const editing=textInput||active.isContentEditable||active.matches('textarea:enabled:not([readonly])');
   return editing&&(active!==initial||consentInputEdits.get(active)!==edits||(active.value??active.textContent)!==initialValue||active.selectionStart!==start||active.selectionEnd!==end);
  };
 }
 function focusConsentNotice(notice,keepInputFocus=false){
  if(keepInputFocus)return;
  notice.focus({preventScroll:true});
  notice.scrollIntoView({block:'nearest'});
 }
 function showConsentApplyReadError(status,message,keepInputFocus){
  const notice=root.querySelector('[data-replace-apply-error]');
  status.textContent='';
  notice.innerHTML='<p class="su-warning" data-read-error="'+esc(message)+'"></p>';
  refreshConsentReplacementSelection();
  focusConsentNotice(notice,keepInputFocus);
 }
 function consentPreviewChanges(detail){
  const changes=Object.entries(detail.fields).map(([key,after])=>({key,after}));
  return markConsentLengthExclusions(normalizedConsentChanges(changes,detail.source.kind));
 }
 function consentReplacementRow(c,checked){
  const same=c.unavailable||c.before===c.after;
  return '<section class="su-replace-row"'+(same?' hidden':'')+'><label class="su-check"><input type="checkbox" data-replace-field="'+esc(c.key)+'"'+(same?' disabled':'')+(!same&&checked?' checked':'')+'>'+esc(consentFieldLabel(c.key))+'</label><div class="su-grid"><div><small>현재 내용</small><p data-replace-current>'+esc(consentReplacementText(c.before))+'</p></div><div><small>새 내용</small><p data-replace-incoming>'+esc(consentReplacementText(c.after))+'</p></div></div></section>';
 }
 function renderConsentReplacement(active,selected,{reviewUpdated=false,requireSelection=false}={}){
  const guidance=reviewUpdated?'병원 서식 본문이 변경되었습니다. 최신 내용을 읽고 반영할 항목을 선택해주세요.':requireSelection?'현재 내용과 새 설명을 비교하고 반영할 항목을 선택해주세요.':'미입력 항목과 수정하지 않은 기본 문구가 기본 선택됩니다. 직접 수정하거나 지운 내용은 선택한 경우에만 바뀝니다.';
  const panel=root.querySelector('[data-consent-replacement]');
  panel.innerHTML='<h4 data-replace-heading tabindex="-1">바꿀 항목 선택</h4><p data-replace-guidance>'+guidance+'</p>'+active.changes.map(c=>consentReplacementRow(c,selected(c))).join('')+
   '<div data-replace-footer><div data-replace-updates hidden><p class="su-small">바뀐 항목</p><div class="su-actions" data-replace-update-links role="group" aria-label="바뀐 항목으로 이동"></div></div>'+
   '<div data-replace-exclusions class="su-warning" role="group" aria-labelledby="su-replace-exclusion-title" aria-describedby="su-replace-exclusion-list" tabindex="-1" hidden><p id="su-replace-exclusion-title">글자 수 한도로 제외된 항목</p><ul id="su-replace-exclusion-list"></ul></div>'+
   '<p class="su-warning" data-replace-unavailable tabindex="-1" hidden>현재 공개되지 않은 설명입니다. 최신 목록을 확인해주세요. 작성 중인 내용은 유지됩니다.</p>'+
   '<p class="su-small" data-replace-reload-status role="status" hidden></p>'+
   '<div data-replace-apply-error role="status" tabindex="-1"></div>'+
   '<div class="su-actions"><button type="button" data-act="apply-consent-replacement" class="su-primary" disabled>선택 항목 적용</button><button type="button" data-replace-reselect hidden>비교 항목으로</button><button type="button" data-act="refresh-consent-comparison-sources" hidden>최신 설명 목록 열기</button><button type="button" data-act="cancel-consent-replacement">취소</button></div></div>';
  const reselect=panel.querySelector('[data-replace-reselect]');
  const focusComparison=()=>{
   const first=panel.querySelector('[data-replace-field]:not(:disabled)');
   if(!reselect.hidden&&first)focusConsentReplacementField(first.dataset.replaceField);
  };
  reselect.onclick=event=>{event.stopPropagation();focusComparison();};
  panel.querySelector('[data-replace-apply-error]').onkeydown=event=>{
   if(reselect.hidden||event.key!=='Tab'||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey)return;
   event.preventDefault();
   focusComparison();
  };
  refreshConsentReplacementSelection();
 }
 function proposeConsentReplacement(changes,{warnings=[],origin='설명',reapply=false,template=null,reviewUpdated=false,fullTemplate=false,searchChoice=null,missingOnly=false,approved=null,keepInputFocus=false}={}){
  const body=readConsent();
  changes=normalizedConsentChanges(changes,body.kind);
  clearConsentPending();
  const form=root.querySelector('[data-consent-form]'),notice=root.querySelector('[data-consent-auto-status]');
  if(approved||template)changes=markConsentLengthExclusions(changes);
  else if(blockConsentLength(changes))return;
  const excluded=changes.some(c=>c.overLimit),available=consentReplacementHasChanges(changes);
  if(!available&&!excluded){
   notice.textContent=reapply?'재적용할 변경사항이 없습니다.':reviewUpdated?'최신 병원 서식과 현재 입력의 내용이 같습니다.':approved?'적용할 새 설명이 없습니다. 기존 내용은 유지됩니다.':'적용할 새 내용이 없습니다.';
   if(reviewUpdated&&template)consentTemplateSeen.set(template.sourceId,template.variantId);
   focusConsentNotice(notice,keepInputFocus);
   return;
  }
  const active=pendingReplacement={changes,context:explanationContext(body),form,template,reapply,warnings,origin,fullTemplate,searchChoice,missingOnly,approved,draftRevision:0,updatedFields:new Set(),approvalUnavailable:false};
  const cleared=c=>(approved||template)&&!String(c.before).trim()&&
   !!(c.manuallyChanged||String(doc.body[c.key]||body.explanationSources?.[c.key]?.text||'').trim());
  const compare=reapply||missingOnly||reviewUpdated||changes.some(c=>c.before!==c.after&&(cleared(c)||(String(c.before).trim()&&!untouchedConsentPreset(body,c.key)&&!(c.key==='title'&&c.before===titles[body.kind])&&!c.appendOnly)));
  const requireSelection=excluded||origin==='승인 설명'&&!compare&&!missingOnly;
  if(!compare&&!requireSelection){
   if(template&&!busy)return run(()=>applyConsentReplacement(changes));
   return applyConsentReplacement(changes);
  }
  const selected=c=>!requireSelection&&!reviewUpdated&&!c.manuallyChanged&&!cleared(c)&&
   (c.before===''||untouchedConsentPreset(body,c.key)||c.key==='title'&&c.before===titles[body.kind]);
  renderConsentReplacement(active,selected,{reviewUpdated,requireSelection});
  notice.textContent=(available?origin+' · 바꿀 항목을 선택해주세요.':'글자 수 한도 내에서 반영할 변경사항이 없습니다.')+(warnings.length?' · '+warnings.join(' · '):'');
  if(!available)focusConsentNotice(root.querySelector('[data-replace-exclusions]'),keepInputFocus);
  else if(missingOnly)focusConsentNotice(root.querySelector('[data-replace-heading]'),keepInputFocus);
 }
 function consentReplacementCheckbox(key){return root.querySelector('[data-replace-field="'+key+'"]');}
 function focusConsentReplacementField(key){
  const checkbox=consentReplacementCheckbox(key);
  if(!checkbox||checkbox.disabled)return;
  checkbox.focus({preventScroll:true});checkbox.scrollIntoView({block:'center',inline:'nearest'});
 }
 function updateConsentReplacementRow(checkbox,c){
  if(!checkbox)return;
  const row=checkbox.closest('.su-replace-row');
  checkbox.checked=false;
  row.hidden=!!c.unavailable||c.before===c.after;
  checkbox.disabled=row.hidden;
  const current=row.querySelector('[data-replace-current]'),incoming=row.querySelector('[data-replace-incoming]');
  const beforeText=consentReplacementText(c.before),afterText=consentReplacementText(c.after);
  if(current.textContent!==beforeText)current.textContent=beforeText;
  if(incoming.textContent!==afterText)incoming.textContent=afterText;
 }
 function consentReplacementHasChanges(changes){return changes.some(c=>!c.unavailable&&c.before!==c.after);}
 function refreshConsentDraftComparison(form){
  const active=pendingReplacement;
  if(!(active?.reapply||active?.approved)||active.form!==form)return false;
  const body=readConsent();
  if(active.context!==explanationContext(body))return false;
  let changed=false;
  for(const c of active.changes){
   const value=consentValue(form.elements[c.key]);
   if(value===c.before)continue;
   c.before=value;
   c.unavailable=!!c.overLimit||!!(c.defaultTitleOnly&&String(value).trim()&&value!==titles[body.kind]);
   updateConsentReplacementRow(consentReplacementCheckbox(c.key),c);
   active.updatedFields.add(c.key);
   changed=true;
  }
  if(changed){
   active.draftRevision++;
   refreshConsentReplacementSelection();
   root.querySelector('[data-consent-auto-status]').textContent=consentReplacementHasChanges(active.changes)?'직접 수정한 항목을 갱신하고 선택을 해제했습니다. 필요하면 다시 선택해주세요.':active.reapply?'재적용할 변경사항이 없습니다.':'적용할 변경사항이 없습니다.';
  }
  return changed;
 }
 function consentComparisonChanged(c,old,approved){
  return !old||c.after!==old.after||c.before!==old.before||!!c.unavailable!==!!old.unavailable||
   (approved&&(c.source?.sourceId!==old.source?.sourceId||c.source?.variantId!==old.source?.variantId));
 }
 function refreshConsentComparison(active,changes,selected,{approved=false,warnings=[],keepInputFocus=false}={}){
  const previous=new Map(active.changes.map(c=>[c.key,c]));
  const current=new Map(changes.map(c=>[c.key,c]));
  const updated=c=>consentComparisonChanged(c,previous.get(c.key),approved);
  active.changes=changes;
  const footer=root.querySelector('[data-replace-footer]');
  for(const c of changes)if(updated(c))active.updatedFields.add(c.key);
  if(!footer){
   renderConsentReplacement(active,c=>selected.has(c.key)&&!updated(c),{reviewUpdated:!approved,requireSelection:approved});
  }else{
   for(const [key] of previous)if(!current.has(key))consentReplacementCheckbox(key)?.closest('.su-replace-row').remove();
   for(const c of changes){
    const checkbox=consentReplacementCheckbox(c.key);
    if(!checkbox)footer.insertAdjacentHTML('beforebegin',consentReplacementRow(c,false));
    else if(updated(c))updateConsentReplacementRow(checkbox,c);
   }
   refreshConsentReplacementSelection();
  }
  const available=consentReplacementHasChanges(changes),excluded=root.querySelector('[data-replace-exclusions]');
  const notice=root.querySelector('[data-consent-auto-status]');
  const message=available?
   (approved?'최신 승인 설명에서 바뀐 항목을 갱신하고 선택을 해제했습니다.':'최신 병원 서식으로 바뀐 항목을 갱신하고 선택을 해제했습니다.')+' 내용을 확인한 뒤 적용해주세요.':
   !excluded.hidden?'글자 수 한도 내에서 반영할 변경사항이 없습니다.':active.reapply?'재적용할 변경사항이 없습니다.':approved?'적용할 변경사항이 없습니다.':'최신 병원 서식과 현재 입력의 내용이 같습니다.';
  notice.textContent=[...warnings,message,...(available&&!excluded.hidden?['글자 수 한도를 넘은 항목은 반영할 수 없습니다.']:[])].join(' ');
  if(root.querySelector('[data-act=apply-consent-replacement]').disabled){
   const selectedOverLimit=changes.some(c=>c.overLimit&&selected.has(c.key));
   focusConsentNotice(!excluded.hidden&&(!available||selectedOverLimit)?excluded:notice,keepInputFocus);
  }
 }
 async function applyConsentReplacement(changes){
  const active=pendingReplacement;
  if(active?.approved)return applyApprovedConsentReplacement(active,changes);
  if(!active?.template){commitConsentReplacement(changes);return;}
  const {form}=active,notice=root.querySelector('[data-consent-auto-status]');
  const editingWhileLoading=watchConsentInput(form);
  root.querySelector('[data-replace-apply-error]')?.replaceChildren();
  notice.textContent='적용 전 최신 병원 서식 확인 중…';
  await refreshConsentPreferences(form);
  if(!alive()||!form.isConnected||pendingReplacement!==active||active.context!==explanationContext(readConsent())||!canEdit())return;
  const keepInputFocus=editingWhileLoading();
  if(!sharedPrefs){
   if(!root.querySelector('[data-act=apply-consent-replacement]'))renderConsentReplacement(active,c=>changes.includes(c));
   showConsentApplyReadError(notice,'최신 병원 서식을 확인하지 못했습니다. 작성 중인 입력은 유지됩니다.',keepInputFocus);
   return;
  }
  const latest=currentConsentTemplate(active.template,{latest:true}),body=readConsent();
  if(!latest||latest.body.kind!==body.kind||!consentTemplateMatches(latest,body.species)){
   notice.textContent='이 병원 서식을 더 이상 불러올 수 없습니다. 검색 결과로 돌아가 다시 찾아주세요.';
   focusConsentNotice(notice,keepInputFocus);return;
  }
  const selected=new Set(changes.map(c=>c.key));
  const reference=consentTemplateOrigin(latest,'method');
  if(reference.variantId!==active.template.variantId){
   const fields=active.fullTemplate?fullConsentTemplateFields(latest,form):suggestedConsentTemplateFields(latest);
   let fresh=normalizedConsentChanges(currentConsentChanges(fields,form,body,{includeUnchanged:active.reapply}),body.kind);
   if(active.missingOnly)fresh=fresh.filter(c=>missingConsentField(c,body));
   fresh=markConsentLengthExclusions(fresh);
   active.template=reference;
   if(active.searchChoice)active.searchChoice.templateOrigin=reference;
   const previous=new Map(active.changes.map(c=>[c.key,c]));
   const changed=fresh.length!==previous.size||fresh.some(c=>consentComparisonChanged(c,previous.get(c.key),false));
   if(changed){refreshConsentComparison(active,fresh,selected,{keepInputFocus});return;}
   active.changes=fresh;
   changes=fresh.filter(c=>selected.has(c.key)&&!c.unavailable&&c.before!==c.after);
  }
  commitConsentReplacement(changes,keepInputFocus);
 }
 async function applyApprovedConsentReplacement(active,changes){
  if(active.approvalUnavailable)return;
  const {form,approved,draftRevision}=active,notice=root.querySelector('[data-consent-auto-status]');
  const selected=new Set(changes.map(c=>c.key)),compareWasOpen=!!root.querySelector('[data-act=apply-consent-replacement]');
  const editingWhileLoading=watchConsentInput(form);
  root.querySelector('[data-replace-apply-error]')?.replaceChildren();
  notice.textContent='적용 전 최신 승인 상태를 확인하는 중…';
  const results=await Promise.allSettled(approved.sources.map(source=>a.consentSourceDocument(source)));
  if(!alive()||!form.isConnected||pendingReplacement!==active||!canEdit())return;
  const body=readConsent();if(active.context!==explanationContext(body))return;
  const keepInputFocus=editingWhileLoading();
  const failures=results.filter(r=>r.status==='rejected');
  if(failures.length){
   if(!compareWasOpen)renderConsentReplacement(active,c=>selected.has(c.key),{requireSelection:true});
   const unavailable=failures.some(r=>[404,410].includes(r.reason?.status)||r.reason?.code==='CONSENT_SOURCE_UNAVAILABLE');
   if(unavailable){
    notice.textContent='공개가 중단되었거나 더 이상 승인된 설명이 아닙니다. 현재 입력은 유지됩니다. 설명을 다시 찾아주세요.';
    active.approvalUnavailable=true;
    refreshConsentReplacementSelection();
    focusConsentNotice(root.querySelector('[data-replace-unavailable]'),keepInputFocus);
   }else showConsentApplyReadError(notice,'최신 승인 상태를 확인하지 못했습니다. 작성 중인 입력은 유지됩니다.',keepInputFocus);
   return;
  }
  const warnings=[],candidates=approvedConsentCandidates(approved.sources,results,approved.query,body,warnings);
  const previous=new Map(active.changes.map(c=>[c.key,c]));
  let fresh=normalizedConsentChanges(currentConsentChanges(candidates,form,body,{includeUnchanged:!active.missingOnly,trackTitle:previous.has('title')}),body.kind);
  if(active.missingOnly)fresh=fresh.filter(c=>missingConsentField(c,body));
  fresh=markConsentLengthExclusions(fresh);
  const remaining=new Set([...selected].filter(key=>!compareWasOpen||consentReplacementCheckbox(key)?.checked));
  const changed=fresh.length!==previous.size||fresh.some(c=>consentComparisonChanged(c,previous.get(c.key),true));
  if(changed){
   refreshConsentComparison(active,fresh,remaining,{approved:true,warnings,keepInputFocus});
   return;
  }
  if(draftRevision!==active.draftRevision){
   if(consentReplacementHasChanges(fresh))notice.textContent='확인 중 직접 수정한 항목은 선택을 해제했습니다. 남은 항목을 확인한 뒤 적용해주세요.';
   return;
  }
  active.changes=fresh;
  const applicable=fresh.filter(c=>remaining.has(c.key)&&!c.unavailable&&c.before!==c.after);
  if(applicable.length)commitConsentReplacement(applicable,keepInputFocus);
  else{
   notice.textContent=consentReplacementHasChanges(fresh)?'적용할 항목을 선택해주세요.':'적용할 변경사항이 없습니다.';
   focusConsentNotice(notice,keepInputFocus);
  }
 }
 async function reopenApprovedConsentSources(){
  const active=pendingReplacement;
  if(!active?.approvalUnavailable)return;
  const search=root.querySelector('[data-consent-auto-query]');
  const searchValue=search.value,query=searchValue.trim()?autoConsentQuery():active.approved.query;
  const status=root.querySelector('[data-replace-reload-status]'),retry=root.querySelector('[data-act=refresh-consent-comparison-sources]');
  const current=()=>alive()&&active.form.isConnected&&pendingReplacement===active&&search.value===searchValue;
  const editingWhileLoading=watchConsentInput(active.form);
  status.hidden=false;
  status.textContent='최신 설명 목록을 확인하는 중…';
  const result=await readConsentSourceList(true);
  if(!current())return;
  if(result.failed){
   status.textContent='최신 설명 목록을 불러오지 못했습니다. 입력과 선택을 유지했습니다.';
   retry.textContent='최신 목록 다시 조회';
   return;
  }
  await refreshConsentPreferences(active.form);
  if(!current())return;
  rememberConsentTemplates(sharedPrefs?.templates);
  if(!search.value.trim())search.value=query;
  clearConsentCandidates();
  showConsentSearchResults(query,result);
  if(editingWhileLoading())return;
  const first=root.querySelector('[data-consent-auto-choice]');
  if(first){focusConsentSearchChoice(first.dataset.consentAutoChoice);return;}
  const refresh=root.querySelector('[data-act=refresh-consent-sources]');
  refresh?.focus({preventScroll:true});refresh?.scrollIntoView({block:'nearest'});
 }
 function currentConsentChanges(candidates,form,b,{includeUnchanged=false,trackTitle=false}={}){
  return candidates.flatMap(c=>{
   const field=form.elements[c.key];
   if(!field)return [];
   const before=consentValue(field);
   const unavailable=!!(c.defaultTitleOnly&&before.trim()&&before!==titles[b.kind]);
   if((!includeUnchanged&&before===c.after)||unavailable&&!trackTitle)return [];
   return [{...c,before,unavailable}];
  });
 }
 function canRepeatConsent(p){
  const form=root.querySelector('[data-consent-form]');
  return !!p&&!!form&&p.form===form&&p.context===explanationContext(readConsent())&&
   (p.template?!!currentConsentTemplate(p.template):p.query===autoConsentQuery());
 }
 function showConsentRepeat(candidates,{warnings=[],origin,template=null,fullTemplate=false,searchChoice=null,approved=null}){
  const form=root.querySelector('[data-consent-form]'),b=readConsent(),notice=root.querySelector('[data-consent-auto-status]');
  const excluded=consentExclusionReasons(markConsentLengthExclusions(normalizedConsentChanges(currentConsentChanges(candidates,form,b),b.kind)),b);
  pendingReplacement=null;
  if(!searchChoice)root.querySelector('[data-consent-auto-choices]').replaceChildren();
  const original=Object.fromEntries(candidates.filter(c=>form.elements[c.key]).map(c=>[c.key,consentValue(form.elements[c.key])]));
  pendingRepeat={candidates,warnings,origin,form,template,fullTemplate,searchChoice,approved,original,context:explanationContext(b),query:autoConsentQuery()};
  root.querySelector('[data-consent-replacement]').innerHTML='<p>이미 적용된 설명입니다. 작성한 환자별 내용은 유지됩니다.</p>'+
   (excluded.length?'<div class="su-warning"><p>글자 수 한도로 제외된 항목</p><ul>'+consentExclusionItems(excluded)+'</ul></div>':'')+
   '<div class="su-actions"><button type="button" data-act="consent-fill-missing">누락 항목만 채우기</button><button type="button" data-act="consent-reapply-all">전체 재적용</button><button type="button" data-act="cancel-consent-replacement">닫기</button></div>';
  notice.textContent='이미 적용됨 · 전체 재적용도 바꿀 항목을 비교한 뒤 선택합니다.';
 }
 function proposeConsentTemplate(t,candidates,options,form,b){
  const template=consentTemplateOrigin(t,'method');
  if(sections.some(([key])=>consentSameSource(b,consentTemplateOrigin(t,key),key))){
   showConsentRepeat(candidates,{...options,template});return;
  }
  return proposeConsentReplacement(currentConsentChanges(candidates,form,b),{...options,template});
 }
 function repeatConsentSource(all){
  const p=pendingRepeat;
  if(!canRepeatConsent(p)){error('환자·진료 또는 자료가 변경되었습니다. 설명을 다시 찾아주세요.','attention');return;}
  const b=readConsent(),current=currentConsentChanges(p.candidates,p.form,b,{includeUnchanged:all});
  const changes=current.filter(c=>all||missingConsentField(c,b)).map(c=>{
   const lastApplied=b.explanationSources?.[c.key]?.text;
   return {...c,manuallyChanged:c.before!==p.original[c.key]||(lastApplied!=null&&c.before!==lastApplied)};
  });
  pendingRepeat=null;
  root.querySelector('[data-consent-replacement]').replaceChildren();
  if(!changes.some(c=>c.before!==c.after)){
   const notice=root.querySelector('[data-consent-auto-status]');
   notice.textContent=all?'재적용할 변경사항이 없습니다.':'누락된 설명 항목이 없습니다. 작성 중인 환자별 입력은 유지됩니다.';
   focusConsentNotice(notice);
   return;
  }
  return proposeConsentReplacement(changes,{...p,reapply:all,missingOnly:!all});
 }
 function missingConsentField(c,b){return !String(c.before).trim()||untouchedConsentPreset(b,c.key)||c.key==='title'&&c.before===titles[b.kind];}
 function checkConsentTemplateSpecies(t,b){if(consentTemplateMatches(t,b.species))return true;error('현재 환자의 동물종과 다른 서식입니다. 동물종에 맞는 서식을 선택해주세요.','attention');return false;}
 function fullConsentTemplateFields(t,f){
  const candidates=[];
  for(const key of consentTemplateKeys.filter(k=>k!=='kind')){
   const n=f.elements[key];
   if(!n)continue;
   const after=t.body[key]??(n.type==='checkbox'?false:'');
   if(typeof after!=='string'||after.trim())candidates.push({key,after,needsReview:patientReviewKeys.includes(key),source:consentTemplateOrigin(t,key)});
  }
  return candidates;
 }
 function applyConsentTemplate(index){
  clearConsentPending();
  const t=consentPrefs().templates[index],f=root.querySelector('[data-consent-form]'),b=readConsent();
  if(!t||isAnesthesiaPreset(t)||!checkConsentTemplateSpecies(t,b))return;
  if(t.body.kind!==b.kind){error('먼저 동의서 종류를 선택한 서식과 맞춰주세요.','attention');return;}
  const candidates=fullConsentTemplateFields(t,f);
  return proposeConsentTemplate(t,candidates,{origin:'병원 서식 · '+t.name,fullTemplate:true},f,b);
 }
 function commitConsentReplacement(changes,keepInputFocus=false){
  const p=pendingReplacement,f=root.querySelector('[data-consent-form]');
  if(!p||f!==p.form||p.context!==explanationContext(readConsent())){error('환자·진료가 변경되었습니다. 설명을 다시 찾아주세요.','attention');return;}
  if(p.template&&!currentConsentTemplate(p.template)){error('최신 서식을 확인한 뒤 다시 불러와주세요. 입력은 유지됩니다.','attention');return;}
  if(refreshConsentDraftComparison(f))return;
  if(!changes.length){error('적용할 항목을 선택해주세요.','attention');return;}
  if(changes.some(c=>consentValue(f.elements[c.key])!==c.before)){error('비교 중 직접 수정한 내용이 있습니다. 설명을 다시 불러와주세요.','attention');return;}
  doc.body.explanationSources||={};
  autoApplied=changes.map(c=>({...c,previousSource:doc.body.explanationSources[c.key],previousReview:(doc.body.patientReviewFields||[]).includes(c.key)}));
  for(const c of changes)putConsentValue(f.elements[c.key],c.after);
  const context=explanationContext(readConsent());
  for(const c of changes){
   if(c.source)doc.body.explanationSources[c.key]={...c.source,text:c.after,context};
   else delete doc.body.explanationSources[c.key];
   if(c.needsReview||consentHasPlaceholder(c.after))doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),c.key].filter(k=>patientReviewKeys.includes(k)))];
  }
  const comparison=root.querySelector('[data-consent-replacement]'),notice=root.querySelector('[data-consent-auto-status]');
  const compared=!!comparison.querySelector('[data-act=apply-consent-replacement]'),excluded=consentExclusionReasons(p.changes);
  comparison.replaceChildren();
  root.querySelector('[data-consent-auto-choices]').replaceChildren();
  root.querySelector('[data-act=undo-consent-auto]').hidden=false;
  const result=[changes.length+'개 항목 적용 · '+p.origin,...p.warnings].join(' · ');
  notice.innerHTML='<p>'+esc(result)+'</p>'+(excluded.length?'<p>글자 수 한도로 제외된 항목</p><ul aria-label="글자 수 한도로 제외된 항목">'+consentExclusionItems(excluded)+'</ul>':'');
  if(p.template)consentTemplateSeen.set(p.template.sourceId,p.template.variantId);
  pendingReplacement=null;
  syncConsentDirty();
  error('');
  if(compared)focusConsentNotice(notice,keepInputFocus);
 }
 function refreshConsentExplanation(){const b=readConsent();for(const key of patientReviewKeys){const n=root.querySelector('[name="'+key+'"]');if(!n)continue;let info=n.parentElement.querySelector('[data-explanation-source]');const source=b.explanationSources?.[key];if(!source){info?.remove();continue;}if(!info){info=document.createElement('div');info.dataset.explanationSource=key;n.after(info);}info.className='su-explanation-source';info.hidden=true;info.textContent='출처 · '+source.title+(source.revision?' · v'+source.revision:'');}refreshDraftEditors();organizeConsentInputs();refreshPresetStatus();refreshClinicalReview();refreshAnesthesiaNotice();g.SurgeryConsentForm?.sync(root.querySelector('[data-consent-form]'),b);const linear=root.querySelector('.su-linear-form');if(linear){const review=linear.querySelector('[data-clinical-review]');if(review)review.hidden=true;}}

 function updateConsentReadiness(){const f=root.querySelector('[data-consent-form]');if(!f)return;refreshConsentExplanation();const b=readConsent(),missing=consentMissing(b),inputs=[...new Map(consentMissing(b,false).map(x=>[x.key,x])).values()];g.SurgeryConsentForm?.identitySummary(f,b);const pending=g.SurgeryConsentForm?.pendingFields(f,inputs)||[];g.SurgeryConsentForm?.markPending(f,pending);const n=root.querySelector('[data-consent-readiness]');if(n){n.hidden=true;n.replaceChildren();}for(const name of ['doctor-fields','hospital',...(doc.body.patientId?['patient']:[])]){const el=root.querySelector('[data-consent-'+name+']');if(el&&missing.some(x=>el.querySelector('[name="'+x.key+'"]')))el.open=true;}scheduleConsentAreas();}

 function undoAutoConsent(){const f=root.querySelector('[data-consent-form]');let kept=0;for(const c of autoApplied){if(consentValue(f.elements[c.key])===c.after){putConsentValue(f.elements[c.key],c.before);if(c.previousSource)doc.body.explanationSources[c.key]=c.previousSource;else delete doc.body.explanationSources[c.key];doc.body.patientReviewFields=(doc.body.patientReviewFields||[]).filter(k=>k!==c.key);if(c.previousReview)doc.body.patientReviewFields.push(c.key);}else kept++;}autoApplied=[];syncConsentDirty();root.querySelector('[data-act=undo-consent-auto]').hidden=true;root.querySelector('[data-consent-auto-status]').textContent='최근 적용을 취소했습니다.'+(kept?' 직접 수정한 항목은 유지했습니다.':'');}
 function consentEducationContext(){const b=readConsent();return JSON.stringify([explanationContext(b),b.chartNumber||'',b.guardianName||'']);}
 function resetConsentEducation(message=''){educationSelection=null;educationBlocks=[];root.querySelector('[data-education-preview]')?.replaceChildren();const notice=root.querySelector('[data-education-notice]');if(notice)notice.textContent=message;}
 function invalidateConsentEducation(){if(educationSelection&&educationSelection.context!==consentEducationContext())resetConsentEducation('환자·진료 정보가 변경되어 자료 선택을 취소했습니다. 현재 환자에게 맞는 자료를 다시 선택해주세요.');}
 function educationSpeciesMismatch(t){const patient=consentSpecies(readConsent().species),source=consentSpecies(t.species)||consentSpecies(t.title);return !!(patient&&source&&patient!=='both'&&source!=='both'&&patient!==source);}
 function educationMismatchMessage(t){return '자료 대상: '+(t.species||t.title)+' · 현재 환자: '+(readConsent().species||'미입력')+' · 동물종에 맞는 자료를 선택해주세요.';}
 function consentEducationUI(){return a.consentEducation&&a.can('materials.read')?'<section class="su-consent-education" data-consent-education><p class="su-small">교육자료에서 필요한 항목을 선택하세요. 원문 내용은 환자에게 맞게 검토합니다.</p><button type="button" data-act="load-consent-education">교육자료 새로고침</button><div data-education-catalog></div><div data-education-preview></div><p data-education-notice role="status"></p></section>':'<p>교육자료를 조회할 권한이 없습니다.</p>';}

 async function loadConsentEducation(){clearConsentPending();resetConsentEducation();const host=root.querySelector('[data-education-catalog]'),notice=root.querySelector('[data-education-notice]');notice.textContent='교육자료를 불러오는 중…';try{const result=await a.consentEducation();if(!alive()||!host.isConnected)return;educationItems=(result.items||[]).filter(x=>x.id&&x.title);host.innerHTML='<label>교육자료 검색<input data-education-query placeholder="질환·수술·자료명"></label><div data-education-results class="su-education-results"></div>';resetConsentEducation(result.notice||'');renderEducationResults();host.querySelector('input').focus();}catch(e){if(alive()&&notice.isConnected)notice.textContent='불러오지 못했습니다. 교육자료 찾기로 다시 시도하세요. '+e.message;}}
 function renderEducationResults(){const q=root.querySelector('[data-education-query]').value.trim().toLowerCase(),items=educationItems.filter(x=>[x.title,x.short,x.category,x.species].join(' ').toLowerCase().includes(q));root.querySelector('[data-education-results]').innerHTML=items.map(x=>'<button type="button" data-education-id="'+esc(x.id)+'"><b>'+esc(x.title)+'</b><small>'+esc([x.species,x.category].filter(Boolean).join(' · '))+'</small></button>').join('')||'<p>일치하는 교육자료가 없습니다.</p>';}
 function previewEducation(id){clearConsentPending();const t=educationItems.find(x=>x.id===id);if(!t)return;if(educationSpeciesMismatch(t)){resetConsentEducation(educationMismatchMessage(t));return;}educationSelection={id:t.id,context:consentEducationContext(),query:root.querySelector('[data-education-query]').value};educationBlocks=educationSections(t,readConsent().kind);const host=root.querySelector('[data-education-preview]');host.innerHTML='<h4>'+esc(t.title)+'</h4><p class="su-small">원문을 유지합니다. 넣지 않을 내용은 ‘사용 안 함’을 선택하세요. 진단·비용은 직접 확인해 입력하세요.</p>'+educationBlocks.map((x,i)=>'<section class="su-education-block"><b>'+esc(x.title)+'</b><p>'+esc(x.text)+'</p><label>넣을 항목<select data-education-target="'+i+'"><option value="">사용 안 함</option>'+sectionFields(doc.body).filter(([k])=>k!=='diagnosis').map(([k,l])=>'<option value="'+k+'"'+(x.target===k?' selected':'')+'>'+l+'</option>').join('')+'</select></label></section>').join('')+'<label>기존 내용 처리<select data-education-mode><option value="empty">빈 항목·수정하지 않은 기본 문구 채우기</option><option value="append">기존 내용 뒤에 추가</option><option value="replace">선택한 항목 교체</option></select></label><button type="button" data-act="apply-consent-education" class="su-primary">선택 내용 채우기</button>';root.querySelector('[data-education-notice]').textContent=educationBlocks.length?'자료 대상: '+(t.species||'원문에서 확인')+' · 환자: '+(readConsent().species||'동물종 미입력'): '불러올 본문이 없습니다.';host.scrollIntoView({block:'nearest'});}
 function applyEducation(){clearConsentPending();const notice=root.querySelector('[data-education-notice]'),selected=educationSelection&&educationItems.find(x=>x.id===educationSelection.id);if(!selected||educationSelection.context!==consentEducationContext()||educationSelection.query!==root.querySelector('[data-education-query]')?.value){resetConsentEducation('검색·환자·진료 정보가 변경되었습니다. 적용할 자료를 다시 선택해주세요.');return;}if(educationSpeciesMismatch(selected)){resetConsentEducation(educationMismatchMessage(selected));return;}const mode=root.querySelector('[data-education-mode]').value,b=readConsent(),values={};for(const n of root.querySelectorAll('[data-education-target]')){if(!['necessity','method','risks','precautions'].includes(n.value))continue;const x=educationBlocks[Number(n.dataset.educationTarget)];(values[n.value]??=[]).push(x.title+'\n'+x.text);}const changes=[];let duplicates=0;const normalize=v=>String(v||'').replace(/\r\n?/g,'\n').split('\n').map(line=>line.trimEnd()).join('\n').trim();for(const [key,parts] of Object.entries(values)){const before=b[key]||'',seen=new Set(),fresh=mode==='append'?parts.filter(part=>{const value=normalize(part),duplicate=seen.has(value)||('\n'+normalize(before)+'\n').includes('\n'+value+'\n');seen.add(value);if(duplicate)duplicates++;return !duplicate;}):parts;if(!fresh.length)continue;const text=fresh.join('\n\n'),after=mode==='append'&&before.trim()?before+'\n\n'+text:text;if(after.length>consentLimit(key)){notice.textContent=consentFieldLabel(key)+'은 '+consentLimit(key).toLocaleString()+'자까지 넣을 수 있습니다. 선택 내용을 줄여주세요. 현재 입력은 유지됩니다.';return;}if(after!==before)changes.push({key,before,after,appendOnly:mode==='append',needsReview:true,source:{sourceId:selected.id,title:selected.title,revision:selected.revision||0}});}if(!changes.length){notice.textContent=duplicates?'선택한 내용이 이미 포함되어 있습니다. 중복으로 추가하지 않았습니다.':'적용할 새 내용이 없습니다. 넣을 항목을 선택해주세요.';return;}const eligible=changes.filter(c=>!c.before.trim()||untouchedConsentPreset(b,c.key)),apply=mode==='empty'&&eligible.length?eligible:changes;proposeConsentReplacement(apply,{origin:'교육자료 · '+selected.title});notice.textContent=mode==='append'?apply.length+'개 항목에 새 내용 추가 · 기존 입력은 유지했습니다.'+(duplicates?' 이미 포함된 내용 '+duplicates+'개는 제외했습니다.':''):mode==='empty'&&eligible.length?eligible.length+'개 항목 적용 · 직접 수정한 항목은 유지했습니다.':'직접 작성한 내용은 비교 후 선택합니다.';}

 function waitForConsentChoice(){const wasBusy=busy;root.classList.add('su-awaiting-choice');root.classList.remove('su-busy');root.removeAttribute('aria-busy');return ()=>{root.classList.remove('su-awaiting-choice');if(wasBusy&&busy&&alive()){root.classList.add('su-busy');root.setAttribute('aria-busy','true');}};}
 function consentDecision(title,message,choices){return new Promise(resolve=>{const old=root.querySelector('[data-consent-dialog]');if(old){resolve('cancel');return;}const focus=document.activeElement,d=document.createElement('dialog');d.dataset.consentDialog='';d.className='su-consent-dialog';d.setAttribute('aria-label',title);d.innerHTML='<h3>'+esc(title)+'</h3><p>'+esc(message)+'</p><div class="su-actions">'+choices.map(([key,label,primary])=>'<button type="button" data-choice="'+key+'"'+(primary?' class="su-primary"':'')+'>'+esc(label)+'</button>').join('')+'</div>';root.append(d);const resumeBusy=waitForConsentChoice();let done=false;const finish=value=>{if(done)return;done=true;d.close();d.remove();resumeBusy();if(focus?.isConnected)focus.focus({preventScroll:true});resolve(value);};d.oncancel=e=>{e.preventDefault();finish('cancel');};d.onclose=()=>finish('cancel');d.onclick=e=>{e.stopPropagation();const b=e.target.closest('[data-choice]');if(b)finish(b.dataset.choice);};d.showModal();d.querySelector('[data-choice="cancel"]')?.focus();});}
 function offerConsentLeave(resume){
  if(pendingConsentLeave)return;
  pendingConsentLeave=resume;
  const editable=!!root.querySelector('[data-consent-form]');
  void consentDecision('작성 중인 동의서',editable?'저장하지 않은 변경이 있습니다. 저장하고 이동할 수 있습니다.':'입력 중인 서명은 이동하면 지워집니다.',editable?[['save','저장하고 이동',true],['cancel','계속 작성'],['discard','변경 취소하고 이동']]:[['cancel','계속 검토'],['discard','서명 버리고 이동']]).then(async choice=>{
   const next=pendingConsentLeave;
   pendingConsentLeave=null;
   if(!alive()||!next||choice==='cancel')return;
   if(choice==='save'){
    await run(()=>saveConsent(false));
    if(dirty||!alive())return;
   }else dirty=false;
   next();
  });
 }
 async function stopTestConsentFromList(id){if(!canSign()||!root.querySelector('[data-consent-list]'))return;rememberConsentList(id);const epoch=searchEpoch,r=await request('consents/'+id);if(!alive()||epoch!==searchEpoch||!root.querySelector('[data-consent-list]'))return;const d=r.document;if(d.status!=='signed'||d.deleted)throw Error('서명 완료 상태가 변경됐습니다. 목록을 새로고침해주세요.');if(!isTestConsentTitle(d.body.title))throw Error('제목에 [테스트] 표시가 있는 동의서만 정리할 수 있습니다.');const choice=await consentDecision('서명한 테스트 기록을 정리할까요?',(d.body.patientName||'환자 미입력')+' · '+(d.body.title||'제목 미입력')+'\n테스트로 작성한 기록만 선택해주세요. 사용 중지 처리하여 기본 목록에서 제외합니다. 원본·서명·이력은 보존되며 상태에서 사용 중지를 선택해 조회할 수 있습니다. 사용 중지는 되돌릴 수 없습니다.',[['cancel','취소'],['stop','테스트 기록 사용 중지',true]]);if(choice!=='stop'||!alive())return;const result=await request('consents/'+id+'/void','POST',{revision:d.revision,reason:'테스트 작성 기록 정리'});if(!alive())return;await returnConsentList(result.document);error('테스트 기록을 사용 중지했습니다. 원본은 상태 → 사용 중지에서 확인할 수 있습니다.','complete');}
 async function removeConsentFromList(id){if(!canEdit()||!root.querySelector('[data-consent-list]'))return;rememberConsentList(id);const epoch=searchEpoch,r=await request('consents/'+id);if(!alive()||epoch!==searchEpoch||!root.querySelector('[data-consent-list]'))return;if(r.document.status!=='draft'||r.document.deleted)throw Error('현재 삭제할 수 없는 기록입니다. 목록을 새로고침해주세요.');doc=r.document;try{await removeConsent();}finally{if(root.querySelector('[data-consent-list]'))doc=null;}}
 async function removeConsent(){if(!doc?.id||doc.deleted||doc.status!=='draft'||!canEdit())return;const id=doc.id,revision=doc.revision,choice=await consentDecision('초안을 삭제할까요?',(doc.body.patientName||'환자 미입력')+' · '+(doc.body.title||'제목 미입력')+'\n휴지통으로 이동하며, 필요하면 복원할 수 있습니다.',[['cancel','취소'],['delete','휴지통으로 이동',true]]);if(choice!=='delete'||!alive())return;const r=await request('consents/'+id+'/delete','POST',{revision});if(!alive())return;lastDeletedConsent={id,revision:r.document.revision};dirty=false;const n=root.querySelector('[data-consent-feedback]');n.innerHTML='<span>초안을 휴지통으로 이동했습니다.</span><button type="button" data-act="undo-consent-delete">되돌리기</button><button type="button" data-act="show-consent-trash">휴지통 보기</button>';n.hidden=false;try{await returnConsentList(r.document);}catch(e){error('삭제 완료 · 목록을 새로고침해주세요.','attention');}}
 async function undoConsentDelete(){if(!lastDeletedConsent||!canEdit())return;const previous=lastDeletedConsent,r=await request('consents/'+previous.id+'/restore','POST',{revision:previous.revision});if(!alive())return;lastDeletedConsent=null;root.querySelector('[data-consent-feedback]').replaceChildren();doc=r.document;dirty=false;editConsent();error('초안을 복원했습니다. 이어서 작성할 수 있습니다.','complete');}
 async function restoreConsent(){if(!doc?.deleted||!canEdit())return;const r=await request('consents/'+doc.id+'/restore','POST',{revision:doc.revision});if(!alive())return;doc=r.document;if(lastDeletedConsent?.id===doc.id){lastDeletedConsent=null;root.querySelector('[data-consent-feedback]').replaceChildren();}dirty=false;editConsent();error('초안을 복원했습니다.','complete');}
 function syncConsentTemplateTools(previous,{renamedFrom='',renamedTo='',removedName=''}={}){
  const tools=root.querySelector('[data-consent-import-tools]');if(!tools)return;
  const name=tools.querySelector('[data-consent-template-name]'),species=tools.querySelector('[data-consent-template-species]'),draft={name:name?.value||'',species:species?.value,explicit:species?.dataset.explicit,open:tools.querySelector('[data-consent-tools]')?.open};
  const edits=[...tools.querySelectorAll('[data-consent-template-rename]')].map(n=>{const i=Number(n.dataset.consentTemplateRename),old=previous?.templates?.[i],select=tools.querySelector('[data-template-species-edit="'+i+'"]');return old&&old.name!==removedName?{name:old.name===renamedFrom?renamedTo:old.name,value:n.value,species:select?.value,changed:old.name===renamedFrom||n.value!==old.name||select?.value!==(old.species||'unknown')}:null;}).filter(x=>x?.changed);
  tools.innerHTML=consentTools(readConsent());const n=tools.querySelector('[data-consent-template-name]'),sp=tools.querySelector('[data-consent-template-species]');if(n)n.value=draft.name;if(sp&&draft.species){sp.value=draft.species;sp.dataset.explicit=draft.explicit||'';}const details=tools.querySelector('[data-consent-tools]');if(details)details.open=!!draft.open;
  for(const edit of edits){const i=consentPrefs().templates.findIndex(t=>t.name===edit.name),n=tools.querySelector('[data-consent-template-rename="'+i+'"]'),sp=tools.querySelector('[data-template-species-edit="'+i+'"]');if(n){n.value=edit.value;if(sp&&edit.species)sp.value=edit.species;}else{const note=document.createElement('p');note.className='su-warning';note.textContent='변경되거나 삭제된 서식의 저장 전 입력: '+edit.name+' → '+edit.value+' · '+edit.species;tools.prepend(note);}}
 }
 function syncConsentPreferenceControls(previous){
  if(!root.querySelector('[data-consent-form]'))return;
  const body=readConsent(),doctors=root.querySelector('[data-consent-doctors]'),doctorOpen=root.querySelector('[data-consent-doctor-fields]')?.open,manageOpen=doctors?.querySelector('[data-consent-tools]')?.open;
  syncConsentTemplateTools(previous);
  refreshConsentTemplatePicker();refreshAnesthesiaPresetStatus();if(doctors){doctors.innerHTML=consentDoctors(body);doctors.querySelector('[data-consent-doctor-fields]').open=!!doctorOpen;doctors.querySelector('[data-consent-tools]').open=!!manageOpen;}
  rememberConsentTemplates(previous?.templates||sharedPrefs?.templates);
  const previewTemplate=consentKindPreview&&autoCandidates[consentKindPreview.index]?.templateOrigin;
  const activeTemplate=previewTemplate||pendingRepeat?.template;
  if(sharedPrefs&&activeTemplate&&!currentConsentTemplate(activeTemplate)){
   if(previewTemplate)closeConsentKindPreview();else clearConsentPending();
   root.querySelector('[data-consent-auto-status]').textContent='보고 있던 병원 서식이 변경되었습니다. 다시 찾아 최신 내용을 확인해주세요.';
  }
  markConsentFields();limitConsentManagement();updateConsentReadiness();refreshDraftEditors();
 }
 async function reloadConsentTools(){await loadConsentPrefs();if(alive()&&prefsError)error(prefsError);}
 function consentTemplateEdit(index){const saved=sharedPrefs?.templates?.[index],name=root.querySelector('[data-consent-template-rename="'+index+'"]'),species=root.querySelector('[data-template-species-edit="'+index+'"]');if(!saved||!name)return null;const nextName=name.value.trim(),nextSpecies=sharedPrefs.templateSpeciesEnabled&&species?species.value:(saved.species||'unknown');return {name:nextName,species:nextSpecies,changed:nextName!==saved.name||nextSpecies!==(saved.species||'unknown')};}
 function refreshConsentTemplateEdits(){for(const button of root.querySelectorAll('[data-rename-consent-template]'))button.disabled=!sharedPrefs?.canManage||!consentTemplateEdit(Number(button.dataset.renameConsentTemplate))?.changed;}
 function limitConsentManagement(){for(const n of root.querySelectorAll('[data-consent-tools] input,[data-consent-tools] button,[data-consent-tools] select'))n.disabled=!sharedPrefs?.canManage||n.tagName==='SELECT'&&!sharedPrefs?.templateSpeciesEnabled;refreshConsentTemplateEdits();}
 async function importLocalConsentPrefs(){const local=localConsentPrefs(),p=consentPrefs();if(!sharedPrefs?.canManage)throw Error('병원 공통 서식 관리 권한이 필요합니다.');for(const x of local.doctors||[])if(!p.doctors.some(d=>d.license===x.license))p.doctors.push(x);for(const x of local.templates||[])if(!p.templates.some(t=>t.name===x.name))p.templates.push(x);await storeConsentPrefs(p);if(alive()){await reloadConsentTools();error('이 브라우저의 서식·수의사를 병원 공통 정보로 추가했습니다. 같은 이름의 서식은 기존 병원 자료를 유지했습니다.','complete');}}
 function consentPrefKey(){return 'carestep-consent-tools:'+(a.preferencesIdentity?.()||a.identity());}
 function localConsentPrefs(){try{return JSON.parse(g.localStorage.getItem(consentPrefKey())||'{}');}catch{return {};}}
 function consentPrefs(){const local=localConsentPrefs();return {...structuredClone(sharedPrefs||{doctors:[],templates:[],revision:0,canManage:false}),lastDoctor:local.lastDoctor||''};}
 async function refreshConsentPreferences(form){
  if(prefsPending)await prefsPending;
  if(alive()&&form.isConnected)await loadConsentPrefs();
 }
 async function loadConsentPrefs({force=true}={}){
  if(prefsPending)return prefsPending;
  if(!force&&sharedPrefs&&Date.now()-prefsAt<30000)return;
  const epoch=++prefsEpoch;
  const work=(async()=>{const previous=sharedPrefs;try{const value=await request('consents/preferences');if(!alive()||epoch!==prefsEpoch)return;sharedPrefs=value;prefsAt=Date.now();prefsError='';}catch(e){if(!alive()||epoch!==prefsEpoch)return;sharedPrefs=null;prefsAt=0;prefsError='병원 서식을 불러오지 못했습니다. 입력은 계속할 수 있습니다.';}if(alive()&&epoch===prefsEpoch)syncConsentPreferenceControls(previous);})();
  prefsPending=work;try{await work;}finally{if(prefsPending===work)prefsPending=null;}
 }
 function rememberConsentDoctor(value){try{g.localStorage.setItem(consentPrefKey(),JSON.stringify({...localConsentPrefs(),lastDoctor:value}));}catch{error('최근 수의사 선택을 이 브라우저에 기억하지 못했습니다.');}}
 async function storeConsentPrefs(p){if(!sharedPrefs)throw Error('병원 서식을 다시 불러온 뒤 저장해주세요.');if(!sharedPrefs.canManage)throw Error('병원 공통 서식 관리 권한이 필요합니다.');prefsEpoch++;prefsPending=null;try{const r=await request('consents/preferences','POST',{revision:sharedPrefs.revision,doctors:p.doctors,templates:p.templates,...(sharedPrefs.operationsEnabled?{operations:p.operations||{}}:{})});if(alive()){sharedPrefs=r;prefsAt=Date.now();rememberConsentDoctor(p.lastDoctor||'');}}catch(e){await loadConsentPrefs();throw e;}}
 // Use the existing hospital-scoped template store, permissions and revision checks.
 // These two templates contain common plans only; never copy a patient's answers into them.
 function anesthesiaPreset(p,plan){return p.templates?.find(t=>t.name===anesthesiaPresetNames[plan]&&isAnesthesiaPreset(t));}
 function refreshAnesthesiaPresetStatus(){
  const status=root.querySelector('[data-anesthesia-preset-status]'),button=root.querySelector('[data-act=load-anesthesia-preset]'),manage=root.querySelector('[data-act=manage-anesthesia-preset]');if(!status||!button||!manage)return;
  const plan=anesthesiaPlan(readConsent()),selected=['general','sedation'].includes(plan),registered=selected&&sharedPrefs&&anesthesiaPreset(consentPrefs(),plan);
  button.disabled=!selected||!!sharedPrefs&&!registered&&!sharedPrefs.canManage;manage.disabled=!selected;manage.hidden=!!sharedPrefs&&!registered;manage.textContent=sharedPrefs?.canManage?'기본 계획 저장·관리':'기본 계획 보기';
  button.textContent=!selected?'마취 종류 선택 후 사용':!sharedPrefs?'병원 설정 다시 조회':registered?'기본 계획 비교·불러오기':'기본 계획 등록';
  status.textContent=!selected?'전신마취 또는 진정을 선택하세요.':!sharedPrefs?'병원 설정을 확인하지 못했습니다.':registered?'입력한 내용은 선택한 경우에만 변경됩니다.':sharedPrefs.canManage?'이 병원에서 사용할 계획을 등록하세요.':'기본 계획 미등록 · 병원 설정 담당자에게 요청하세요.';
 }
 async function showAnesthesiaPreset({fresh=false}={}){
  if(root.querySelector('[data-anesthesia-settings]'))return;
  const form=root.querySelector('[data-consent-form]'),plan=anesthesiaPlan(readConsent());if(!['general','sedation'].includes(plan)){error('전신마취 또는 진정을 먼저 선택해주세요.','attention');return;}
  if(!fresh)await loadConsentPrefs();if(!alive()||!form.isConnected)return;
  const dialog=document.createElement('dialog');dialog.dataset.anesthesiaSettings='';dialog.className='su-anesthesia-dialog';
  let baseline=sharedPrefs?.revision,saving=false,closing=false;
  const stored=sharedPrefs&&anesthesiaPreset(consentPrefs(),plan);
  dialog.innerHTML='<h3>'+esc(anesthesiaPresetNames[plan])+'</h3><p class="su-small">이 병원에서 공통으로 쓰는 계획을 등록합니다. 다른 진료실 PC에서도 불러올 수 있습니다. 환자 정보·검사 결과·개별 위험은 넣지 마세요.</p><label>마취 방법·사전 평가·관찰 계획<textarea data-anesthesia-setting="method" rows="4" maxlength="2000"></textarea></label><label>공통 준비·회복 관리<textarea data-anesthesia-setting="precautions" rows="4" maxlength="2000"></textarea></label><p class="su-small">저장해도 작성 중인 동의서는 바뀌지 않습니다. 필요한 동의서에서 불러온 뒤 이번 환자에게 맞게 확인하세요.</p><label class="su-check"><input type="checkbox" data-anesthesia-use-after-save>저장 후 이번 동의서에 불러오기</label><div data-anesthesia-compare hidden></div><p role="status" data-anesthesia-setting-status></p><div class="su-actions"><button type="button" data-anesthesia-settings-close>닫기</button><button type="button" data-anesthesia-settings-reload>최신 설정 확인</button><button type="button" data-anesthesia-settings-save class="su-primary">병원 기본 계획 저장</button></div>';
  root.append(dialog);for(const key of ['method','precautions'])dialog.querySelector('[data-anesthesia-setting='+key+']').value=stored?stored.body?.[key]||'':sharedPrefs?consentAnesthesiaPlans[plan][key]:'';
  const save=dialog.querySelector('[data-anesthesia-settings-save]'),reload=dialog.querySelector('[data-anesthesia-settings-reload]'),status=dialog.querySelector('[data-anesthesia-setting-status]'),close=dialog.querySelector('[data-anesthesia-settings-close]');
  const readSettings=()=>Object.fromEntries(['method','precautions'].map(key=>[key,dialog.querySelector('[data-anesthesia-setting='+key+']').value]));let openedValues=JSON.stringify(readSettings());const changed=()=>JSON.stringify(readSettings())!==openedValues;const access=()=>{const manage=!!sharedPrefs?.canManage;save.disabled=saving||!manage||baseline!==sharedPrefs?.revision;reload.disabled=saving;close.disabled=saving;dialog.querySelectorAll('textarea').forEach(n=>n.readOnly=saving||!manage);dialog.querySelector('[data-anesthesia-use-after-save]').disabled=saving||!manage;};
  status.textContent=!sharedPrefs?'설정을 불러오지 못했습니다. 최신 설정 확인으로 다시 시도해주세요.':!sharedPrefs.canManage?'병원 설정 관리 권한이 있는 사용자만 수정할 수 있습니다.':!stored?'CARESTEP 참고 기본안입니다. 병원 운영에 맞게 수정한 뒤 저장하세요. 아직 병원 설정으로 저장되지 않았습니다.':'';access();
  reload.hidden=!!sharedPrefs;const requestClose=async()=>{if(saving||closing)return;if(!changed()){dialog.close();return;}closing=true;const choice=await consentDecision('기본 계획의 변경 내용을 저장할까요?','저장하지 않은 기본 계획 수정이 있습니다. 작성 중인 동의서는 바뀌지 않습니다.',[['cancel','계속 작성'],['save','저장 후 닫기',true],['discard','변경 취소하고 닫기']]);closing=false;if(!dialog.isConnected)return;if(choice==='save')await save.onclick();else if(choice==='discard')dialog.close();};close.onclick=requestClose;dialog.addEventListener('cancel',e=>{e.preventDefault();void requestClose();});dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  reload.onclick=async()=>{saving=true;access();await loadConsentPrefs();saving=false;if(!alive()||!dialog.isConnected)return;if(!sharedPrefs){status.textContent='최신 설정 조회 실패 · 입력은 유지됩니다.';access();return;}const current=anesthesiaPreset(consentPrefs(),plan);if(baseline===undefined&&!changed()){for(const key of ['method','precautions'])dialog.querySelector('[data-anesthesia-setting='+key+']').value=current?.body?.[key]||'';openedValues=JSON.stringify(readSettings());}const box=dialog.querySelector('[data-anesthesia-compare]');box.replaceChildren();box.hidden=false;const title=document.createElement('b');title.textContent='현재 저장된 계획 · 아래 입력과 비교 후 저장';box.append(title);for(const key of ['method','precautions']){const p=document.createElement('p');p.textContent=(key==='method'?'마취 계획: ':'준비·관리: ')+(current?.body?.[key]||'미등록');box.append(p);}baseline=sharedPrefs.revision;save.textContent='비교한 입력으로 저장';status.textContent='입력은 유지했습니다. 현재 저장된 내용과 비교한 뒤 저장하세요.';access();};
  save.onclick=async()=>{if(saving||!sharedPrefs?.canManage)return;if(baseline!==sharedPrefs.revision){status.textContent='병원 설정이 변경되었습니다. 최신 설정을 확인해주세요.';reload.hidden=false;access();return;}
   const values=Object.fromEntries(['method','precautions'].map(key=>[key,dialog.querySelector('[data-anesthesia-setting='+key+']').value.trim()]));if(!values.method){status.textContent='기본 마취 계획을 입력해주세요.';return;}if(Object.values(values).some(v=>v.length>2000||consentHasPlaceholder(v))){status.textContent='각 계획은 2,000자 이내로 작성하고 미완성 입력 표시를 정리해주세요.';return;}
   const p=consentPrefs(),name=anesthesiaPresetNames[plan],i=p.templates.findIndex(t=>t.name===name);if(i>=0&&!isAnesthesiaPreset(p.templates[i])){status.textContent='같은 이름의 일반 서식이 있습니다. 일반 서식 이름을 먼저 변경해주세요.';return;}if(i<0&&p.templates.length>=50){status.textContent='병원 서식은 최대 50개까지 등록할 수 있습니다. 사용하지 않는 서식을 정리해주세요.';return;}
   const template={name,species:'both',body:{kind:'surgery',title:name,generalAnesthesia:plan==='general',diagnosis:'',necessity:'',method:values.method,risks:'',precautions:values.precautions,cost:''}};if(i>=0)p.templates[i]=template;else p.templates.push(template);
   saving=true;access();status.textContent='저장 중…';try{await storeConsentPrefs(p);if(!alive())return;const use=dialog.querySelector('[data-anesthesia-use-after-save]').checked;dialog.close();refreshConsentTemplatePicker();refreshAnesthesiaPresetStatus();if(use&&form.isConnected)await loadAnesthesiaPreset({fresh:true});else error('병원 기본 계획을 저장했습니다. 작성 중인 동의서는 유지됩니다.','complete');}catch(e){if(dialog.isConnected){reload.hidden=false;status.textContent=e.message+' 입력은 유지됩니다. 최신 설정을 확인한 뒤 다시 저장해주세요.';}}finally{saving=false;if(dialog.isConnected)access();}
  };dialog.showModal();
 }
 // Compare current answers without changing the document. Existing answers are never preselected.
 function anesthesiaPresetCandidates(b,template){return ['method','precautions'].map(key=>{const model=consentDraftModel(b,key),rows=model?.anesthesia,targets=Array.isArray(rows)?rows.filter(r=>r.token&&r.enabled&&!r.optional):[],target=targets.length===1?targets[0]:null,value=String(template?.body?.[key]||'').trim(),before=target?target.value:g.SurgeryConsentForm.split(b[key]).anesthesia;const whole=!target&&g.SurgeryConsentForm.split(b[key]).hasAnesthesia;return {key,model,target,whole,original:b[key],value,before,available:(!!target||whole)&&!!value&&before.trim()!==value};});}
 function compareAnesthesiaPreset(b,template,changing){const fallback=!template,plan=consentAnesthesiaPlan(b);if(!template&&consentAnesthesiaPlans[plan])template={body:consentAnesthesiaPlans[plan]};return new Promise(resolve=>{
  const rows=anesthesiaPresetCandidates(b,template),dialog=document.createElement('dialog');dialog.dataset.anesthesiaComparison='';dialog.className='su-anesthesia-dialog';const label=b.generalAnesthesia?'전신마취':'진정';
  dialog.innerHTML='<h3>'+(changing?'마취 종류 변경 · '+label:'병원 기본 계획 비교')+'</h3><p class="su-small">'+(changing?'종류만 바꾸면 기존 설명은 그대로 남습니다. 실제 계획과 일치하는지 확인하세요.':'빈칸은 기본 선택하고, 이미 작성한 내용은 직접 선택한 경우에만 바꿉니다.')+'</p>'+(fallback?'<p class="su-small">'+(sharedPrefs?'이 종류의 병원 계획은 미등록입니다.':'병원 설정을 조회하지 못했습니다.')+' CARESTEP 기본안을 비교해 선택할 수 있습니다.</p>':'')+rows.map((x,i)=>'<section class="su-anesthesia-compare-row"><label class="su-check"><input type="checkbox" data-anesthesia-replace="'+i+'"'+(!x.available?' disabled':!x.before.trim()?' checked':'')+'>'+(x.key==='method'?'마취 계획':'준비·회복 관리')+'</label><div class="su-grid"><div><small>현재 입력</small><p>'+esc(x.before||'빈칸')+'</p></div><div><small>'+(fallback?'CARESTEP 기본 계획':'병원 기본 계획')+'</small><p>'+esc(x.value||'미등록')+'</p></div></div>'+(x.whole?'<p class="su-small">선택하면 이 항목의 마취 설명 전체를 병원 기본 계획으로 바꿉니다.</p>':x.value&&x.before.trim()===x.value?'<p class="su-small">같은 내용 · 변경하지 않음</p>':'')+'</section>').join('')+'<p role="status" data-anesthesia-comparison-status></p><div class="su-actions"><button type="button" data-anesthesia-comparison-cancel>취소</button><button type="button" data-anesthesia-comparison-apply class="su-primary"></button></div>';
  root.append(dialog);const resumeBusy=waitForConsentChoice(),focus=document.activeElement,apply=dialog.querySelector('[data-anesthesia-comparison-apply]'),refresh=()=>{const count=dialog.querySelectorAll('[data-anesthesia-replace]:checked').length;apply.disabled=!changing&&!count;apply.textContent=changing?(count?'종류 변경·선택 내용 적용':'기존 설명 유지하고 종류 변경'):'선택 내용 적용';};let done=false;const finish=result=>{if(done)return;done=true;dialog.close();dialog.remove();resumeBusy();if(focus?.isConnected)focus.focus({preventScroll:true});resolve(result);};dialog.querySelector('[data-anesthesia-comparison-cancel]').onclick=()=>finish(null);dialog.oncancel=e=>{e.preventDefault();finish(null);};dialog.onclose=()=>finish(null);dialog.onchange=refresh;
  apply.onclick=()=>{const selected=[...dialog.querySelectorAll('[data-anesthesia-replace]:checked')].map(n=>rows[Number(n.dataset.anesthesiaReplace)]),changes=[];for(const x of selected){if(x.target)x.target.value=x.value;const after=x.whole?g.SurgeryConsentForm.replace(x.original,'anesthesia',x.value):consentDraftText(x.model);if(after.length>consentLimit(x.key)){dialog.querySelector('[data-anesthesia-comparison-status]').textContent='설명 길이 한도를 넘습니다. 선택을 줄이거나 기존 내용을 정리해주세요.';return;}changes.push({key:x.key,after});}finish(changes);};refresh();dialog.showModal();
 });}
 async function loadAnesthesiaPreset({fresh=false}={}){
  const form=root.querySelector('[data-consent-form]'),snapshot=consentSnapshot(),plan=anesthesiaPlan(readConsent());if(!['general','sedation'].includes(plan))return;
  if(!fresh)await loadConsentPrefs();if(!alive()||!form.isConnected)return;if(!sharedPrefs){error('병원 설정을 불러오지 못했습니다. 입력은 유지됩니다. 다시 시도해주세요.');return;}if(snapshot!==consentSnapshot()){error('작성 내용이 변경되었습니다. 다시 불러와주세요.','attention');return;}
  const template=anesthesiaPreset(consentPrefs(),plan);if(!template){if(sharedPrefs.canManage)await showAnesthesiaPreset({fresh:true});else error('병원 기본 계획이 미등록입니다. 병원 설정 담당자에게 요청해주세요.','attention');return;}
  const revision=sharedPrefs.revision,changes=await compareAnesthesiaPreset(readConsent(),template,false);if(!changes||!alive()||!form.isConnected)return;if(snapshot!==consentSnapshot()||revision!==sharedPrefs?.revision){error('작성 내용이나 병원 설정이 변경되었습니다. 다시 불러와주세요.','attention');return;}
  for(const x of changes)form.elements[x.key].value=x.after;doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),...changes.map(x=>x.key)])];syncConsentDirty();error('선택한 기본 계획을 반영했습니다. 선택하지 않은 내용은 유지됩니다.','attention');
 }
 async function compareAnesthesiaChange(next,changes){
  const form=root.querySelector('[data-consent-form]'),snapshot=consentSnapshot();await loadConsentPrefs();if(!alive()||!form.isConnected||snapshot!==consentSnapshot())return null;
  const b={...readConsent(),...Object.fromEntries(changes.map(c=>[c.key,c.after]))},revision=sharedPrefs?.revision,chosen=await compareAnesthesiaPreset(b,sharedPrefs&&anesthesiaPreset(consentPrefs(),next),true);
  if(!chosen||!alive()||!form.isConnected)return null;if(snapshot!==consentSnapshot()||revision!==sharedPrefs?.revision){error('작성 내용이나 병원 설정이 변경되었습니다. 다시 확인해주세요.','attention');return null;}
  for(const x of chosen){const existing=changes.find(c=>c.key===x.key);if(existing)existing.after=x.after;else changes.push({key:x.key,before:readConsent()[x.key],after:x.after,appendOnly:true,needsReview:true,source:readConsent().explanationSources?.[x.key]});}return changes;
 }
 const consentTemplateKeys=['kind','title','generalAnesthesia','diagnosis','necessity','method','risks','precautions','cost'];
 function consentTemplatePicker(b){const p=consentPrefs(),items=p.templates.map((t,i)=>({t,i})).filter(x=>!isAnesthesiaPreset(x.t)&&x.t.body.kind===b.kind&&consentTemplateMatches(x.t,b.species)).sort((a,c)=>consentTemplateRank(a.t,b.species)-consentTemplateRank(c.t,b.species));return '<div class="su-consent-template-access"><label>'+(b.kind==='transfusion'?'병원 수혈 계획 서식':'자주 쓰는 병원 서식')+'<select data-consent-template><option value="">'+(items.length?'서식 선택':'이 종류에 등록된 서식 없음')+'</option>'+items.map(({t,i})=>'<option value="'+i+'">'+esc(t.name)+' · '+esc(consentTemplateSpeciesLabel(t))+'</option>').join('')+'</select></label><button type="button" data-act="manage-consent-templates" aria-controls="su-consent-template-manager">저장·관리</button></div>'+(b.kind==='transfusion'?'<p class="su-small">병원에 저장한 검사·관찰 계획을 불러온 뒤 이번 환자의 검사 결과와 시행 계획을 확인하세요.</p>':'');}
 function refreshConsentTemplatePicker(){const n=root.querySelector('[data-consent-template-picker]');if(n)n.innerHTML=consentTemplatePicker(readConsent());}
 function consentTemplateSpeciesSelect(value,attr){return '<select '+attr+' aria-label="서식 동물종"'+(!sharedPrefs?.templateSpeciesEnabled?' disabled':'')+'>'+[['unknown','미지정 · 사용 시 확인'],['dog','강아지'],['cat','고양이'],['both','강아지·고양이 공통']].map(([v,label])=>'<option value="'+v+'"'+(v===(value||'unknown')?' selected':'')+'>'+label+'</option>').join('')+'</select>';}
 function consentTools(b){const p=consentPrefs();return (prefsError?'<p class="su-warning">'+esc(prefsError)+'</p>':'')+((localConsentPrefs().templates?.length||localConsentPrefs().doctors?.length)?'<p class="su-small">이 브라우저에만 저장된 자료가 있습니다. 설명에 환자 정보가 없는지 확인한 뒤 공유하세요.</p><button type="button" data-act="import-consent-prefs">이 브라우저 자료를 병원에 공유</button>':'')+'<button type="button" data-act="consent-operations">병원 운영 설정</button><button type="button" data-act="reload-consent-prefs">병원 서식 새로고침</button><details data-consent-tools id="su-consent-template-manager"><summary>서식 저장·관리</summary><p class="su-small">병원 공통 서식으로 저장되어 다른 진료실 PC에서도 사용할 수 있습니다. 환자·보호자 정보와 서명·동의 확인은 포함하지 않습니다. 설명 문구에도 개인 정보를 넣지 마세요.</p><div class="su-actions su-template-row"><input data-consent-template-name aria-label="서식 이름" placeholder="예: 복부 초음파" maxlength="100">'+consentTemplateSpeciesSelect('unknown','data-consent-template-species')+'<button type="button" data-act="save-consent-template">현재 설명을 서식으로 저장</button></div>'+p.templates.map((t,i)=>isAnesthesiaPreset(t)?'':'<div class="su-actions su-template-row"><input data-consent-template-rename="'+i+'" aria-label="서식 이름 수정" value="'+esc(t.name)+'" maxlength="100">'+consentTemplateSpeciesSelect(t.species,'data-template-species-edit="'+i+'"')+'<button type="button" data-rename-consent-template="'+i+'" disabled>수정 저장</button><button type="button" data-delete-consent-template="'+i+'">삭제</button></div>').join('')+'</details>';}
 async function showConsentOperations(target=''){
  if(root.querySelector('[data-consent-operations-dialog]'))return;
  const reading=root.querySelector('.su-source-preview-body');
  if(prefsPending)await prefsPending;
  if(!alive())return;
  await loadConsentPrefs();if(!alive())return;
  let baseline=consentPrefs(),baselineLoaded=!!sharedPrefs,saving=false,comparing=false,latest=null;const dialog=document.createElement('dialog'),editable=()=>!!sharedPrefs?.canManage&&!!sharedPrefs?.operationsEnabled;
  dialog.dataset.consentOperationsDialog='';dialog.className='su-operations-dialog';
  dialog.innerHTML='<h3>병원 운영 설정</h3><p class="su-small" data-operation-fresh></p><p class="su-small">병원별 공통 안내입니다. 환자 정보·처방·비용은 입력하지 마세요. 저장 후 동의서의 해당 입력칸에서 선택해 가져올 수 있으며, 기존 문서는 바뀌지 않습니다.</p><p data-operation-access class="su-small"></p>'+consentOperations.map(([key,label,hint])=>'<label>'+esc(label)+'<textarea data-operation="'+key+'" rows="3" maxlength="800" placeholder="'+esc(hint)+'">'+esc(baseline.operations?.[key]||'')+'</textarea></label>').join('')+'<section data-operation-conflict hidden></section><p role="status" data-operation-status></p><div class="su-actions"><button type="button" data-operation-retry hidden>최신 설정과 비교</button><button type="button" data-operation-close>닫기</button><button type="button" data-operation-save>병원 설정 저장</button></div>';
  root.append(dialog);const status=dialog.querySelector('[data-operation-status]'),save=dialog.querySelector('[data-operation-save]'),retry=dialog.querySelector('[data-operation-retry]'),panel=dialog.querySelector('[data-operation-conflict]');
  const edited=()=>Object.fromEntries(consentOperations.map(([key])=>[key,dialog.querySelector('[data-operation="'+key+'"]').value.trim()]));
  const normalized=p=>Object.fromEntries(consentOperations.map(([key])=>[key,String(p.operations?.[key]||'').trim()]));
  const changed=()=>JSON.stringify(edited())!==JSON.stringify(normalized(baseline));
  const access=()=>{dialog.querySelector('[data-operation-access]').textContent=!sharedPrefs?'최신 설정을 불러오지 못했습니다. 입력은 유지되며 다시 조회한 뒤 저장할 수 있습니다.':!sharedPrefs.operationsEnabled?'운영 설정 기능을 사용할 수 없습니다.':!sharedPrefs.canManage?'보기 전용 · 병원 설정 권한이 있는 담당자가 수정합니다.':'';for(const n of dialog.querySelectorAll('[data-operation]'))n.readOnly=saving||comparing||!editable();save.disabled=saving||comparing||!editable()||sharedPrefs.revision!==baseline.revision||!changed();retry.disabled=saving;};
  const fresh=()=>{dialog.querySelector('[data-operation-fresh]').textContent=sharedPrefs?'최신 설정 조회 완료 · 버전 '+baseline.revision+' · '+new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'}):'';};
  const latestStatus='이미 최신 설정입니다.';
  const confirmedStatus='최신 병원 설정에 작성한 내용이 반영되어 있습니다.';
  const unsavedStatus='저장하지 않은 변경사항이 있습니다.';
  const rebase=(values,message)=>{
   for(const [key,value] of Object.entries(values))dialog.querySelector('[data-operation="'+key+'"]').value=value;
   baseline=latest;baselineLoaded=true;latest=null;comparing=false;panel.hidden=true;panel.replaceChildren();retry.hidden=true;
   fresh();access();status.textContent=changed()?message:latestStatus;
  };
  const confirmStored=operations=>{
   if(!sharedPrefs)return false;
   const original=normalized(baseline),current=normalized(sharedPrefs);
   const requested=consentOperations.filter(([key])=>operations[key]!==original[key]);
   if(!requested.length||requested.some(([key])=>current[key]!==operations[key]))return false;
   latest=consentPrefs();
   rebase(current,'');
   status.textContent=confirmedStatus;
   return true;
  };
  const recovery=message=>{status.textContent=message+' 입력은 유지됩니다. 최신 설정과 비교한 뒤 다시 저장해주세요.';retry.hidden=false;access();};
  const exit=()=>{
   dialog.close();dialog.remove();
   if(reading?.isConnected){
    const preview=reading.closest('.su-source-preview');
    preview.querySelector('h4')?.focus({preventScroll:true});
    preview.scrollIntoView({block:'nearest'});
   }
  };
  const close=()=>{if(saving)return;if(changed()&&!g.confirm('저장하지 않은 병원 운영 설정을 닫을까요?'))return;exit();};
  dialog.addEventListener('input',e=>{
   if(!e.target.matches('[data-operation]'))return;
   access();
   const prior=status.textContent,unsaved=changed();
   if(unsaved&&(!prior||prior===latestStatus||prior===confirmedStatus))status.textContent=unsavedStatus;
   if(!unsaved&&prior===unsavedStatus)status.textContent='';
  });
  dialog.querySelector('[data-operation-close]').onclick=close;dialog.oncancel=e=>{e.preventDefault();close();};
  retry.onclick=async()=>{if(saving||comparing)return;saving=true;access();status.textContent='최신 설정을 불러오는 중…';await loadConsentPrefs();saving=false;if(!alive()||!dialog.isConnected)return;if(!sharedPrefs){recovery('최신 설정 조회에 실패했습니다.');return;}latest=consentPrefs();
   const current=normalized(latest);
   if(!baselineLoaded){rebase(current,'최신 설정을 불러왔습니다.');return;}
   const mine=edited();
   if(confirmStored(mine))return;
   const original=normalized(baseline),merged={...current};
   const keys=consentOperations.filter(([key])=>{
    if(mine[key]===original[key])return false;
    merged[key]=mine[key];
    return current[key]!==original[key]&&current[key]!==mine[key];
   });
   if(!keys.length){
    rebase(merged,'내 입력과 최신 설정을 반영했습니다. 확인 후 병원 설정 저장을 눌러주세요.');
    return;
   }
   comparing=true;panel.hidden=false;panel.innerHTML='<h4>내 입력과 최신 설정 비교</h4><p class="su-small">각 항목에서 사용할 내용을 선택하세요. 선택한 내용은 입력칸에만 반영되며, 저장 버튼을 눌러야 병원에 적용됩니다.</p>'+keys.map(([key,label])=>'<fieldset><legend>'+esc(label)+'</legend><div class="su-operation-compare"><label><input type="radio" name="operation-choice-'+key+'" value="mine" data-operation-choice="'+key+'"> 내 입력<pre>'+esc(mine[key]||'(비어 있음)')+'</pre></label><label><input type="radio" name="operation-choice-'+key+'" value="latest" data-operation-choice="'+key+'"> 최신 설정<pre>'+esc(current[key]||'(비어 있음)')+'</pre></label></div></fieldset>').join('')+'<div class="su-actions"><button type="button" data-operation-compare-cancel>내 입력으로 돌아가기</button><button type="button" data-operation-compare-apply disabled>선택한 내용으로 계속 작성</button></div>';retry.hidden=true;access();status.textContent=editable()?'같은 항목을 함께 수정한 '+keys.length+'곳의 내용을 선택해주세요.':'설정 수정 권한이 없습니다. 내용을 확인하거나 담당자에게 요청해주세요.';
   panel.scrollIntoView({block:'start'});panel.querySelector('input')?.focus({preventScroll:true});const apply=panel.querySelector('[data-operation-compare-apply]');panel.onchange=()=>{apply.disabled=!editable()||keys.some(([key])=>!panel.querySelector('[data-operation-choice="'+key+'"]:checked'));};
   panel.querySelector('[data-operation-compare-cancel]').onclick=()=>{comparing=false;latest=null;panel.hidden=true;panel.replaceChildren();retry.hidden=false;access();status.textContent='내 입력을 유지했습니다. 저장하려면 최신 설정과 다시 비교해주세요.';};
   apply.onclick=()=>{if(!editable()||keys.some(([key])=>!panel.querySelector('[data-operation-choice="'+key+'"]:checked')))return;for(const [key] of keys){const choice=panel.querySelector('[data-operation-choice="'+key+'"]:checked').value;merged[key]=choice==='latest'?current[key]:mine[key];}rebase(merged,'선택한 내용과 최신 설정을 입력칸에 반영했습니다. 확인 후 병원 설정 저장을 눌러주세요.');};
  };
  save.onclick=async()=>{if(saving||comparing||!editable()||!changed())return;if(sharedPrefs.revision!==baseline.revision){recovery('다른 화면에서 설정이 바뀌었습니다.');return;}const operations=edited();saving=true;access();status.textContent='저장 중…';try{await storeConsentPrefs({...consentPrefs(),operations});if(!alive())return;exit();if(root.querySelector('[data-consent-form]'))refreshDraftEditors();error('병원 운영 설정을 저장했습니다. 기존 동의서의 내용은 유지됩니다.','complete');}catch(e){if(!alive()||!dialog.isConnected)return;if(confirmStored(operations))return;if(!sharedPrefs||sharedPrefs.revision!==baseline.revision)recovery(e.message);else status.textContent=e.message+' 입력은 유지됩니다. 다시 저장해주세요.';}finally{saving=false;if(dialog.isConnected)access();}};
  fresh();access();if(!sharedPrefs){retry.hidden=false;retry.textContent='다시 불러오기';}dialog.showModal();if(target&&consentOperations.some(([key])=>key===target)){const n=dialog.querySelector('[data-operation="'+target+'"]');n.focus();n.scrollIntoView({block:'center'});}
 }
 function consentDoctorChoices(){const rows=[...consentPrefs().doctors];for(const m of consentMembers){const name=textMember(m);if(name&&!rows.some(x=>x.name===name))rows.push({name,license:''});}return rows;}
 const textMember=m=>m.displayName||m.email||'';let consentMembers=[];
 function consentDoctors(b){const p=consentPrefs();return '<label>등록한 설명 수의사<select data-consent-doctor><option value="">직접 입력</option>'+consentDoctorChoices().map((d,i)=>'<option value="'+i+'"'+(d.name===b.doctorName&&d.license===b.licenseNumber?' selected':'')+'>'+esc(d.name)+(d.license?' · '+esc(d.license):' · 면허번호 입력')+'</option>').join('')+'</select></label><details data-consent-doctor-fields'+(!b.doctorName||!b.licenseNumber?' open':'')+'><summary>'+esc(b.doctorName&&b.licenseNumber?'설명 수의사 · '+b.doctorName+' · '+b.licenseNumber+' · 수정':'수의사 성명·면허번호 입력')+'</summary><div class="su-grid">'+field('doctorName','설명 수의사 성명',b.doctorName)+field('licenseNumber','수의사 면허번호',b.licenseNumber)+'</div></details><details data-consent-tools><summary>수의사 정보 등록·관리</summary><p class="su-small">성명·면허번호를 병원 공통 정보로 등록합니다. 최근 선택한 수의사를 새 동의서에 적용하며 서명은 매번 직접 받습니다.</p><button type="button" data-act="save-consent-doctor">입력한 수의사 등록·업데이트</button>'+p.doctors.map((d,i)=>'<div class="su-actions"><span>'+esc(d.name)+' · '+esc(d.license)+'</span><button type="button" data-delete-consent-doctor="'+i+'">등록 삭제</button></div>').join('')+'</details>';}
 const consentRequired={title:'진료명',patientName:'동물 이름',sex:'성별',guardianName:'소유자·관리자 성명',guardianPhone:'연락처',guardianAddress:'주소',relationship:'동물과의 관계',doctorName:'설명 수의사 성명',licenseNumber:'수의사 면허번호',hospitalName:'동물병원명',diagnosis:'진단명',necessity:'진료의 필요성',method:'진료 방법·내용',risks:'후유증·부작용',precautions:'보호자 준수사항',cost:'예상 진료비·비용 변동 안내'};
 function consentLengthIssues(b){return Object.entries(b).filter(([key,v])=>typeof v==='string'&&!['kind','patientId','supersedes','version'].includes(key)&&v.length>consentLimit(key)).map(([key])=>({key,label:(consentRequired[key]||key)+' · '+consentLimit(key).toLocaleString()+'자 초과'}));}
 function resizeConsentAreas(){for(const n of root.querySelectorAll('[data-consent-form] textarea')){if(!n.getClientRects().length)continue;const footer=n.parentElement.querySelector('[data-area-tools]');if(!footer)continue;const measured=JSON.stringify([n.value,n.clientWidth,n.dataset.expanded]);if(n.dataset.areaMeasured===measured)continue;n.dataset.areaMeasured=measured;const linear=!!n.closest('.su-surgery-form'),expanded=linear||n.dataset.expanded==='true';n.style.height='auto';const natural=n.scrollHeight+2;n.style.height=Math.max(64,expanded?natural:Math.min(240,natural))+'px';const toggle=footer.querySelector('button');toggle.hidden=linear||natural<=240;toggle.textContent=expanded?'간략히 보기':'전체 펼쳐 보기';toggle.setAttribute('aria-expanded',String(expanded));footer.querySelector('small').textContent=n.value.length.toLocaleString()+' / '+n.maxLength.toLocaleString()+'자';footer.classList.toggle('su-warning',n.value.length>n.maxLength);n.setAttribute('aria-invalid',String(n.value.length>n.maxLength));}}
 function scheduleConsentAreas(){if(alive())resizeConsentAreas();}
 function markConsentFields(){for(const key of Object.keys(consentRequired)){const n=root.querySelector('[data-consent-form] [name="'+key+'"]');if(n&&!(n.closest('.su-consent-field')||n.parentElement).querySelector('.su-required')){const badge=document.createElement('small');badge.className='su-required';badge.textContent='서명 전 필수';const parent=n.parentElement;if(parent.tagName==='LABEL'){const heading=document.createElement('span');heading.className='su-field-heading';for(const child of [...parent.childNodes]){if(child===n)break;if(child.nodeType===3||child.classList?.contains('su-input-caption'))heading.append(child);}heading.append(badge);parent.prepend(heading);}else n.before(badge);}}const field=root.querySelector('[data-consent-form] [name=diagnosis]');if(field&&!root.querySelector('[data-act=confirm-auto-diagnosis]')){const button=document.createElement('button');button.type='button';button.dataset.act='confirm-auto-diagnosis';button.textContent='환자 상태에 맞는 진단명으로 확인';button.hidden=!field.value.includes('[환자별 진단 확인 필요]');field.after(button);}}
 function consentMissing(b,includeReview=true){const names={...consentRequired,...Object.fromEntries(sectionFields(b).map(([k,l])=>[k,l]))},missing=Object.entries(names).filter(([k])=>!String(b[k]||'').trim()).map(([key,label])=>({key,label}));for(const [key,x] of Object.entries(b.explanationSources||{}))if(includeReview&&x.context!==explanationContext(b))missing.push({key,label:names[key]+' · 변경 후 재확인'});if(String(b.diagnosis||'').includes('[환자별 진단 확인 필요]'))missing.push({key:'diagnosis',label:'자료의 질환명을 환자 진단·의심 소견으로 확인'});for(const key of patientReviewKeys)if(consentHasPlaceholder(b[key])&&!missing.some(x=>x.key===key))missing.push({key,label:names[key]+' · 기본 문구의 입력란 작성'});for(const key of includeReview?b.patientReviewFields||[]:[])if(!missing.some(x=>x.key===key))missing.push({key,label:names[key]+(isConsentPresetSource(b.explanationSources?.[key])?' · 환자별 내용 확인':' · 환자·진료 변경 후 재확인')});if(!specialConsent(b)&&anesthesiaPlan(b)==='review')missing.push({key:'generalAnesthesia',label:'마취·진정 계획과 설명 일치 확인'});missing.push(...consentLengthIssues(b));const timeIssue=consentTimeIssue(b);if(timeIssue)missing.push(timeIssue);if(b.emergency&&!String(b.emergencyReason||'').trim())missing.push({key:'emergencyReason',label:'사후 설명 사유'});return missing;}
 function showConsentIssues(items,scroll=true){const host=root.querySelector('[data-consent-issues]');if(!host)return;const form=root.querySelector('[data-consent-form]');if(form){host.hidden=true;host.replaceChildren();const pending=g.SurgeryConsentForm?.pendingFields(form,items)||[];g.SurgeryConsentForm?.markPending(form,pending);if(scroll&&items.length)focusConsentField(items[0].key);return;}host.hidden=!items.length;host.setAttribute('role','alert');const readiness=root.querySelector('[data-consent-readiness]');if(readiness)readiness.hidden=!!items.length;host.innerHTML=items.length?'<b>서명 전 확인할 항목 '+items.length+'개</b><div>'+items.map(x=>'<button type="button" data-consent-issue="'+x.key+'">'+esc(x.label)+'</button>'+(x.detail?'<p class="su-issue-detail">'+esc(x.detail)+'</p>':'')).join('')+'</div>':'';if(items.length&&scroll)host.scrollIntoView({block:'nearest'});}
 function focusConsentField(key){if(g.SurgeryConsentForm?.focus(root.querySelector('[data-consent-form]'),key))return;if(key==='generalAnesthesia'){root.querySelector('[data-anesthesia-plan]')?.focus();return;}const candidates=[...root.querySelectorAll('[data-draft-editor="'+key+'"] textarea[data-draft-input]')].filter(n=>!n.closest('label')?.hidden),input=consentDraftNeedsFullEditor(draftEditors.get(key)?.model)?null:root.querySelector('[name="'+key+'"]')?.value.length>consentLimit(key)?candidates.reduce((a,n)=>!a||n.value.length>a.value.length?n:a,null):candidates.find(n=>!n.value.trim()||consentHasPlaceholder(n.value))||candidates[0];if(input){for(let p=input.parentElement;p&&p!==root;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;g.SurgeryConsentForm.focusInput(input);return;}const n=root.querySelector('[name="'+key+'"],[data-sign="'+key+'"]');if(!n)return;for(let p=n.parentElement;p&&p!==root;p=p.parentElement){if(p.tagName==='DETAILS')p.open=true;if(p.tagName==='LABEL')p.hidden=false;}n.setAttribute('tabindex',n.tagName==='CANVAS'?'0':n.getAttribute('tabindex')||'0');n.focus({preventScroll:true});n.scrollIntoView({block:'center',behavior:'smooth'});}
 function consentLock(scope){
  const states=new Map();
  for(const n of scope.querySelectorAll('input,select,textarea,button')){states.set(n,n.disabled);n.disabled=true;}
  scope.classList.add('su-consent-saving');scope.setAttribute('aria-busy','true');
  return ()=>{
   for(const [n,v] of states)n.disabled=v;
   states.clear();
   scope.classList.remove('su-consent-saving');scope.removeAttribute('aria-busy');
  };
 }
 function patientPicker(){const manual=mode==='bookings'?'<details data-manual-patient'+(booking?.body.patientName&&!booking?.body.patientId?' open':'')+'><summary>환자명 직접 입력 · 선택</summary>'+field('patientName','환자명',booking?.body.patientName||'')+'</details>':'';return a.can('patients.read')?'<section class="su-patient" aria-label="등록 환자 검색"><b>환자 검색</b><div class="su-actions"><input data-patient-query aria-label="환자·차트번호·보호자 검색" placeholder="환자·차트번호·보호자"><button type="button" data-act="patient-search">검색</button>'+ (canEdit()&&g.crmCanRegisterPatient?.()?'<button type="button" data-act="patient-register" class="su-primary">새 환자 등록</button>':'') +'</div><p data-patient-register-status role="status"></p><div data-patient-results aria-live="polite"></div><div data-patient-selected class="su-patient-selected"></div>'+manual+'</section>':manual;}
 function newConsent(){searchEpoch++;g.clearTimeout(searchTimer);const h=a.hospital?.()||{},p=a.patient?.()||{},prefs=consentPrefs(),doctor=prefs.doctors.find(x=>x.name+'|'+x.license===prefs.lastDoctor);doc={status:'draft',body:{kind:'surgery',title:'수술 동의서',generalAnesthesia:false,patientId:p.id||'',patientName:p.name||'',species:p.species==='dog'?'개':p.species==='cat'?'고양이':p.species||'',sex:p.sex||'',chartNumber:p.chartNumber||'',guardianName:p.guardianName||'',guardianPhone:p.guardianPhone||'',hospitalName:h.name||'',hospitalPhone:h.phone||'',hospitalAddress:h.address||'',doctorName:doctor?.name||'',licenseNumber:doctor?.license||'',relationship:'소유자'}};seedConsentPreset(doc.body);editConsent();}
 function editConsent({fillDefaults=false}={}){if(doc.body.annotations){if(!g.confirm('본문을 수정하면 기존 필기는 해제됩니다. 내용을 수정한 뒤 필기를 다시 작성할까요?'))return;delete doc.body.annotations;consentBaseline='';dirty=true;}a.preloadConsentSources?.();draftEditors.clear();consentTemplateSeen.clear();rememberConsentTemplates(sharedPrefs?.templates);searchEpoch++;g.clearTimeout(searchTimer);const b=doc.body;clearConsentPending();educationSelection=null;educationBlocks=[];signatures={};autoCandidates=[];autoApplied=[];autoWarnings=[];consentStage('edit');pane().innerHTML='<form data-consent-form><div class="su-toolbar"><button type="button" data-act="back">목록으로</button><span data-consent-save-status role="status">'+(doc.id?'저장된 초안':'새 동의서')+'</span><button type="button" class="su-operation-shortcut" data-act="consent-operations">병원 운영 설정</button>'+(doc.id&&canEdit()?'<button type="button" class="su-danger" data-act="delete-consent">초안 삭제</button>':'')+'</div>'+consentProgress(0)+'<div data-consent-readiness hidden></div><div data-consent-issues class="su-consent-issues" hidden></div>'+'<section class="su-card"><h3>1. 환자 선택</h3><div class="su-grid"><label>동의서 종류<select name="kind">'+consentKinds.map(([k,l])=>'<option value="'+k+'"'+(b.kind===k?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+field('title','진료명·동의서 제목',b.title)+(specialConsent(b)?'':consentAnesthesiaUI(b))+field('plannedAt',typeFields[b.kind]?.time||'진료 예정 일시',b.plannedAt,'datetime-local')+'</div>'+patientPicker()+'<details data-consent-patient'+(!b.patientId&&b.patientName?' open':'')+'><summary>'+(!b.patientId?'환자 직접 입력':'환자·보호자 정보 수정')+'</summary><p class="su-small">이 동의서의 정보만 변경되며 환자 원장은 바뀌지 않습니다.</p><div class="su-grid">'+field('patientName','동물 이름',b.patientName)+field('species','동물종',b.species)+field('sex','성별',b.sex)+field('chartNumber','차트번호 · 선택',b.chartNumber)+field('guardianName','소유자·관리자 성명',b.guardianName)+field('relationship','동물과의 관계',b.relationship)+field('guardianPhone','연락처',b.guardianPhone,'tel')+field('guardianAddress','주소',b.guardianAddress)+area('patientNotes','특이사항 · 선택',b.patientNotes)+'</div></details></section><section class="su-card su-consent-assistant"><h3>2. 질환·수술명 검색</h3>'+consentLoaderUI(b)+'</section><section class="su-card"><h3>설명 수의사·병원</h3><div data-consent-doctors>'+consentDoctors(b)+'</div><details data-consent-hospital'+(!b.hospitalName?' open':'')+'><summary>병원 정보 · '+esc(b.hospitalName||'입력 필요')+'</summary><div class="su-grid">'+field('hospitalName','동물병원명',b.hospitalName)+field('hospitalPhone','병원 전화번호',b.hospitalPhone)+field('hospitalAddress','병원 주소',b.hospitalAddress)+'</div></details></section><section class="su-card"><h3>3. 환자별 내용 확인</h3><div class="su-grid">'+sectionFields(b).map(([k,l,h])=>consentArea(k,l,h,b)).join('')+area('cost','예상 진료비·비용 변동 안내',b.cost)+'</div>'+(specialConsent(b)?'<p class="su-small">'+typeFields[b.kind].note+'</p>':'<details'+(b.emergency?' open':'')+'><summary>응급진료 후 사후 설명·동의</summary><p>설명·동의 지연으로 생명 또는 중대한 장애의 위험이 있어 먼저 진료한 경우에만 선택합니다.</p>'+check('emergency','응급진료 후 설명·동의를 받음',b.emergency)+field('emergencyAt','실제 응급진료 일시',b.emergencyAt,'datetime-local')+area('emergencyReason','사전 설명·동의를 받을 수 없었던 사유',b.emergencyReason)+'</details>')+'</section><section class="su-card su-clinical-review" data-clinical-review></section><div class="su-consent-dock"><span data-consent-save-status role="status">미완성 내용도 초안으로 저장할 수 있습니다.</span><button type="button" data-act="save-consent-draft">초안 저장</button><button type="submit" class="su-primary" data-act="confirm-clinical-review">검토·서명으로</button></div></form>';const form=pane().querySelector('form');const patientCard=form.querySelector('.su-card'),picker=patientCard.querySelector('.su-patient'),patientDetails=patientCard.querySelector('[data-consent-patient]'),clinicalGrid=patientCard.querySelector('.su-grid'),assistant=form.querySelector('.su-consent-assistant');if(picker){patientCard.querySelector('h3').after(picker);picker.after(patientDetails);}const clinicalCard=document.createElement('section');clinicalCard.className='su-card';clinicalCard.innerHTML='<h3>예정 진료 확인</h3>';clinicalCard.append(clinicalGrid);assistant.after(clinicalCard);form._consentHelpers={knownInfo:(key,row)=>consentKnownInfo(readConsent(),key,row)};g.SurgeryConsentForm?.mount(form,b);(form.querySelector('[data-surgery-section="5"]')||form).insertAdjacentHTML('beforeend',consentHelpUI());refreshAnesthesiaPresetStatus();for(const n of form.querySelectorAll('input[name],textarea[name]'))if(!['checkbox','datetime-local'].includes(n.type))n.maxLength=consentLimit(n.name);for(const n of form.querySelectorAll('textarea')){if(n.matches('[data-short-answer],[data-choice-detail],[data-draft-input]'))continue;const tools=document.createElement('div');tools.className='su-area-tools';tools.dataset.areaTools='';tools.innerHTML='<small></small><button type="button" data-expand-consent="'+n.name+'" hidden>전체 펼쳐 보기</button>';n.after(tools);}scheduleConsentAreas();markConsentFields();limitConsentManagement();form.onsubmit=e=>{e.preventDefault();run(()=>saveConsent(true));};patientSummary();if(!dirty)consentBaseline=consentSnapshot();if(fillDefaults&&doc.status==='draft'){const current=readConsent(),template=sharedPrefs&&anesthesiaPreset(consentPrefs(),anesthesiaPlan(current)),changes=consentAnesthesiaDefaults(current,template);for(const x of changes)form.elements[x.key].value=x.after;if(changes.length){doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),...changes.map(x=>x.key)])];error('빈 마취 계획에 기본안을 넣었습니다. 이번 환자에 맞게 확인·수정한 뒤 저장하세요.','attention');}}syncConsentDirty();root.querySelector('[data-patient-query]')?.focus({preventScroll:true});}
 function readConsent(){const f=pane().querySelector('[data-consent-form]');if(f?.elements.kind?.value==='surgery')f.elements.method.value=consentOptionalSurgeryRows(f.elements.method.value).text;const data=new FormData(f),b={...doc.body};for(const [k,v] of data)b[k]=String(v);b.generalAnesthesia=data.has('generalAnesthesia');b.emergency=data.has('emergency');b.patientReviewFields=[...new Set([...(b.patientReviewFields||[]),...patientReviewKeys.filter(k=>consentHasPlaceholder(b[k]))])];return b;}
 function readLatestConsent(id){
  const read=signal=>request('consents/'+encodeURIComponent(id),'GET',undefined,signal);
  return g.ClinicReadDeadline?g.ClinicReadDeadline.run(read):read(new AbortController().signal);
 }
 function continueConsentReview(saved=false){
  const missing=consentMissing(doc.body,false);
  if(missing.length){
   updateConsentReadiness();
   showConsentIssues(missing,false);
   focusConsentField(missing[0].key);
   consentStatus((saved?'저장된 초안':'초안 저장 완료')+' · 입력 필요 '+missing.length+'개 · '+consentFieldLabel(missing[0].key)+'부터 확인해주세요.');
   return;
  }
  reviewConsent();
  root.querySelector('.su-document')?.scrollIntoView({block:'start'});
  return true;
 }
 async function reviewSavedConsent(form,original){
  const unlock=consentLock(form);
  consentStatus('최신 초안 확인 중…');
  try{
   const {document:latest}=await readLatestConsent(original.id);
   if(!alive()||!form.isConnected||doc!==original)return;
   if(latest?.id!==original.id)throw Error('최신 초안을 확인하지 못했습니다.');
   doc=latest;dirty=false;unlock();
   if(latest.status!=='draft'||latest.deleted){reviewConsent();return true;}
   if((original.revision!==latest.revision||original.hash!==latest.hash)&&consentMissing(latest.body,false).length)editConsent();
   return continueConsentReview(true);
  }catch(e){
   if(alive()&&form.isConnected)consentStatus('최신 초안 조회 실패 · 입력은 유지됩니다.');
   throw e;
  }finally{unlock();}
 }
 async function saveConsent(review=true){
  const form=root.querySelector('[data-consent-form]'),body=readConsent(),lengthIssues=consentLengthIssues(body);
  if(lengthIssues.length){
   syncConsentDirty();focusConsentField(lengthIssues[0].key);
   consentStatus('저장하지 않은 변경 · 글자 수 한도 초과');
   error(lengthIssues[0].label+' · 저장하지 않았습니다. 입력 내용은 화면에 유지됩니다. 내용을 줄여주세요.');
   return;
  }
  if(review&&form.classList.contains('su-linear-form')&&!consentMissing(body,false).length){
   body.patientReviewFields=[];
   if(body.explanationSources)body.explanationSources=Object.fromEntries(Object.entries(body.explanationSources).map(([k,v])=>[k,{...v,context:explanationContext(body)}]));
  }
  if(doc.id&&consentSnapshot(body)===consentBaseline){
   if(review)return reviewSavedConsent(form,doc);
   updateConsentDraftSave();
   consentStatus('저장된 초안');
   return true;
  }
  const unlock=consentLock(form);
  consentStatus('저장 중…');
  try{
   const r=await request('consents'+(doc.id?'/'+doc.id:''),'POST',{body,revision:doc.revision});
   if(!alive())return;
   const origin=doc.connectionContext,creating=!doc.id;
   doc=r.document;
   if(creating)await g.ClinicConnections?.created('consents',doc.id,doc.body.patientId,origin);
   dirty=false;unlock();
   if(doc.id&&!form.querySelector('[data-act=delete-consent]')){
    const button=document.createElement('button');
    button.type='button';button.className='su-danger';button.dataset.act='delete-consent';button.textContent='초안 삭제';
    form.querySelector('.su-toolbar').append(button);
   }
   consentBaseline=consentSnapshot();
   updateConsentDraftSave();
   if(review)return continueConsentReview();
   consentStatus('초안 저장 완료 · '+local(new Date()).slice(11));
   return true;
  }catch(e){if(alive())consentStatus('저장 실패 · 입력은 유지됩니다.');throw e;}
  finally{unlock();}
 }
 function reviewConsent(){const signed=doc.status!=='draft',deleted=!!doc.deleted,inactive=deleted||doc.status==='void',pendingReview=!signed&&consentReviewKeys(doc.body).length>0;consentStage('review');pane().innerHTML='<div class="su-toolbar"><button data-act="back">목록으로</button>'+(!deleted&&!signed?'<button data-act="print">인쇄·PDF 저장</button>':'')+(deleted&&canEdit()?'<button data-act="restore-consent" class="su-primary">초안 복원</button>':'')+(canEdit()&&signed?'<button data-act="copy">복사해 새 동의서 작성</button>':'')+(canSign()&&doc.status!=='void'&&!deleted?'<details class="su-consent-more"><summary>더보기</summary><button data-act="void"'+(canVoidConsent()?'':' disabled')+'>철회·사용 중지</button></details>':'')+'</div>'+(inactive?'':consentProgress(signed?2:1))+'<div data-consent-issues class="su-consent-issues" hidden></div>'+(!signed&&!deleted?'<div class="su-consent-dock su-review-dock"><span>'+(pendingReview?'동의서 전문을 검토해주세요.':'내용을 검토한 뒤 서명해주세요.')+'</span>'+(canEdit()?'<button data-act="edit">내용 수정</button>'+(!pendingReview&&doc.annotationVersion===1&&g.ConsentInk?'<button data-act="annotate">'+(doc.body.annotations?'본문 필기 수정':'본문에 펜으로 표시')+'</button>':''):'')+(canSign()?'<button class="su-primary" data-act="jump-sign">'+(pendingReview?'검토 완료로':'서명란으로')+'</button>':'<span>서명 권한이 있는 수의사가 완료할 수 있습니다.</span>')+'</div>':'<p class="su-success" data-consent-record-status data-cs-state="'+(inactive?'neutral':'complete')+'">'+(deleted?'삭제한 초안입니다. 복원하면 다시 작성할 수 있습니다.':doc.status==='signed'?'서명 완료 · 원본이 보관되었습니다. 인쇄·PDF 저장으로 사본을 제공하세요.':'철회·사용 중지된 원본입니다.')+'</p>')+consentHTML(doc,true)+(pendingReview&&!deleted?'<section class="su-card su-final-review" data-final-review><h3>작성 내용 검토</h3><p>위 동의서 전문을 환자 상태와 대조해주세요. 수의사의 설명과 보호자 동의는 다음 단계에서 확인합니다.</p>'+(canEdit()?'<button type="button" class="su-primary" data-act="confirm-final-review">작성 내용 검토 완료</button>':'<p>작성 권한이 있는 직원이 내용을 검토한 뒤 진행할 수 있습니다.</p>')+'</section>':'')+(signed&&!deleted?'<div class="su-consent-dock su-complete-dock" data-cs-state="'+(inactive?'neutral':'complete')+'"><span data-consent-completion role="status">'+(inactive?'사용 중지 · 원본 보관':'서명 완료 · 원본 보관')+'</span><button data-act="back">목록으로</button><button data-act="print" class="su-primary">인쇄·PDF 저장</button></div>':'')+(!signed&&!deleted&&!pendingReview&&canSign()?'<section class="su-card su-sign-panel"><h3>설명·동의 및 서명</h3><div data-sign-document-issues></div><p data-sign-readiness role="status"></p><p>위 내용을 함께 검토한 뒤 본인이 아래 칸에 직접 서명해주세요. 서명과 보호자 정보는 병원이 확인합니다.</p>'+check('oralExplained','수의사가 위 내용을 구두로 설명했습니다.')+check('costExplained','예상 비용과 변경 가능성을 구두로 안내했습니다.')+check('ownerConsented',typeFields[doc.body.kind]?.accept||'소유자·관리자가 설명을 이해하고 해당 진료에 동의합니다.')+(doc.body.kind==='euthanasia'?check('authorityConfirmed','동물 소유자 또는 소유자로부터 적법하게 위임받은 사람임을 확인했습니다.')+check('irreversibleConsented','가능한 대안과 생명이 종료되어 되돌릴 수 없다는 설명을 듣고, 질문할 기회를 가진 뒤 최종 의사를 확인했습니다.'):'')+'<div class="su-grid">'+[['doctor','설명 수의사'],['guardian','소유자·관리자']].map(([k,l])=>'<div class="su-sign-field"><b>'+l+' · '+esc(k==='doctor'?doc.body.doctorName:doc.body.guardianName)+' 서명</b><p data-sign-state="'+k+'"></p><canvas data-sign="'+k+'" aria-label="'+l+' '+esc(k==='doctor'?doc.body.doctorName:doc.body.guardianName)+' 직접 서명 칸"></canvas><div class="su-actions"><button type="button" data-expand-sign="'+k+'">크게 서명</button><button type="button" data-clear-sign="'+k+'">서명 지우기</button></div></div>').join('')+'</div><p class="su-small">서명 후에는 원본을 수정할 수 없습니다. 보호자에게 인쇄본 또는 PDF 사본을 제공하세요.</p><p data-sign-save-status role="status" hidden></p><button class="su-primary" data-consent-sign-action data-act="sign">서명 완료·원본 보관</button></section>':'')+(doc.audit?.length?'<details class="su-card"><summary>작성·서명 이력</summary>'+doc.audit.map(x=>'<p>'+stamp(x.created_at)+' · '+esc(({'draft.create':'초안 작성','draft.update':'초안 수정','draft.delete':'초안 삭제','draft.restore':'초안 복원','consent.sign':'서명 완료','consent.void':'철회·사용 중지'})[x.action]||x.action)+'</p>').join('')+'</details>':'');const signatureSlot=doc.body.annotations?null:root.querySelector('[data-document-section="6"]'),signaturePanel=root.querySelector('.su-sign-panel'),finalReview=root.querySelector('[data-final-review]');if(signatureSlot&&signaturePanel){signaturePanel.querySelector('h3').hidden=true;signatureSlot.append(signaturePanel);}if(signatureSlot&&finalReview)signatureSlot.append(finalReview);for(const c of root.querySelectorAll('[data-sign]'))signatures[c.dataset.sign]=signature(c,syncConsentSigningInput,()=>{refreshConsentSigning();return !busy&&!consentMissing(doc.body).length;});if(!signed&&!deleted&&canSign()){for(const n of root.querySelectorAll('.su-sign-panel input[type=checkbox]')){const info=document.createElement('small');info.dataset.signCheckState=n.name;n.parentElement.append(info);}refreshConsentSigning();consentSignTimer=g.setInterval(()=>{if(alive())refreshConsentSigning();},1000);}if(!signed&&!deleted)showConsentIssues(consentMissing(doc.body,false));}
 async function annotateConsent(){
  if(doc.status!=='draft'||doc.deleted||doc.annotationVersion!==1||!g.ConsentInk)return;
  const target=doc;let completed=false;
  const editor=await g.ConsentInk.open({doc:target,html:consentHTML(target),identity:consentPageIdentity(target),svg,onClose:()=>{
   inkEditor=null;
   if(!alive())return;
   const trigger=root.querySelector('[data-act=annotate]');
   if(!completed){trigger?.focus({preventScroll:true});return;}
   const dock=root.querySelector('.su-review-dock');
   const notice=document.createElement('p');
   notice.id='su-ink-save-status';notice.className='su-success';notice.setAttribute('role','status');
   writeNotice(notice,'필기 저장 완료','complete');
   dock?.before(notice);
   const next=dock?.querySelector('[data-act=jump-sign]')||trigger;
   if(notice.isConnected)next?.setAttribute('aria-describedby',notice.id);
   next?.focus();
  },save:async annotations=>{
   if(!alive()||doc!==target)throw Error('화면이 변경되었습니다. 동의서를 다시 열어주세요.');
   const body={...target.body};delete body.signatures;delete body.confirmations;if(annotations)body.annotations=annotations;else delete body.annotations;
   let saved;try{saved=(await request('consents/'+target.id,'POST',{body,revision:target.revision})).document;}catch(e){
    // A lost response must not repeat a mutation: recover only the exact stored payload.
    try{const found=(await request('consents/'+target.id)).document;if(found.status==='draft'&&found.revision===target.revision+1&&g.ConsentInk.context(found.body)===g.ConsentInk.context(body)&&JSON.stringify(found.body.annotations||null)===JSON.stringify(annotations))saved=found;}catch{}if(!saved)throw e;
   }
   if(!saved||JSON.stringify(saved.body.annotations||null)!==JSON.stringify(annotations))throw Error('서버에 필기가 저장되지 않았습니다. 새로고침 후 다시 확인해주세요.');
   if(alive()){doc=saved;signatures={};dirty=false;reviewConsent();completed=true;}
  }});if(!alive())editor?.dispose();else if(editor?.isOpen())inkEditor=editor;
 }
 function consentSignChecks(){return [['oralExplained','구두 설명 확인'],['costExplained','비용 안내 확인'],['ownerConsented','보호자 동의 확인'],...(doc.body.kind==='euthanasia'?[['authorityConfirmed','소유자·위임 권한 확인'],['irreversibleConsented','안락사 최종 의사 확인']]:[])];}
 function expandSignature(key,opener){const canvas=root.querySelector('[data-sign="'+key+'"]');if(!canvas||root.querySelector('[data-signature-dialog]'))return;const anchor=document.createElement('span');canvas.before(anchor);const dialog=document.createElement('dialog');dialog.className='su-signature-dialog su-sign-panel';dialog.dataset.signatureDialog='';const name=(key==='doctor'?'설명 수의사 '+doc.body.doctorName:'소유자·관리자 '+doc.body.guardianName)+' 서명';dialog.setAttribute('aria-label',name);dialog.innerHTML='<h3>'+esc(name)+'</h3><p class="su-small">가로 화면에서 더 넓게 서명할 수 있습니다.</p><div data-large-signature></div><div class="su-actions"><button type="button" data-large-clear>서명 지우기</button><button type="button" data-large-close class="su-primary">닫기</button></div>';root.append(dialog);dialog.querySelector('[data-large-signature]').append(canvas);let done=false;const close=()=>{if(done)return;done=true;if(anchor.isConnected)anchor.replaceWith(canvas);dialog.close();dialog.remove();if(opener?.isConnected)opener.focus({preventScroll:true});};dialog.querySelector('[data-large-close]').onclick=close;dialog.querySelector('[data-large-clear]').onclick=()=>signatures[key]?.clear();dialog.onclick=e=>e.stopPropagation();dialog.oncancel=e=>{e.preventDefault();close();};dialog.onclose=close;dialog.showModal();dialog.querySelector('[data-large-close]').focus();}
 function signatureReady(key){let length=0;for(const line of signatures[key]?.value()||[])for(let i=1;i<line.length;i++)length+=Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]);return length>=.15;}
 function refreshConsentSigning(){const panel=root.querySelector('.su-sign-panel');if(!panel)return [];const missing=consentMissing(doc.body),issues=panel.querySelector('[data-sign-document-issues]');const issueKey=JSON.stringify(missing);if(issues.dataset.issues!==issueKey){issues.dataset.issues=issueKey;issues.innerHTML=missing.length?'<div class="su-warning"><b>서명 전에 내용을 다시 확인해주세요.</b>'+missing.map(x=>'<button type="button" data-consent-issue="'+x.key+'">'+esc(x.label)+' · 수정</button>'+(x.detail?'<p class="su-issue-detail">'+esc(x.detail)+'</p>':'')).join('')+'</div>':'';}for(const [key,label] of consentSignChecks()){const done=!!panel.querySelector('[name="'+key+'"]')?.checked,n=panel.querySelector('[data-sign-check-state="'+key+'"]');if(n){n.textContent=done?'확인 완료':'확인 필요';n.className=done?'su-sign-done':'su-sign-pending';}if(!done)missing.push({key,label});}for(const [key,label] of [['doctor','설명 수의사 서명'],['guardian','보호자 서명']]){const done=signatureReady(key),n=panel.querySelector('[data-sign-state="'+key+'"]');n.textContent=done?'서명 입력 완료':'직접 서명해주세요.';n.className=done?'su-sign-done':'su-sign-pending';if(!done)missing.push({key,label});}const count=panel.querySelector('[data-sign-readiness]');const summary=missing.length?'남은 확인 '+missing.length+'개':'확인 완료 · 서명을 저장할 수 있습니다.';if(count.textContent!==summary)count.textContent=summary;count.dataset.csState=missing.length?'attention':'complete';return missing;}
 function syncConsentSigningInput(){
  const panel=root.querySelector('.su-sign-panel');
  if(!panel)return;
  dirty=consentSignChecks().some(([key])=>panel.querySelector('[name="'+key+'"]')?.checked)||
   ['doctor','guardian'].some(key=>signatures[key]?.value().length);
  refreshConsentSigning();
 }
 const consentSignActionLabels={
  sign:'서명 완료·원본 보관',
  'check-consent-sign':'서명 상태 다시 확인',
  'reload-consent-sign':'최신 동의서 열기',
  'open-signed-consent':'서명 원본 열기',
  back:'목록으로'
 };
 function showConsentSignResult(message,action='sign',state='attention'){
  const panel=root.querySelector('.su-sign-panel');
  if(!panel)return;
  const status=panel.querySelector('[data-sign-save-status]'),button=panel.querySelector('[data-consent-sign-action]');
  status.hidden=false;status.textContent=message;status.dataset.csState=state;
  button.dataset.act=action;
  button.textContent=consentSignActionLabels[action];
 }
 function isDeletedConsent(record){return !!(record?.deleted||record?.body?.deleted);}
 const closedDraftControls='[data-act="edit"],[data-act="annotate"],[data-act="print"],[data-act="void"],button[data-consent-issue]';
 function disableClosedDraftActions(){
  if(!closedConsentDraft||closedConsentDraft.id!==doc?.id)return;
  for(const button of root.querySelectorAll(closedDraftControls))button.disabled=true;
 }
 function showDeletedConsentSigning(latest){
  closedConsentDraft=latest;
  disableClosedDraftActions();
  showConsentSignResult('이 초안은 휴지통으로 이동되어 서명을 저장할 수 없습니다. 입력한 서명과 확인 항목은 유지됩니다.','back');
 }
 function showOtherSignedConsent(latest){
  if(latest)closedConsentDraft=latest;
  disableClosedDraftActions();
  showConsentSignResult('이미 서명된 원본이 있습니다. 이 화면에서 입력한 서명과 확인 항목은 유지됩니다.','open-signed-consent');
 }
 function openSignedConsent(result,savedHere){
  doc=result;dirty=false;
  reviewConsent();
  const completion=root.querySelector('[data-consent-completion]');
  completion.textContent=savedHere?'이번에 입력한 서명이 저장되어 원본을 열었습니다.':'이미 서명된 원본을 열었습니다. 이 화면에서 입력한 서명의 저장은 확인되지 않았습니다.';
  completion.parentElement.dataset.csState=savedHere?'complete':'attention';
  completion.parentElement.querySelector('[data-act=print]').focus({preventScroll:true});
 }
 // Use the same four-decimal coordinates as the stored signature.
 function consentSignatureKey(strokes){
  return JSON.stringify(strokes.map(line=>line.map(point=>point.map(value=>Math.round(value*10000)/10000))));
 }
 async function checkConsentSignResult(){
  const attempt=pendingConsentSign;
  if(!attempt||doc!==attempt.original)return;
  const {original}=attempt;
  showConsentSignResult('저장된 동의서의 서명 상태를 확인하는 중…','check-consent-sign','neutral');
  let latest;
  try{({document:latest}=await readLatestConsent(original.id));}
  catch{}
  if(!alive()||doc!==original)return;
  if(latest?.id!==original.id){
   showConsentSignResult('서명 완료 여부를 아직 확인하지 못했습니다. 입력한 서명과 확인 항목은 유지됩니다. 서명 상태를 다시 확인해주세요.','check-consent-sign');
   return;
  }
  pendingConsentSign=null;
  if(isDeletedConsent(latest)){
   showDeletedConsentSigning(latest);
   return;
  }
  if(latest.status==='signed'){
   const saved=latest.body?.signatures;
   const matches=!attempt.rejected&&latest.revision===original.revision+1&&
    JSON.stringify(saved?.doctor)===attempt.doctor&&JSON.stringify(saved?.guardian)===attempt.guardian;
   if(matches)openSignedConsent(latest,true);
   else showOtherSignedConsent(latest);
   return;
  }
  if(latest.status==='draft'&&latest.revision===original.revision&&latest.hash===original.hash){
   showConsentSignResult('서명이 아직 완료되지 않았습니다. 입력한 서명과 확인 항목을 유지했습니다. 다시 저장할 수 있습니다.');
   return;
  }
  showConsentSignResult('저장된 동의서가 바뀌었습니다. 현재 서명과 확인 항목은 유지했습니다. 최신 동의서를 열어 상태를 확인해주세요.','reload-consent-sign');
 }
 async function sign(){
  const missing=refreshConsentSigning();
  if(missing.length){
   if(consentMissing(doc.body).length)root.querySelector('[data-sign-document-issues]')?.scrollIntoView({block:'center'});
   else focusConsentField(missing[0].key);
   return;
  }
  const original=doc,b={revision:doc.revision,hash:doc.hash,doctorSignature:signatures.doctor.value(),guardianSignature:signatures.guardian.value()};
  for(const [key] of consentSignChecks())b[key]=!!root.querySelector('[name="'+key+'"]').checked;
  const attempt={original,doctor:consentSignatureKey(b.doctorSignature),guardian:consentSignatureKey(b.guardianSignature),rejected:false};
  pendingConsentSign=attempt;
  const unlock=consentLock(pane());
  try{
   const {document:result}=await request('consents/'+original.id+'/sign','POST',b);
   if(!alive()||doc!==original)return;
   if(result?.id===original.id&&result.status==='signed'&&!isDeletedConsent(result))openSignedConsent(result,true);
   else await checkConsentSignResult();
  }catch(e){
   if(!alive()||doc!==original)return;
   const status=Number(e.status||e.statusCode);
   if([400,401,403,404,422].includes(status)){
    pendingConsentSign=null;
    showConsentSignResult(e.message||'서명 저장을 완료하지 못했습니다. 입력한 서명과 확인 항목은 유지됩니다.','sign','error');
   }else{
    attempt.rejected=status===409;
    await checkConsentSignResult();
   }
  }finally{
   unlock();
   disableClosedDraftActions();
  }
 }
 function print(){
  const opener=document.activeElement,dialog=document.createElement('dialog');dialog.className='su-print-preview';dialog.setAttribute('aria-label','동의서 A4 인쇄 미리보기');
  dialog.innerHTML='<header><div><b>A4 인쇄 미리보기 · '+(legalConsent(doc.body)?'법정서식 · 별지 제11호서식 + 상세 별첨':'일반 동의서')+'</b><p role="status">페이지를 준비하고 있습니다…</p></div><label>화면 배율<select data-preview-zoom aria-label="미리보기 배율"><option value="fit">화면에 맞춤</option><option value="0.75">75%</option><option value="1">100%</option><option value="1.25">125%</option></select></label><button type="button" data-preview-print disabled>인쇄·PDF 저장</button><button type="button" data-preview-close>닫기</button></header>';
  const frame=document.createElement('iframe');frame.title='동의서 A4 페이지';dialog.append(frame);document.body.append(dialog);printFrames.add(dialog);
  const close=()=>{dialog.close();dialog.remove();printFrames.delete(dialog);if(opener?.isConnected)opener.focus();};dialog.querySelector('[data-preview-close]').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.showModal();
  const d=frame.contentDocument,html=consentHTML(doc),identity=consentPageIdentity(doc),button=dialog.querySelector('[data-preview-print]');
  frame.onload=async()=>{try{d.body.innerHTML=html;d.body.getBoundingClientRect();if(d.fonts)await d.fonts.ready;if(!dialog.isConnected)return;d.body.replaceChildren();let count;if(doc.body.annotations){d.body.innerHTML=g.ConsentInk.pagesHTML(doc,svg);await Promise.all([...d.images].map(img=>img.decode()));count=doc.body.annotations.pages.length;}else count=g.ConsentPagination.paginate(d,html,identity);dialog.querySelector('[role=status]').textContent='A4 · 총 '+count+'쪽 · 인쇄 설정: 배율 100%, 머리글·바닥글 해제';const zoom=dialog.querySelector('[data-preview-zoom]'),resize=()=>g.ConsentPagination.zoom(d,zoom.value);zoom.onchange=resize;frame.contentWindow.addEventListener('resize',resize);resize();button.disabled=false;button.onclick=()=>{frame.contentWindow.focus();frame.contentWindow.print();};}catch(e){dialog.querySelector('[role=status]').textContent='미리보기를 만들지 못했습니다. '+e.message;}};
  d.open();d.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>'+esc(consentPrintTitle(doc))+'</title><link rel="stylesheet" href="'+esc(document.querySelector('link[href*="clinic-support.css"]')?.href||new URL('clinic-support.css',document.baseURI).href)+'"><link rel="stylesheet" href="'+esc(document.querySelector('link[href*="consent-ink.css"]')?.href||new URL('consent-ink.css',document.baseURI).href)+'"></head><body class="su-print su-paged-print"></body></html>');d.close();
 }

 function rememberSchedule(){const wrap=root.querySelector('.su-timetable-wrap');if(wrap?.dataset.viewKey)schedulePositions.set(wrap.dataset.viewKey,{top:wrap.scrollTop,left:wrap.scrollLeft});}
 function updateResourceFilter(){const ids=new Set(bookingSchedule(date,resources,bookings,{kind:bookingKind,includeInactive}).columns.filter(r=>!r.deleted).map(r=>r.id));if(resourceFilter&&!ids.has(resourceFilter))resourceFilter='';const select=root.querySelector('[data-filter=resource]');if(select){const options='<option value="">전체 시설·장비</option>'+resources.filter(r=>ids.has(r.id)&&!r.deleted).map(r=>'<option value="'+esc(r.id)+'"'+(r.id===resourceFilter?' selected':'')+'>'+esc(r.name)+(r.active?'':' · 사용 중지')+'</option>').join('');if(select.innerHTML!==options)select.innerHTML=options;select.value=resourceFilter;}}
 function bookingStaffOptions(){const all=new Map(members.map(m=>[m.userId,m.displayName||m.email]));for(const b of bookings)for(const [i,id] of (b.body.staffIds||[]).entries())if(!all.has(id))all.set(id,(b.body.staffNames||[])[i]||'기존 담당자');if(bookingStaff&&!all.has(bookingStaff)){const old=Array.from(root.querySelector('[data-booking-staff]')?.options||[]).find(o=>o.value===bookingStaff);all.set(bookingStaff,(old?.textContent||'선택한 담당자').replace(/ · 현재 목록에 없음$/,'')+' · 현재 목록에 없음');}return '<option value="">전체 담당자</option>'+Array.from(all).map(([id,name])=>'<option value="'+esc(id)+'"'+(bookingStaff===id?' selected':'')+'>'+esc(name)+'</option>').join('');}
 function updateStaffFilter(){const select=root.querySelector('[data-booking-staff]');if(!select)return;const html=bookingStaffOptions();if(select.innerHTML!==html)select.innerHTML=html;select.value=bookingStaff;}
 function syncFilterControls(){const secondary=root.querySelector('[data-secondary-filters]'),toggle=root.querySelector('[data-act=toggle-booking-filters]'),chips=root.querySelector('[data-active-filters]');if(secondary)secondary.hidden=!filtersOpen;const entries=[bookingKind&&['kind',resourceKinds.find(([k])=>k===bookingKind)?.[1]||'종류'],bookingQuery.trim()&&['query','검색: '+bookingQuery.trim()],bookingStaff&&['staff','담당자: '+(Array.from(root.querySelector('[data-booking-staff]')?.options||[]).find(o=>o.value===bookingStaff)?.textContent||'선택됨')],includeInactive&&['inactive','사용 중지 포함']].filter(Boolean);if(toggle){toggle.setAttribute('aria-expanded',String(filtersOpen));toggle.textContent='필터'+(entries.length?' '+entries.length:'');}if(chips)chips.innerHTML=entries.map(([key,label])=>'<button type="button" data-clear-filter="'+key+'" aria-label="'+esc(label)+' 필터 해제">'+esc(label)+' ×</button>').join('');}
 function searchControls(){return '<div class="su-booking-search"><input type="search" data-booking-query aria-label="예약 검색" placeholder="환자명·수술/검사명 검색" value="'+esc(bookingQuery)+'"><select data-booking-staff aria-label="담당자 필터">'+bookingStaffOptions()+'</select><button type="button" data-act="clear-booking-search">검색 초기화</button></div>';}
 function bookingModel(){return bookingSchedule(date,resources,bookings,{kind:bookingKind,resourceId:resourceFilter,includeInactive,query:bookingQuery,staffId:bookingStaff});}
 function viewHTML(model){if(bookingsComplete&&!bookingCatalogConfirmed&&!bookings.length)return '<p class="su-small" role="status">이 날짜에 등록된 예약이 없습니다.</p>';if(bookingsComplete&&!resources.length&&!bookings.length)return '<div class="su-resource-empty"><h3>사용할 시설·장비를 등록하세요</h3><p>수술실·초음파실·장비를 등록하면 예약 시간표를 사용할 수 있습니다.</p>'+(canEdit()?'<button type="button" class="su-primary" data-act="resources">시설·장비 등록</button>':'<p>시설 관리 권한이 있는 직원에게 등록을 요청해주세요.</p>')+'</div>';return (!bookingsComplete?'<p class="su-warning">일부 예약을 불러오지 못했습니다. 새로고침 후 확인하세요.</p>':'')+(viewMode==='list'?bookingListHTML(model):(model.totalCount>0&&!model.count?'<p class="su-filter-empty" role="status">검색·필터 조건에 맞는 예약이 없습니다. 숨겨진 예약 시간은 계속 점유로 표시됩니다.</p>':'')+timetableHTML(date,model,{editable:canEdit(),complete:bookingsComplete}))+(model.columns.some(r=>r.placeholder)&&canEdit()?'<p class="su-small">시설 설정에서 공간·장비를 추가하세요.</p>':'')+(model.cancelled.length?'<details class="su-cancelled-list"><summary>취소된 예약 '+model.cancelled.length+'건</summary>'+model.cancelled.map(x=>'<button class="su-booking su-cancelled" data-booking="'+esc(x.id)+'"><strong>'+esc(timeRange(x.startAt,x.endAt))+'</strong><span><b>'+esc(x.body.patientName||'환자 미연결')+'</b> · '+esc(x.body.title)+'</span></button>').join('')+'</details>':'');}
 function boardMessage(){
  const message=[!bookingCatalogConfirmed&&bookingBoardRefresh?.facilitiesPending?'시설·장비 목록을 확인 중입니다.':'',staleBooking?'열어 둔 예약이 다른 곳에서 변경됐습니다. 작성 중인 입력은 유지됩니다. 최신 예약을 확인하세요.':'',syncMessage].filter(Boolean).join(' ');
  const n=root.querySelector('[data-sync-message]');if(n)n.textContent=message;
  const ps=root.querySelector('[data-panel-sync]');if(ps)ps.textContent=message;
  const latest=root.querySelector('[data-act=latest-booking]');if(latest)latest.hidden=!staleBooking;
  const f=root.querySelector('[data-booking-feedback]'),panelRetry=root.querySelector('[data-panel-reload]');
  if(f)f.textContent=feedback;
  const host=panelRetry||f;
  if(host){
   const existing=host.querySelector('[data-act=reload-saved]');
   if(savedReloadDate&&!existing){
    const retry=document.createElement('button');retry.type='button';retry.dataset.act='reload-saved';retry.textContent='목록 다시 불러오기';host.append(retry);
   }else if(!savedReloadDate&&existing){
    const restoreFocus=existing===document.activeElement;
    existing.remove();
    if(restoreFocus)(root.querySelector('[data-booking-form] [name=title]:not(:disabled)')||root.querySelector('[data-act=refresh]'))?.focus({preventScroll:true});
   }
  }
  const checked=root.querySelector('[data-last-checked]');if(checked)checked.textContent=lastChecked?'최근 확인 '+lastChecked:'';
 }
 function renderBookingView(){const host=root.querySelector('[data-booking-view]');if(!host)return;const active=document.activeElement,inside=host.contains(active),focus=inside?{id:active.closest('[data-booking]')?.dataset.booking,resource:active.closest('[data-schedule-resource]')?.dataset.scheduleResource||active.dataset.slotResource,hour:active.dataset.slotHour,top:parseFloat(active.style?.top)||0}:null;updateResourceFilter();updateStaffFilter();rememberSchedule();const listTop=host.querySelector('.su-day-list')?.scrollTop||0,model=bookingModel();host.innerHTML=viewHTML(model);if(host.querySelector('.su-day-list'))host.querySelector('.su-day-list').scrollTop=listTop;const count=root.querySelector('.su-schedule-count');if(count)count.textContent=model.count===model.totalCount?'예약 '+model.count+'건':'전체 '+model.totalCount+'건 중 '+model.count+'건 표시';root.querySelectorAll('[data-booking-view-mode]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.bookingViewMode===viewMode)));const wrap=root.querySelector('.su-timetable-wrap');if(wrap){wrap.dataset.viewKey=date+'|'+bookingKind+'|'+resourceFilter;const saved=schedulePositions.get(wrap.dataset.viewKey);if(saved){wrap.scrollTop=saved.top;wrap.scrollLeft=saved.left;}else{const first=Math.min(...model.periods.flat().map(x=>Math.max(0,(x.start-model.start)/3600000)));wrap.scrollTop=Math.max(0,(date===day()?Number(local(new Date()).slice(11,13))-1:Number.isFinite(first)?first-1:8)*96);}}if(lastSaved&&lastSaved.until>Date.now())for(const n of root.querySelectorAll('[data-booking]'))if(n.dataset.booking===lastSaved.id)n.classList.add('su-saved-booking');syncFilterControls();if(focus){let target=Array.from(host.querySelectorAll('[data-booking]')).find(n=>n.dataset.booking===focus.id&&(!focus.resource||n.closest('[data-schedule-resource]')?.dataset.scheduleResource===focus.resource));if(!target&&focus.hour!==undefined)target=Array.from(host.querySelectorAll('[data-slot-hour]')).find(n=>n.dataset.slotHour===focus.hour&&n.dataset.slotResource===focus.resource);if(!target&&focus.resource)target=Array.from(host.querySelectorAll('.su-time-booking,.su-half-slot')).filter(n=>(n.closest('[data-schedule-resource]')?.dataset.scheduleResource||n.dataset.slotResource)===focus.resource).sort((a,b)=>Math.abs((parseFloat(a.style.top)||0)-focus.top)-Math.abs((parseFloat(b.style.top)||0)-focus.top))[0];target=target||host.querySelector('.su-timetable-wrap')||root.querySelector('[data-booking-view-mode]');target?.focus({preventScroll:true});if(panelFocus===active)panelFocus=target;}boardMessage();}
 const bookingDayCaption=()=>new Date(date+'T12:00:00+09:00').toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',weekday:'long'})+(date===day()?' · 오늘':'');
 function listBookings(){
  rememberSchedule();panelOpen=false;root.classList.remove('su-panel-open');updateResourceFilter();
  if(resourceFilter&&!resources.some(r=>r.id===resourceFilter&&!r.deleted&&(!bookingKind||r.kind===bookingKind)))resourceFilter='';
  const model=bookingModel(),visibleIds=new Set(model.columns.map(r=>r.id)),filteredResources=resources.filter(r=>!r.deleted&&visibleIds.has(r.id)&&(!bookingKind||r.kind===bookingKind));
  pane().innerHTML='<div class="su-booking-controls"><div class="su-booking-toolbar su-toolbar"><div class="su-date-nav"><button data-day="-1" aria-label="이전 날">‹</button><input type="date" aria-label="예약일" data-filter="day" value="'+date+'"><button data-day="1" aria-label="다음 날">›</button><button data-act="today">오늘</button><span class="su-date-caption">'+esc(bookingDayCaption())+'</span></div><select data-filter="resource" aria-label="시설·장비"><option value="">전체 시설·장비</option>'+filteredResources.map(x=>'<option value="'+esc(x.id)+'"'+(resourceFilter===x.id?' selected':'')+'>'+esc(x.name)+(x.active?'':' · 사용 중지')+'</option>').join('')+'</select>'+(canEdit()?'<button data-act="resources">시설 설정</button>':'')+'</div><div class="su-actions su-booking-actions"><button data-act="refresh">새로고침</button>'+(canEdit()?'<button class="su-primary" data-act="new">새 예약</button>':'')+'</div></div><div class="su-schedule-summary"><button type="button" data-act="toggle-booking-filters" aria-expanded="'+filtersOpen+'">필터</button><span class="su-schedule-count">예약 '+model.count+'건</span><div class="su-view-switch" role="group" aria-label="예약 보기"><button type="button" data-booking-view-mode="timetable" aria-pressed="'+(viewMode==='timetable')+'">시간표</button><button type="button" data-booking-view-mode="list" aria-pressed="'+(viewMode==='list')+'">당일 목록</button></div>'+'<button data-act="current-hour"'+(date!==day()?' hidden':'')+'>현재 시간</button>'+'</div><div data-secondary-filters class="su-secondary-filters"'+(filtersOpen?'':' hidden')+'>'+ '<div class="su-kind-filters" role="group" aria-label="예약 종류">'+[['','전체'],...resourceKinds.filter(([k])=>k!=='other'||resources.some(r=>r.kind==='other'&&!r.deleted))].map(([k,l])=>'<button type="button" data-booking-kind="'+k+'" aria-pressed="'+(bookingKind===k)+'">'+l+'</button>').join('')+'</div>' +searchControls()+'<label class="su-check su-inactive-toggle"><input type="checkbox" data-filter="inactive"'+(includeInactive?' checked':'')+'>사용 중지 포함</label></div><div data-active-filters class="su-active-filters"></div>'+ '<p class="su-success" data-booking-feedback role="status" aria-live="polite"></p><div class="su-sync-status"><span data-sync-message role="status" aria-live="polite"></span><small data-last-checked></small><span data-booking-member-status role="status"></span></div>'+'<div class="su-booking-workspace"><div data-booking-view></div><div data-booking-panel-host></div></div>';
  renderBookingView();
 }
 function layoutBookingPanel(){if(!panelOpen)return;const host=root.querySelector('[data-booking-panel-host]'),panel=root.querySelector('.su-booking-panel');if(!host||!panel)return;const mobile=g.matchMedia('(max-width:650px)').matches;panel.setAttribute('role',mobile?'dialog':'region');if(mobile)panel.setAttribute('aria-modal','true');else panel.removeAttribute('aria-modal');if(g.matchMedia('(min-width:1001px)').matches){const top=Math.max(12,host.getBoundingClientRect().top),height=Math.min(800,Math.max(180,g.innerHeight-top-12));host.style.height=height+'px';}else host.style.removeProperty('height');}
 function focusResource(id){const wrap=root.querySelector('.su-timetable-wrap'),lane=Array.from(root.querySelectorAll('.su-time-lane')).find(n=>n.dataset.scheduleResource===id);if(wrap&&lane)wrap.scrollLeft=Math.max(0,lane.offsetLeft-64);}
 function focusSaved(){if(!lastSaved)return;const wrap=root.querySelector('.su-timetable-wrap');if(wrap){wrap.scrollTop=Math.max(0,(Date.parse(lastSaved.startAt)-Date.parse(date+'T00:00:00+09:00'))/60000*1.6-96);focusResource(lastSaved.resourceId);}const n=Array.from(root.querySelectorAll('[data-booking]')).find(n=>n.dataset.booking===lastSaved.id);if(n)n.focus({preventScroll:true});}
 function bookingTimeInput(form){
  const day=form.querySelector('[data-time-date]'),start=form.querySelector('[data-time-start]'),duration=form.querySelector('[data-time-duration]');
  if(!validDay(day.value)||!start.value||!start.validity.valid||!duration.value||!duration.validity.valid)return null;
  const begin=day.value+'T'+start.value,stamp=Date.parse(begin+':00+09:00'),minutes=duration.valueAsNumber;
  if(!Number.isFinite(stamp)||!Number.isInteger(minutes)||minutes<1||minutes>10080)return null;
  const end=local(new Date(stamp+minutes*60000));
  return {start:begin,end,minutes};
 }
 function selectionFromForm(){
  const form=root.querySelector('[data-booking-form]');
  if(!form||!bookingTimeInput(form))return null;
  const f=new FormData(form);
  return {id:booking?.id||'',startAt:f.get('startAt')+':00+09:00',endAt:f.get('endAt')+':00+09:00',resourceIds:f.getAll('resourceIds'),staffIds:f.getAll('staffIds')};
 }
 function conflictReasons(selection,b,resources,members){const resourceIds=(b.body.resourceIds||[]).filter(id=>(selection.resourceIds||[]).includes(id)),staffIds=(b.body.staffIds||[]).filter(id=>(selection.staffIds||[]).includes(id));return [...resourceIds.map(id=>(resources.find(r=>r.id===id)?.name||(b.body.resources||[]).find(r=>r.id===id)?.name||'시설·장비')+' 겹침'),...staffIds.map(id=>(members.find(m=>m.userId===id)?.displayName||(b.body.staffNames||[])[(b.body.staffIds||[]).indexOf(id)]||'담당자')+' 담당 일정 겹침')];}
 function conflictMessage(items,selection=selectionFromForm()){return '시간 겹침 '+items.length+'건: '+items.slice(0,3).map(b=>(selection?conflictReasons(selection,b,resources,members).join(' · ')+' / ':'')+timeRange(b.startAt,b.endAt)+' · '+(b.body.title||'예약')).join(' / ')+'. 시간·시설·담당자를 확인하세요.';}
 function bookingSelectionKey(selection){
  return JSON.stringify([selection.id,selection.startAt,selection.endAt,[...selection.resourceIds].sort(),[...selection.staffIds].sort()]);
 }
 function bookingTimeButton(selection,start){
  const button=document.createElement('button');
  button.type='button';button.dataset.act='use-booking-time';button.dataset.start=start;
  button.dataset.selection=bookingSelectionKey(selection);button.className='su-booking-suggested-time';
  const end=Date.parse(start)+Date.parse(selection.endAt)-Date.parse(selection.startAt);
  const from=local(start).replace('T',' '),to=local(end).replace('T',' ');
  button.textContent='추천 시간 적용 · '+from+' ~ '+(from.slice(0,10)===to.slice(0,10)?to.slice(11):to);
  return button;
 }
 function addNextDaySearch(node,day){
  node.insertAdjacentHTML('beforeend','<div data-booking-next-day="'+esc(day)+'"><button type="button" data-act="find-next-booking-time">다음 날 빈 시간 찾기 · '+esc(day)+'</button><p data-booking-next-day-status></p></div>');
  return node.lastElementChild;
 }
 function paintConflicts(selection,result,keepNextDay=false){
  const node=root.querySelector('[data-booking-conflicts]');
  if(!node)return;
  conflictItems=result?.conflicts||[];
  checkedBookingSelection=selection&&result?bookingSelectionKey(selection):'';
  const nextDay=keepNextDay?node.querySelector('[data-booking-next-day]'):null;
  for(const child of [...node.childNodes])if(child!==nextDay)child.remove();
  if(conflictItems.length){
   node.insertAdjacentHTML('afterbegin','<b>시간 겹침 '+conflictItems.length+'건</b>'+conflictItems.slice(0,5).map((b,i)=>'<div><p>'+esc(conflictReasons(selection,b,resources,members).join(' · '))+'<br>'+esc(timeRange(b.startAt,b.endAt)+' · '+(b.body.title||'예약'))+'</p><button type="button" data-conflict-preview="'+i+'">해당 예약 확인</button></div>').join(''));
   if(!selection.resourceIds.some(id=>bookingFacilityStatus(resources.find(r=>r.id===id)))){
    if(result.suggestedStart)node.insertBefore(bookingTimeButton(selection,result.suggestedStart),nextDay);
    if(!nextDay)addNextDaySearch(node,shiftDay(local(selection.startAt).slice(0,10),1));
   }else nextDay?.remove();
  }else{
   if(nextDay&&!node.closest('form').dataset.bookingSearchDay)nextDay.remove();
   node.prepend(!result?'예약 날짜·시작 시각·소요시간을 확인하세요.':result.complete?'시간 겹침 없음':'일부 일정 조회 불완전 · 저장 시 최종 확인');
  }
  node.classList.toggle('su-conflict-found',!!conflictItems.length);
  g.ClinicWorkflowState?.setState(node,conflictItems.length?'error':!result?.complete?'attention':'neutral');
 }
 const readBookingDay=(day,signal)=>request('bookings?day='+day,'GET',undefined,signal);
 function selectionAtBookingTime(selection,start){
  const duration=Date.parse(selection.endAt)-Date.parse(selection.startAt);
  return {...selection,startAt:start,endAt:new Date(Date.parse(start)+duration).toISOString()};
 }
 async function nextDayBookingOpening(selection,day,readDay){
  const start=Date.parse(day+'T00:00:00+09:00'),nextMidnight=start+86400000;
  const nextDay=await readDay(day);
  if(nextDay.truncated)return {message:'다음 날 일정을 모두 확인하지 못했습니다. 다시 조회해주세요.'};
  const nextSelection=selectionAtBookingTime(selection,new Date(start).toISOString());
  const find=(items,limit)=>nextBookingOpening(nextSelection,items,new Date(limit).toISOString(),true);
  let first=find(nextDay.items,nextMidnight);
  if(!first){
   const duration=Date.parse(nextSelection.endAt)-start,limit=nextMidnight+duration;
   const possible=find(nextDay.items,limit);
   if(possible&&Date.parse(possible)<nextMidnight){
    const dates=Array.from({length:Math.ceil(duration/86400000)},(_,i)=>shiftDay(day,i+1));
    const later=await Promise.all(dates.map(readDay));
    if(later.some(r=>r.truncated))return {message:'자정을 넘는 일정을 모두 확인하지 못했습니다. 다시 조회해주세요.'};
    const items=[...new Map([nextDay,...later].flatMap(r=>r.items).map(b=>[b.id,b])).values()];
    first=find(items,limit);
   }
  }
  if(first&&Date.parse(first)<nextMidnight)return {start:first};
  return {message:'다음 날에는 선택한 시설·장비와 담당자가 함께 가능한 시간이 없습니다.'};
 }
 function cancelNextTimeRead(){
  const read=nextTimeRead;
  if(!read)return;
  nextTimeRead=null;read.controller.abort();read.stopTrackingFocus();
  read.unlock();
  read.status.textContent='';
 }
 function recoverBookingFacilities(form,selection,{box,recoveryDay,mayMoveFocus}){
  const search=box?.querySelector('[data-act=find-next-booking-time]');
  const moveFocus=(search&&search===form.ownerDocument.activeElement)||mayMoveFocus?.();
  if(recoveryDay)form.dataset.bookingSearchDay=recoveryDay;
  cancelNextTimeRead();
  g.clearTimeout(preflightTimer);preflightEpoch++;
  form.querySelectorAll('[data-act=use-booking-time]').forEach(button=>button.remove());
  if(box){
   delete box.dataset.resumeBookingSearch;
   search.hidden=true;
   box.querySelector('[data-booking-next-day-status]').textContent=resources.some(r=>r.active&&!r.deleted)
    ?'선택한 시설·장비가 사용 중지됐거나 삭제됐습니다. 시설·장비를 다시 선택해주세요.':'';
  }
  refreshBookingOptions();
  clearBookingFacilityRefreshFailure(form);
  updateBookingFacilityWarning(form,selection);
  form.querySelector('[data-resource-options]').open=true;
  if(moveFocus)form.querySelector('[data-booking-resource-search]').focus();
 }
 function recoverQueuedBookingFacilities(items,read){
  const queued=read?.queuedBookingSearch;
  if(!queued||!canEdit()||cancelLock||saveLock||pendingBookingCreate||!Array.isArray(items))return;
  const {form,day}=queued;
  if(!form.isConnected||form.dataset.bookingSearchDay!==day)return;
  const selection=selectionFromForm();
  if(!selection?.resourceIds.some(id=>bookingFacilityStatus(items.find(r=>r.id===id))))return;
  const box=form.querySelector('[data-booking-next-day]'),search=box?.querySelector('[data-act=find-next-booking-time]');
  delete read.queuedBookingSearch;
  resources=items;
  recoverBookingFacilities(form,selection,{box,recoveryDay:day,mayMoveFocus:()=>search===form.ownerDocument.activeElement});
  renderBookingView();
 }
 function resumeQueuedBookingSearch({form,day}){
  if(!alive()||!form.isConnected||form.dataset.bookingSearchDay!==day)return;
  const box=form.querySelector('[data-booking-next-day]'),search=box?.querySelector('[data-act=find-next-booking-time]');
  if(box?.dataset.bookingNextDay===day&&search&&!search.hidden)void findNextBookingTime(search,false);
 }
 async function findNextBookingTime(button,moveFocus=true){
  const selection=selectionFromForm();
  if(!canEdit()||!selection||!button.isConnected||button.disabled||button.hidden||cancelLock||nextTimeRead)return;
  const box=button.closest('[data-booking-next-day]')||root.querySelector('[data-booking-next-day]');
  if(!box)return;
  const form=button.closest('[data-booking-form]'),doc=form.ownerDocument;
  const status=box.querySelector('[data-booking-next-day-status]');
  const choice=button.dataset.act==='use-booking-time'?button:null,key=bookingSelectionKey(selection);
  if(busy&&(choice||!pendingRead?.bookingList))return;
  if(choice&&choice.dataset.selection!==key)return;
  const search=box.querySelector('[data-act=find-next-booking-time]');
  const old=box.querySelector('[data-act=use-booking-time]');
  if(!choice)old?.remove();
  const selectedDate=local(selection.startAt).slice(0,10);
  const day=choice?local(choice.dataset.start).slice(0,10):box.dataset.bookingNextDay;
  const nextDay=box.contains(button);
  delete box.dataset.resumeBookingSearch;
  if(!choice)form.dataset.bookingSearchDay=day;
  if(busy){
   pendingRead.queuedBookingSearch={form,day};
   const message='예약 목록을 불러온 뒤 빈 시간을 확인합니다.';
   if(status.textContent!==message)status.textContent=message;
   return;
  }
  const verifySchedule=choice&&(nextDay||day>selectedDate);
  const controller=new AbortController(),pages=new Map(),choices=[...new Set([choice,choice&&old].filter(Boolean))];
  const unlock=()=>{search.removeAttribute('aria-disabled');choices.forEach(control=>control.disabled=false);};
  let focusStayed=doc.activeElement===button||doc.activeElement===doc.body,focusTarget=null;
  const trackFocus=e=>{if(e.target!==button&&e.target!==doc.body)focusStayed=false;};
  doc.addEventListener('focusin',trackFocus);
  const stopTrackingFocus=()=>doc.removeEventListener('focusin',trackFocus);
  const mayMoveFocus=()=>moveFocus&&focusStayed&&doc.hasFocus()&&(doc.activeElement===button||doc.activeElement===doc.body);
  const read={controller,unlock,status,stopTrackingFocus,mayMoveFocus,box,recoveryDay:nextDay?day:''};nextTimeRead=read;
  const readDay=day=>{
   if(controller.signal.aborted)throw controller.signal.reason;
   if(!pages.has(day))pages.set(day,readBookingDay(day,controller.signal));
   return pages.get(day);
  };
  const current=()=>{
   const latest=selectionFromForm();
   return nextTimeRead===read&&alive()&&canEdit()&&!cancelLock&&box.isConnected&&latest&&bookingSelectionKey(latest)===key;
  };
  const retryChoice=message=>{
   status.textContent=message;
   choice.textContent=choice.textContent.replace('추천 시간 적용','추천 시간 다시 확인');
   focusTarget=choice;
  };
  // Keep the search in the tab order while the in-flight read blocks repeat activation.
  search.setAttribute('aria-disabled','true');
  choices.forEach(control=>control.disabled=true);
  status.textContent=choice?'추천 시간의 시설·장비와 일정을 확인하는 중…':'선택한 시설·장비의 최신 상태를 확인하는 중…';
  let overlapped=false;
  try{
   // Rechecking an existing suggestion can overlap its facility read. A new search waits for the catalog.
   const scheduleRead=verifySchedule?Promise.allSettled([checkSelection(selectionAtBookingTime(selection,choice.dataset.start),readDay)]):null;
   let available;
   try{available=(await request('resources','GET',undefined,controller.signal))?.items;}catch{}
   if(!current())return;
   if(!Array.isArray(available)){
    controller.abort();
    const message='시설·장비의 최신 상태를 불러오지 못했습니다. 다시 눌러 확인해주세요.';
    if(choice)retryChoice(message);
    else{status.textContent=message;focusTarget=search;}
    return;
   }
   const unavailable=selection.resourceIds.some(id=>bookingFacilityStatus(available.find(r=>r.id===id)));
   if(unavailable||!available.some(r=>r.active&&!r.deleted)){
    refreshEpoch++;
    resources=available;
    recoverBookingFacilities(form,selection,read);
    if(root.querySelector('[data-booking-view]'))renderBookingView();
    return;
   }
   if(scheduleRead){
    const [schedule]=await scheduleRead;
    if(!current())return;
    if(schedule.status==='rejected')throw schedule.reason;
    if(!schedule.value?.complete){retryChoice('추천 시간의 일정을 모두 확인하지 못했습니다. 다시 눌러 확인해주세요.');return;}
    if(schedule.value.conflicts.length){
     overlapped=true;choice.remove();old?.remove();
     status.textContent='추천 시간이 겹쳐 새 시간을 찾는 중…';
    }
   }
   if(choice&&!overlapped){setBookingTime(choice.dataset.start,mayMoveFocus());return;}
   if(!overlapped)status.textContent='다음 날 일정을 확인하는 중…';
   const result=await nextDayBookingOpening(selection,day,readDay);
   if(!current())return;
   status.textContent=overlapped?'이전 추천 시간이 겹칩니다. '+(result.start?'새 추천 시간을 확인해주세요.':result.message):result.message||'';
   if(result.start){
    focusTarget=bookingTimeButton(selection,result.start);
    box.append(focusTarget);
   }else focusTarget=search;
  }catch{
   if(current()){
    if(choice&&!overlapped)retryChoice('추천 시간의 최신 일정을 불러오지 못했습니다. 다시 눌러 확인해주세요.');
    else{status.textContent='다음 날 일정을 불러오지 못했습니다. 다시 시도해주세요.';focusTarget=search;}
   }
  }finally{
   if(nextTimeRead===read){
    nextTimeRead=null;stopTrackingFocus();unlock();
    if(focusTarget?.isConnected&&mayMoveFocus())focusTarget.focus();
   }
  }
 }
 function setBookingTime(start,moveFocus){
  const form=root.querySelector('[data-booking-form]'),[dateValue,startValue]=local(start).split('T');
  delete form.dataset.bookingSearchDay;
  form.querySelector('[data-time-date]').value=dateValue;
  const startInput=form.querySelector('[data-time-start]');
  startInput.value=startValue;
  syncCompactTime();syncBookingDirty();
  if(moveFocus)startInput.focus({preventScroll:true});
 }
 function applyBookingTime(button){
  if(!busy&&!cancelLock)void findNextBookingTime(button);
 }
 function showConflict(index){const b=conflictItems[index],node=root.querySelector('[data-conflict-details]');if(!b||!node)return;node.innerHTML='<div class="su-latest-preview"><h4>겹치는 예약</h4><p>'+esc(timeRange(b.startAt,b.endAt))+'</p><p>'+esc(b.body.patientName||'환자 미연결')+' · '+esc(b.body.title)+'</p><p>담당자 '+esc((b.body.staffNames||[]).join(' · ')||'미지정')+'</p><button type="button" data-act="close-conflict">확인 닫기</button><small>작성 중인 입력은 유지됩니다.</small></div>';}
 async function checkSelection(selection,readDay=readBookingDay){
  const st=Date.parse(selection.startAt),en=Date.parse(selection.endAt);
  if(!Number.isFinite(st)||!Number.isFinite(en)||en<=st||en-st>7*86400000)return null;
  const days=[];
  for(let d=local(st).slice(0,10),last=local(en-1).slice(0,10);days.length<8;d=shiftDay(d,1)){
   days.push(d);
   if(d===last)break;
  }
  const result=await Promise.all(days.map(d=>readDay(d)));
  const complete=result.every(r=>!r.truncated);
  const items=[...new Map(result.flatMap(r=>r.items).map(b=>[b.id,b])).values()];
  const conflicts=bookingConflicts(selection,items);
  const suggestedStart=complete&&conflicts.length?nextBookingOpening(selection,items,shiftDay(days.at(-1),1)+'T00:00:00+09:00'):'';
  return {complete,conflicts,suggestedStart};
 }
 function schedulePreflight(keepNextDay=false,resumeNextDay=false){
  if(!alive()||!panelOpen||!canEdit()||!booking||booking.status==='cancelled')return;
  g.clearTimeout(preflightTimer);
  const token=++preflightEpoch,form=root.querySelector('[data-booking-form]'),selection=selectionFromForm(),key=JSON.stringify(selection),node=root.querySelector('[data-booking-conflicts]');
  if(!node)return;
  if(!selection){cancelNextTimeRead();paintConflicts(null,null);return;}
  const enteredDay=form.querySelector('[data-time-date]').value;
  if(form.dataset.bookingSearchDay&&shiftDay(enteredDay,1)!==form.dataset.bookingSearchDay)delete form.dataset.bookingSearchDay;
  const searchDay=form.dataset.bookingSearchDay;
  const canResume=searchDay&&selection.resourceIds.length&&!selection.resourceIds.some(id=>bookingFacilityStatus(resources.find(r=>r.id===id)));
  const existing=node.querySelector('[data-booking-next-day]');
  let nextDay=keepNextDay||canResume&&existing?.dataset.bookingNextDay===searchDay?existing:null;
  if(!keepNextDay){
   cancelNextTimeRead();
   if(nextDay){
    delete nextDay.dataset.resumeBookingSearch;
    nextDay.querySelector('[data-act=use-booking-time]')?.remove();
    nextDay.querySelector('[data-act=find-next-booking-time]').hidden=false;
    nextDay.querySelector('[data-booking-next-day-status]').textContent='';
   }
  }
  const notice=text=>{
   for(const child of [...node.childNodes])if(child!==nextDay)child.remove();
   node.prepend(text);
  };
  updateBookingFacilityWarning(form,selection);
  const localHits=bookingConflicts(selection,bookings);
  notice(localHits.length?conflictMessage(localHits):'시간 겹침 확인 중…');
  if(canResume&&!nextDay)nextDay=addNextDaySearch(node,searchDay);
  if(canResume&&resumeNextDay)nextDay.dataset.resumeBookingSearch='true';
  preflightTimer=g.setTimeout(async()=>{
   if(!alive()||token!==preflightEpoch||!form.isConnected)return;
   if(nextDay?.dataset.resumeBookingSearch)void findNextBookingTime(nextDay.querySelector('[data-act=find-next-booking-time]'),false);
   try{
    const r=await checkSelection(selection);
    if(!alive()||token!==preflightEpoch||!form.isConnected||JSON.stringify(selectionFromForm())!==key)return;
    paintConflicts(selection,r,!!nextDay);
   }catch(e){if(alive()&&token===preflightEpoch&&form.isConnected)notice('일정 사전 확인 불가 · 저장 시 최종 확인');}
  },250);
 }
 function bookingVisible(){return mode==='bookings'&&alive()&&root.isConnected&&!document.hidden&&root.getClientRects().length>0;}
 async function readBookingCatalog(signal){
  const page=await request('resources','GET',undefined,signal);
  if(!Array.isArray(page?.items))throw Error('시설·장비 목록을 불러오지 못했습니다.');
  return page;
 }
 async function readBookingPage(target,signal){
  const page=await readBookingDay(target,signal);
  if(!Array.isArray(page?.items))throw Error('예약 목록을 불러오지 못했습니다.');
  return page;
 }
 function readBookingBoard(target,signal,{onCatalog}={}){
  void loadBookingMembers();
  const catalog=readBookingCatalog(signal).then(page=>{onCatalog?.(page);return page;});
  return Promise.all([catalog,readBookingPage(target,signal)]);
 }
 function checkedBookingOccupancy(selection,items){
  return JSON.stringify(bookingConflicts(selection,items).map(b=>[
   b.id,Date.parse(b.startAt),Date.parse(b.endAt),
   selection.resourceIds.filter(id=>b.body.resourceIds?.includes(id)).sort(),
   selection.staffIds.filter(id=>b.body.staffIds?.includes(id)).sort()
  ]).sort((a,b)=>a[0].localeCompare(b[0])));
 }
 function bookingRefreshFailureMessage(){
  const {facilities,bookings}=bookingRefreshFailures;
  const failureLabel=source=>source==='manual'?'조회 실패':'자동 갱신 실패';
  const bookingFailure=bookings?'예약 목록 '+failureLabel(bookings):'';
  const facilityFailure=facilities?'시설·장비 목록 '+failureLabel(facilities):'';
  if(bookingFailure&&facilityFailure)return bookingFailure+' · '+facilityFailure+'. 기존 일정과 시설 목록을 표시 중입니다. 새로고침해주세요.';
  if(facilityFailure)return facilityFailure+(bookingCatalogConfirmed?' · 기존 시설 목록을 표시 중입니다.':'')+' 새로고침해주세요.';
  if(bookingFailure)return bookingFailure+' · 기존 일정을 표시 중입니다. 새로고침해주세요.';
  return '';
 }
 function updateBookingBoard(target,[resourcePage,bookingPage],{keepSavedReload=false}={}){
  if(resourcePage!==null&&!Array.isArray(resourcePage?.items))throw Error('시설·장비 목록을 불러오지 못했습니다.');
  const latestResources=resourcePage?.items||resources;
  const form=panelOpen?root.querySelector('[data-booking-form]'):null;
  const selection=form&&!saveLock&&!pendingBookingCreate?selectionFromForm():null;
  const latest=bookingPage?[...new Map(bookingPage.items.map(b=>[b.id,b])).values()]:bookings;
  const complete=bookingPage?!bookingPage.truncated:bookingsComplete;
  const changed=target!==displayedBookingDate||!!resourcePage&&!bookingCatalogConfirmed||JSON.stringify([resources,bookings,bookingsComplete])!==JSON.stringify([latestResources,latest,complete]);
  const selectedUnavailable=resourcePage&&selection?.resourceIds.some(id=>bookingFacilityStatus(latestResources.find(r=>r.id===id)));
  const interruptedRead=selectedUnavailable&&canEdit()&&!cancelLock?nextTimeRead:null;
  let recheck=false,keepNextDay=false;
  if(changed&&selection){
   // Comparing occupancy ignores edits that cannot change the available hours.
   const midnight=Date.parse(target+'T00:00:00+09:00');
   const covers=value=>Date.parse(value.startAt)<midnight+86400000&&Date.parse(value.endAt)>midnight;
   const checkedKey=bookingSelectionKey(selection);
   const changedWindow=(value,previous)=>checkedBookingOccupancy(value,previous.filter(covers))!==checkedBookingOccupancy(value,latest)||(complete!==bookingsComplete&&covers(value));
   const facilityStatus=(items,id)=>bookingFacilityStatus(items.find(r=>r.id===id));
   const facilityChanged=resourcePage&&selection.resourceIds.some(id=>facilityStatus(resources,id)!==facilityStatus(latestResources,id));
   const proposedTimeChanges=button=>{
    if(!button||button.dataset.selection!==checkedKey)return false;
    const end=Date.parse(button.dataset.start)+Date.parse(selection.endAt)-Date.parse(selection.startAt);
    return changedWindow({...selection,startAt:button.dataset.start,endAt:new Date(end).toISOString()},[]);
   };
   const originalChanged=bookingPage&&changedWindow(selection,checkedBookingSelection===checkedKey?conflictItems:bookings);
   const nextChanged=bookingPage&&proposedTimeChanges(form.querySelector('[data-booking-next-day] [data-act=use-booking-time]'));
   const sameDayChanged=bookingPage&&proposedTimeChanges(form.querySelector('[data-booking-conflicts] > [data-act=use-booking-time]'));
   recheck=facilityChanged||originalChanged||nextChanged||sameDayChanged;
   keepNextDay=!facilityChanged&&!nextChanged;
  }
  date=displayedBookingDate=target;resources=latestResources;bookings=latest;bookingsComplete=complete;
  if(bookingPage){
   lastChecked=local(new Date()).slice(11);
   for(const notice of root.querySelectorAll('[data-booking-read-error]')){
    if(notice.dataset.bookingReadError!==target)continue;
    writeNotice(notice,'');
    notice.hidden=true;
    delete notice.dataset.bookingReadError;
   }
  }
  if(bookingPage&&form&&booking?.id){
   const midnight=Date.parse(target+'T00:00:00+09:00');
   const overlaps=Date.parse(booking.startAt)<midnight+86400000&&Date.parse(booking.endAt)>midnight;
   if(overlaps&&bookings.find(b=>b.id===booking.id)?.revision!==booking.revision)staleBooking=true;
  }
  const previousFailure=bookingRefreshFailureMessage();
  if(resourcePage){bookingCatalogConfirmed=true;bookingRefreshFailures.facilities=false;}
  if(bookingPage)bookingRefreshFailures.bookings=false;
  const updated=bookingPage?'일정이 갱신됐습니다.':'시설·장비 목록이 갱신됐습니다.';
  const failure=bookingRefreshFailureMessage();
  if(failure||previousFailure||changed||bookingPage)syncMessage=failure||(changed?updated+(form?' 작성 중인 입력은 유지됩니다.':''):'');
  if(bookingPage&&!root.querySelector('[data-booking-view]')){listBookings();bookingMemberStatus();}
  else if(changed&&root.querySelector('[data-booking-view]')){
   root.querySelector('[data-filter=day]').value=target;
   root.querySelector('.su-date-caption').textContent=bookingDayCaption();
   root.querySelector('[data-act=current-hour]').hidden=date!==day();
   renderBookingView();
  }
  if(interruptedRead)recoverBookingFacilities(form,selection,interruptedRead);
  else if(changed&&form){refreshBookingOptions();if(recheck)schedulePreflight(keepNextDay);}
  if(!keepSavedReload&&bookingPage&&savedReloadDate===target)savedReloadDate='';
  boardMessage();
  if(resourcePage)clearBookingFacilityRefreshFailure(form);
 }
 async function reloadBookingView(target,signal,{showBookingsEarly=false}={}){
  const token=++seq;
  const current=()=>alive()&&!signal?.aborted&&token===seq&&root.querySelector('[data-booking-view]');
  const listRead=pendingRead?.bookingList&&pendingRead.signal===signal?pendingRead:null;
  const onCatalog=listRead?catalog=>{if(current())recoverQueuedBookingFacilities(catalog.items,listRead);}:undefined;
  try{
   if(showBookingsEarly){
    const {facilities,schedule}=await refreshBookingLists(target,current,{signal,onCatalog,listRead});
    if(!current())return false;
    // The next-opening search can be queued while either list is still loading.
    if(facilities.page)onCatalog?.(facilities.page);
    if(schedule.error&&listRead)listRead.bookingReadError={target,error:schedule.error};
    if(schedule.error||facilities.error)throw schedule.error||facilities.error;
    if(savedReloadDate===target)savedReloadDate='';
    boardMessage();
   }else{
    const [catalog,schedule]=await readBookingBoard(target,signal,{onCatalog});
    if(!current())return false;
    onCatalog?.(catalog);
    updateBookingBoard(target,[catalog,schedule]);
   }
   refreshEpoch++;
   return true;
  }catch(e){if(current())throw e;return false;}
 }
 async function loadFirstBookingView(target,sequence,signal){
  const current=()=>alive()&&sequence===seq&&!signal?.aborted&&date===target;
  const schedule=await new Promise((resolve,reject)=>{
   const listRead=pendingRead?.signal===signal?pendingRead:null;
   void refreshBookingLists(target,current,{signal,listRead,onSchedule:resolve}).catch(reject);
  });
  if(current()&&schedule.error)throw schedule.error;
 }
 async function refreshBookingLists(target,current,{signal,onCatalog,listRead,onSchedule}={}){
  const refresh={current,facilitiesPending:true,repeatBookings};
  bookingBoardRefresh=refresh;
  if(listRead)listRead.bookingRefresh=refresh;
  const active=()=>bookingBoardRefresh===refresh&&current();
  const reportFailure=(part,error)=>{
   if(active()){
    bookingRefreshFailures[part]=signal?'manual':'auto';
    syncMessage=bookingRefreshFailureMessage();
    boardMessage();
   }
   return {error};
  };
  async function updateBookings(){
   try{
    const page=await readBookingPage(target,signal);
    if(active())updateBookingBoard(target,[null,page],{keepSavedReload:!!listRead});
    return {page};
   }catch(error){return reportFailure('bookings',error);}
  }
  void loadBookingMembers();
  let repeatedBookings=null;
  function repeatBookings(){
   // Focus, visibility and reopening the view may signal the same return.
   repeatedBookings??=firstBookings.then(()=>{if(active())return updateBookings();});
  }
  const catalog=readBookingCatalog(signal).then(page=>{
   if(active()){
    onCatalog?.(page);
    updateBookingBoard(root.querySelector('[data-booking-view]')?displayedBookingDate:target,[page,null]);
   }
   return {page};
  }).catch(error=>reportFailure('facilities',error)).finally(()=>{refresh.facilitiesPending=false;if(active())boardMessage();});
  const firstBookings=updateBookings();
  if(onSchedule)void firstBookings.then(onSchedule);
  try{
   const [facilities,initialSchedule]=await Promise.all([catalog,firstBookings]);
   const schedule=await repeatedBookings||initialSchedule;
   return {facilities,schedule};
  }finally{if(bookingBoardRefresh===refresh)bookingBoardRefresh=null;}
 }
 async function refreshBoard(returning=false){
  if(!bookingVisible()||!root.querySelector('[data-booking-view]'))return;
  const pending=bookingBoardRefresh;
  if(pending?.current()){
   if(returning&&pending.facilitiesPending&&!nextTimeRead&&!bookingFacilitiesRead)pending.repeatBookings();
   return;
  }
  if(busy||nextTimeRead||bookingFacilitiesRead||date!==displayedBookingDate)return;
  const token=++refreshEpoch,n=seq,target=date;
  await refreshBookingLists(target,()=>bookingVisible()&&token===refreshEpoch&&n===seq&&date===target&&!busy);
 }
 function closeBooking(){syncBookingDirty();if(busy)return;if(dirty&&!g.confirm('저장하지 않은 예약 입력을 버릴까요?'))return;cancelNextTimeRead();cancelBookingFacilitiesRead();lastBookingInput=bookingReturnInput=null;dirty=false;pendingBookingCreate=null;panelOpen=false;staleBooking=false;latestPreview=false;preflightEpoch++;g.clearTimeout(preflightTimer);const panelHost=root.querySelector('[data-booking-panel-host]');if(panelHost){panelHost.replaceChildren();panelHost.style.removeProperty('height');}root.classList.remove('su-panel-open');error('');boardMessage();if(panelFocus?.isConnected)panelFocus.focus();}
 function patientSummary(){const b=mode==='consents'?doc?.body:booking?.body,node=root.querySelector('[data-patient-selected]');if(!node||!b)return;if(mode==='consents'){const picker=root.querySelector('.su-patient .su-actions');if(picker)picker.hidden=!!b.patientId;const details=root.querySelector('[data-consent-patient]');if(details){details.querySelector('summary').textContent=b.patientId?'환자·보호자 정보 수정':'환자 직접 입력';if(!b.patientId&&b.patientName)details.open=true;}}if(mode==='bookings'){const picker=root.querySelector('.su-patient .su-actions');if(picker)picker.hidden=!!b.patientId;const manual=root.querySelector('[name=patientName]')?.closest('label');if(manual)manual.hidden=!!b.patientId;const details=root.querySelector('[data-manual-patient]');if(details){details.hidden=!!b.patientId;if(!b.patientId&&root.querySelector('[name=patientName]').value)details.open=true;}}const shown=mode==='consents'&&root.querySelector('[data-consent-form]')?readConsent():b;node.innerHTML=b.patientId?'<b>'+esc(shown.patientName||'연결된 환자')+'</b><span>'+esc([shown.chartNumber,shown.guardianName].filter(Boolean).join(' · '))+'</span><button type="button" data-act="patient-change">변경</button><button type="button" data-act="patient-unlink">연결 해제</button>':'';}
 function bookingSnapshot(){const f=root.querySelector('[data-booking-form]');if(!f)return '';const data=new FormData(f);return JSON.stringify({title:data.get('title')||'',patient:data.get('patientName')||'',patientId:booking?.body.patientId||'',start:f.querySelector('[data-time-date]')?.value+'T'+f.querySelector('[data-time-start]')?.value,duration:f.querySelector('[data-time-duration]')?.value,note:data.get('note')||'',resources:data.getAll('resourceIds').sort(),staff:data.getAll('staffIds').sort()});}
 function syncBookingDirty(){const f=root.querySelector('[data-booking-form]');if(!alive()||mode!=='bookings'||!panelOpen||!f||cancelLock||saveLock||f.dataset.saved==='true')return;dirty=!!pendingBookingCreate||bookingSnapshot()!==bookingBaseline;const save=f.querySelector('[type=submit]');if(save){save.disabled=!!booking?.id&&!dirty;save.textContent=pendingBookingCreate?'같은 요청 다시 저장':'예약 저장';}}
 const deferDirty=event=>{
  if(event.type==='input'&&event.target.matches('[data-patient-query]'))invalidatePatientSearch(event.target);
  if(mode==='bookings'){queueMicrotask(syncBookingDirty);return;}
  if(event.type==='input'&&event.target.closest('[data-consent-form]')){
   const field=event.target;
   consentInputEdits.set(field,(consentInputEdits.get(field)||0)+1);
  }
 };
 root.addEventListener('input',deferDirty);root.addEventListener('change',deferDirty);root.addEventListener('click',deferDirty);
 function openNextBooking(next){
  newDuration=next.minutes;
  const draft=bookingDraft(local(next.startAt).slice(0,10),0);
  draft.startAt=next.startAt;
  draft.body.resourceIds=next.resourceIds;
  draft.body.resources=next.resources;
  draft.continuing=true;
  recentStaff=next.staffIds;
  editBooking(draft);
  feedback='저장 완료 · 다음 환자의 예약을 입력하세요.';
  boardMessage();
 }
 function cancelBookingFacilitiesRead(){
  if(!bookingFacilitiesRead)return;
  const read=bookingFacilitiesRead;
  bookingFacilitiesRead=null;
  read.abort();
 }
 function clearBookingFacilityRefreshFailure(form){
  const status=form?.querySelector('[data-booking-resource-refresh-status][data-booking-resource-refresh-failed]');
  if(!status)return;
  status.removeAttribute('data-booking-resource-refresh-failed');
  status.hidden=true;status.textContent='';
 }
 async function reloadBookingFacilities(button){
  if(!alive()||!canEdit()||cancelLock||saveLock||pendingBookingCreate||button.hidden||bookingFacilitiesRead)return;
  const form=button.form,status=form.querySelector('[data-booking-resource-refresh-status]');
  const controller=new AbortController(),epoch=++refreshEpoch,sequence=seq;
  bookingFacilitiesRead=controller;
  const current=()=>bookingFacilitiesRead===controller&&alive()&&canEdit()&&form.isConnected&&epoch===refreshEpoch&&sequence===seq&&!cancelLock&&!saveLock;
  const loading='시설·장비 목록을 불러오는 중…';
  status.removeAttribute('data-booking-resource-refresh-failed');
  status.hidden=false;status.textContent=loading;
  button.setAttribute('aria-disabled','true');
  try{
   const result=await request('resources','GET',undefined,controller.signal);
   if(!current())return;
   if(!Array.isArray(result?.items))throw Error('시설·장비 목록 응답이 비어 있습니다.');
   const selection=selectionFromForm();
   const changed=selection?.resourceIds.some(id=>bookingFacilityStatus(resources.find(r=>r.id===id))!==bookingFacilityStatus(result.items.find(r=>r.id===id)));
   resources=result.items;
   bookingCatalogConfirmed=true;
   refreshBookingOptions();
   renderBookingView();
   if(changed)schedulePreflight(false,true);
   if(resources.some(r=>r.active&&!r.deleted))status.textContent='시설·장비 목록을 갱신했습니다.';
  }catch(error){
   if(current()){
    status.setAttribute('data-booking-resource-refresh-failed','');
    status.textContent=error?.status===401||error?.status===403?'시설·장비 목록을 조회할 권한을 확인해주세요.':'시설·장비 목록을 불러오지 못했습니다. 다시 시도해주세요.';
   }
  }finally{
   if(bookingFacilitiesRead===controller)bookingFacilitiesRead=null;
   button.removeAttribute('aria-disabled');
   if(status.textContent===loading){status.hidden=true;status.textContent='';}
  }
 }
 function bookingFacilityPicker(){
  const groups=[['selected','선택한 시설·장비'],...resourceKinds];
  return '<details class="su-selection" data-resource-options><summary data-resource-summary>시설·장비 선택</summary>'+
   '<input type="search" data-booking-resource-search aria-label="시설·장비 검색" placeholder="시설·장비 이름 검색">'+
   '<button type="button" data-act="show-available-booking-resources" hidden>사용 가능한 시설 모두 보기</button>'+
   '<div data-resource-choices>'+groups.map(([key,label])=>'<section data-booking-resource-group="'+key+'" hidden><h4>'+esc(label)+'</h4><div class="su-options"></div></section>').join('')+'</div>'+
   '<p class="su-small" data-booking-resource-empty role="status" hidden></p>'+
   '<button type="button" data-act="reload-booking-facilities" hidden>시설·장비 다시 불러오기</button>'+
   '<p class="su-small" data-booking-resource-refresh-status role="status" hidden></p></details>';
 }
 function bookingFacilityStatus(resource){
  return !resource?unknownBookingFacilityStatus:resource.deleted?'삭제됨':resource.active?'':'사용 중지';
 }
 const bookingFacilitySearchKey=value=>value.normalize('NFC').replace(/\s+/gu,'').toLowerCase();
 function syncBookingFacilities(form,initialIds){
  const host=form.querySelector('[data-resource-choices]');
  const searchInput=form.querySelector('[data-booking-resource-search]');
  const search=bookingFacilitySearchKey(searchInput.value);
  const options=new Map(Array.from(host.querySelectorAll('[name=resourceIds]')).map(n=>[n.value,n]));
  const selected=new Set(initialIds||Array.from(options.values()).filter(n=>n.checked).map(n=>n.value));
  const original=booking.id?booking.body.resourceIds:[];
  const remembered=new Map((booking.body.resources||[]).map(r=>[r.id,r]));
  const available=new Map(resources.map(r=>[r.id,r]));
  const active=resources.filter(r=>r.active&&!r.deleted);
  const ids=new Set([...active.map(r=>r.id),...original,...selected]);
  const groups=new Map(Array.from(host.children).map(group=>[group.dataset.bookingResourceGroup,{group,options:group.querySelector('.su-options'),rows:[],visible:0}]));
  const byName=id=>available.get(id)?.name||remembered.get(id)?.name||'기존 시설·장비';
  const focused=document.activeElement;
  for(const [id,input] of options)if(!ids.has(id))input.parentElement.remove();
  for(const id of Array.from(ids).sort((a,b)=>byName(a).localeCompare(byName(b),'ko'))){
   const resource=available.get(id),status=bookingFacilityStatus(resource),name=byName(id),checked=selected.has(id);
   const kind=resource?.kind||remembered.get(id)?.kind;
   const group=checked?groups.get('selected'):groups.get(kind)||groups.get('other');
   let input=options.get(id);
   if(!input){
    const label=document.createElement('label');label.className='su-check';
    input=document.createElement('input');input.type='checkbox';input.name='resourceIds';input.value=id;
    label.append(input,document.createElement('span'));
   }
   input.checked=checked;
   const label=input.parentElement,caption=label.lastElementChild;
   const display=name+(status?' · '+status:'');
   if(caption.textContent!==display)caption.textContent=display;
   label.hidden=!checked&&!!search&&!bookingFacilitySearchKey(name).includes(search);
   group.rows.push(label);
   if(!label.hidden)group.visible++;
  }
  for(const {group,options,rows,visible} of groups.values()){
   rows.forEach((label,index)=>{if(options.children[index]!==label)options.insertBefore(label,options.children[index]||null);});
   group.hidden=!visible;
  }
  const showAll=form.querySelector('[data-act=show-available-booking-resources]');
  showAll.hidden=!search;
  const empty=form.querySelector('[data-booking-resource-empty]');
  const alternatives=active.filter(r=>!selected.has(r.id));
  empty.hidden=!!active.length&&(!search||alternatives.some(r=>bookingFacilitySearchKey(r.name).includes(search)));
  if(!empty.hidden){
   const message=!bookingCatalogConfirmed&&bookingBoardRefresh?.facilitiesPending?'시설·장비 목록을 확인 중입니다.':!active.length?'사용 가능한 시설·장비가 없습니다.'
    :alternatives.length?'검색어와 일치하는 시설·장비가 없습니다.':'추가로 선택할 시설·장비가 없습니다.';
   if(empty.textContent!==message)empty.textContent=message;
  }
  const reload=form.querySelector('[data-act=reload-booking-facilities]');
  reload.hidden=!!active.length||!canEdit();
  if(reload.hidden&&focused===reload)searchInput.focus({preventScroll:true});
  if(focused?.matches('[name=resourceIds]')&&focused!==document.activeElement){
   const focus=focused.isConnected&&!focused.parentElement.hidden?focused:searchInput;
   focus.focus({preventScroll:true});
  }
 }
 function refreshBookingOptions(){
  const form=root.querySelector('[data-booking-form]');
  if(!form||cancelLock||saveLock)return;
  const host=form.querySelector('[data-staff-choices]'),search=form.querySelector('[data-staff-search]').value.trim().toLowerCase();
  const existing=new Map(Array.from(host.querySelectorAll('[name=staffIds]')).map(n=>[n.value,n]));
  const options=new Map(members.map(m=>[m.userId,m.displayName||m.email]));
  for(const [id,input] of existing){
   if(options.has(id))continue;
   if(!input.checked)input.parentElement.remove();
   else options.set(id,input.parentElement.textContent.replace(/ · 비활성\/기존 담당자$/,'')+' · 비활성/기존 담당자');
  }
  for(const [id,text] of options){
   let input=existing.get(id);
   if(!input){
    const label=document.createElement('label');label.className='su-check';
    input=document.createElement('input');input.type='checkbox';input.name='staffIds';input.value=id;
    label.append(input,document.createTextNode(text));host.append(label);
   }else if(input.parentElement.textContent!==text){
    const label=input.parentElement;
    for(const child of Array.from(label.childNodes))if(child!==input)child.remove();
    label.append(document.createTextNode(text));
   }
   input.parentElement.hidden=!!search&&!text.toLowerCase().includes(search);
  }
  selectionSummary();
 }
 function bookingTimeFields(item){const st=local(item.startAt),en=local(item.endAt);return '<section class="su-time-editor su-wide" data-time-editor aria-label="예약 시간"><div class="su-grid"><input type="hidden" name="startAt" value="'+esc(st)+'"><input type="hidden" name="endAt" value="'+esc(en)+'"><label>날짜<input type="date" data-time-date required value="'+st.slice(0,10)+'"></label><label>시작 시각<input type="time" data-time-start required value="'+st.slice(11)+'"></label><label>소요시간 · 분<input type="number" data-time-duration min="1" max="10080" required value="'+((Date.parse(item.endAt)-Date.parse(item.startAt))/60000)+'"></label><output data-time-end>종료 '+esc(en.replace('T',' '))+'</output></div><p data-time-help hidden>소요시간은 유지됩니다. 날짜와 시작 시각을 바꾼 뒤 예약 저장을 누르세요.</p></section>';}
 function syncCompactTime({skipUnchanged=false,resumeNextDay=false}={}){
  const form=root.querySelector('[data-booking-form]');
  if(!form)return;
  const start=form.elements.startAt,end=form.elements.endAt,time=bookingTimeInput(form);
  if(!time){
   if(skipUnchanged&&!start.value&&!end.value)return;
   start.value=end.value='';
   const output=form.querySelector('[data-time-end]');
   output.textContent='종료 시각 확인 필요';
   durationChanged();schedulePreflight();
   return;
  }
  if(skipUnchanged&&start.value===time.start&&end.value===time.end)return;
  start.value=lastStart=time.start;end.value=time.end;lastDuration=time.minutes;
  form.querySelector('[data-time-end]').textContent='종료 '+time.end.replace('T',' ')+(time.end.slice(0,10)!==time.start.slice(0,10)?' · 익일 이후':'');
  durationChanged();schedulePreflight(false,resumeNextDay);
 }
 function selectionSummary(){
  const form=root.querySelector('[data-booking-form]');
  if(!form)return;
  syncBookingFacilities(form);
  for(const [name,selector,label] of [['resourceIds','[data-resource-summary]','시설·장비'],['staffIds','[data-staff-summary]','담당자']]){
   const checked=Array.from(form.querySelectorAll('[name='+name+']:checked'));
   form.querySelector(selector).textContent=label+': '+(checked.map(n=>n.parentElement.textContent.trim()).join(' · ')||'미선택')+' · 변경';
  }
 }
 function templateKey(){return 'carestep-booking-templates:'+a.identity();}
 function bookingMembers(b){return members.concat((b.staffIds||[]).filter(id=>!members.some(m=>m.userId===id)).map(id=>({userId:id,displayName:(b.staffNames||[])[b.staffIds.indexOf(id)]||'기존 담당자',historical:true})));}
 function readTemplates(){try{const rows=JSON.parse(localStorage.getItem(templateKey())||'[]');return Array.isArray(rows)?rows.filter(t=>t&&typeof t.title==='string'&&Number.isFinite(t.minutes)&&t.minutes>0&&t.minutes<=10080&&Array.isArray(t.resourceIds)).slice(0,20):[];}catch(e){return [];}}
 function templateOptions(){return '<option value="">직접 입력</option>'+readTemplates().map((t,i)=>'<option value="'+i+'">'+esc(t.title)+' · '+t.minutes+'분</option>').join('');}
 function bookingTemplates(){return '<section class="su-template-section"><label>자주 쓰는 일정<select data-booking-template>'+templateOptions()+'</select></label><details data-template-tools><summary>템플릿 저장·관리</summary><p class="su-small">현재 브라우저에 저장됩니다. 환자 정보는 포함하지 않습니다.</p><button type="button" data-act="save-template">현재 입력을 템플릿으로 저장</button><div data-template-manage></div></details><div data-template-repair></div></section>';}
 function templateManager(){for(const input of root.querySelectorAll('[data-template-name]')){const key=input.dataset.templateKey;if(key)templateDrafts.set(key,input.value);}const node=root.querySelector('[data-template-manage]');if(node)node.innerHTML=readTemplates().map((t,i)=>'<div class="su-template-row"><label>템플릿 이름<input data-template-name="'+i+'" data-template-key="'+esc(t.title)+'" value="'+esc(templateDrafts.get(t.title)??t.title)+'" maxlength="200"></label><button type="button" data-template-rename="'+i+'">이름 변경</button><button type="button" data-template-reset="'+i+'">변경 취소</button><button type="button" data-template-delete="'+i+'">삭제</button></div>').join('');const save=root.querySelector('[data-act=save-template]'),title=root.querySelector('[name=title]')?.value.trim();if(save)save.textContent=readTemplates().some(t=>t.title===title)?'기존 템플릿 갱신':'현재 입력을 템플릿으로 저장';}
 function writeTemplates(rows){try{localStorage.setItem(templateKey(),JSON.stringify(rows));root.querySelector('[data-template-manage]')?.replaceChildren();root.querySelector('[data-booking-template]').innerHTML=templateOptions();templateManager();return true;}catch(e){error('템플릿을 저장할 수 없습니다.');return false;}}
 function applyTemplate(t,ids){const f=root.querySelector('[data-booking-form]');f.elements.title.value=t.title;f.querySelector('[data-time-duration]').value=t.minutes;if(!booking.id)syncBookingFacilities(f,ids);dirty=true;pendingTemplate=null;root.querySelector('[data-template-repair]').replaceChildren();selectionSummary();syncCompactTime();templateManager();}
 function chooseTemplate(t){if(booking.id){applyTemplate(t,booking.body.resourceIds);return;}const missing=t.resourceIds.filter(id=>!resources.some(r=>r.id===id&&r.active&&!r.deleted));if(!missing.length){applyTemplate(t,t.resourceIds);return;}pendingTemplate=t;root.querySelector('[data-template-repair]').innerHTML='<p class="su-warning">사용할 수 없는 공간·장비 '+missing.length+'개가 있습니다. 대체 항목을 선택하면 템플릿이 적용됩니다. 현재 입력은 유지됩니다.</p>'+missing.map((id,i)=>'<label>'+esc(t.resourceNames?.[t.resourceIds.indexOf(id)]||resources.find(r=>r.id===id)?.name||'기존 공간·장비 '+(i+1))+' 대체<select data-template-replacement="'+esc(id)+'"><option value="">선택하세요</option>'+resources.filter(r=>r.active&&!r.deleted).map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+'</option>').join('')+'</select></label>').join('')+'<button type="button" data-act="apply-repaired-template">대체 후 적용</button><button type="button" data-act="dismiss-template-repair">적용 취소</button>';}
 function dismissCancellation(){if(busy)return;for(const [node,disabled] of cancelLock||[])node.disabled=disabled;cancelLock=null;const panel=root.querySelector('[data-cancel-panel]');if(panel)panel.hidden=true;root.querySelector('[data-act=cancel-booking]')?.focus();}
 function editBooking(item){
  syncBookingDirty();if(panelOpen&&dirty&&!g.confirm('저장하지 않은 예약 입력을 버리고 이동할까요?'))return;
  cancelNextTimeRead();cancelBookingFacilitiesRead();lastBookingInput=bookingReturnInput=null;dirty=false;checkedBookingSelection='';pendingBookingCreate=null;cancelLock=null;pendingTemplate=null;staleBooking=false;latestPreview=false;rememberSchedule();if(!root.querySelector('[data-booking-view]'))listBookings();
  panelFocus=document.activeElement;const selected=resources.find(r=>r.id===resourceFilter&&r.active&&!r.deleted)||resources.find(r=>r.active&&!r.deleted&&(!bookingKind||r.kind===bookingKind));
  let hour=date===day()?Math.min(23.5,Math.ceil((Number(local(new Date()).slice(11,13))*60+Number(local(new Date()).slice(14)))/30)/2):9;
  booking=item?{...item,body:{...item.body}}:bookingDraft(date,hour,selected?.id||'');if(!booking.id){booking.endAt=new Date(Date.parse(booking.startAt)+(booking.slotMax?Math.min(newDuration,booking.slotMax):newDuration)*60000).toISOString();booking.body.staffIds=recentStaff.filter(id=>members.some(m=>m.userId===id));}
  const b=booking.body,readonly=!canEdit()||booking.status==='cancelled';lastDuration=(Date.parse(booking.endAt)-Date.parse(booking.startAt))/60000;lastStart=local(booking.startAt);panelOpen=true;root.classList.add('su-panel-open');
  root.querySelector('[data-booking-panel-host]').innerHTML='<aside class="su-booking-panel" role="'+(g.matchMedia('(max-width:650px)').matches?'dialog':'region')+'" '+(g.matchMedia('(max-width:650px)').matches?'aria-modal="true"':'')+' aria-label="예약 상세"><form data-booking-form><header class="su-panel-heading"><h3>'+(booking.id?'예약 상세':'새 예약')+'</h3><button type="button" data-act="close-booking" aria-label="예약 패널 닫기">✕</button></header><div class="su-panel-content"><p data-panel-sync class="su-small" role="status" aria-live="polite"></p><div data-panel-reload></div><button type="button" data-act="latest-booking" hidden>최신 예약 확인</button><section data-latest-preview></section><p data-panel-message role="status" aria-live="polite"></p>'+bookingListNoticeHTML+'<div data-booking-recovery hidden><p class="su-warning" data-booking-recovery-status role="status"></p><button type="button" data-act="check-booking-save">저장 여부 다시 확인</button></div><fieldset'+(readonly?' disabled':'')+'>'+patientPicker()+bookingTemplates()+'<div class="su-grid">'+field('title','수술·검사명',b.title,'text',true).replace('<label>','<label class="su-wide">').replace('<input ','<input placeholder="예: 슬개골 수술, 복부 초음파" ').replace('<input ','<input list="su-booking-titles" ')+'<datalist id="su-booking-titles">'+['수술','복부 초음파','심장 초음파','내시경','장비 사용'].map(t=>'<option value="'+t+'">').join('')+ '</datalist>'+bookingTimeFields(booking)+'</div><div data-booking-conflicts class="su-conflict-preview" role="status" aria-live="polite"></div><section data-conflict-details></section><div class="su-duration" role="group" aria-label="소요시간">'+[[30,'30분'],[60,'1시간'],[120,'2시간']].map(([v,l])=>'<button type="button" data-duration="'+v+'" aria-pressed="'+(lastDuration===v)+'">'+l+'</button>').join('')+'<span data-duration-label>'+lastDuration+'분</span></div>'+bookingFacilityPicker()+'<p class="su-warning" data-booking-facility-warning role="status" hidden></p>'+
  '<details class="su-selection" data-staff-options><summary data-staff-summary>담당자 선택</summary><input type="search" data-staff-search aria-label="담당자 검색" placeholder="담당자 검색">'+(recentStaff.length?'<button type="button" data-act="recent-staff">이번 화면에서 최근 사용한 담당자 선택</button>':'')+'<div class="su-options" data-staff-choices>'+bookingMembers(b).map(m=>check('staffIds',esc(m.displayName||m.email)+(m.historical?' · 비활성/기존 담당자':''),b.staffIds.includes(m.userId)).replace('name="staffIds"','name="staffIds" value="'+esc(m.userId)+'"')).join('')+'</div></details><details'+(b.note?' open':'')+'><summary>메모 · 선택</summary>'+area('note','메모',b.note)+'</details>'+(!readonly&&booking.id?'<details data-booking-more><summary>예약 관리</summary><button type="button" data-act="change-time">시간 변경</button><button type="button" data-act="cancel-booking" class="su-danger">예약 취소</button></details>':'')+'</fieldset>'+(readonly?'<p>'+esc(labels[booking.status]||'조회 전용')+(b.cancelReason?' · '+esc(b.cancelReason):'')+'</p>':'')+'</div><footer class="su-panel-actions">'+(!readonly?'<button type="submit" class="su-primary">예약 저장</button>'+(!booking.id?'<label class="su-check"><input type="checkbox" data-save-next'+(booking.continuing?' checked':'')+'>저장 후 다음 예약</label>'+(booking.continuing?'<button type="submit" data-save-close>저장하고 닫기</button>':''):''):'')+'<button type="button" data-act="close-booking">닫기</button>'+(!readonly&&booking.id?'<section data-cancel-panel hidden></section>':'')+'</footer></form></aside>';
  const form=root.querySelector('[data-booking-form]');syncBookingFacilities(form,b.resourceIds);patientSummary();selectionSummary();templateManager();bookingBaseline=bookingSnapshot();syncBookingDirty();g.ClinicWorkflowState?.watchForm(form);form.onsubmit=e=>{e.preventDefault();if(readonly||(busy&&!pendingRead?.bookingList)||cancelLock||e.submitter?.closest('[data-template-tools]'))return;
   syncBookingDirty();if(booking.id&&!dirty)return;
   if(pendingRead?.bookingList)cancelRead();
   // A list requested before this save must not replace the schedule for the next draft.
   seq++;cancelNextTimeRead();cancelBookingFacilitiesRead();
   const next=!!form.querySelector('[data-save-next]:checked')&&!e.submitter?.matches('[data-save-close]');run(()=>saveBooking(form,next));};
  form.querySelector(readonly?'[data-act=close-booking]':!booking.id&&a.can('patients.read')?'[data-patient-query]':'[name=title]').focus();focusResource(b.resourceIds[0]);layoutBookingPanel();boardMessage();if(!readonly)schedulePreflight();showLinkedRecheck(booking,form);
 }
 function showLinkedRecheck(value,host=root){root.querySelector('[data-linked-recheck]')?.remove();if(!value?.body?.recheckSource||!g.ClinicCareLinks)return;const box=document.createElement('section');box.dataset.linkedRecheck='';host.append(box);void g.ClinicCareLinks.bookingReview(box,structuredClone(value));}
 function clearFeedback(){g.clearTimeout(feedbackTimer);feedback='';lastSaved=null;boardMessage();}
 function setBookingSaving(form,saving){if(saving){saveLock=new Map();for(const n of form.querySelectorAll('input,select,textarea,button,fieldset')){saveLock.set(n,n.disabled);n.disabled=true;}const button=form.querySelector('[type=submit]');if(button){button.dataset.originalLabel=button.textContent;button.textContent='저장 중…';}form.setAttribute('aria-busy','true');}else{for(const [n,disabled] of saveLock||[])n.disabled=disabled;const button=form.querySelector('[type=submit]');if(button?.dataset.originalLabel){button.textContent=button.dataset.originalLabel;delete button.dataset.originalLabel;}form.removeAttribute('aria-busy');saveLock=null;syncBookingDirty();}}
 function updateBookingFacilityWarning(form,selection){
  const original=booking.id?booking.body.resourceIds:[];
  const originalTime=booking.id&&Date.parse(selection.startAt)===Date.parse(booking.startAt)&&Date.parse(selection.endAt)===Date.parse(booking.endAt);
  const unavailable=selection.resourceIds.filter(id=>bookingFacilityStatus(resources.find(r=>r.id===id)));
  const invalid=unavailable.find(id=>!originalTime||!original.includes(id));
  const warning=form.querySelector('[data-booking-facility-warning]');
  warning.hidden=!unavailable.length;
  if(unavailable.some(id=>!resources.some(r=>r.id===id)))warning.textContent='상태 확인이 필요한 시설·장비가 있습니다. 시간을 변경하려면 최신 시설 목록에서 사용할 시설·장비를 확인해주세요.';
  else if(unavailable.length)warning.textContent=invalid?'삭제되었거나 사용 중지된 시설·장비가 있습니다. 해당 선택을 해제하거나 다른 시설·장비로 바꿔주세요.':'삭제·중지된 기존 배정은 현재 예약에 보관됩니다. 시간을 변경하려면 사용 가능한 시설·장비를 선택해주세요.';
  return invalid;
 }
 async function saveBooking(form,nextRequested=false){
  if(!canEdit()||cancelLock||form.dataset.saved==='true')return;
  if(pendingBookingCreate){await checkBookingSave(form,true);return;}
  form.querySelector('[data-booking-recovery]').hidden=true;
  syncBookingDirty();
  if(booking.id&&!dirty)return;
  if(staleBooking)throw Error('다른 곳에서 변경된 예약입니다. 입력은 유지됩니다. 최신 예약을 확인한 뒤 다시 열어주세요.');
  const f=new FormData(form),selection=selectionFromForm();
  if(!selection)throw Error('예약 날짜·시작 시각·소요시간을 확인하세요.');
  const {id,startAt:start,endAt:end}=selection;
  if(Date.parse(end)<=Date.parse(start))throw Error('종료 시간을 시작 시간 이후로 입력하세요.');
  const original=booking.body.resourceIds,selected=selection.resourceIds;
  if(!selected.length)throw Error('시설·장비를 하나 이상 선택하세요.');
  const invalid=updateBookingFacilityWarning(form,selection);
  if(invalid){
   form.querySelector('[data-resource-options]').open=true;
   Array.from(form.querySelectorAll('[name=resourceIds]')).find(n=>n.value===invalid)?.focus();
   throw Error('이 예약에 사용할 수 있는 시설·장비를 선택해주세요.');
  }
  const resourceIds=[...original.filter(rid=>selected.includes(rid)),...selected.filter(rid=>!original.includes(rid))];
  const body={...booking.body,title:f.get('title'),patientName:f.get('patientName'),startAt:start,endAt:end,resourceIds,staffIds:selection.staffIds,note:f.get('note'),revision:booking.revision};
  if(booking.connectionContext?.recheckOrigin)body.recheckSource=g.ClinicCareLinks.source(booking.connectionContext.recheckOrigin);
  setBookingSaving(form,true);
  try{
   let precheck=null;
   try{precheck=await checkSelection(selectionFromBody(body,id));}catch(e){}
   if(!alive()||!form.isConnected)return;
   if(precheck?.conflicts.length){
    conflictItems=precheck.conflicts;
    paintConflicts(selectionFromBody(body,id),precheck);
    throw Error(conflictMessage(precheck.conflicts,selectionFromBody(body,id)));
   }
   const context={id,body,origin:booking.connectionContext,nextRequested};
   if(!id){
    context.createRequestId=g.crypto.randomUUID();
    body.createRequestId=context.createRequestId;
   }
   let result;
   try{
    result=await request('bookings'+(id?'/'+id:''),'POST',body,!id?AbortSignal.timeout?.(15000):undefined);
    if(!result?.id)throw Error('예약 저장 결과를 확인할 수 없습니다.');
   }catch(e){
    if(id||(e.status>=400&&e.status<500&&![408,429].includes(e.status)))throw e;
    if(!alive()||!form.isConnected)return;
    pendingBookingCreate=context;
    await resolveBookingCreate(form,context);
    return;
   }
   if(alive()&&form.isConnected)await finishBookingSave(form,context,result);
  }finally{finishBookingRecoveryUI(form);}
 }
 function showBookingRecovery(form,message,editable=false){
  const node=form.querySelector('[data-booking-recovery]');node.hidden=false;
  node.querySelector('[data-booking-recovery-status]').textContent=message;
  node.querySelector('[data-act=check-booking-save]').hidden=editable;
  if(editable)form.dataset.resumeBookingEdit='true';
 }
 async function lookupBookingCreate(context){
  try{
   const result=await request('bookings?createRequestId='+encodeURIComponent(context.createRequestId),'GET',undefined,AbortSignal.timeout?.(8000));
   return Object.hasOwn(result,'booking')?result:null;
  }catch{return null;}
 }
 async function closeBookingCreate(context){
  try{
   const result=await request('bookings/resolve-create','POST',{createRequestId:context.createRequestId},AbortSignal.timeout?.(8000));
   if(result?.booking?.id||result?.closed===true)return result;
  }catch{}
  return lookupBookingCreate(context);
 }
 async function resolveBookingCreate(form,context,retry=false){
  const current=()=>alive()&&form.isConnected&&pendingBookingCreate===context;
  let latest=await lookupBookingCreate(context),rejection='';
  if(!current())return;
  if(!latest?.booking?.id&&!latest?.closed&&retry){
   // Retry the same payload and key while the earlier attempt is unresolved.
   const selection=selectionFromBody(context.body,'');
   let precheck;
   try{precheck=await checkSelection(selection);}catch{}
   if(!current()||!canEdit())return;
   if(precheck?.conflicts.length)paintConflicts(selection,precheck);
   let result;
   try{result=await request('bookings','POST',context.body,AbortSignal.timeout?.(15000));}
   catch(e){if([400,404,409,422].includes(e.status))rejection=e.message;}
   latest=result?.id?{booking:result}:await lookupBookingCreate(context);
  }
  if(!current())return;
  if(!latest?.booking?.id&&!latest?.closed&&(latest||rejection)&&canEdit()){
   // A missing read is temporary until the server prevents any late write for the old key.
   latest=await closeBookingCreate(context)||latest;
  }
  if(!current())return;
  if(latest?.booking?.id){
   pendingBookingCreate=null;
   await finishBookingSave(form,context,latest.booking);
  }else if(latest?.closed===true){
   pendingBookingCreate=null;
   showBookingRecovery(form,(rejection?rejection+' ':'')+'미저장이 확인됐습니다. 작성한 내용을 유지한 채 예약 시간과 시설·장비를 수정할 수 있습니다.',true);
  }else{
   showBookingRecovery(form,(rejection?rejection+' ':'')+'저장 여부를 확정하지 못했습니다. 입력은 유지됩니다. 같은 요청으로 다시 확인하거나 저장할 수 있습니다.');
  }
 }
 function finishBookingRecoveryUI(form){
  setBookingSaving(form,false);
  if(!alive())return;
  if(!form.isConnected){refreshBookingOptions();return;}
  form.querySelector('fieldset').disabled=!!pendingBookingCreate||!canEdit();
  if(form.dataset.resumeBookingEdit==='true'){
   delete form.dataset.resumeBookingEdit;
   syncBookingDirty();schedulePreflight();
   if(canEdit())form.querySelector('[data-time-start]').focus({preventScroll:true});
  }
 }
 async function checkBookingSave(form,retry=false){
  if(!form||!canEdit()||!pendingBookingCreate)return;
  const context=pendingBookingCreate;
  cancelNextTimeRead();setBookingSaving(form,true);
  try{await resolveBookingCreate(form,context,retry);}
  finally{finishBookingRecoveryUI(form);}
 }
 async function finishBookingSave(form,context,result){
   const {id,body,origin,nextRequested}=context,{startAt:start,endAt:end}=body;
   if(!id)await g.ClinicConnections?.created('bookings',result.id,body.patientId,origin);
   if(!alive()||!form.isConnected)return;
   if(origin?.recheckOrigin){
    const key=g.ClinicConnections.recheckKey(origin.recheckOrigin),kept=g.ClinicConnections.recheckDrafts.get(key);
    if(kept)kept.bookingId=result.id||id;
   }
   savedReloadKind='saved';form.dataset.saved='true';
   lastBookingInput=bookingReturnInput=null;dirty=false;bookingBaseline='';panelOpen=false;preflightEpoch++;g.clearTimeout(preflightTimer);
   const host=root.querySelector('[data-booking-panel-host]');
   if(host){host.replaceChildren();host.style.removeProperty('height');}
   recentStaff=body.staffIds;lastDuration=(Date.parse(end)-Date.parse(start))/60000;
   if(!id)newDuration=lastDuration;
   const targetDate=local(start).slice(0,10);
   lastSaved={id:result.id||id,startAt:start,resourceId:body.resourceIds[0],until:Date.now()+6000};
   feedback='예약 저장 완료 · '+targetDate+' '+local(start).slice(11);
   g.clearTimeout(feedbackTimer);feedbackTimer=g.setTimeout(()=>{if(alive()){feedback='';boardMessage();}},7000);
   if(!filterBookingItems([{id:result.id||id,status:'booked',startAt:start,endAt:end,body}],{query:bookingQuery,staffId:bookingStaff}).length){bookingQuery='';bookingStaff='';}
   if(resourceFilter&&!body.resourceIds.includes(resourceFilter)||bookingKind&&!body.resourceIds.some(rid=>resources.some(r=>r.id===rid&&r.kind===bookingKind))){resourceFilter='';bookingKind='';}
   const next=nextRequested&&canEdit()?{
    startAt:end,minutes:lastDuration,resourceIds:[...body.resourceIds],staffIds:[...body.staffIds],
    resources:resources.filter(r=>body.resourceIds.includes(r.id))
   }:null;
   const boardDate=next?local(next.startAt).slice(0,10):targetDate;
   savedReloadDate='';
   root.classList.remove('su-panel-open');
   if(next)openNextBooking(next);
   else boardMessage();
   const loadSavedSchedule=async()=>{
    try{if(await reloadBookingView(boardDate)&&!panelOpen)focusSaved();}
    catch(e){
     if(!alive())return;
     savedReloadDate=boardDate;g.clearTimeout(feedbackTimer);
     syncMessage=panelOpen?'일정 목록을 불러오지 못했습니다. 예약 입력을 계속할 수 있습니다.':'';
     if(!panelOpen)feedback='예약은 저장됐습니다. 목록을 다시 불러와주세요.';
     boardMessage();
    }
   };
   if(next)void loadSavedSchedule();else await loadSavedSchedule();
   if(!alive())return;
   if(origin?.recheckOrigin)showRecheckReturn(origin);
   showLinkedRecheck({id:result.id||id,revision:result.revision,status:result.status||'booked',startAt:start,endAt:end,body});
 }
 const selectionFromBody=(body,id)=>({id,startAt:body.startAt,endAt:body.endAt,resourceIds:body.resourceIds,staffIds:body.staffIds});
 async function showLatestBooking(){const node=root.querySelector('[data-latest-preview]');if(!node||!booking?.id)return;const id=booking.id,r=await request('bookings?day='+date);if(!alive()||!node.isConnected||booking?.id!==id)return;const latest=r.items.find(b=>b.id===id);node.innerHTML=latest?'<div class="su-latest-preview"><h4>최신 저장 내용 · 버전 '+latest.revision+'</h4><p>'+esc(timeRange(latest.startAt,latest.endAt))+'</p><p>'+esc(latest.body.patientName||'환자 미연결')+' · '+esc(latest.body.title)+'</p><p>담당자 '+esc((latest.body.staffNames||[]).join(' · ')||'미지정')+'</p><p class="su-preview-note">'+esc(latest.body.note||'메모 없음')+'</p><small>아래 작성 중인 입력은 변경하지 않았습니다.</small></div>':'<p class="su-warning">현재 날짜에서 예약을 찾지 못했습니다. 날짜가 변경됐을 수 있습니다. 작성 중인 입력은 유지됩니다.</p>';latestPreview=true;}
 function durationChanged(){const f=root.querySelector('[data-booking-form]');if(!f)return;const start=f.elements.startAt,end=f.elements.endAt;if(start.value&&start.value!==lastStart&&Number.isFinite(Date.parse(start.value+':00+09:00'))){end.value=local(new Date(Date.parse(start.value+':00+09:00')+lastDuration*60000));lastStart=start.value;}const span=(Date.parse(end.value+':00+09:00')-Date.parse(start.value+':00+09:00'))/60000;if(Number.isFinite(span)&&span>0)lastDuration=span;root.querySelector('[data-duration-label]').textContent=span>0?span+'분':'시간 확인';root.querySelectorAll('[data-duration]').forEach(e=>e.setAttribute('aria-pressed',String(Number(e.dataset.duration)===span)));}
 function resourceSnapshot(f){return JSON.stringify([f.elements.name.value.trim(),f.elements.kind.value,f.elements.active.checked]);}
 function syncResourceDirty(){const f=root.querySelector('[data-resource-settings]');if(!f||mode!=='bookings')return;dirty=resourceSnapshot(f)!==f.dataset.baseline;f.querySelector('[type=submit]').disabled=busy||!dirty||!f.elements.name.value.trim();}
 function resourceSettings(){bookingBoardRefresh=null;panelOpen=false;root.classList.remove('su-panel-open');pane().innerHTML='<div class="su-toolbar"><button data-act="back">예약표로</button><button data-act="new-resource">시설·장비 추가</button></div><p class="su-small">삭제해도 기존 예약 기록은 보존됩니다.</p>'+resourceRows(resources.filter(r=>!r.deleted&&r.active))+'<details class="su-paused-resources"><summary>사용 중지 '+resources.filter(r=>!r.deleted&&!r.active).length+'개</summary>'+resourceRows(resources.filter(r=>!r.deleted&&!r.active))+'</details>'+'<div data-resource-form></div>';}
 function resourceRows(items){return items.slice().sort((a,b)=>a.name.localeCompare(b.name,'ko')).map(r=>'<section class="su-resource-row"><div class="su-listrow"><span><b>'+esc(r.name)+'</b><small>'+esc(resourceKinds.find(([k])=>k===r.kind)?.[1]||'기타 공간')+'</small></span><div class="su-actions"><button data-resource="'+esc(r.id)+'">수정</button><button data-delete-resource="'+esc(r.id)+'" class="su-danger">삭제</button></div></div><div data-resource-editor="'+esc(r.id)+'"></div></section>').join('');}
 function editResource(r={kind:'surgery',active:1}){root.querySelectorAll('[data-resource-editor],[data-resource-form]').forEach(n=>n.replaceChildren());const target=r.id?Array.from(root.querySelectorAll('[data-resource-editor]')).find(n=>n.dataset.resourceEditor===r.id):root.querySelector('[data-resource-form]');target.innerHTML='<form class="su-card" data-resource-settings><h3>'+(r.id?'시설·장비 수정':'시설·장비 추가')+'</h3><div class="su-grid">'+field('name','이름',r.name,'text',true)+'<label>종류<select name="kind">'+resourceKinds.map(([k,l])=>'<option value="'+k+'"'+(r.kind===k?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+check('active','새 예약에 사용',!!r.active)+'</div><div class="su-actions"><button class="su-primary" type="submit">설정 저장</button><button type="button" data-act="cancel-resource">취소</button></div></form>';const form=target.querySelector('form');form.dataset.baseline=resourceSnapshot(form);syncResourceDirty();form.onsubmit=e=>{e.preventDefault();syncResourceDirty();if(busy||!dirty||!form.reportValidity())return;run(async()=>{const f=new FormData(e.target);await request('resources'+(r.id?'/'+r.id:''),'POST',{name:f.get('name'),kind:f.get('kind'),active:f.has('active'),revision:r.revision});if(!alive())return;dirty=false;resources=(await request('resources')).items;if(alive())resourceSettings();});};}
 function keepApprovedComparisonOnEdit(key){
  const active=pendingReplacement;
  if(!active?.approved||!active.changes.some(c=>c.key===key))return false;
  if(key==='title')active.context=explanationContext(readConsent());
  return true;
 }
 function cancelConsentReplacement(){
  const active=pendingReplacement||pendingRepeat,searchIndex=autoCandidates.indexOf(active?.searchChoice);
  clearConsentPending();
  root.querySelector('[data-consent-auto-status]').textContent='설명 적용 취소 · 기존 입력은 유지됩니다.';
  if(searchIndex>=0){focusConsentSearchChoice(searchIndex);return;}
  autoCandidates=[];root.querySelector('[data-consent-auto-choices]').replaceChildren();
  const picker=root.querySelector('[data-consent-template]');if(picker)picker.value='';
  (active?.origin.startsWith('병원 서식')?picker:root.querySelector('[data-consent-auto-query]'))?.focus({preventScroll:true});
 }
 function consentBodyForKind(next,body){
  const b={...body,kind:next,title:titles[next],generalAnesthesia:false,emergency:false,emergencyAt:'',emergencyReason:'',explanationSources:{},patientReviewFields:[]};
  for(const key of patientReviewKeys)b[key]='';
  for(const key of ['signatures','confirmations','annotations','supersedes'])delete b[key];
  return seedConsentPreset(b);
 }
 function hasConsentKindContent(body){
  const customTitle=body.title?.trim()&&body.title!==titles[body.kind];
  const carePlan=body.generalAnesthesia||body.emergency||body.emergencyAt||body.emergencyReason?.trim()||body.plannedAt;
  return retainedConsentFields(body).length>0||Boolean(customTitle||carePlan||body.annotations);
 }
 function confirmConsentKindChange(next,body,preserve){
  const message=preserve?'현재 초안을 저장한 뒤 선택한 종류의 새 동의서를 엽니다.':'저장된 초안을 보관하고 선택한 종류의 새 동의서를 엽니다.';
  return consentDecision('동의서 종류를 바꿔 작성할까요?',titles[body.kind]+' → '+titles[next]+'\n'+message,
   [['cancel','계속 작성'],['open',preserve?'현재 초안 저장 후 새로 작성':'새 동의서 작성',true]]);
 }
 async function changeConsentKind(next,form){
  if(!form?.isConnected||!canEdit()||doc?.status!=='draft'||!titles[next]||next===doc.body.kind)return;
  const body=readConsent(),snapshot=consentSnapshot(body);
  const hasContent=hasConsentKindContent(body)||!!doc.id&&hasConsentKindContent(doc.body);
  const preserve=hasContent&&(!doc.id||snapshot!==consentBaseline);
  if(hasContent){
   const choice=await confirmConsentKindChange(next,body,preserve);
   if(choice!=='open'||!alive()||!form.isConnected||!canEdit()||snapshot!==consentSnapshot())return;
   if(preserve&&!await saveConsent(false))return;
   if(!alive()||!form.isConnected||!canEdit())return;
  }
  const hasSaved=!!doc.id,nextBody=consentBodyForKind(next,body);
  if(hasSaved)doc={status:'draft',body:nextBody};
  else doc.body=nextBody;
  dirty=true;editConsent();
  root.querySelector('[name=kind]').focus({preventScroll:true});
  error(hasSaved?'기존 초안을 보관하고 새 동의서를 열었습니다.':'새 동의서 양식을 열었습니다.','complete');
 }
 function retainedConsentFields(b){return patientReviewKeys.filter(key=>String(b[key]||'').trim()&&!untouchedConsentPreset(b,key));}
 function flagConsentPatientReview(){const b=readConsent();doc.body.patientReviewFields=[...new Set([...(b.patientReviewFields||[]),...retainedConsentFields(b)])];}
 function differentConsentPatient(before,p){if(before.patientId)return before.patientId!==p.id;if(!before.patientName?.trim())return false;const norm=v=>String(v||'').trim().toLowerCase(),chart=p.chartNumber||p.externalPatientId;return norm(before.patientName)!==norm(p.name)||before.chartNumber&&chart&&norm(before.chartNumber)!==norm(chart)||consentSpecies(before.species)&&consentSpecies(p.species)&&consentSpecies(before.species)!==consentSpecies(p.species)||before.guardianName&&p.guardianName&&norm(before.guardianName)!==norm(p.guardianName);}
 async function selectConsentPatient(p,{fromRegistration=false}={}){const form=root.querySelector('[data-consent-form]'),before=readConsent(),different=differentConsentPatient(before,p),retained=retainedConsentFields(before);let choice='keep';if(different&&retained.length){choice=await consentDecision('환자를 변경할까요?',(before.patientName||'기존 환자')+' → '+p.name+'\n기존 진단·설명·비용을 유지하면 새 환자에게 맞는지 항목별로 다시 확인합니다.',[['cancel','변경 취소'],['keep','설명 유지하고 재확인',true],['clear','설명 비우고 변경']]);if(choice==='cancel'||!alive()||!form.isConnected)return;}const chartNumber=p.chartNumber||p.externalPatientId||(fromRegistration&&!different?before.chartNumber:'')||'';doc.body={...before,patientId:p.id,patientName:p.name,chartNumber,guardianName:p.guardianName||''};const values={patientName:p.name,guardianName:p.guardianName,guardianPhone:p.guardianPhone||p.phone||(fromRegistration&&!different?before.guardianPhone:'')||'',species:p.species==='dog'?'개':p.species==='cat'?'고양이':p.species,chartNumber,sex:({male:'수컷',female:'암컷',unknown:'미상'})[p.sex]||p.sex};if(different){values.guardianAddress='';values.patientNotes='';if(choice==='clear'){for(const key of patientReviewKeys)values[key]='';doc.body.explanationSources={};doc.body.patientReviewFields=[];}else doc.body.patientReviewFields=[...new Set([...(before.patientReviewFields||[]),...retained])];autoApplied=[];pendingReplacement=null;root.querySelector('[data-consent-replacement]').replaceChildren();root.querySelector('[data-consent-auto-choices]').replaceChildren();root.querySelector('[data-act=undo-consent-auto]').hidden=true;}for(const [key,value] of Object.entries(values))if(form.elements[key])form.elements[key].value=value||'';root.querySelector('[data-patient-results]').replaceChildren();dirty=true;patientSummary();root.querySelector('[data-consent-patient]').open=false;syncConsentDirty();if(different&&retained.length)error(choice==='clear'?'환자를 변경하고 기존 설명·비용을 비웠습니다.':'환자를 변경했습니다. 유지한 설명·비용을 항목별로 확인해주세요.','attention');}
 function invalidatePatientSearch(picker){
  const out=picker.closest('.su-patient')?.querySelector('[data-patient-results]');
  if(!out||out.dataset.resultQuery===undefined||out.dataset.resultQuery===picker.value.trim())return;
  delete out.dataset.resultQuery;
  out.innerHTML=picker.value.trim()?'<p>검색어가 바뀌었습니다. 다시 검색해주세요.</p>':'';
 }
 async function patientSearch(){
  if(!a.can('patients.read'))return;
  const picker=root.querySelector('[data-patient-query]'),out=root.querySelector('[data-patient-results]'),q=picker?.value.trim();
  if(!q){error('검색어를 입력해주세요.','attention');return;}
  if(!out)return;
  out.replaceChildren();out.dataset.resultQuery=q;
  const current=()=>alive()&&a.can('patients.read')&&picker.isConnected&&out.isConnected&&out.dataset.resultQuery===q&&picker.value.trim()===q;
  const r=await a.request('/patient-directory?'+new URLSearchParams({q,active:'active',pageSize:'20',limit:'20',page:'1'}));
  if(!current())return;
  out.innerHTML=(r.patients||[]).map((p,i)=>'<button type="button" data-patient="'+i+'">'+esc(p.name)+' · '+esc(p.chartNumber||p.externalPatientId||'')+' · '+esc(p.guardianName||'')+'</button>').join('')||'<p>검색 결과가 없습니다.</p>';
  out.querySelectorAll('[data-patient]').forEach(button=>button.onclick=()=>{
   if(busy||!button.isConnected||!current())return;
   const p=r.patients[+button.dataset.patient];
   if(mode==='consents'){run(()=>selectConsentPatient(p));return;}
   selectBookingPatient(p);
  });
 }
 function selectBookingPatient(p){
  const b=booking.body,f=root.querySelector('[data-booking-form]');
  Object.assign(b,{patientId:p.id,patientName:p.name,chartNumber:p.chartNumber||p.externalPatientId||'',guardianName:p.guardianName||''});
  f.elements.patientName.value=p.name;
  dirty=true;root.querySelector('[data-patient-results]').replaceChildren();patientSummary();
 }
 async function registerDocumentPatient(){
  const isConsent=mode==='consents',working=isConsent?doc:booking;
  const form=root.querySelector(isConsent?'[data-consent-form]':'[data-booking-form]');
  const status=form?.querySelector('[data-patient-register-status]');
  if(!working||!status||!canEdit()||!g.crmCanRegisterPatient?.())return;
  const before=isConsent?readConsent():{...booking.body,patientName:form.elements.patientName.value};
  const draft={name:before.patientId?'':before.patientName,guardianName:before.patientId?'':before.guardianName,guardianPhone:before.patientId?'':before.guardianPhone,
   species:before.patientId?'':consentSpecies(before.species),sex:({'수컷':'male','암컷':'female'})[before.sex]||before.sex};
  status.textContent='';
  try{
   const result=await g.crmRegisterPatientFromEntry(working,draft);
   if(!alive()||!form.isConnected||(isConsent?doc:booking)!==working||!canEdit()||!g.crmCanRegisterPatient?.())return;
   if(result?.resumeGuardian){status.textContent='보호자를 저장했습니다. 환자 등록을 이어서 마칠 수 있습니다.';return;}
   if(!result?.id)return;
   if(isConsent)await selectConsentPatient(result,{fromRegistration:true});
   else selectBookingPatient(result);
   if(!form.isConnected||working.body.patientId!==result.id)return;
   status.textContent=result.created?'환자를 등록하고 연결했습니다.':'기존 환자를 연결했습니다.';
   form.elements.title?.focus();
  }catch(e){if(alive()&&form.isConnected)status.textContent=e.message||'환자 등록을 완료하지 못했습니다. 다시 시도해주세요.';}
 }

 root.oninput=e=>{if(e.target.closest('[data-resource-settings]')){syncResourceDirty();return;}if(e.target.matches('[data-replace-field]')){refreshConsentReplacementSelection();return;}if(e.target.matches('[data-consent-template-rename],[data-template-species-edit]')){refreshConsentTemplateEdits();return;}if(e.target.matches('[data-consent-template-name]')){const select=root.querySelector('[data-consent-template-species]'),existing=consentPrefs().templates.find(t=>t.name===e.target.value.trim());if(select.dataset.explicit!=='true')select.value=existing?.species||'unknown';return;}if(e.target.matches('[data-draft-input]')){changeDraftInput(e.target);return;}if(e.target.matches('[data-draft-option],[data-draft-side],[data-anesthesia-plan],[data-discharge-medication]'))return;if(e.target.closest('[data-consent-search]')){if(e.target.matches('[data-filter=search]')){search=e.target.value;queueConsentSearch();}return;}if(e.target.matches('[data-consent-template],[data-consent-doctor]')||e.target.closest('[data-consent-tools]'))return;if(e.target.closest('[data-consent-auto]')){clearConsentCandidates();return;}if(e.target.closest('[data-consent-education]')){clearConsentPending();if(e.target.matches('[data-education-query]')){resetConsentEducation('검색이 변경되었습니다. 적용할 자료를 다시 선택해주세요.');renderEducationResults();}return;}if(mode==='consents'&&e.target.closest('[data-consent-form]')){if(e.target.matches('[data-patient-query]')||e.target.name==='kind')return;if(patientReviewKeys.includes(e.target.name)&&doc.body.explanationSources?.[e.target.name])doc.body.patientReviewFields=[...new Set([...(doc.body.patientReviewFields||[]),e.target.name])];if(['patientName','chartNumber','species'].includes(e.target.name)&&doc.body.patientName&&String(e.target.value).trim()!==String(doc.body[e.target.name]||'').trim())flagConsentPatientReview();if(['patientName','chartNumber'].includes(e.target.name))doc.body.patientId='';if(['title','diagnosis','species','patientName','chartNumber'].includes(e.target.name)&&!(e.target.name==='diagnosis'&&(canRepeatConsent(pendingRepeat)||pendingReplacement?.reapply))&&!keepApprovedComparisonOnEdit(e.target.name))clearConsentCandidates();syncConsentDirty();if(e.target.name==='guardianName'||e.target.name==='patientName'||e.target.name==='chartNumber')patientSummary();if(['doctorName','licenseNumber'].includes(e.target.name))consentDoctorSummary();return;}if(mode==='consents'&&e.target.closest('.su-sign-panel')){syncConsentSigningInput();return;}if(mode==='bookings'&&e.target.name==='title')templateManager();if(e.target.matches('[data-template-name]'))return;if(e.target.matches('[data-booking-resource-search]')){syncBookingFacilities(e.target.form);return;}if(e.target.matches('[data-staff-search]')){const q=e.target.value.trim().toLowerCase();root.querySelectorAll('[name=staffIds]').forEach(n=>n.closest('label').hidden=!!q&&!n.closest('label').textContent.toLowerCase().includes(q));return;}if(e.target.matches('[data-time-date],[data-time-start],[data-time-duration]')){dirty=true;syncCompactTime({skipUnchanged:true,resumeNextDay:true});return;}if(e.target.matches('[data-booking-query]')){clearFeedback();bookingQuery=e.target.value;renderBookingView();return;}if(e.target.matches('[data-filter="search"]')){search=e.target.value;renderConsentRows();}else if(e.target.closest('form')||e.target.closest('.su-sign-panel')){if(['patientName','chartNumber'].includes(e.target.name)){const b=mode==='consents'?doc?.body:booking?.body;if(b)b.patientId='';patientSummary();}if(!e.target.matches('[data-patient-query]'))dirty=true;if(['startAt','endAt','resourceIds','staffIds'].includes(e.target.name))schedulePreflight();}};
 root.onkeydown=e=>{if(e.target.closest('[data-consent-dialog]'))return;if(e.target.matches('[data-booking-resource-search]')&&['Enter','Escape'].includes(e.key)){
  if(e.isComposing)return;
  if(e.key==='Enter'){e.preventDefault();return;}
  if(e.target.value){e.preventDefault();e.target.value='';e.target.dispatchEvent(new Event('input',{bubbles:true}));return;}
 }if(e.key==='Enter'&&!e.isComposing&&e.target.matches('[data-consent-auto-query]')){e.preventDefault();run(autoFillConsent);return;}if(e.key==='Enter'&&!e.isComposing&&e.target.closest('[data-consent-tools],[data-consent-education],[data-consent-auto]')&&!e.target.closest('button')){e.preventDefault();return;}if(e.target.closest('[data-template-tools]')&&e.key==='Enter'&&!e.isComposing&&!e.target.closest('button')){e.preventDefault();const index=e.target.dataset.templateName;if(index!==undefined)root.querySelector('[data-template-rename="'+index+'"]')?.click();return;}if(cancelLock&&e.key==='Enter'&&!e.target.closest('button')){e.preventDefault();return;}if(cancelLock&&e.key==='Escape'){e.preventDefault();dismissCancellation();return;}if(e.key==='Tab'&&panelOpen&&g.matchMedia('(max-width:650px)').matches){const items=Array.from(root.querySelectorAll('.su-booking-panel button:not(:disabled),.su-booking-panel input:not(:disabled),.su-booking-panel textarea:not(:disabled),.su-booking-panel select:not(:disabled),.su-booking-panel summary')).filter(x=>!x.closest('fieldset[disabled]')&&x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden'&&x.type!=='hidden');if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}}if(e.key==='Escape'&&panelOpen){e.preventDefault();closeBooking();return;}if(e.key==='Enter'&&!e.isComposing&&e.target.matches('[data-patient-query]')){e.preventDefault();run(patientSearch);}};
 root.onchange=e=>{if(e.target.closest('[data-resource-settings]')){syncResourceDirty();return;}if(e.target.matches('[data-replace-field]')){refreshConsentReplacementSelection();return;}if(e.target.matches('[data-consent-template-rename],[data-template-species-edit]')){refreshConsentTemplateEdits();return;}if(e.target.matches('[data-education-target],[data-education-mode]')){clearConsentPending();return;}if(e.target.matches('[data-consent-template-species]')){e.target.dataset.explicit='true';return;}if(e.target.matches('[data-draft-side]')){changeConsentSide(e.target);return;}if(e.target.matches('[data-discharge-medication]')){run(()=>changeDischargeMedication(e.target));return;}if(e.target.matches('[data-draft-option]')){changeDraftInput(e.target);return;}if(e.target.matches('[data-anesthesia-plan]')){run(()=>changeAnesthesiaPlan(e.target.value));return;}if(e.target.closest('.su-sign-panel')){syncConsentSigningInput();return;}if(e.target.matches('[data-consent-kind],[data-consent-from],[data-consent-to],[data-filter=status]')){consentKind=root.querySelector('[data-consent-kind]').value;consentFrom=root.querySelector('[data-consent-from]').value;consentTo=root.querySelector('[data-consent-to]').value;status=root.querySelector('[data-filter=status]').value;queueConsentSearch(true);return;}if(e.target.matches('[data-consent-template]')){clearConsentPending();if(e.target.value!=='')applyConsentTemplate(Number(e.target.value));return;}if(e.target.matches('[data-consent-doctor]')){if(!e.target.value){root.querySelector('[data-consent-doctor-fields]').open=true;return;}const p=consentPrefs(),d=consentDoctorChoices()[Number(e.target.value)];if(!d)return;root.querySelector('[name=doctorName]').value=d.name;root.querySelector('[name=licenseNumber]').value=d.license;consentDoctorSummary();root.querySelector('[data-consent-doctor-fields]').open=!d.license;syncConsentDirty();p.lastDoctor=d.name+'|'+d.license;rememberConsentDoctor(p.lastDoctor);return;}if(e.target.closest('[data-consent-form]')&&e.target.name!=='kind'){syncConsentDirty();return;}if(e.target.matches('[data-time-date],[data-time-start],[data-time-duration]')){dirty=true;syncCompactTime({skipUnchanged:true,resumeNextDay:true});return;}if(e.target.matches('[data-booking-template]')){pendingTemplate=null;root.querySelector('[data-template-repair]').replaceChildren();const t=readTemplates()[Number(e.target.value)];if(e.target.value!==''&&t)chooseTemplate(t);return;}if(e.target.matches('[data-booking-staff]')){clearFeedback();bookingStaff=e.target.value;renderBookingView();return;}if(e.target.closest('[data-booking-form]')&&['startAt','endAt'].includes(e.target.name)){durationChanged();dirty=true;schedulePreflight();return;}if(e.target.matches('[data-save-next]')){const close=e.target.form.querySelector('[data-save-close]');if(close)close.hidden=!e.target.checked;}if(['resourceIds','staffIds'].includes(e.target.name)){selectionSummary();schedulePreflight(false,e.target.name==='resourceIds');}if(e.target.name==='kind'&&e.target.closest('[data-consent-form]')){const next=e.target.value,form=e.target.form;e.target.value=doc.body.kind;run(()=>changeConsentKind(next,form));return;}if(!e.target.dataset.filter)return;clearFeedback();if(panelOpen){closeBooking();if(panelOpen){if(e.target.dataset.filter==='inactive')e.target.checked=includeInactive;else e.target.value=e.target.dataset.filter==='day'?date:resourceFilter;return;}}run(async(_,signal)=>{if(e.target.dataset.filter==='status')status=e.target.value;if(e.target.dataset.filter==='day'){if(!validDay(e.target.value)){e.target.value=date;return;}date=e.target.value;}if(e.target.dataset.filter==='inactive'){includeInactive=e.target.checked;listBookings();return;}if(e.target.dataset.filter==='resource'){resourceFilter=e.target.value;listBookings();return;}await load(false,signal);if(mode==='consents'&&consentKind)await searchAllConsents();},{readOnly:mode==='bookings'&&e.target.dataset.filter==='day'});};
 root.onclick=e=>{const button=e.target.closest('button');if(button?.dataset.act==='stop-consent-search'&&alive()){consentStop=true;button.disabled=true;return;}if(!button||(button.type==='submit'&&button.closest('form')&&!button.dataset.act)||!alive())return;const act=button.dataset.act;
 if(busy&&!(mode==='bookings'&&pendingRead?.bookingList&&['find-next-booking-time','show-available-booking-resources'].includes(act)))return;
 if(mode==='consents'){
  if(closedConsentDraft&&closedConsentDraft.id===doc?.id&&button.matches(closedDraftControls))return;
  if(dirty&&['back','refresh','new','edit','copy'].includes(act)){offerConsentLeave(()=>button.click());return;}
  if(act==='undo-consent-delete'){run(undoConsentDelete);return;}if(act==='show-consent-trash'){status='deleted';listConsents();run((_,signal)=>load(false,signal),{readOnly:true});return;}if(button.dataset.consentListVoid){run(()=>stopTestConsentFromList(button.dataset.consentListVoid));return;}if(button.dataset.consentListDelete){run(()=>removeConsentFromList(button.dataset.consentListDelete));return;}if(act==='delete-consent'){run(removeConsent);return;}if(act==='restore-consent'){run(restoreConsent);return;}
  if(act==='manage-consent-templates'){const panel=root.querySelector('#su-consent-template-manager'),tools=root.querySelector('[data-consent-import-tools]'),picker=root.querySelector('[data-consent-template-picker]');if(panel){if(tools&&picker)picker.after(tools);panel.open=true;const target=panel.querySelector('[data-consent-template-name]:not(:disabled)')||panel.querySelector('summary');target?.focus({preventScroll:true});panel.scrollIntoView({block:'nearest',behavior:'instant'});}return;}
  if(act==='manage-anesthesia-preset'){run(showAnesthesiaPreset);return;}if(act==='load-anesthesia-preset'){run(loadAnesthesiaPreset);return;}if(act==='consent-operations'){run(()=>showConsentOperations(button.dataset.operationTarget||''));return;}if(act==='reload-consent-prefs'){run(reloadConsentTools);return;}if(act==='import-consent-prefs'){run(importLocalConsentPrefs);return;}
  if(act==='preview-operation-batch'){run(previewOperationBatch);return;}if(button.dataset.loaderTab){selectConsentLoader(button.dataset.loaderTab);return;}if(act==='confirm-clinical-review'||act==='confirm-final-review'){if(button.type!=='submit')run(confirmClinicalReview);return;}if(button.dataset.reuseInfo){reuseConsentInfo(button);return;}if(button.dataset.expandConsent){const n=root.querySelector('[name="'+button.dataset.expandConsent+'"]');n.dataset.expanded=String(n.dataset.expanded!=='true');resizeConsentAreas();return;}
  if(act==='consent-fill-missing'||act==='consent-reapply-all'){run(()=>repeatConsentSource(act==='consent-reapply-all'));return;}
  if(button.dataset.jumpConsentReplacement){focusConsentReplacementField(button.dataset.jumpConsentReplacement);return;}
  if(act==='refresh-consent-comparison-sources'){run(reopenApprovedConsentSources);return;}
  if(act==='apply-consent-replacement'){
   const active=pendingReplacement,selected=new Set([...root.querySelectorAll('[data-replace-field]:checked:not(:disabled)')].map(n=>n.dataset.replaceField));
   if(!active||active.approvalUnavailable||!selected.size){refreshConsentReplacementSelection();return;}
   run(()=>applyConsentReplacement(active.changes.filter(c=>selected.has(c.key))));
   return;
  }
  if(act==='cancel-consent-replacement'){cancelConsentReplacement();return;}
  if(act==='check-consent-sign'&&canSign()){run(checkConsentSignResult);return;}
  if(act==='reload-consent-sign'||act==='open-signed-consent'){void reloadConsentAfterSigningConflict(act);return;}
  if(act==='fill-consent-preset'){fillConsentPreset();return;}if(act==='add-consent-anesthesia'){const plan=anesthesiaPlan(readConsent());if(['general','sedation'].includes(plan))run(()=>changeAnesthesiaPlan(plan));else{error('먼저 진료 정보에서 마취·진정 계획을 선택해주세요.','attention');root.querySelector('[data-anesthesia-plan]')?.focus();}return;}if(act==='confirm-auto-diagnosis'){const n=root.querySelector('[name=diagnosis]');n.value=n.value.replace('[환자별 진단 확인 필요] ','');syncConsentDirty();return;}if(act==='auto-consent-fill'){run(autoFillConsent);return;}if(act==='refresh-consent-sources'){run(()=>autoFillConsent({force:true}));return;}if(act==='use-consent-source-kind'){run(useConsentKindPreview);return;}if(act==='use-consent-source-current'){run(()=>useConsentKindPreview(true));return;}if(act==='close-consent-source-preview'){closeConsentKindPreview();return;}if(button.dataset.consentAutoChoice!==undefined){run(()=>chooseConsentCandidate(Number(button.dataset.consentAutoChoice)));return;}if(act==='undo-consent-auto'){undoAutoConsent();return;}if(act==='load-consent-education'){run(loadConsentEducation);return;}if(button.dataset.educationId){previewEducation(button.dataset.educationId);return;}if(act==='apply-consent-education'){applyEducation();return;}
  if(button.dataset.consentIssue){const key=button.dataset.consentIssue;if(!root.querySelector('[name="'+key+'"],[data-sign="'+key+'"]')&&doc?.status==='draft'&&canEdit()){if(dirty&&!g.confirm('내용을 수정하면 입력한 서명이 지워집니다. 수정할까요?'))return;dirty=false;editConsent();}if(!button.dataset.consentTarget||!g.SurgeryConsentForm?.focusPending(root.querySelector('[data-consent-form]'),button.dataset.consentTarget))focusConsentField(key);return;}
  if(act==='jump-sign'&&root.querySelector('[data-final-review]')){root.querySelector('[data-final-review]').scrollIntoView({block:'center'});root.querySelector('[data-act=confirm-final-review]')?.focus({preventScroll:true});return;}if(act==='jump-sign'){const missing=consentMissing(doc.body);showConsentIssues(missing);if(!missing.length)focusConsentField('oralExplained');return;}
  if(button.dataset.expandSign){expandSignature(button.dataset.expandSign,button);return;}if(act==='save-consent-draft'){run(()=>saveConsent(false));return;}
  if(act==='retry-consent-list'){
   const retry=consentListRetry;
   if(retry?.key===consentListKey())run((_,signal)=>loadConsentSearch(retry.append,signal),{readOnly:true});
   return;
  }
  if(act==='reset-consent-search'){search='';consentKind='';consentFrom='';consentTo='';status='active';listConsents();run((_,signal)=>load(false,signal),{readOnly:true});return;}
  if(act==='save-consent-template'||button.dataset.renameConsentTemplate!==undefined||button.dataset.deleteConsentTemplate!==undefined){run(async()=>{try{const previous=consentPrefs(),p=structuredClone(previous),change={};if(act==='save-consent-template'){const name=root.querySelector('[data-consent-template-name]').value.trim(),speciesInput=root.querySelector('[data-consent-template-species]'),b=readConsent();if(!name)throw Error('서식 이름을 입력하세요.');if(Object.values(anesthesiaPresetNames).includes(name))throw Error('마취 기본 계획은 기본 계획 저장·관리에서 수정해주세요.');const index=p.templates.findIndex(t=>t.name===name);const species=speciesInput.dataset.explicit==='true'||index<0?speciesInput.value:(p.templates[index].species||'unknown');const templateBody=consentTemplateBody(b),templateSpecies=sharedPrefs?.templateSpeciesEnabled?species:(index>=0?p.templates[index].species||'unknown':'unknown');if(index>=0&&templateSpecies===(p.templates[index].species||'unknown')&&Object.keys(templateBody).every(k=>(templateBody[k]??'')===(p.templates[index].body[k]??''))){error('변경 없음 · 기존 병원 서식과 같습니다.','complete');return;}if(index>=0&&!g.confirm('같은 이름의 서식을 현재 설명 내용으로 업데이트할까요?'+(species!==(p.templates[index].species||'unknown')?'\n동물종: '+consentTemplateSpeciesLabel(p.templates[index])+' → '+consentTemplateSpeciesLabel({species}):'')))return;if(index<0&&p.templates.length>=50)throw Error('서식은 최대 50개까지 등록할 수 있습니다.');const value={name,body:templateBody,...(sharedPrefs?.templateSpeciesEnabled?{species}:index>=0&&p.templates[index].species?{species:p.templates[index].species}:{})};if(index>=0)p.templates[index]=value;else p.templates.push(value);}else{const i=Number(button.dataset.renameConsentTemplate??button.dataset.deleteConsentTemplate);if(button.dataset.deleteConsentTemplate!==undefined){if(!g.confirm('등록한 서식을 삭제할까요? 동의서 원본은 유지됩니다.'))return;change.removedName=p.templates[i].name;p.templates.splice(i,1);}else{const edit=consentTemplateEdit(i);if(!edit?.changed){refreshConsentTemplateEdits();return;}const name=edit.name;if(!name||p.templates.some((t,j)=>j!==i&&t.name===name))throw Error('겹치지 않는 서식 이름을 입력하세요.');change.renamedFrom=p.templates[i].name;change.renamedTo=name;p.templates[i].name=name;if(sharedPrefs?.templateSpeciesEnabled)p.templates[i].species=edit.species;}}await storeConsentPrefs(p);if(!alive())return;syncConsentTemplateTools(previous,change);refreshConsentTemplatePicker();limitConsentManagement();error('병원 공통 서식으로 저장했습니다. 환자별 입력칸은 빈칸으로 재사용합니다.','complete');}catch(e){error(e.message);}});return;}
  if(act==='save-consent-doctor'||button.dataset.deleteConsentDoctor!==undefined){run(async()=>{try{const p=consentPrefs(),b=readConsent();if(act==='save-consent-doctor'){const name=b.doctorName.trim(),license=b.licenseNumber.trim();if(!name||!license)throw Error('수의사 성명과 면허번호를 입력하세요.');const prior=p.doctors.find(x=>x.license===license);if(prior)prior.name=name;else p.doctors.push({name,license});p.lastDoctor=name+'|'+license;}else{const i=Number(button.dataset.deleteConsentDoctor),d=p.doctors[i];if(p.lastDoctor===d.name+'|'+d.license)p.lastDoctor='';p.doctors.splice(i,1);}await storeConsentPrefs(p);if(!alive())return;root.querySelector('[data-consent-doctors]').innerHTML=consentDoctors(b);markConsentFields();limitConsentManagement();updateConsentReadiness();error('병원 공통 수의사 정보로 저장했습니다.','complete');}catch(e){error(e.message);}});return;}
 }

 if(act==='use-booking-time'){applyBookingTime(button);return;}
 if(act==='find-next-booking-time'){void findNextBookingTime(button);return;}
 if(act==='check-booking-save'){run(()=>checkBookingSave(root.querySelector('[data-booking-form]')));return;}
 if(act==='reload-saved'||act==='refresh'&&root.querySelector('[data-booking-view]')){
  run(async(_,signal)=>{
   const retryDate=savedReloadDate,wasCancelled=savedReloadKind==='cancelled';
   try{
    if(!await reloadBookingView(retryDate||date,signal,{showBookingsEarly:act==='refresh'}))return;
    if(retryDate)feedback=wasCancelled?'취소가 반영된 예약 목록을 불러왔습니다.':'저장된 예약 목록을 불러왔습니다.';
    boardMessage();
   }catch(e){
    if(!retryDate)throw e;
    if(panelOpen)syncMessage='일정 목록을 불러오지 못했습니다. 작성 중인 입력은 유지됩니다.';
    else feedback=wasCancelled?'취소 완료 · 목록을 다시 불러와주세요.':'예약은 저장됐습니다. 목록을 다시 불러와주세요.';
    boardMessage();
   }
  },{readOnly:true,bookingList:true});
  return;
 }
 if(button.dataset.templateReset!==undefined){const input=root.querySelector('[data-template-name="'+button.dataset.templateReset+'"]');if(input){templateDrafts.delete(input.dataset.templateKey);input.value=input.dataset.templateKey;}return;}
 if(button.dataset.templateRename!==undefined||button.dataset.templateDelete!==undefined){const rows=readTemplates(),index=Number(button.dataset.templateRename??button.dataset.templateDelete);if(!rows[index])return;if(button.dataset.templateDelete!==undefined){if(!g.confirm('이 템플릿을 삭제할까요? 저장된 예약은 유지됩니다.'))return;templateDrafts.delete(rows[index].title);rows.splice(index,1);}else{const title=root.querySelector('[data-template-name="'+index+'"]').value.trim();if(!title||rows.some((t,i)=>i!==index&&t.title===title)){error('다른 템플릿과 겹치지 않는 이름을 입력하세요.','attention');return;}templateDrafts.delete(rows[index].title);rows[index]={...rows[index],title};}writeTemplates(rows);return;}
 if(act==='dismiss-template-repair'){pendingTemplate=null;root.querySelector('[data-template-repair]').replaceChildren();root.querySelector('[data-booking-template]').value='';return;}
 if(act==='apply-repaired-template'){if(!pendingTemplate)return;const selects=Array.from(root.querySelectorAll('[data-template-replacement]'));if(selects.some(n=>!n.value)){error('대체할 공간·장비를 모두 선택하세요.','attention');return;}const ids=pendingTemplate.resourceIds.map(id=>selects.find(n=>n.dataset.templateReplacement===id)?.value||id);if(ids.some(id=>!resources.some(r=>r.id===id&&r.active&&!r.deleted))){chooseTemplate(pendingTemplate);return;}applyTemplate(pendingTemplate,[...new Set(ids)]);return;}
 if(act==='save-template'){const f=root.querySelector('[data-booking-form]'),title=f.elements.title.value.trim(),duration=f.querySelector('[data-time-duration]'),ids=Array.from(f.querySelectorAll('[name=resourceIds]:checked')).map(n=>n.value);if(!title||!ids.length||!duration.value||!duration.checkValidity()){error('수술·검사명, 유효한 소요시간, 공간·장비를 입력하세요.','attention');return;}const rows=readTemplates(),existing=rows.findIndex(t=>t.title===title);if(existing<0&&rows.length>=20){error('템플릿은 20개까지 저장할 수 있습니다. 사용하지 않는 템플릿을 삭제하세요.','attention');return;}const value={title,minutes:Number(duration.value),resourceIds:ids,resourceNames:ids.map(id=>resources.find(r=>r.id===id)?.name||'기존 공간·장비')};if(existing>=0){const old=rows[existing];if(old.title===value.title&&old.minutes===value.minutes&&JSON.stringify([...new Set(old.resourceIds)].sort())===JSON.stringify([...new Set(value.resourceIds)].sort())){error('변경 없음 · 기존 일정 템플릿과 같습니다.','complete');return;}if(!g.confirm('같은 이름의 템플릿을 현재 입력으로 갱신할까요?'))return;rows[existing]=value;}else rows.push(value);if(writeTemplates(rows))error(existing>=0?'기존 템플릿을 갱신했습니다.':'이 브라우저에 템플릿을 저장했습니다.','complete');return;}
 if(act==='change-time'){const editor=root.querySelector('[data-time-editor]');editor.classList.add('su-time-editing');editor.querySelector('[data-time-help]').hidden=false;editor.scrollIntoView({block:'nearest'});editor.querySelector('[data-time-date]').focus();return;}
 if(act==='cancel-booking'){cancelNextTimeRead();const panel=root.querySelector('[data-cancel-panel]');panel.hidden=false;panel.innerHTML='<b>'+esc(booking.body.patientName||'환자 미연결')+' · '+esc(timeRange(booking.startAt,booking.endAt))+'</b><label>취소 사유<select data-cancel-reason><option>보호자 요청</option><option>일정 변경</option><option>상태 변경</option><option value="other">기타</option></select></label><input data-cancel-other aria-label="기타 취소 사유" placeholder="기타 사유 입력"><button type="button" data-act="confirm-cancel" class="su-danger">취소 확정</button><button type="button" data-act="dismiss-cancel">돌아가기</button>';cancelLock=new Map();for(const n of root.querySelectorAll('[data-booking-form] fieldset,[data-booking-form] button'))if(!panel.contains(n)){cancelLock.set(n,n.disabled);n.disabled=true;}panel.querySelector('select').focus();return;}
 if(act==='dismiss-cancel'){dismissCancellation();return;}
 if(act==='confirm-cancel'){const v=root.querySelector('[data-cancel-reason]').value,reason=v==='other'?root.querySelector('[data-cancel-other]').value.trim():v;if(!reason){error('취소 사유를 입력하세요.','attention');return;}const cancelledId=booking.id,cancelledRevision=booking.revision,cancelledDate=date,cancelledSnapshot=structuredClone(booking);run(async()=>{const cancelResult=await request('bookings/'+cancelledId,'POST',{revision:cancelledRevision,cancel:true,reason});if(!alive())return;dirty=false;bookingBaseline='';cancelLock=null;panelOpen=false;staleBooking=false;latestPreview=false;lastSaved=null;booking=null;preflightEpoch++;g.clearTimeout(preflightTimer);g.clearTimeout(feedbackTimer);const host=root.querySelector('[data-booking-panel-host]');if(host){host.replaceChildren();host.style.removeProperty('height');}root.classList.remove('su-panel-open');bookings=bookings.map(b=>b.id===cancelledId?{...b,status:'cancelled',body:{...b.body,cancelReason:reason}}:b);savedReloadKind='cancelled';feedback='예약을 취소했습니다.';renderBookingView();try{await load();boardMessage();showLinkedRecheck({...cancelledSnapshot,status:'cancelled',revision:cancelResult.revision});root.querySelector('[data-booking-view-mode]')?.focus({preventScroll:true});feedbackTimer=g.setTimeout(()=>{feedback='';if(alive())boardMessage();},7000);}catch(e){savedReloadDate=cancelledDate;feedback='취소 완료 · 목록을 다시 불러와주세요.';boardMessage();root.querySelector('[data-act=reload-saved]')?.focus({preventScroll:true});}});return;}
 if(act==='toggle-booking-filters'){filtersOpen=!filtersOpen;syncFilterControls();return;}
 if(button.dataset.clearFilter){clearFeedback();const key=button.dataset.clearFilter;if(key==='query'){bookingQuery='';root.querySelector('[data-booking-query]').value='';}if(key==='staff'){bookingStaff='';root.querySelector('[data-booking-staff]').value='';}if(key==='inactive'){includeInactive=false;root.querySelector('[data-filter=inactive]').checked=false;}if(key==='kind'){bookingKind='';resourceFilter='';root.querySelectorAll('[data-booking-kind]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.bookingKind==='')));}renderBookingView();return;}
 if(button.dataset.conflictPreview!==undefined){showConflict(Number(button.dataset.conflictPreview));return;}
 if(act==='close-conflict'){root.querySelector('[data-conflict-details]')?.replaceChildren();return;}
 if(act==='latest-booking'){run(showLatestBooking);return;}
 if(act==='reload-booking-facilities'){void reloadBookingFacilities(button);return;}
 if(act==='show-available-booking-resources'){
  const search=button.closest('[data-resource-options]')?.querySelector('[data-booking-resource-search]');
  if(search){search.value='';search.focus({preventScroll:true});search.dispatchEvent(new Event('input',{bubbles:true}));}
  return;
 }
 if(act==='clear-booking-search'){clearFeedback();bookingQuery='';bookingStaff='';root.querySelector('[data-booking-query]').value='';root.querySelector('[data-booking-staff]').value='';renderBookingView();return;}
 if(button.hasAttribute('data-booking-view-mode')||button.hasAttribute('data-day')||button.hasAttribute('data-booking-kind')||['today','new','resources'].includes(act))clearFeedback();
 if(button.dataset.bookingViewMode){viewMode=button.dataset.bookingViewMode;renderBookingView();return;}
 if(button.dataset.day&&panelOpen){closeBooking();if(panelOpen)return;}
 if(act==='close-booking'||act==='back'&&panelOpen){closeBooking();return;}
 if(act==='cancel-resource'){syncResourceDirty();if(dirty&&!g.confirm('설정 변경을 취소할까요?'))return;dirty=false;resourceSettings();return;}
 if(act==='patient-change'){const picker=root.querySelector('.su-patient .su-actions');if(picker)picker.hidden=false;root.querySelector('[data-patient-query]').focus();return;}if(act==='patient-unlink'){const b=mode==='consents'?doc.body:booking.body;b.patientId='';dirty=true;patientSummary();if(mode==='consents')syncConsentDirty();return;}
 if(button.dataset.duration){
  root.querySelector('[data-time-duration]').value=button.dataset.duration;
  dirty=true;syncCompactTime({skipUnchanged:true,resumeNextDay:true});
  return;
 }
 if(act==='recent-staff'){root.querySelectorAll('[name=staffIds]').forEach(x=>x.checked=recentStaff.includes(x.value));dirty=true;selectionSummary();schedulePreflight();return;}
 if(button.dataset.addResource){editBooking(bookingDraft(date,date===day()?Math.min(23.5,Math.ceil((Number(local(new Date()).slice(11,13))*60+Number(local(new Date()).slice(14)))/30)/2):9,button.dataset.addResource));return;}
 if(button.hasAttribute('data-booking-kind')){if(panelOpen){closeBooking();if(panelOpen)return;}bookingKind=button.dataset.bookingKind;resourceFilter='';listBookings();root.querySelector('[data-booking-kind="'+bookingKind+'"]').focus();return;}
 if(button.hasAttribute('data-slot-hour')){const resource=resources.find(r=>r.id===button.dataset.slotResource);if(canEdit()&&bookingsComplete&&resource?.active){const draft=bookingDraft(date,Number(button.dataset.slotHour),resource.id);draft.slotMax=Number(button.dataset.slotMax)||0;editBooking(draft);}return;}
 if(act==='current-hour'){if(viewMode!=='timetable'){viewMode='timetable';renderBookingView();}const wrap=root.querySelector('.su-timetable-wrap');if(wrap)wrap.scrollTo({top:Math.max(0,(Number(local(new Date()).slice(11,13))*60+Number(local(new Date()).slice(14)))*1.6-96),behavior:'smooth'});return;}
 if(button.dataset.deleteResource){const r=resources.find(x=>x.id===button.dataset.deleteResource);if(!canEdit()||!r||!g.confirm(r.name+'을(를) 삭제할까요? 기존 예약 기록은 보존됩니다.'+(dirty?' 저장하지 않은 설정은 사라집니다.':'')))return;run(async()=>{await request('resources/'+r.id+'/delete','POST',{revision:r.revision});if(!alive())return;dirty=false;resources=(await request('resources')).items;if(alive())resourceSettings();});return;}
 if(button.dataset.clearSign){signatures[button.dataset.clearSign]?.clear();return;}if(button.dataset.resource){if(dirty&&!g.confirm('저장하지 않은 시설·장비 설정을 버리고 이동할까요?'))return;dirty=false;if(canEdit())editResource(resources.find(x=>x.id===button.dataset.resource));return;}if(button.dataset.booking){editBooking(bookings.find(x=>x.id===button.dataset.booking));return;}if(button.dataset.consent){void readConsentDocument(button.dataset.consent,{fromList:true});return;}run(async(current,signal)=>{if(button.dataset.day){if(panelOpen){closeBooking();if(panelOpen)return;}date=shiftDay(date,Number(button.dataset.day));await load(false,signal);return;}
 if(['back','refresh','new','today','resources','new-resource','edit','copy'].includes(act)){if(dirty&&!g.confirm('저장하지 않은 입력 또는 서명이 있습니다. 버리고 이동할까요?'))return;dirty=false;}
 if(act==='back'||act==='refresh'){if(mode==='consents')root.classList.remove('su-panel-open');if(mode==='consents'&&act==='back')await returnConsentList(undefined,signal);else await load(false,signal);}else if(act==='more')await load(true,signal);else if(act==='today'){date=day();await load(false,signal);}else if(act==='new'&&canEdit()){if(mode==='consents'){rememberConsentList();newConsent();}else editBooking();}else if(act==='edit'&&canEdit())editConsent();else if(act==='annotate'&&canEdit())await annotateConsent();else if(act==='sign'&&canSign())await sign();else if(act==='print')print();else if(act==='copy'&&canEdit()){const body={...doc.body,supersedes:doc.id};delete body.signatures;delete body.confirmations;delete body.annotations;body.plannedAt='';body.emergency=false;body.emergencyAt='';body.emergencyReason='';doc={status:'draft',body};dirty=true;editConsent();}else if(act==='void'&&canVoidConsent()){const reason=g.prompt('철회·사용 중지 사유를 입력하세요. 서명된 원본은 보존됩니다.');if(!reason?.trim())return;const r=await request('consents/'+doc.id+'/void','POST',{revision:doc.revision,reason});if(alive()){doc=r.document;dirty=false;reviewConsent();}}else if(act==='resources'&&canEdit())resourceSettings();else if(act==='new-resource'&&canEdit())editResource();else if(act==='patient-search')await patientSearch();else if(act==='patient-register')await registerDocumentPatient();},{readOnly:['back','refresh','more'].includes(act)||mode==='bookings'&&(act==='today'||!!button.dataset.day)});};
 g.addEventListener('resize',scheduleConsentAreas);
 const onReturn=()=>{void refreshBoard(true);};if(mode==='bookings'){root.addEventListener('focusin',trackBookingInput);g.addEventListener('resize',layoutBookingPanel);g.addEventListener('scroll',layoutBookingPanel,true);g.addEventListener('focus',onReturn);document.addEventListener('visibilitychange',onReturn);}const refreshTimer=mode==='bookings'?g.setInterval(()=>void refreshBoard(),30000):null;
 const clock=mode==='bookings'?g.setInterval(()=>{if(!bookingVisible())return;const now=Date.now(),line=root.querySelector('.su-now-line');if(line){line.hidden=date!==day();line.style.top=((now-Date.parse(date+'T00:00:00+09:00'))/60000*1.6)+'px';}for(const node of root.querySelectorAll('.su-time-booking')){const b=bookings.find(x=>x.id===node.dataset.booking);if(!b)continue;const start=Date.parse(b.startAt),end=Date.parse(b.endAt),from=Date.parse(date+'T00:00:00+09:00'),phase=start<=now&&now<end?'예약 시간 중':start<from?'전날부터':end>from+86400000?'익일까지':'';let state=node.querySelector('.su-time-state');if(!state&&phase){state=document.createElement('span');state.className='su-time-state';node.querySelector('.su-time-label').append(state);}if(state)state.textContent=phase;node.setAttribute('aria-label',node.title+(phase?' · '+phase:''));}},30000):null;
 const unload=e=>{if(dirty||busy&&!pendingRead){e.preventDefault();e.returnValue='';}};g.addEventListener('beforeunload',unload);
 function showRecheckReturn(c){const back=document.createElement('button');back.type='button';back.dataset.recheckReturn='';back.textContent='재검 업무로 돌아가기 · 입력 유지';back.onclick=()=>{if(leave())g.ClinicConnections.recheck(c.recheckOrigin);};root.querySelector('[data-recheck-return]')?.remove();root.prepend(back);}
 async function reloadConsentAfterSigningConflict(action){
  const original=doc,openingSigned=action==='open-signed-consent';
  showConsentSignResult(openingSigned?'서명 원본을 불러오는 중…':'최신 동의서를 불러오는 중…',action,'neutral');
  const opened=await readConsentDocument(original.id,{signingAction:action});
  if(opened===true||!alive()||doc!==original)return;
  if(opened===undefined){
   const subject=openingSigned?'서명 원본을':'최신 동의서를';
   showConsentSignResult(subject+' 불러오지 못했습니다. 입력한 서명과 확인 항목은 유지됩니다.',action);
  }else if(openingSigned)showOtherSignedConsent();
  else showConsentSignResult('현재 서명과 확인 항목을 유지했습니다. 최신 동의서는 다시 열 수 있습니다.',action);
 }
 async function readConsentDocument(id,{fromList=false,signingAction}={}){
  if(fromList)rememberConsentList(id);
  const ticket=++searchEpoch;g.clearTimeout(searchTimer);
  return run(async(current,signal)=>{
   const result=(await request('consents/'+encodeURIComponent(id),'GET',undefined,signal)).document;
   if(!current()||ticket!==searchEpoch)return false;
   if(signingAction&&result?.id!==id)throw Error('같은 동의서의 최신본을 확인하지 못했습니다.');
   const deleted=isDeletedConsent(result),signed=result?.status==='signed';
   if(signingAction&&deleted){
    showDeletedConsentSigning(result);
    return true;
   }
   if(!result||(!fromList&&deleted))throw Error('삭제된 동의서입니다. 오늘 업무에서 목록을 새로고침해주세요.');
   if(signingAction&&signed&&signingAction!=='open-signed-consent'){
    showOtherSignedConsent(result);
    return true;
   }
   if(result.status==='draft'&&!deleted&&!result.body.annotations&&canEdit())await loadConsentPrefs({force:false});
   if(!current()||ticket!==searchEpoch)return false;
   if(signingAction&&dirty){
    const destination=signed?'서명 원본':'최신 동의서';
    const message=signed?'서명 원본을 불러왔습니다.':'최신 동의서를 불러왔습니다.';
    const choice=await consentDecision(signed?'서명 원본으로 이동할까요?':'최신 동의서로 이동할까요?',message+' 이동하면 입력한 서명과 확인 항목이 지워집니다.',[['cancel','계속 검토'],['discard',destination+' 열기',true]]);
    if(choice!=='discard'||!current()||ticket!==searchEpoch)return false;
   }
   doc=result;dirty=false;if(!fromList)shell();
   if(signingAction&&signed)openSignedConsent(result,false);
   else if(doc.status==='draft'&&!deleted&&!doc.body.annotations&&canEdit())editConsent({fillDefaults:true});
   else reviewConsent();
   return true;
  },{readOnly:true});
 }
 return {async openDocument(id){
  if(mode!=='consents'||!alive()||!id||(busy&&!pendingRead))return false;
  if(doc?.id===id&&root.querySelector('[data-consent-form],.su-consent-review,[data-act=print]'))return true;
  if(!leave(()=>void this.openDocument(id).catch(e=>{if(alive())error(e.message||'문서를 열지 못했습니다.');})))return false;
  return readConsentDocument(id);
 },connectionContext:()=>mode==='bookings'&&panelOpen&&booking?.id?{kind:mode,id:booking.id,date:date,patientId:booking.body.patientId,dirty:dirty||busy}:mode==='consents'&&doc?.id&&root.querySelector('[data-consent-form],.su-consent-review,[data-act=print]')?{kind:mode,id:doc.id,patientId:doc.body.patientId,dirty:dirty||busy}:null,
 async fromConnection(c,id){if(!alive()||busy||!leave())return false;const p=c.patient;
  if(mode==='consents'){if(id){doc=(await request('consents/'+encodeURIComponent(id))).document;if(doc.body.patientId!==p.id)throw Error('같은 환자의 동의서를 선택해주세요.');dirty=false;if(doc.status==='draft'&&!doc.body.annotations&&canEdit())editConsent({fillDefaults:true});else reviewConsent();}else{newConsent();doc.connectionContext=c;Object.assign(doc.body,{patientId:p.id,patientName:p.name,chartNumber:p.chartNumber,guardianName:p.guardianName,guardianPhone:p.guardianPhone||'',guardianAddress:p.guardianAddress||'',species:({dog:'개',cat:'고양이'})[g.ClinicConnections.species(p.species)]||p.species,sex:g.ClinicConnections.sexCode(p),plannedAt:c.plannedAt||c.date+'T09:00',title:c.title,diagnosis:c.diagnosis||'',doctorName:c.record?.surgeon||doc.body.doctorName});const doctor=consentPrefs().doctors.find(d=>d.name===doc.body.doctorName);doc.body.licenseNumber=doctor?.license||'';dirty=true;editConsent();}}
  else{date=c.date;await load();if(id){const found=bookings.find(x=>x.id===id&&x.body.patientId===p.id);if(!found)throw Error('예약을 다시 확인해주세요.');editBooking(found);}else{const draft=bookingDraft(c.date);draft.connectionContext=c;if(c.plannedAt){draft.startAt=new Date(c.plannedAt+':00+09:00').toISOString();draft.endAt=new Date(Date.parse(draft.startAt)+3600000).toISOString();}Object.assign(draft.body,{patientId:p.id,patientName:p.name,chartNumber:p.chartNumber,title:c.title,note:'원본: '+(g.ClinicConnections.names[c.kind]||'진료기록')+' · '+c.id});editBooking(draft);dirty=true;}}
  if(c.recheckOrigin)showRecheckReturn(c);
  return true;
 },async open(){if(!alive())return;if(mode==='bookings')restoreBookingInput();if(busy){if(pendingRead?.bookingRefresh)await refreshBoard(true);return;}if(mode==='bookings'&&root.querySelector('[data-booking-view]')){if(date===displayedBookingDate)await refreshBoard(true);else await run((_,signal)=>load(false,signal),{readOnly:true});return;}if(dirty)return;shell();await run((_,signal)=>load(false,signal),{readOnly:true});},leave,dispose(){cancelRead();cancelNextTimeRead();cancelBookingFacilitiesRead();disposed=true;pendingConsentSign=null;closedConsentDraft=null;inkEditor?.dispose();inkEditor=null;root.removeEventListener('input',deferDirty);root.removeEventListener('change',deferDirty);root.removeEventListener('click',deferDirty);root.removeEventListener('focusin',trackBookingInput);lastBookingInput=bookingReturnInput=null;seq++;searchEpoch++;g.clearTimeout(searchTimer);if(clock)g.clearInterval(clock);if(refreshTimer)g.clearInterval(refreshTimer);g.clearTimeout(preflightTimer);g.clearTimeout(feedbackTimer);preflightEpoch++;refreshEpoch++;g.removeEventListener('resize',layoutBookingPanel);g.removeEventListener('scroll',layoutBookingPanel,true);g.removeEventListener('focus',onReturn);document.removeEventListener('visibilitychange',onReturn);root.onkeydown=null;for(const frame of printFrames)frame.remove();printFrames.clear();doc=null;booking=null;consents=[];consentListState=null;bookings=[];root.querySelector('[data-consent-dialog]')?.close();root.replaceChildren();g.removeEventListener('beforeunload',unload);g.clearInterval(consentSignTimer);g.removeEventListener('resize',scheduleConsentAreas);}};
 }
 g.ClinicSupport={consentAnesthesiaDefaults,consentAnesthesiaPlans,consentSourceCompatible,consentTimeIssue,consentPageIdentity,consentOptionalSurgeryRows,consentSurgerySourceText,consentQuestionIdentity,consentCandidateTitle,consentNameMatches,consentAnesthesiaPlan,consentSourceTitle,consentPatientQuestion,consentOperations,consentOperationKey,consentOperationReuse,consentLookupQuery,consentTemplateMatches,consentSameSource,consentExactProcedure,consentChangeLimits,consentTemplateBody,consentSuggestedTemplates,consentPatientMethod,consentDraftModel,consentDraftText,consentDraftParse,consentDraftRender,seedConsentPreset,untouchedConsentPreset,consentHasPlaceholder,consentPrintTitle,consentTopic,consentSpecies,rankConsentSources,relatedConsentSources,consentSourceFields,educationSections,filterBookingItems,bookingConflicts,nextBookingOpening,freePeriods,bookingListHTML,mount,consentHTML,bookingSchedule,bookingDraft,timetableHTML};
})(window);
