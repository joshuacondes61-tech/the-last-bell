import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine, Scene } from '@babylonjs/core';
import { buildWardenRig } from '../src/game/characterBuilder.ts';

test('Warden has articulated hips, knees, ankles and alternating stride that stops at rest',()=>{
  const engine=new NullEngine(),scene=new Scene(engine),rig=buildWardenRig(scene);
  try{
    const left=scene.getTransformNodeByName('warden_hip-1'),right=scene.getTransformNodeByName('warden_hip1');
    assert.ok(left&&right);
    assert.ok(scene.getTransformNodeByName('warden_knee-1'));
    assert.ok(scene.getTransformNodeByName('warden_ankle1'));
    for(let i=0;i<8;i++)rig.animate(0.04,'patrol',2.3);
    assert.ok(Math.abs(left.rotation.x)>0.05);
    assert.ok(Math.abs(left.rotation.x+right.rotation.x)<1e-6);
    for(let i=0;i<100;i++)rig.animate(0.05,'idle',0);
    assert.ok(Math.abs(left.rotation.x)<0.001);
  }finally{rig.dispose();scene.dispose();engine.dispose();}
});
