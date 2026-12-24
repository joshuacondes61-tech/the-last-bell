import test from 'node:test';
import assert from 'node:assert/strict';
import {tsImport} from 'tsx/esm/api';
const {CampusAudio}=await tsImport('./../src/game/campusAudio.ts',import.meta.url);

async function setup(t,missing=''){
  const played=[];
  const node=()=>({connect:n=>n,disconnect(){},gain:{},pan:{},playbackRate:{}});
  const ctx={currentTime:0,createGain:node,createStereoPanner:node,
    decodeAudioData:async name=>({name,duration:90}),
    createBufferSource:()=>({...node(),start(_,offset){this.offset=offset;played.push(this)},stop(){this.stopped=true}})};
  t.mock.method(globalThis,'fetch',async url=>{
    const name=url.split('/').pop().split('.')[0];
    return {ok:name!==missing,arrayBuffer:async()=>name};
  });
  const audio=new CampusAudio(ctx,node());
  audio.setScene(true,false);
  await new Promise(resolve=>setImmediate(resolve));
  return {audio,ctx,played,names:()=>played.map(s=>s.buffer.name)};
}
test('alarm precedes speech, pause saves position, skip and reset cancel queued speech',async t=>{
  const {audio,ctx,played,names}=await setup(t);
  audio.startIntro();
  assert.deepEqual(names(),['alarm']);
  played[0].onended();
  ctx.currentTime=7;
  audio.setScene(false,false);
  assert.ok(played[1].stopped);
  audio.setScene(true,false);
  played[1].onended();
  assert.deepEqual(names(),['alarm','announcement','announcement']);
  assert.equal(played[2].offset,7);
  audio.skip();
  assert.ok(played[2].stopped);
  audio.startIntro();
  audio.reset();
  played[3].onended();
  assert.equal(audio.announcing,false);
  assert.equal(played.length,4);
});
test('rotor starts once, recall stops it, footsteps alternate, growl has range and cooldown',async t=>{
  const {audio,ctx,played,names}=await setup(t);
  audio.setScene(true,true);
  audio.setScene(true,true);
  assert.ok(played[0].loop);
  audio.setScene(true,false);
  assert.ok(played[0].stopped);
  audio.footstep(false,false,1);
  audio.footstep(true,false,-1);
  audio.chime();
  audio.growl(15,0);
  audio.growl(3,0);
  audio.growl(1,0);
  ctx.currentTime=11;
  audio.growl(3,0);
  assert.deepEqual(names(),['drone','step1','step2','lift','growl','growl']);
  audio.dispose();
  assert.ok(played.every(s=>s.stopped));
});
test('missing alarm does not block the announcement',async t=>{
  const {audio,names}=await setup(t,'alarm');
  audio.startIntro();
  assert.deepEqual(names(),['announcement']);
});
