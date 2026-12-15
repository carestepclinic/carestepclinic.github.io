import {env,pipeline} from './vendor/carestep-note-voice-1/transformers.min.js';

const assets=new URL('./vendor/carestep-note-voice-1/',import.meta.url);
const fetchLocal=self.fetch.bind(self);
// The worker only retrieves the static files used by the local model.
self.fetch=(input,options)=>{
 const url=new URL(input instanceof Request?input.url:input,self.location.href);
 const method=options?.method||(input instanceof Request?input.method:'GET');
 if(url.origin!==assets.origin||!url.pathname.startsWith(assets.pathname)||method.toUpperCase()!=='GET'||options?.body){
  return Promise.reject(new Error('Only local speech model assets may be retrieved.'));
 }
 return fetchLocal(input,options);
};
env.allowRemoteModels=false;
env.allowLocalModels=true;
env.localModelPath=new URL('models/',assets).href;
env.useBrowserCache=true;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.proxy=false;
env.backends.onnx.wasm.wasmPaths=assets.href;

let transcriber;
self.onmessage=async({data})=>{
 if(data?.type!=='transcribe'||!(data.samples instanceof Float32Array))return;
 try{
  if(!transcriber){
   self.postMessage({type:'loading'});
   transcriber=await pipeline('automatic-speech-recognition','whisper-tiny',{
    device:'wasm',dtype:'q8',local_files_only:true
   });
  }
  self.postMessage({type:'working'});
  const result=await transcriber(data.samples,{language:'korean',task:'transcribe',
   chunk_length_s:28,stride_length_s:3,return_timestamps:false});
  self.postMessage({type:'result',text:result.text.trim()});
 }catch{
  self.postMessage({type:'failed'});
 }
};
