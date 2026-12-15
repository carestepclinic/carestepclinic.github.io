(function(g){
 'use strict';
 const rate=16000,recordLimit=45000;
 const workerUrl=new URL('clinic-note-dictation-worker.mjs?v=1',document.baseURI);
 const canRecord=()=>!!(g.isSecureContext&&g.navigator.mediaDevices?.getUserMedia&&g.MediaRecorder&&g.OfflineAudioContext&&g.Worker&&g.WebAssembly);
 const prefersRecorder=()=>Boolean(g.navigator.userAgentData?.mobile||g.navigator.maxTouchPoints>0&&g.matchMedia('(pointer: coarse)').matches);
 const stopTracks=stream=>stream?.getTracks().forEach(track=>track.stop());

 async function samplesFrom(blob){
  const decoder=new g.OfflineAudioContext(1,1,rate);
  const audio=await decoder.decodeAudioData(await blob.arrayBuffer());
  if(audio.duration<0.35)throw Error('녹음이 너무 짧습니다. 다시 녹음해주세요.');
  const samples=new Float32Array(Math.min(audio.length,rate*(recordLimit/1000+1)));
  for(let channel=0;channel<audio.numberOfChannels;channel++){
   const values=audio.getChannelData(channel);
   for(let i=0;i<samples.length;i++)samples[i]+=values[i]/audio.numberOfChannels;
  }
  const energy=samples.reduce((sum,value)=>sum+value*value,0)/samples.length;
  if(energy<0.000004)throw Error('목소리가 잘 들리지 않았습니다. 마이크 가까이에서 다시 녹음해주세요.');
  return samples;
 }

 function create({phaseChanged,progress,finished,failed}){
  let task=null,worker=null;
  function dropWorker(){worker?.terminate();worker=null;}
  function changePhase(current,phase){
   current.phase=phase;phaseChanged(phase);
  }
  function release(current){
   g.clearTimeout(current.timer);g.clearTimeout(current.deadline);
   if(current.recorder){
    current.recorder.ondataavailable=current.recorder.onstop=current.recorder.onerror=null;
    if(current.recorder.state!=='inactive')current.recorder.stop();
   }
   stopTracks(current.stream);current.chunks=[];
  }
  function finish(current,text,error){
   if(task!==current)return;
   task=null;release(current);
   phaseChanged('idle');
   if(error)failed(error);
   else finished(text);
  }
  function cancel({releaseModel=false}={}){
   const current=task;
   if(!current){if(releaseModel)dropWorker();return;}
   task=null;
   release(current);
   if(current.phase==='converting'||releaseModel)dropWorker();
   phaseChanged('idle');
  }
  async function convert(current){
   stopTracks(current.stream);
   if(task!==current)return;
   try{
    const clip=new Blob(current.chunks,{type:current.recorder.mimeType||current.chunks[0]?.type});
    current.chunks=[];
    if(!clip.size)throw Error('녹음한 음성이 없습니다. 다시 녹음해주세요.');
    const samples=await samplesFrom(clip);
    if(task!==current)return;
    worker||=new g.Worker(workerUrl,{type:'module',name:'carestep-note-speech'});
    worker.onerror=()=>{
     if(task!==current)return;
     dropWorker();finish(current,'','이 브라우저에서 음성을 변환하지 못했습니다. 다시 시도하거나 키보드 마이크를 사용해주세요.');
    };
    worker.onmessage=({data})=>{
     if(task!==current)return;
     if(data.type==='loading')progress('기기에서 음성 변환 파일을 준비하고 있습니다.');
     if(data.type==='working')progress('녹음한 음성을 기기에서 글로 바꾸는 중입니다.');
     if(data.type==='result')finish(current,data.text,data.text?'':'인식한 문장이 없습니다. 다시 녹음해주세요.');
     if(data.type==='failed'){
      dropWorker();finish(current,'','음성 변환을 완료하지 못했습니다. 연결을 확인한 뒤 다시 녹음하거나 키보드 마이크를 사용해주세요.');
     }
    };
    current.deadline=g.setTimeout(()=>{
     if(task!==current)return;
     dropWorker();finish(current,'','기기에서 변환하는 데 시간이 오래 걸립니다. 더 짧게 녹음해주세요.');
    },120000);
    worker.postMessage({type:'transcribe',samples},[samples.buffer]);
   }catch(error){
    if(task===current)finish(current,'',error.message||'녹음한 음성을 읽지 못했습니다.');
   }
  }
  function stop(){
   const current=task;
   if(current?.recorder?.state!=='recording')return;
   g.clearTimeout(current.timer);
   changePhase(current,'converting');
   current.recorder.stop();
   stopTracks(current.stream);
  }
  async function start(){
   if(task||!canRecord())return false;
   const current={chunks:[],recorder:null,stream:null};
   task=current;changePhase(current,'permission');
   try{
    current.stream=await g.navigator.mediaDevices.getUserMedia({audio:{channelCount:{ideal:1}}});
    if(task!==current){stopTracks(current.stream);return false;}
    current.recorder=new g.MediaRecorder(current.stream);
    current.recorder.ondataavailable=event=>{if(task===current&&event.data.size)current.chunks.push(event.data);};
    current.recorder.onstop=()=>{if(task===current){if(current.phase==='recording')changePhase(current,'converting');void convert(current);}};
    current.recorder.onerror=()=>finish(current,'','녹음을 완료하지 못했습니다. 마이크를 확인해주세요.');
    current.recorder.start();
    changePhase(current,'recording');
    current.timer=g.setTimeout(stop,recordLimit);
    return true;
   }catch(error){
    if(task!==current)return false;
    const message=error.name==='NotAllowedError'?'브라우저의 마이크 권한을 허용한 뒤 다시 눌러주세요.':
     '마이크를 열지 못했습니다. 마이크 연결이나 브라우저 권한을 확인해주세요.';
    finish(current,'',message);
    return false;
   }
  }
  return {start,stop,cancel,get phase(){return task?.phase||'idle';}};
 }
 g.ClinicNoteDictation={canRecord,prefersRecorder,create};
})(window);
