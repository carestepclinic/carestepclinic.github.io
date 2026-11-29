(function(root){
'use strict';
function resolve(url,hasSession){
 if(hasSession)return null;
 const value=new URL(url).searchParams.get('entry');
 return ['signup','demo'].includes(value)?value:null;
}
function apply(options){
 const kind=resolve(options.url,options.hasSession());if(!kind)return false;
 const url=new URL(options.url);url.searchParams.delete('entry');
 options.replace(url.pathname+url.search+url.hash);
 if(kind==='signup')options.signup();else options.demo();return true;
}
if(typeof module==='object'&&module.exports){module.exports={resolve,apply};return;}
function start(){apply({url:root.location.href,hasSession:()=>!!saasToken,replace:url=>root.history.replaceState(root.history.state,'',url),signup:()=>{saasSelectAuth('register');document.getElementById('saasRegisterClinic')?.focus();},demo:()=>saasEnterDemo()});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(typeof window==='object'?window:globalThis);
