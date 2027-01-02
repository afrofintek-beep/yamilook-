import {setGain} from './studio-mixer';
export type StudioAudio = {element:HTMLVideoElement;volume:number};
const sources=new WeakMap<HTMLVideoElement,MediaElementAudioSourceNode>();
export class StudioMediaAudio {
 private volume=-1;
 private current:HTMLVideoElement|null=null;
 private source:MediaElementAudioSourceNode|null=null;
 private gain:GainNode|null=null;
 constructor(private ctx:AudioContext,private dest:AudioNode){}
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
  if(this.gain&&input&&this.volume!==input.volume){
    const value=Math.max(0,Math.min(1,input.volume));
    if(this.volume<0)this.gain.gain.value=value;
    else setGain(this.ctx,this.gain.gain,value);
    this.volume=input.volume;
  }
 }
 dispose(){
  if(this.current)this.current.muted=true;
  if(this.source&&this.gain){try{this.source.disconnect(this.gain);}catch{/* already disconnected */}}
  this.gain?.disconnect();
  this.volume=-1;this.current=null;this.source=null;this.gain=null;
 }
}
