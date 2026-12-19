/* Search terms for named surgical explanations. Approval and procedure matching stay with the callers. */
(function(g){'use strict';
 const entries=[
  {species:['dog','cat','both'],procedure:/상처.*(?:세척|변연절제|봉합)|(?:교상|열상).*(?:세척|봉합)|wound (?:exploration|debridement|closure)/,terms:['교상','물림 상처','열상','찢어진 상처','상처 탐색','상처 세척','변연절제','상처 봉합','bite wound','laceration','wound closure']},
  {species:['cat'],procedure:/농양.*(?:절개|배농|배액)|abscess.*drainage/,terms:['고양이 교상 농양','피하 농양','교상 농양','농양 절개','농양 배농','농양 배액','abscess drainage','I&D']},
  {species:['cat'],procedure:/(?:치아 흡수|치아흡수|tooth resorption|forl).*(?:발치|extraction)|(?:발치|extraction).*(?:치아 흡수|치아흡수|tooth resorption|forl)/,terms:['치아흡수병변','치아흡수성병변','치아흡수성 병변','치아 흡수','흡수성 치아 병변','tooth resorption','TR','FORL']},
  {species:['cat'],procedure:/골절.*(?:정복|고정)|(?:정복|고정).*골절|fracture (?:repair|reduction|fixation|stabilization)/,terms:['사지 골절','사지골절','골절 정복','골절 고정','골절 내고정','limb fracture','fracture fixation','ORIF']},
  {species:['dog','cat','both'],procedure:/안검 ?내반.*(?:교정|수술)|눈꺼풀.*(?:말림|내반).*교정|entropion (?:repair|correction)/,terms:['안검내반','안검 내반증','눈꺼풀 안쪽 말림','눈꺼풀 내반','안검내반 교정','entropion']},
  {species:['dog'],procedure:/(?:제 ?3 ?안검|순막|체리 ?아이|cherry eye).*(?:복원|복위|정복|reposition)/,terms:['제3안검샘 탈출','제3안검선 탈출','제삼안검샘 탈출','순막샘 탈출','순막선 탈출','체리아이','체리 아이','cherry eye']},
  {species:['cat'],procedure:/유선.*(?:종양 )?(?:절제|제거)|mammary .*(?:excision|resection)|mastectomy/,terms:['고양이 유선종양','유선 종양','유선종양','유선암','유선 절제','유선종양 절제','유선 전적출','mammary tumor','mastectomy']},
  {species:['cat'],procedure:/결장.*(?:아전|부분).*절제|(?:아전|부분).*결장.*절제|subtotal colectomy/,terms:['고양이 거대결장','거대결장증','거대 결장','만성 변비 거대결장','결장 아전절제','결장아전절제술','megacolon','subtotal colectomy']}
 ];
 const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]+/g,' ').trim();
 const compact=value=>normalize(value).replace(/\s/g,'');
 function searchTerm(query){return normalize(query).replace(/(?:^| )(?:개|강아지|반려견|고양이|반려묘|dog|cat|canine|feline|수술|동의서)(?= |$)/g,' ').trim();}
 function species(value){
  const name=normalize(value);
  const dog=/(?:^| )(?:개|강아지|반려견|dog|canine)(?: |$)/.test(name);
  const cat=/(?:^| )(?:고양이|반려묘|cat|feline)(?: |$)/.test(name);
  return name==='both'||dog&&cat?'both':dog?'dog':cat?'cat':'';
 }
 const abbreviations=new Set(entries.flatMap(entry=>entry.terms.filter(term=>/^[A-Z][A-Z&]+$/.test(term)).map(compact)));
 function isAbbreviation(query){return abbreviations.has(compact(searchTerm(query)));}
 function matches(item,query){
  const term=compact(searchTerm(query));
  if(term.length<2)return false;
  const animal=species(item.species)||species(item.title),requested=species(query);
  if(requested&&requested!=='both'&&animal!=='both'&&requested!==animal)return false;
  const namedProcedure=normalize([item.procedure,item.title].join(' '));
  return entries.some(entry=>entry.species.includes(animal)&&entry.procedure.test(namedProcedure)&&entry.terms.some(alias=>compact(searchTerm(alias))===term));
 }
 function inNames(item,query){
  const term=compact(searchTerm(query));
  return [item.title,item.disease||item.body?.disease,item.procedure].some(name=>String(name||'').replace(/\bi\s*&\s*d\b/gi,'id').normalize('NFKC').toLowerCase().split(/[^a-z0-9]+/).includes(term));
 }
 g.CarestepConsentSearch={matches,isAbbreviation,inNames};
})(window);

