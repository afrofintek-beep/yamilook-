export type Fader = { volume:number; muted:boolean };
export const unity:Fader={volume:100,muted:false};
export const master='master', media='media';
export const voice=(sid:string)=>'mic:'+sid;

export function decibels(peak:number){
  if(!(peak>0))return -60;
  return Math.min(12,Math.max(-60,Math.round(20*Math.log10(peak))));
}

export function setGain(ctx:BaseAudioContext,gain:AudioParam,level:number){
  // Short fades avoid clicks when dragging. Mute is immediate.
  if(!gain.setTargetAtTime){gain.value=level;return;}
  gain.cancelScheduledValues(ctx.currentTime);
  if(!level)gain.setValueAtTime(0,ctx.currentTime);
  else gain.setTargetAtTime(level,ctx.currentTime,.007);
}

class Strip {
  readonly input:GainNode;
  private readonly meter:AnalyserNode;
  private readonly data=new Float32Array(2048);
  private hotUntil=0;
  constructor(private context:BaseAudioContext,output:AudioNode,value:Fader){
    this.input=context.createGain();
    this.input.gain.value=value.muted?0:value.volume/100;
    this.meter=context.createAnalyser();
    this.meter.fftSize=this.data.length;
    // The analyser is a tap, never an extra path to the speakers or recorder.
    this.input.connect(this.meter);
    this.input.connect(output);
  }
  set(value:Fader){setGain(this.context,this.input.gain,value.muted?0:value.volume/100);}
  read(){
    this.meter.getFloatTimeDomainData(this.data);
    let peak=0;
    for(const n of this.data)peak=Math.max(peak,Math.abs(n));
    if(peak>=1)this.hotUntil=this.context.currentTime+.6;
    return this.hotUntil>this.context.currentTime?Math.max(0,decibels(peak)):decibels(peak);
  }
  dispose(){this.input.disconnect();this.meter.disconnect();}
}

// Persist faders across camera/mic replacements, but never across participant sessions.
// The recorder calls connect only after admission and passes only its consented roster.
export class StudioMixer {
  private values=new Map<string,Fader>();
  private strips=new Map<string,Strip>();
  private phase:'ready'|'recording'|'paused'='ready';
  private generation=0;
  constructor(private sidFor:(remote:string|null)=>string){}
  get epoch(){return this.generation;}
  get status(){return this.phase;}
  get(id:string){return this.values.get(id)??unity;}
  level(id:string){
    if(this.phase!=='recording'||this.get(id).muted)return -60;
    return this.strips.get(id)?.read()??-60;
  }
  set(id:string,value:Fader){
    if(!Number.isInteger(value.volume)||value.volume<0||value.volume>(id===master?100:150))return false;
    if(id!==master&&!id.startsWith('mic:'))return false;
    if(this.phase!=='ready'&&!this.strips.has(id))return false;
    this.values.set(id,value);
    this.strips.get(id)?.set(value);
    return true;
  }
  connect(context:BaseAudioContext,destination:AudioNode,remotes:Iterable<string>){
    if(this.phase!=='ready')throw new Error('studio mixer in use');
    const strips=new Map<string,Strip>();
    const routes=new Map<string|null,GainNode>();
    try{
      const bus=new Strip(context,destination,this.get(master));
      strips.set(master,bus);
      const content=new Strip(context,bus.input,unity);
      strips.set(media,content);
      for(const identity of [null,...remotes]){
        const sid=this.sidFor(identity);
        const id=voice(sid);
        if(!sid||strips.has(id))throw new Error('invalid audio channel');
        const strip=new Strip(context,bus.input,this.get(id));
        strips.set(id,strip);
        routes.set(identity,strip.input);
      }
      this.strips=strips;
      this.phase='recording';
      this.generation++;
      return {
        channel:(identity:string|null)=>{
          const input=routes.get(identity);
          if(!input)throw new Error('unapproved audio channel');
          return input;
        },
        media:content.input,
        pause:(paused:boolean)=>{
          if(this.strips===strips)this.phase=paused?'paused':'recording';
        },
        dispose:()=>{
          if(this.strips!==strips)return;
          for(const strip of strips.values())strip.dispose();
          routes.clear();strips.clear();
          this.phase='ready';this.generation++;
          this.strips=new Map();
        }
      };
    }catch(error){
      for(const strip of strips.values())strip.dispose();
      throw error;
    }
  }
}
