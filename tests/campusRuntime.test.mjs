import { test } from 'node:test';
import assert from 'node:assert/strict';
import {tsImport} from 'tsx/esm/api';
import {CAMPUS_ZONES,CAMPUS_DOORS,WORLD_ITEMS,STATION_POSITIONS} from '../src/game/campusLayout.ts';
import {sites,EAST,NORTH} from '../src/game/grounds.ts';
import {FLOORS} from '../src/game/buildingLayout.ts';
import {CAMERA_FEEDS} from '../src/game/surveillance.ts';
import {blocked,WardenNavigator,segmentHitsBox} from '../src/game/navigation.ts';

test('walls and closed doors stop chase, thin barriers stop sight, and an open door permits a detour',()=>{
  const state=new Map(), nav=new WardenNavigator();
  const w={x:15,z:-4},goal={x:20,z:-4};
  assert.ok(segmentHitsBox(0,0,.2,0,{minX:.01,maxX:.02,minZ:-1,maxZ:1}));
  assert.ok(blocked({x:16.8,z:-6},{x:17.2,z:-6},state));
  for(let i=0;i<60;i++)nav.move(w,goal,.2,.05,state);
  assert.ok(w.x<17);
  state.set('door_comp_lab',{open:true});
  for(let i=0;i<100;i++){
    const before={...w};
    nav.move(w,goal,.2,.05,state);
    assert.equal(blocked(before,w,state),false);
  }
  assert.ok(Math.hypot(w.x-goal.x,w.z-goal.z)<.3, JSON.stringify(w));
});

test('assembled campus: gameplay traversal, pickup targeting, cameras, drone and reset',async t=>{
  const {CampusGameEngine,DEFAULT_SETTINGS,NullEngine,Scene,HemisphericLight,SpotLight,FreeCamera,Vector3,PBRMaterial,batchStaticArchitecture}=await tsImport('./performanceHarness.ts',import.meta.url);
  const engine=new NullEngine(),scene=new Scene(engine);
  const game=new CampusGameEngine({focus(){}},DEFAULT_SETTINGS,{},null,{onEventToast(){},onGameEnd(){},onHudUpdate(){}});
  const context=new Proxy({}, {get:()=>()=>{}});
  const old={OffscreenCanvas:globalThis.OffscreenCanvas,Image:globalThis.Image};
  globalThis.OffscreenCanvas=class { constructor(width,height){Object.assign(this,{width,height});}getContext(){return context} };
  globalThis.Image=class {};
  t.after(()=>{scene.dispose();engine.dispose();Object.assign(globalThis,old);});
  game.scene=scene;game.engine=engine;game.camera=new FreeCamera('cam',Vector3.Zero(),scene);
  game.materials=new Proxy({}, {get:(o,k)=>o[k]??=new PBRMaterial(String(k),scene)});
  game.audio=new Proxy({}, {get:()=>()=>{}});
  game.buildCampusGeometry(scene);
  const fixed=scene.meshes.filter(m=>m.isWorldMatrixFrozen&&!m.parent&&!m.getChildren().length);
  const batches=batchStaticArchitecture(fixed);
  assert.ok(batches.length<fixed.length/2);
  game.staticArchitecture=batches;game.renderReady=true;game.installFloorCulling(scene);
  game.active=true;game.isMenuOrbit=false;game.isMultiplayer=true;
  const walk=(x,z)=>{
    const count=Math.ceil(Math.hypot(x-game.pos.x,z-game.pos.z)/.15);
    for(let i=count;i>0;i--){
      game.setMobileInput({moveX:(x-game.pos.x)/i/.195,moveZ:(z-game.pos.z)/i/.195});
      game.update(.05);
    }
    game.setMobileInput({moveX:0,moveZ:0});
    for(let i=0;i<6;i++)game.update(.05);
    assert.ok(Math.hypot(game.pos.x-x,game.pos.z-z)<.1,'blocked '+game.pos.asArray()+' going to '+[x,z]);
  };
  await t.test('every mapped ground room and outlying building connects to spawn through open doorways',()=>{
    for(const d of game.doors.values()){d.open=true;d.pivot.rotation.y=d.targetAngle+=Math.PI*.48;}
    const W=265,H=217,seen=new Uint8Array(W*H),queue=[73*W+132];
    seen[queue[0]]=1;
    for(let i=0;i<queue.length;i++){
      for(const n of [1,-1,W,-W]){
        const k=queue[i]+n;
        if(k<0||k>=seen.length||seen[k])continue;
        seen[k]=game.collidesAt(k%W/2-66,Math.floor(k/W)/2-54,.36,0)?2:1;
        if(seen[k]===1)queue.push(k);
      }
    }
    const disconnected=[];
    for(const s of [...sites,...CAMPUS_ZONES.filter(s=>s.floorY===0)]){
      const ok=queue.some(k=>Math.abs(k%W/2-66-s.x)<Math.min(s.w/2,s.id==="courtyard"?3:2)&&Math.abs(Math.floor(k/W)/2-54-s.z)<Math.min(s.d/2,2));
      if(!ok)disconnected.push(s.id);
    }
    game.resetMatchState();
    assert.deepEqual(disconnected,[]);
  });
  await t.test('main entrance leads to University Walk and every annex has an accessible approach',()=>{
    game.pos.set(0,0,-17.5);
    walk(0,-26);walk(0,-42);walk(0,-26);walk(36,-26);walk(36,0);
    walk(51,0);walk(51,12);
    for(const s of sites){
      for(let offset=0;offset<s.d/2+2;offset+=.15){
        const z=s.z-Math.sign(s.z)*offset;
        assert.ok(!game.collidesAt(s.x,z,.36,0),s.name+' approach');
      }
      assert.ok(CAMERA_FEEDS.some(c=>c.id===s.id));
    }
    for(const x of [-14,14])assert.ok(!game.collidesAt(x,23,.36,0));
    assert.ok(game.collidesAt(EAST,0,.36,0));
    assert.ok(game.collidesAt(0,NORTH,.36,0));
  });
  await t.test('climb and descend the assembled west stairwell with the real player controller',()=>{
    game.pos.set(-9.4,0,-10);
    for(let f=1;f<FLOORS.length;f++){
      walk(-9.4,-2.7);walk(-6.7,-2.7);walk(-6.7,-10.1);walk(-6.7,-12.1);
      assert.ok(Math.abs(game.pos.y-FLOORS[f].y)<.01);
      if(f<FLOORS.length-1){walk(-9.4,-12.1);walk(-9.4,-10);}
    }
    for(let f=FLOORS.length-2;f>=0;f--){
      walk(-6.7,-2.7);walk(-9.4,-2.7);walk(-9.4,-10.1);
      assert.ok(Math.abs(game.pos.y-FLOORS[f].y)<.01);
      if(f>0)walk(-6.7,-10.1);
    }
  });
  await t.test('lift boarding, every level and disembarking',()=>{
    game.pos.set(5.8,0,-16);walk(5.8,-18.8);
    game.isMultiplayer=false;
    for(const f of [1,2,3,23,0]){
      game.selectElevatorFloor(f);
      for(let j=0;j<340;j++)game.updateElevator(.05);
      assert.equal(game.lift.phase,'idle');assert.equal(game.pos.y,FLOORS[f].y);
      game.isMultiplayer=true;walk(5.8,-16);walk(5.8,-18.8);game.isMultiplayer=false;
    }
  });
  await t.test('every doorway passes when open and seals when closed',()=>{
    for(const d of CAMPUS_DOORS){
      const dv=game.doors.get(d.id);
      assert.equal(game.collidesAt(d.x,d.z,.36,d.y),true,d.id);
      dv.open=true;dv.pivot.rotation.y=dv.targetAngle=d.rotationY+Math.PI*.48;
      assert.equal(game.collidesAt(d.x,d.z,.36,d.y),false,d.id);
    }
    game.resetMatchState();
    for(const d of CAMPUS_DOORS)assert.ok(game.collidesAt(d.x,d.z,.36,d.y),d.id);
  });
  await t.test('all pickups have a usable free approach, including scanner next to battery',()=>{
    game.securityUnlocked=true;
    for(const it of WORLD_ITEMS){
      let found=false;
      for(let i=0;i<32;i++){
        game.pos.set(it.x+Math.sin(i*Math.PI/16)*1.35,it.y-.9,it.z+Math.cos(i*Math.PI/16)*1.35);
        if(!game.collidesAt(game.pos.x,game.pos.z)&&game.findNearestInteractable()?.prompt.includes(it.name)){found=true;break;}
      }
      assert.ok(found,it.id);
    }
  });
  await t.test('solo mission interactions unlock power, CCTV, breakers, key, and exit in order',()=>{
    game.isMultiplayer=false;game.resetMatchState();
    const oldDocument=globalThis.document;
    globalThis.document={pointerLockElement:null};
    try{
      const pickup=id=>{
        const it=WORLD_ITEMS.find(i=>i.id===id);
        for(let i=0;i<32;i++){
          game.pos.set(it.x+Math.sin(i*Math.PI/16)*1.35,it.y-.9,it.z+Math.cos(i*Math.PI/16)*1.35);
          if(!game.collidesAt(game.pos.x,game.pos.z)&&game.findNearestInteractable()?.prompt.includes(it.name)){
            game.triggerInteract();break;
          }
        }
        assert.ok(game.collectedItemIds.has(id),id);
      };
      for(const id of ['item_card_eng','item_card_lab','item_card_admin','item_fuse_1','item_fuse_2'])pickup(id);
      const use=(key,offset)=>{
        const p=STATION_POSITIONS[key];
        game.pos.set(p.x,0,p.z+offset);
        assert.ok(!game.collidesAt(game.pos.x,game.pos.z),key);
        game.triggerInteract();
      };
      use('circuitPanel',-1);assert.ok(game.circuitPuzzleOpen);game.setCircuitSolved();
      use('generator',-1);assert.ok(game.powerRestored);
      game.toggleDoor('door_emergency_exit');assert.equal(game.exitUnlocked,false);
      game.pos.set(19.6,0,-14.6);game.triggerInteract();assert.equal(game.surveillance,'cctv');game.exitSurveillance();
      use('breakerNorth',-1);use('breakerEast',-1);assert.equal(game.switchesOn.size,2);
      pickup('item_exit_key');
      game.pos.set(0,0,21.5);game.triggerInteract();assert.ok(game.exitUnlocked);
    }finally{globalThis.document=oldDocument;game.resetMatchState();}
  });
  await t.test('third-person view stops at walls and CCTV lens clears its own housing',()=>{
    game.pos.set(0,0,-20.6);game.yaw=0;
    assert.ok(game.cameraDistance()>2,'clear sight through the new arch');
    game.pos.set(-6,0,-20.6);
    assert.ok(game.cameraDistance()<.6);
    game.surveillance='cctv';
    for(const [i,f] of CAMERA_FEEDS.entries()){
      game.cameraIndex=i;game.updateSurveillance(.05);
      assert.ok(Vector3.Distance(game.camera.position,new Vector3(f.x,f.y,f.z))>.28);
    }
    game.exitSurveillance();
    assert.equal(game.surveillanceLight.isEnabled(),false);
  });
  await t.test('flight on an upper landing keeps the body still and recalls cleanly',()=>{
    game.active=true;game.isMultiplayer=true;game.pos.set(0,9.2,-14);game.inventory=[{type:'drone'}];
    game.toggleDrone();assert.equal(game.surveillance,'drone');
    const oldZ=game.dronePosition.z;
    game.setMobileInput({moveZ:1,droneLift:1});
    for(let i=0;i<6;i++)game.update(.05);
    assert.ok(game.dronePosition.z>oldZ+.9);
    assert.deepEqual(game.pos.asArray(),[0,9.2,-14]);
    game.exitSurveillance();assert.equal(game.mobileInput.moveZ,0);
  });
  await t.test('Practice requires an issued pass in both directions and the instructor can lend a drone',()=>{
    game.startSolo('normal','practice');
    game.update(.05);
    assert.equal(game.collidesAt(-22,-46,.36,0),true);
    game.triggerInteract();
    assert.equal(game.activeNote.person,'guard');
    game.reply('scan');
    assert.equal(game.gateTime,0);
    game.reply('pass');
    assert.ok(game.inventory.some(i=>i.type==='rfid'));
    game.reply('scan');
    walk(-22,-44);
    assert.equal(game.collidesAt(-22,-46,.36,0),true);
    game.triggerInteract();game.reply('scan');walk(-22,-49);
    assert.equal(game.collidesAt(-22,-46,.36,0),true);
    game.triggerInteract();game.reply('scan');
    walk(-22,-37);
    game.triggerInteract();assert.equal(game.activeNote.person,'student');
    game.reply('directions');assert.match(game.activeNote.body,/Student Commons/);
    game.closeOverlays();
    walk(-22,-28);walk(0,-28);walk(0,-39);walk(-2,-39);
    game.triggerInteract();assert.equal(game.activeNote.person,'instructor');
    game.reply('drone');assert.ok(game.inventory.some(i=>i.type==='drone'));
    game.closeOverlays();
    game.startSolo('normal','practice');
    assert.ok(!game.hasPass);
  });
  await t.test('drone clears perimeter and tower height but cannot pass through solid slabs',()=>{
    game.startSolo('normal','explore');
    game.pos.set(-35,0,-28);game.toggleDrone();
    game.setMobileInput({moveX:-1,droneLift:1,sprint:true});
    for(let i=0;i<150;i++)game.updateSurveillance(.1);
    assert.ok(game.dronePosition.y>120&&game.dronePosition.x< -150);
    assert.equal(game.droneCanOccupy({x:0,y:4.5,z:-14}),false);
    assert.equal(game.droneCanOccupy({x:51,y:4.5,z:12}),false);
    assert.equal(game.droneCanOccupy({x:5.8,y:122,z:-18.8}),true);
    assert.deepEqual(game.pos.asArray(),[-35,0,-28]);game.exitSurveillance();
  });
  await t.test('practice blackout, flashlight, powered free exploration and survival reset',()=>{
    game.hemiLight=new HemisphericLight('test_hemi',Vector3.Up(),scene);
    game.flashlight=new SpotLight('test_flash',Vector3.Zero(),Vector3.Forward(),1,2,scene);
    game.startSolo('normal','practice');
    game.update(.05);
    assert.equal(game.hunters.length,0);
    assert.ok(game.hemiLight.intensity<.2);
    assert.ok(game.zoneLights.every(z=>z.light.intensity===0));
    assert.ok(game.flashlight.intensity>5);
    game.toggleFlashlight();game.update(.05);
    assert.equal(game.flashlight.intensity,0);
    game.powerRestored=true;game.update(.05);
    assert.ok(game.hemiLight.intensity>.6);
    game.startSolo('normal','explore');game.update(.05);
    assert.equal(game.hunters.length,0);
    assert.ok(game.powerRestored);
    assert.ok(game.inventory.some(i=>i.type==='drone'));
    assert.equal(game.battery,100);
    game.startSolo('normal','survival');game.update(.05);
    assert.equal(game.hunters.length,25);
    assert.ok(!game.powerRestored);
    assert.ok(scene.getActiveMeshCandidates().length<scene.meshes.length);
  });
});
