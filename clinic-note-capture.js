class CarestepNoteCapture extends AudioWorkletProcessor {
 constructor(){
  super();
  this.buffer=new Float32Array(Math.round(sampleRate*24));
  this.minimum=Math.round(sampleRate*17);
  this.quietTarget=Math.round(sampleRate*0.3);
  this.overlapSize=Math.round(sampleRate*1.2);
  this.used=0;
  this.carried=0;
  this.quiet=0;
  this.closed=false;
  this.port.onmessage=({data})=>{
   if(data!=='stop'||this.closed)return;
   this.closed=true;
   this.emit(true,false);
  };
 }
 emit(done,overlap){
  const samples=this.used>this.carried?this.buffer.slice(0,this.used):null;
  this.port.postMessage({samples,rate:sampleRate,overlap:this.carried>0,done},samples?[samples.buffer]:[]);
  const carry=overlap?Math.min(this.overlapSize,this.used):0;
  if(carry)this.buffer.copyWithin(0,this.used-carry,this.used);
  this.used=this.carried=carry;
  this.quiet=0;
 }
 process(inputs){
  if(this.closed)return false;
  const input=inputs[0]?.[0];
  if(!input)return true;
  for(const value of input){
   this.buffer[this.used++]=value;
   this.quiet=Math.abs(value)<0.012?this.quiet+1:0;
   const atPause=this.used>=this.minimum&&this.quiet>=this.quietTarget;
   if(atPause||this.used===this.buffer.length)this.emit(false,!atPause);
  }
  return true;
 }
}

registerProcessor('carestep-note-capture',CarestepNoteCapture);
