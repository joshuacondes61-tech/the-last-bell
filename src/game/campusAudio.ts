// Short recordings use the same Web Audio clock and master volume as the game.
const cues=['alarm','announcement','drone','growl','lift','step1','step2','step3'] as const;
type Cue=typeof cues[number];
type Intro='alarm'|'announcement';

export class CampusAudio {
  private samples=new Map<Cue,AudioBuffer>();
  private failed=new Set<Cue>();
  private voices=new Set<AudioBufferSourceNode>();
  private intro?:Intro;
  private speaker?:AudioBufferSourceNode;
  private offset=0;
  private started=0;
  private rotor?:AudioBufferSourceNode;
  private playing=false;
  private flying=false;
  private disposed=false;
  private growlAt=0;
  private step=0;

  constructor(private ctx:AudioContext,private output:GainNode){
    for(const key of cues)void this.load(key);
  }
  private async load(key:Cue){
    try{
      const res=await fetch('/assets/campus/'+key+'.mp3');
      if(!res.ok)throw Error('Sample unavailable');
      const buffer=await this.ctx.decodeAudioData(await res.arrayBuffer());
      if(!this.disposed)this.samples.set(key,buffer);
    }catch{this.failed.add(key);}
    this.sync();
  }
  private play(key:Cue,volume:number,pan=0,rate=1,offset=0){
    const buffer=this.samples.get(key);
    if(!this.playing||!buffer||this.disposed)return;
    const source=this.ctx.createBufferSource(), gain=this.ctx.createGain();
    source.buffer=buffer;
    source.playbackRate.value=rate;
    gain.gain.value=volume;
    source.connect(gain);
    if(pan && this.ctx.createStereoPanner){
      const stereo=this.ctx.createStereoPanner();
      stereo.pan.value=pan;
      gain.connect(stereo).connect(this.output);
    }else gain.connect(this.output);
    if(key==='drone'){
      source.loop=true;
      source.loopStart=5;
      source.loopEnd=11.7;
    }
    this.voices.add(source);
    source.onended=()=>{
      this.voices.delete(source);
      source.disconnect();
      gain.disconnect();
      if(source===this.speaker){
        this.speaker=undefined;
        this.intro=key==='alarm'?'announcement':undefined;
        this.offset=0;
        this.sync();
      }
    };
    source.start(0,Math.min(offset,buffer.duration));
    return source;
  }
  get announcing(){return !!this.intro;}
  startIntro(){
    this.skip();
    this.intro='alarm';
    this.sync();
  }
  skip(){
    const old=this.speaker;
    this.speaker=undefined;
    this.offset=0;
    this.intro=undefined;
    old?.stop();
  }
  setScene(playing:boolean,flying:boolean){
    this.flying=flying;
    if(this.playing&&!playing){
      if(this.speaker)this.offset+=this.ctx.currentTime-this.started;
      this.speaker=this.rotor=undefined;
      for(const voice of this.voices)voice.stop();
      this.voices.clear();
    }
    this.playing=playing;
    this.sync();
  }
  reset(){
    this.setScene(false,false);
    this.skip();
    this.growlAt=0;
  }
  private sync(){
    if(this.disposed||!this.playing)return;
    if(this.intro==='alarm'&&this.failed.has('alarm'))this.intro='announcement';
    if(this.intro&&this.failed.has(this.intro))this.intro=undefined;
    if(this.intro&&!this.speaker){
      this.started=this.ctx.currentTime;
      this.speaker=this.play(this.intro,this.intro==='alarm' ? .72:1,0,1,this.offset);
    }
    if(!this.flying&&this.rotor){
      this.rotor.stop();
      this.rotor=undefined;
    }
    if(this.flying&&!this.rotor)this.rotor=this.play('drone',.17);
  }
  chime(){return !!this.play('lift',.5);}
  footstep(run:boolean,crouch:boolean,side:number){
    const key=(['step1','step2','step3'] as const)[this.step++%3];
    return !!this.play(key,crouch ? .2:run ? .85:.55,side*.16,run?1.16:crouch ? .9:1);
  }
  growl(distance:number,bearing:number){
    if(distance>10||this.ctx.currentTime<this.growlAt)return;
    if(this.play('growl',(.48-.032*distance)*(this.announcing ? .6:1),Math.sin(bearing)))
      this.growlAt=this.ctx.currentTime+10;
  }
  dispose(){
    this.disposed=true;
    this.reset();
    this.samples.clear();
  }
}
