import test from 'node:test';
import assert from 'node:assert/strict';
import {createHunters,stepHunters} from '../src/game/hunters.ts';

test('two ground hunters and one per upper floor, with a dodge window and attack recovery',()=>{
  const hunters=createHunters();
  assert.equal(hunters.length,25);
  assert.equal(new Set(hunters.map(h=>h.y)).size,24);
  const h=hunters.at(-1);
  const player={id:'a',x:h.x-4,y:h.y,z:h.z};
  let hits=0;
  const tick=n=>{for(let i=0;i<n;i++)stepHunters(hunters,[player],new Map(),.05,'normal',()=>hits++)};
  tick(15);
  assert.equal(h.state,'strike');
  assert.ok(h.x-player.x>=1.1);
  assert.equal(hits,0);
  player.x-=3;
  tick(10);
  assert.equal(hits,0);
  assert.equal(h.state,'retreat');
  tick(46);
  player.x=h.x-1.2;
  tick(12);
  assert.equal(hits,1);
  const start=h.x;
  tick(20);
  assert.ok(h.x>start);
  assert.equal(hits,1);
});
test('upper patrol cannot hit through room walls or across floors',()=>{
  const hunters=createHunters(),h=hunters[2];
  h.z=-16;
  for(const p of [{x:h.x,z:-17,y:h.y},{x:h.x,z:-16,y:0}]){
    for(let i=0;i<40;i++)stepHunters(hunters,[{id:'p',...p}],new Map(),.05,'normal',()=>assert.fail('unreachable target'));
  }
});
