export type StudioAudio = {element:HTMLVideoElement;volume:number};
const sources=new WeakMap<HTMLVideoElement,MediaElementAudioSourceNode>();
export class StudioMediaAudio {
 private current:HTMLVideoElement|null=null;
 private source:MediaElementAudioSourceNode|null=null;
 private gain:GainNode|null=null;
 constructor(private ctx:AudioContext,private dest:MediaStreamAudioDestinationNode){}
 sync(input:StudioAudio|null){
  if(!input||input.element!==this.current){
   this.dispose();
   if(!input)return;
   try{
    const source=sources.get(input.element)??this.ctx.createMediaElementSource(input.element);
    sources.set(input.element,source);
    const gain=this.ctx.createGain();
    this.current=input.element;this.source=source;this.gain=gain;
    source.connect(gain);gain.connect(this.dest);
    // No speaker output: avoid echo or publishing through the microphone.
    input.element.muted=false;
   }catch{this.dispose();return;}
  }
  if(this.gain&&input)this.gain.gain.value=Math.max(0,Math.min(1,input.volume));
 }
 dispose(){
  if(this.current)this.current.muted=true;
  if(this.source&&this.gain){try{this.source.disconnect(this.gain);}catch{/* already disconnected */}}
  this.gain?.disconnect();
  this.current=null;this.source=null;this.gain=null;
 }
}
