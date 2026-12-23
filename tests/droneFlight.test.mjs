import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceDroneFlight, findDroneLaunch, readFlightInput, DRONE_MIN_ALTITUDE, DRONE_MAX_ALTITUDE } from '../src/game/droneFlight.ts';
import { tsImport } from 'tsx/esm/api';
import { FreeCamera, NullEngine, Scene, PBRMaterial, Vector3 } from '@babylonjs/core';

const neutral={moveX:0,moveZ:0,droneLift:0,sprint:false};
const start={x:0,y:1.4,z:0};
const limits={origin:{x:0,y:0,z:0},floorY:0,maxRange:22,allowed:()=>true};
const step=(position,input,yaw=0,bounds=limits)=>advanceDroneFlight(position,yaw,input,0.1,bounds);

test('WASD and touch inputs fly in the viewed direction without diagonal boost',()=>{
  const forward=readFlightInput(new Set(['KeyW']),neutral);
  assert.ok(step(start,forward).position.z>0.3);
  assert.ok(step(start,forward,Math.PI/2).position.x>0.3);
  assert.ok(step(start,readFlightInput(new Set(['KeyA']),neutral)).position.x<0);
  const mixed=readFlightInput(new Set(['KeyW','KeyD']),neutral);
  assert.ok(Math.hypot(mixed.strafe,mixed.forward)<=1.000001);
  assert.ok(step(start,readFlightInput(new Set(),{...neutral,moveX:0.75})).position.x>0);
  assert.ok(step(start,readFlightInput(new Set(['KeyW','ShiftLeft']),neutral)).speed>step(start,forward).speed);
});
test('ascend, descend and altitude limits are real vertical motion',()=>{
  const up=readFlightInput(new Set(['Space']),neutral);
  const down=readFlightInput(new Set(['ControlLeft']),neutral);
  let result=step(start,up);assert.ok(result.position.y>start.y);
  assert.ok(step(result.position,down).position.y<result.position.y);
  assert.ok(step(start,readFlightInput(new Set(),{...neutral,droneLift:1})).position.y>start.y);
  for(let i=0;i<30;i++)result=step(result.position,up);
  assert.ok(result.position.y<=DRONE_MAX_ALTITUDE);assert.equal(result.status,'Altitude limit');
  for(let i=0;i<30;i++)result=step(result.position,down);
  assert.ok(result.position.y>=DRONE_MIN_ALTITUDE);assert.equal(result.status,'Altitude limit');
});
test('launch searches clear air, but never launches through a wall',()=>{
  const point=findDroneLaunch({x:0,y:0,z:0},0,0,p=>p.z<0.1&&p.x>0.3,()=>true);
  assert.ok(point&&point.x>0.3);
  assert.equal(findDroneLaunch({x:0,y:0,z:0},0,0,()=>true,()=>false),null);
});
test('thin walls cannot be tunneled, parallel motion slides, signal range is enforced',()=>{
  const diagonal=readFlightInput(new Set(['KeyD','KeyW','ShiftLeft']),neutral);
  const wall={...limits,allowed:p=>!(p.x>=0.15&&p.x<=0.24)};
  const hit=advanceDroneFlight(start,0,diagonal,0.12,wall);
  assert.ok(hit.position.x<0.15);assert.ok(hit.position.z>0.2);assert.equal(hit.status,'Obstacle');
  let result={position:{x:21.85,y:1.4,z:0}};
  for(let i=0;i<15;i++)result=step(result.position,readFlightInput(new Set(['KeyD']),neutral));
  assert.ok(result.position.x<=22);assert.equal(result.status,'Signal limit');
});

test('actual CampusGameEngine accepts flight keys on a focused HUD button, flies over desks, climbs, recalls and retains player pose',async()=>{
  const {CampusGameEngine}=await tsImport('../src/game/GameEngine.ts',import.meta.url);
  const {DEFAULT_SETTINGS}=await tsImport('../src/game/types.ts',import.meta.url);
  const engine=new NullEngine();
  const scene=new Scene(engine);
  const appearance={skinTone:'#d6a485',hairStyle:'short',hairColor:'#1f1b18',outfitType:'uniform',outfitColor:'#e5e7eb',backpackStyle:'canvas',accessory:'id_lanyard'};
  let focused=0;
  const game=new CampusGameEngine({focus(){focused++;}},DEFAULT_SETTINGS,appearance,null,{onHudUpdate(){},onGameEnd(){},onEventToast(){}});
  class MockButton { matches(selector){return selector.split(',').map(x=>x.trim()).includes('button');} isContentEditable=false; }
  const previous=globalThis.HTMLElement;globalThis.HTMLElement=MockButton;
  const fire=(code)=>game.handleKeyDown({code,repeat:false,target:new MockButton(),preventDefault(){}});
  try {
    game.camera=new FreeCamera('drone-test-camera',Vector3.Zero(),scene);
    game.active=true;game.isMenuOrbit=false;
    game.pos.set(24,0,-4.6);game.yaw=0;
    const material=new PBRMaterial('test-desk',scene);
    game.materials={deskWood:material,wallWood:material};
    game.buildFurniture(scene);
    game.inventory=[{id:'item_drone',name:'Recon Drone',description:'Test',type:'drone',count:1}];
    game.toggleDrone();
    assert.equal(game.surveillance,'drone');
    assert.equal(focused,1);
    const launchZ=game.dronePosition.z;
    fire('KeyW');
    for(let i=0;i<12;i++)game.updateSurveillance(0.05);
    assert.ok(game.dronePosition.z>launchZ+1.5,JSON.stringify({launchZ,position:game.dronePosition.asArray(),status:game.droneStatus,keys:[...game.keys],input:game.mobileInput,colliders:game.colliders.filter(c=>c.minX<25&&c.maxX>23)}));
    assert.ok(game.camera.position.z>launchZ+1.5,'camera follows movement');
    game.handleKeyUp({code:'KeyW'});
    const launchY=game.dronePosition.y;
    fire('Space');
    for(let i=0;i<5;i++)game.updateSurveillance(0.05);
    assert.ok(game.dronePosition.y>launchY+0.3);
    game.handleKeyUp({code:'Space'});
    const x=game.dronePosition.x;
    game.setMobileInput({moveX:-1,droneLift:-1});
    for(let i=0;i<5;i++)game.updateSurveillance(0.05);
    assert.ok(game.dronePosition.x<x-0.5);
    assert.ok(game.dronePosition.y<launchY+0.1);
    assert.deepEqual([game.pos.x,game.pos.y,game.pos.z],[24,0,-4.6]);
    fire('KeyR');
    assert.equal(game.surveillance,null);
    assert.equal(game.mobileInput.droneLift,0);
    assert.equal(game.keys.size,0);
  } finally {
    if(previous===undefined)delete globalThis.HTMLElement;else globalThis.HTMLElement=previous;
    scene.dispose();engine.dispose();
  }
});
