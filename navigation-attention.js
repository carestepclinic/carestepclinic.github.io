/* Reflect existing permitted submenu notices; no requests or new counts. */
(function(){
 'use strict';
 const nav=document.querySelector('.clinic-navigation')||document.getElementById('nav');if(!nav)return;
 const sidebar=nav.closest('.sidebar'),followupSource=nav.querySelector('#navFollowupBadge');
 const groupSelector='[data-nav-group],[data-hq-nav-group]';
 const sourceSelector='#navFollowupBadge,#onboardingNavBadge,.hq-nav-items .hq-nav-count';
 function pending(source){
  if(source.closest('[hidden],.hidden,.saas-hidden,.role-ui-hidden'))return false;
  const item=source.closest('button');if(!item||getComputedStyle(item).display==='none'||getComputedStyle(source).display==='none')return false;
  const value=source.textContent.trim();if(!value)return false;
  if(source.id==='onboardingNavBadge')return !source.classList.contains('done');
  return /[1-9]/.test(value);
 }
 function syncFollowup(button){
  const show=!button.hidden&&!!followupSource&&pending(followupSource);
  let badge=button.querySelector('.cs-shortcut-attention');
  if(!badge&&show){
   badge=document.createElement('span');
   badge.className='cs-shortcut-attention';
   badge.textContent='확인 필요';
   badge.setAttribute('aria-hidden','true');
   button.append(badge);
  }
  if(badge&&badge.hidden===show)badge.hidden=!show;
  if(show)button.setAttribute('aria-description','확인 필요');
  else if(button.getAttribute('aria-description')==='확인 필요')button.removeAttribute('aria-description');
 }
 if(followupSource)window.ClinicNavigationAttention={syncFollowup};
 function sync(){
  for(const group of nav.querySelectorAll(groupSelector)){
   const header=group.querySelector(':scope>summary,:scope>[data-hq-nav-toggle]');if(!header)continue;
   let badge=header.querySelector('.nav-group-attention');if(!badge){badge=document.createElement('span');badge.className='nav-group-attention';badge.textContent='확인';badge.setAttribute('aria-label','확인할 항목 있음');badge.title='분류를 펼쳐 확인할 항목을 확인하세요';header.insertBefore(badge,header.querySelector('i'));}
   const show=[...group.querySelectorAll(sourceSelector)].some(pending);if(badge.hidden===show)badge.hidden=!show;
  }
  if(sidebar&&followupSource)sidebar.querySelectorAll('[data-followup-shortcut]').forEach(syncFollowup);
 }
 sync();
 new MutationObserver(changes=>{if(changes.some(change=>{const target=change.target.nodeType===1?change.target:change.target.parentElement;return !target?.closest('.nav-group-attention,.cs-shortcut-attention');}))sync();}).observe(nav,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','class','style']});
})();
