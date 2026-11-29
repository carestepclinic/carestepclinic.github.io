(function(root){
'use strict';
const ENDPOINT='https://carestep-ai-api.kk04sdw.workers.dev/voice/request';
const PARENTS=['https://carestep.kr','https://www.carestep.kr','https://carestep-clinic-introduction.claysong64.chatgpt.site'];
const PLANS=['미정','BASIC','PRO','ENTERPRISE','PILOT'];
function prepare(values){
 const str=(k,max)=>String(values[k]||'').trim().slice(0,max);
 const clinic=str('clinic',100),email=str('email',180),message=str('message',1200);
 if(!clinic)throw Error('병원명을 입력해주세요.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('회신 이메일을 확인해주세요.');
 if(!values.consent)throw Error('문의 접수·회신을 위한 정보 제공에 동의해주세요.');
 if(/01[016789][\s.-]?\d{3,4}[\s.-]?\d{4}|(?:환자명|보호자명|차트번호|주민등록번호)\s*[:：]/i.test(message))throw Error('환자·보호자 식별정보나 개인 휴대전화 번호를 지운 뒤 보내주세요.');
 return {type:'inquiry',title:'소개 홈페이지 · 도입 문의',inquiryCategory:'도입 상담',clinicName:clinic,contactEmail:email,website:str('website',200),details:['관심 요금제: '+(PLANS.includes(values.plan)?values.plan:'미정'),'관심 기능: '+str('topic',80),'사용 중인 차트: '+(str('emr',100)||'미입력'),'',message||'선택한 기능과 체험·도입 절차를 안내해주세요.','', '정보 제공 동의: 문의 접수·회신 목적에 동의'].join('\n')};
}
async function send(body,fetcher=root.fetch.bind(root)){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{const response=await fetcher(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',referrerPolicy:'no-referrer',body:JSON.stringify(body),signal:controller.signal});let data;try{data=await response.json();}catch{throw Error('접수 결과를 확인하지 못했습니다. 다시 보내기 전에 이메일로 접수 여부를 확인해주세요.');}
 if(!response.ok){if(response.status>=500)throw Error('접수 결과를 확인하지 못했습니다. 입력은 유지했습니다. 다시 보내기 전에 이메일로 확인해주세요.');throw Error(data.error||'접수되지 않았습니다. 입력 내용을 확인해주세요.');}
 if(data.ok!==true||!/^cv_[a-f0-9-]{36}$/i.test(data.requestId||''))throw Error('접수번호를 확인하지 못했습니다. 다시 보내기 전에 이메일로 접수 여부를 확인해주세요.');
 return data.requestId;
 }catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('연결이 끊겨 접수 여부를 확인하지 못했습니다. 입력은 유지했습니다. 중복 접수를 피하려면 이메일로 먼저 확인해주세요.');throw e;}finally{clearTimeout(timer);}
}
function mount(doc){
 const form=doc.getElementById('public-inquiry');if(!form)return;
 let busy=false,complete=false,parentOrigin='';const fields=doc.getElementById('inquiry-fields'),result=doc.getElementById('inquiry-result'),again=doc.getElementById('new-inquiry');
 const report=()=>{if(parentOrigin&&root.parent!==root)root.parent.postMessage({type:'carestep-inquiry-height',height:Math.ceil(doc.documentElement.getBoundingClientRect().height)},parentOrigin);};
 const show=(message,ok)=>{result.hidden=false;result.className=ok?'success':'error';result.textContent=message;result.focus();report();};
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||complete)return;if(!form.reportValidity())return;let payload;try{const v=Object.fromEntries(new FormData(form));v.consent=form.elements.consent.checked;payload=prepare(v);}catch(err){show(err.message,false);return;}
 busy=true;fields.disabled=true;const submit=form.querySelector('[type=submit]');submit.textContent='접수 중…';result.hidden=true;
 try{const id=await send(payload);complete=true;form.hidden=true;again.hidden=false;show('문의가 접수되었습니다.\n접수번호: '+id+'\n입력한 이메일로 답변을 안내하겠습니다.',true);form.reset();}
 catch(err){show(err.message,false);}finally{busy=false;fields.disabled=false;submit.textContent='문의 접수하기';report();}});
 again.onclick=()=>{complete=false;again.hidden=true;result.hidden=true;form.hidden=false;form.elements.clinic.focus();report();};
 root.addEventListener('message',e=>{if(e.source!==root.parent||!PARENTS.includes(e.origin)||e.data?.type!=='carestep-inquiry-context')return;parentOrigin=e.origin;doc.body.classList.add('embedded');if(!busy&&!complete){const {plan,topic}=e.data;if(PLANS.includes(plan))form.elements.plan.value=plan;if([...form.elements.topic.options].some(o=>o.value===topic))form.elements.topic.value=topic;}report();});
 const q=new URLSearchParams(root.location.search);if(PLANS.includes(q.get('plan')))form.elements.plan.value=q.get('plan');if([...form.elements.topic.options].some(o=>o.value===q.get('topic')))form.elements.topic.value=q.get('topic');
 root.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue='';}});
 if(root.ResizeObserver)new ResizeObserver(report).observe(doc.body);
}
if(typeof module==='object'&&module.exports)module.exports={prepare,send,PARENTS};else mount(root.document);
})(typeof window==='object'?window:globalThis);
