import test from 'node:test';
import assert from 'node:assert/strict';
import { renderScale } from '../src/game/performanceProfile.ts';
import { tsImport } from 'tsx/esm/api';
import { MeshBuilder, NullEngine, PBRMaterial, Scene } from '@babylonjs/core';

test('phone render targets are independent of DPR and bounded at performance and emergency tier',()=>{
  for(const [w,h] of [[844,390],[2400,1080],[1080,2400],[320,640]]){
    const scale=renderScale(w,h,'low',true);
    assert.ok(w*h/(scale*scale)<=160001);
    assert.ok(Math.max(w,h)/scale<=640.01);
    const emergency=renderScale(w,h,'high',true,true);
    assert.ok(w*h/(emergency*emergency)<=85001);
    assert.ok(Math.max(w,h)/emergency<=480.01);
  }
  assert.ok(renderScale(844,390,'low',true)<2);
  assert.equal(renderScale(1920,1080,'high',false),1);
});
test('static batches preserve geometry world bounds and do not merge dynamic or transparent details',async()=>{
  const {batchStaticArchitecture}=await tsImport('../src/game/staticBatch.ts',import.meta.url);
  const engine=new NullEngine(),scene=new Scene(engine);
  try {
    const m=new PBRMaterial('concrete',scene);
    const glass=new PBRMaterial('glass',scene);glass.alpha=0.4;
    const boxes=[];
    for(let i=0;i<6;i++){
      const box=MeshBuilder.CreateBox('wall'+i,{size:1},scene);box.position.set(i*1.2,1,4);box.material=m;box.freezeWorldMatrix();boxes.push(box);
    }
    const window=MeshBuilder.CreateBox('window',{},scene);window.material=glass;
    const dynamic=MeshBuilder.CreateBox('door',{},scene);dynamic.material=m;
    const child=MeshBuilder.CreateBox('handle',{},scene);child.parent=dynamic;
    const result=batchStaticArchitecture([...boxes,window,dynamic]);
    assert.equal(result.length,3);
    const merged=result.find(x=>x!==window&&x!==dynamic);
    const bounds=merged.getBoundingInfo().boundingBox;
    assert.ok(Math.abs(bounds.minimumWorld.x+0.5)<1e-5);
    assert.ok(Math.abs(bounds.maximumWorld.x-6.5)<1e-5);
    assert.equal(merged.material,m);
    assert.equal(child.parent,dynamic);
    assert.equal(window.isDisposed(),false);
    assert.ok(boxes.every(x=>x.isDisposed()));
  }finally{scene.dispose();engine.dispose();}
});
test('severe frame drops trigger real lightweight rendering and choosing a new preset restores architecture',async()=>{
  const {CampusGameEngine,DEFAULT_SETTINGS,MeshBuilder,NullEngine,PBRMaterial,Scene,Vector3,StandardMaterial,PointLight,HemisphericLight,SpotLight}=await tsImport('./performanceHarness.ts',import.meta.url);
  const engine=new NullEngine(),scene=new Scene(engine);
  const game=new CampusGameEngine({clientWidth:844,clientHeight:390}, {...DEFAULT_SETTINGS,graphics:'high'}, {},null,{onHudUpdate(){},onGameEnd(){},onEventToast(){}});
  try{
    game.engine=engine;game.scene=scene;game.active=true;game.mobileDevice=true;
    game.hemiLight=new HemisphericLight('ambient',new Vector3(0,1,0),scene);
    game.flashlight=new SpotLight('flash',Vector3.Zero(),new Vector3(0,0,1),1,1,scene);
    const lamp=new PointLight('room',Vector3.Zero(),scene);
    const mesh=MeshBuilder.CreateBox('wall',{},scene);const original=new PBRMaterial('concrete',scene);mesh.material=original;
    game.originalArchitectureMaterials.set(mesh,original);
    for(let i=0;i<8;i++)game.updateAdaptiveQuality(1/6,6);
    assert.equal(game.emergencyQuality,true);
    assert.equal(scene.particlesEnabled,false);assert.equal(scene.shadowsEnabled,false);
    assert.equal(scene.postProcessesEnabled,false);assert.equal(lamp.isEnabled(),false);
    assert.ok(mesh.material instanceof StandardMaterial);
    game.applyGraphicsSettings({...DEFAULT_SETTINGS,graphics:'medium'});
    assert.equal(game.emergencyQuality,false);assert.equal(mesh.material,original);
    assert.equal(scene.particlesEnabled,true);
  }finally{scene.dispose();engine.dispose();}
});
