(function(g){
 'use strict';
 const rate=16000,chunkSize=rate*24,overlapSize=rate*1.2;
 const workerUrl=new URL('clinic-note-dictation-worker.mjs?v=1',document.baseURI);
 const workletUrl=new URL('clinic-note-capture.js?v=1',document.baseURI);
 const canRecordUpload=()=>!!(g.isSecureContext&&g.navigator.mediaDevices?.getUserMedia&&g.MediaRecorder);
 const canRecord=()=>canRecordUpload()&&!!(g.OfflineAudioContext&&g.Worker&&g.WebAssembly);
 const prefersRecorder=()=>Boolean(g.navigator.userAgentData?.mobile||g.navigator.maxTouchPoints>0&&g.matchMedia('(pointer: coarse)').matches);
 const stopTracks=stream=>stream?.getTracks().forEach(track=>track.stop());
 const energy=samples=>samples.reduce((sum,value)=>sum+value*value,0)/samples.length;

 async function normalize(part){
  if(part.rate===rate)return part.samples;
  const offline=new g.OfflineAudioContext(1,Math.ceil(part.samples.length*rate/part.rate),rate);
  const buffer=offline.createBuffer(1,part.samples.length,part.rate);
  buffer.copyToChannel(part.samples,0);
  const source=offline.createBufferSource();
  source.buffer=buffer;source.connect(offline.destination);source.start();
  return (await offline.startRendering()).getChannelData(0);
 }

 function joinText(previous,text,overlap){
  if(!previous||!overlap)return [previous,text].filter(Boolean).join('\n');
  // A forced audio cut repeats a little context. Remove matching words only at the shared boundary.
  const words=value=>[...value.matchAll(/[\p{L}\p{N}]+/gu)];
  const tail=words(previous.slice(-120)),head=words(text.slice(0,120));
  for(let size=Math.min(tail.length,head.length,8);size>0;size--){
   const common=head.slice(0,size).map(word=>word[0].toLowerCase()).join('');
   if(common.length<3||tail.slice(-size).map(word=>word[0].toLowerCase()).join('')!==common)continue;
   const last=head[size-1],remaining=text.slice(last.index+last[0].length).replace(/^[\s.,!?。！？]+/u,'');
   return remaining?previous+' '+remaining:previous;
  }
  return previous+'\n'+text;
 }

 function create({phaseChanged,progress,finished,failed}){
  let task=null,worker=null;
  function dropWorker(){worker?.terminate();worker=null;}
  function changePhase(current,phase){current.phase=phase;phaseChanged(phase);}
  function closeContext(current){
   if(current.node){current.node.port.onmessage=null;current.node.disconnect();current.node=null;}
   if(current.context){void current.context.close().catch(()=>{});current.context=null;}
  }
  function release(current){
   g.clearTimeout(current.flushTimer);
   if(current.recorder){
    current.recorder.ondataavailable=current.recorder.onstop=current.recorder.onerror=null;
    if(current.recorder.state!=='inactive')current.recorder.stop();
   }
   stopTracks(current.stream);closeContext(current);
   current.queue.length=0;current.blobs.length=0;current.fallback=null;
  }
  function finish(current){
   if(task!==current||!current.ended||current.processing)return;
   task=null;release(current);phaseChanged('idle');
   if(current.text)finished(current.text,{missed:current.missed,interrupted:current.interrupted});
   else failed(current.error||(current.missed?'음성 변환을 완료하지 못했습니다. 다시 녹음하거나 키보드 마이크를 사용해주세요.':
    '인식한 문장이 없습니다. 마이크 가까이에서 다시 녹음해주세요.'));
  }
  function cancel({releaseModel=false}={}){
   const current=task;
   if(!current){if(releaseModel)dropWorker();return;}
   task=null;
   current.cancelRequest?.();
   release(current);
   if(current.processing||releaseModel)dropWorker();
   phaseChanged('idle');
  }
  function nextPart(current){
   if(current.queue.length)return current.queue.shift();
   const clip=current.fallback;
   if(!clip||clip.offset>=clip.samples.length)return null;
   const offset=clip.offset,end=Math.min(offset+chunkSize,clip.samples.length);
   clip.offset=end===clip.samples.length?end:end-overlapSize;
   return {rate,samples:clip.samples.slice(offset,end),overlap:offset>0};
  }
  function transcribe(current,samples){
   return new Promise((resolve,reject)=>{
    worker||=new g.Worker(workerUrl,{type:'module',name:'carestep-note-speech'});
    const instance=worker;
    const complete=(value,error)=>{
     g.clearTimeout(deadline);
     current.cancelRequest=null;
     instance.onmessage=instance.onerror=null;
     if(error){dropWorker();reject(Error(error));}
     else resolve(value);
    };
    const deadline=g.setTimeout(()=>complete('','음성 변환 시간이 초과됐습니다.'),120000);
    current.cancelRequest=()=>complete('');
    instance.onerror=()=>complete('','이 브라우저에서 음성을 변환하지 못했습니다.');
    instance.onmessage=({data})=>{
     if(task!==current)return;
     if(data.type==='loading')progress(current.phase==='recording'?'녹음 중 · 음성 변환 파일을 준비하고 있습니다.':'기기에서 음성 변환 파일을 준비하고 있습니다.');
     if(data.type==='working'&&current.phase==='converting')progress('남은 음성을 기기에서 글로 바꾸고 있습니다.');
     if(data.type==='result')complete(data.text);
     if(data.type==='failed')complete('','음성 구간을 변환하지 못했습니다.');
    };
    try{instance.postMessage({type:'transcribe',samples},[samples.buffer]);}
    catch(error){complete('',error.message||'음성 구간을 읽지 못했습니다.');}
   });
  }
  async function processQueue(current){
   if(task!==current||current.processing)return;
   current.processing=true;
   let part;
   while(task===current&&(part=nextPart(current))){
    try{
     const samples=await normalize(part);
     if(task!==current)break;
     if(samples.length<rate*0.35||energy(samples)<0.000004)continue;
     const text=await transcribe(current,samples);
     if(task!==current)break;
     if(text?.trim())current.text=joinText(current.text,text.trim(),part.overlap);
    }catch{current.missed++;}
   }
   current.processing=false;
   finish(current);
  }
  function captureEnded(current){
   g.clearTimeout(current.flushTimer);stopTracks(current.stream);closeContext(current);
   current.ended=true;void processQueue(current);
  }
  function attachWorklet(current){
   const context=current.context;
   const source=context.createMediaStreamSource(current.stream);
   const node=new g.AudioWorkletNode(context,'carestep-note-capture',{channelCountMode:'explicit',channelCount:1});
   current.node=node;
   node.port.onmessage=({data})=>{
    if(task!==current)return;
    if(data.samples?.length)current.queue.push({samples:data.samples,rate:data.rate,overlap:data.overlap});
    if(data.done)captureEnded(current);
    else void processQueue(current);
   };
   node.onprocessorerror=()=>{
    if(task!==current)return;
    current.missed++;current.interrupted=true;changePhase(current,'converting');captureEnded(current);
   };
   source.connect(node);node.connect(context.destination);
  }
  async function finishBlob(current){
   if(task!==current||current.decoding)return;
   current.decoding=true;
   try{
    const clip=new Blob(current.blobs,{type:current.recorder.mimeType||current.blobs[0]?.type});
    current.blobs=[];
    if(clip.size){
     const audio=await new g.OfflineAudioContext(1,1,rate).decodeAudioData(await clip.arrayBuffer());
     if(task!==current)return;
     const samples=Float32Array.from(audio.getChannelData(0));
     if(audio.numberOfChannels>1){
      for(let i=0;i<samples.length;i++){
       let sum=samples[i];
       for(let channel=1;channel<audio.numberOfChannels;channel++)sum+=audio.getChannelData(channel)[i];
       samples[i]=sum/audio.numberOfChannels;
      }
     }
     current.fallback={samples,offset:0};
    }
   }catch{current.missed++;}
   if(task===current)captureEnded(current);
  }
  function attachRecorder(current){
   current.recorder=new g.MediaRecorder(current.stream);
   current.recorder.ondataavailable=event=>{if(task===current&&event.data.size)current.blobs.push(event.data);};
   current.recorder.onstop=()=>{
    if(task!==current)return;
    if(current.phase==='recording'){current.interrupted=true;changePhase(current,'converting');}
    stopTracks(current.stream);void finishBlob(current);
   };
   current.recorder.onerror=()=>{
    if(task!==current)return;
    current.missed++;current.interrupted=true;changePhase(current,'converting');
    current.flushTimer=g.setTimeout(()=>void finishBlob(current),1800);
    stopTracks(current.stream);
   };
   current.recorder.start(2000);
  }
  function stop({interrupted=false}={}){
   const current=task;
   if(current?.phase!=='recording')return;
   current.interrupted=interrupted;
   changePhase(current,'converting');
   if(current.node){
    current.flushTimer=g.setTimeout(()=>{if(task===current){current.missed++;captureEnded(current);}},1800);
    current.node.port.postMessage('stop');
   }else if(current.recorder&&current.recorder.state!=='inactive')current.recorder.stop();
   stopTracks(current.stream);
  }
  async function prepareWorklet(current){
   const Audio=g.AudioContext||g.webkitAudioContext;
   if(!Audio||!g.AudioWorkletNode)return false;
   try{
    try{current.context=new Audio({sampleRate:rate});}
    catch{current.context=new Audio();}
    if(!current.context.audioWorklet)return false;
    await Promise.all([current.context.resume(),current.context.audioWorklet.addModule(workletUrl)]);
    return current.context?.state==='running';
   }catch{return false;}
  }
  async function start(){
   if(task||!canRecord())return false;
   const current={queue:[],blobs:[],text:'',missed:0,phase:'',ended:false,processing:false};
   task=current;changePhase(current,'permission');
   // Start AudioContext while the user gesture is still active, in parallel with microphone permission.
   const prepare=prepareWorklet(current);
   let prepareTimer;
   try{
    current.stream=await g.navigator.mediaDevices.getUserMedia({audio:{channelCount:{ideal:1}}});
    if(task!==current){stopTracks(current.stream);return false;}
    const available=await Promise.race([prepare,new Promise(resolve=>{prepareTimer=g.setTimeout(()=>resolve(false),4000);})]);
    if(task!==current){stopTracks(current.stream);return false;}
    if(available)try{attachWorklet(current);}catch{closeContext(current);}
    if(!current.node){closeContext(current);attachRecorder(current);}
    for(const track of current.stream.getTracks())track.addEventListener?.('ended',()=>{if(task===current)stop({interrupted:true});});
    changePhase(current,'recording');return true;
   }catch(error){
    if(task!==current)return false;
    current.error=error.name==='NotAllowedError'?'브라우저의 마이크 권한을 허용한 뒤 다시 눌러주세요.':
     '마이크를 열지 못했습니다. 마이크 연결이나 브라우저 권한을 확인해주세요.';
    current.ended=true;finish(current);return false;
   }finally{g.clearTimeout(prepareTimer);}
  }
  return {start,stop,cancel,get phase(){return task?.phase||'idle';}};
 }
 function createUploadRecorder({phaseChanged,captured,failed}){
  const maxBytes=24000000;
  const supported=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/wav'];
  let task=null;
  function release(current){
   g.clearTimeout(current.timer);
   if(current.recorder){
    current.recorder.ondataavailable=current.recorder.onstop=current.recorder.onerror=null;
    if(current.recorder.state!=='inactive')current.recorder.stop();
   }
   stopTracks(current.stream);
  }
  function end(current,clip,message){
   if(task!==current)return;
   task=null;
   release(current);
   if(clip)captured(clip,current.interrupted);
   else if(message)failed(message);
   phaseChanged('idle');
  }
  function stop({interrupted=false}={}){
   const current=task;
   if(current?.phase!=='recording')return;
   current.interrupted=interrupted;
   current.phase='finishing';
   phaseChanged(current.phase);
   current.timer=g.setTimeout(()=>end(current,null,'녹음을 마무리하지 못했습니다. 다시 녹음해주세요.'),3000);
   if(current.recorder.state!=='inactive')current.recorder.stop();
   stopTracks(current.stream);
  }
  async function start(){
   if(task||!canRecordUpload())return;
   const current={phase:'permission',parts:[],bytes:0};
   task=current;phaseChanged(current.phase);
   try{
    const mimeType=supported.find(type=>g.MediaRecorder.isTypeSupported?.(type));
    const stream=await g.navigator.mediaDevices.getUserMedia({audio:{channelCount:{ideal:1}}});
    if(task!==current){stopTracks(stream);return;}
    current.stream=stream;
    const recorder=current.recorder=mimeType?new g.MediaRecorder(stream,{mimeType}):new g.MediaRecorder(stream);
    recorder.ondataavailable=({data})=>{
     if(task!==current||!data.size)return;
     current.bytes+=data.size;
     if(current.bytes>maxBytes){end(current,null,'녹음 용량을 넘었습니다. 짧게 나눠 녹음해주세요.');return;}
     current.parts.push(data);
     if(current.bytes>=maxBytes-512000)stop({interrupted:true});
    };
    recorder.onstop=()=>{
     if(task!==current)return;
     const type=recorder.mimeType||current.parts[0]?.type||'';
     const clip=new g.Blob(current.parts,{type});
     current.interrupted||=current.phase==='recording';
     end(current,clip.size?clip:null,'녹음된 소리가 없습니다. 마이크를 확인해주세요.');
    };
    recorder.onerror=()=>end(current,null,'녹음을 완료하지 못했습니다. 마이크를 확인해주세요.');
    for(const track of stream.getTracks())track.addEventListener?.('ended',()=>{if(task===current)stop({interrupted:true});});
    recorder.start(1000);
    current.phase='recording';phaseChanged(current.phase);
   }catch(error){
    end(current,null,error.name==='NotAllowedError'?'브라우저의 마이크 권한을 허용한 뒤 다시 눌러주세요.':'마이크를 열지 못했습니다. 연결이나 브라우저 권한을 확인해주세요.');
   }
  }
  function cancel(){if(task)end(task);}
  return {start,stop,cancel,get phase(){return task?.phase||'idle';}};
 }
 g.ClinicNoteDictation={canRecord,prefersRecorder,create,canRecordUpload,createUploadRecorder};
})(window);
