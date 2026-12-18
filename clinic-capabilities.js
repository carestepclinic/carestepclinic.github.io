(function(g){'use strict';
/* CLINIC_CAPABILITY_CATALOG_START */
const CLINIC_MODULES = [
 ['ward','입원·처치 보드','clinicalWard'],['anesthesia','마취·수술 기록','clinicalAnesthesia'],
 ['dental','치과기록','clinicalDental'],['neuro','신경검사 기록','clinicalNeuro'],
 ['ophthalmic','안과기록','clinicalOphthalmic'],['chronic','만성질환 기록','clinicalChronic'],['healthcheck','건강검진 기록','clinicalHealthcheck'],
 ['protocols','진료 프로토콜','clinicalProtocols']
];
const CLINIC_FEATURES = [...CLINIC_MODULES.map(([id,label,key])=>({id,label,key,pro:['ward','protocols'].includes(id)})),
 {id:'calculator',label:'처방·처치 계산',key:'clinicalCalculator',pro:false},
 {id:'trainingRead',label:'승인된 직원 교육자료 열람',key:'trainingLibrary',pro:false},
 {id:'trainingManage',label:'교육 배정·이수 관리',key:'trainingManagement',pro:true},
 {id:'labImport',label:'검사결과 파일 인식',key:'clinicalLabImport',pro:true}];
const CLINIC_PRO_FEATURES = [
 {id:'visitdraft',label:'진료 요약·보호자 안내',key:'clinicalVisitSummary'},
 {id:'personnel',label:'직원 인사 관리',key:'staffPersonnel'},
 {id:'attendance',label:'직원 근태 관리',key:'staffAttendance'}
];
function clinicProFeaturePlan(code){return code==='PRO'||code==='ENTERPRISE';}
function clinicProFeatures(code){return Object.fromEntries(CLINIC_PRO_FEATURES.map(({key})=>[key,clinicProFeaturePlan(code)]));}
function clinicClinicalFeatures(features={}){return {...Object.fromEntries(CLINIC_FEATURES.map(x=>[x.key,true])),...features};}
function clinicContractFeatures(catalog={},stored){return {...catalog,...Object.fromEntries(CLINIC_FEATURES.map(x=>[x.key,stored?.[x.key]!==false]))};}
function clinicRecommendedFeatures(code){return {...Object.fromEntries(CLINIC_FEATURES.map(x=>[x.key,true])),...clinicProFeatures(code)};}
function clinicRecordModule(item){return ['dental','neuro','ophthalmic','chronic','healthcheck'].includes(item?.body?.category)?item.body.category:item?.kind==='surgery'?'anesthesia':'ward';}
/* CLINIC_CAPABILITY_CATALOG_END */
g.ClinicCapabilities={modules:CLINIC_MODULES,features:[...CLINIC_FEATURES,...CLINIC_PRO_FEATURES],proFeatures:CLINIC_PRO_FEATURES,proPlan:clinicProFeaturePlan,featuresFor:clinicClinicalFeatures,contractFeatures:clinicContractFeatures,recommended:clinicRecommendedFeatures};})(typeof window==='undefined'?globalThis:window);

(function(g){
 'use strict';
 function allowed(tab,{authenticated,plan,can}){
  if(!authenticated||!g.ClinicCapabilities.proPlan(plan))return false;
  if(tab==='paycompare')return can('personnel.manage');
  const read=can('patients.read')&&can('records.read');
  return tab==='estimate'?read:tab==='visitdraft'&&read&&can('records.edit')&&can('clinical.approve');
 }
 function available(tab){
  const me=typeof saasMe==='undefined'?null:saasMe;
  if((tab==='visitdraft'||tab==='paycompare')&&g.saasProWorkflow?.(tab==='visitdraft'?'clinicalVisitSummary':'staffPersonnel')===false)return false;
  return allowed(tab,{authenticated:typeof saasMode!=='undefined'&&saasMode==='auth',plan:me?.entitlements?.plan?.planCode||me?.clinic?.plan,
   can:key=>typeof clinicPermissionKeys==='function'&&clinicPermissionKeys(me?.permissions,me?.role).includes(key)});
 }
 g.ClinicProAccess={allowed,available};
})(typeof window==='undefined'?globalThis:window);
