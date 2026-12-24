import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOORS, LIFT, STAIR_FLIGHTS, STAIR_STEPS, advanceLift, initialLift, liftDoorPassable, requestLift, stepHeightAt, walkableHeight, wallRectangles, inLiftCab, inLiftThreshold } from '../src/game/buildingLayout.ts';
import { CAMPUS_ZONES, CAMPUS_DOORS, WORLD_ITEMS } from '../src/game/campusLayout.ts';
import { CAMERA_FEEDS } from '../src/game/surveillance.ts';
import { isNearFloorInteraction } from '../src/game/missionRules.ts';

test('24 floors have real walkable heights; stairs climb and descend one tread at a time',()=>{
  assert.equal(FLOORS.length,24);assert.equal(FLOORS.at(-1).label,"24F");
  for(const f of FLOORS)assert.equal(walkableHeight(0,-14,f.y,0),f.y);
  assert.equal(walkableHeight(0,-14,0,0),0);
  assert.equal(walkableHeight(LIFT.centerX,LIFT.centerZ,9.2,9.2),9.2);
  for(const flight of STAIR_FLIGHTS){
    let y=flight.fromY;
    for(let i=0;i<STAIR_STEPS;i++){
      const z=flight.fromZ+(flight.toZ-flight.fromZ)*(i+0.5)/STAIR_STEPS;
      y=walkableHeight(flight.x,z,y,0);
      assert.ok(Math.abs(y-stepHeightAt(flight,z))<1e-7);
    }
    assert.ok(Math.abs(y-flight.toY)<1e-7);
    for(let i=STAIR_STEPS-1;i>=0;i--){
      const z=flight.fromZ+(flight.toZ-flight.fromZ)*(i+0.5)/STAIR_STEPS;
      y=walkableHeight(flight.x,z,y,0);
      assert.ok(Math.abs(y-stepHeightAt(flight,z))<1e-7);
    }
  }
});
test('lift reaches all 24 floors and never opens unoccupied landing doors',()=>{
  let lift=initialLift();
  for(const destination of [...FLOORS.slice(1).map(f=>f.index),0,23,0]){
    lift=requestLift(lift,destination);
    assert.equal(lift.phase,'closing');
    for(let i=0;i<500&&lift.phase!=='idle';i++){
      lift=advanceLift(lift,0.05);
      for(const f of FLOORS)if(f.index!==lift.floor||lift.phase==='moving')assert.equal(liftDoorPassable(lift,f.index),false);
    }
    assert.equal(lift.phase,'idle');assert.equal(lift.floor,destination);assert.equal(lift.y,FLOORS[destination].y);assert.equal(liftDoorPassable(lift,destination),true);
  }
});
test('lift threshold obstruction aborts closing and reopens',()=>{
  let s=requestLift(initialLift(),3);s=advanceLift(s,0.3);s=advanceLift(s,0.1,true);
  assert.equal(s.phase,'opening');assert.equal(s.target,0);
  s=advanceLift(s,1);assert.equal(s.phase,'idle');assert.equal(s.y,0);
  assert.equal(inLiftThreshold({x:LIFT.centerX,y:0,z:LIFT.doorZ},0),true);
  assert.equal(inLiftCab({x:LIFT.centerX,y:4.6,z:LIFT.centerZ},0),false);
});
test('solid wall rectangles preserve actual door and window apertures',()=>{
  const rects=wallRectangles(0,10,0,4.4,[{center:2,width:1.8,bottom:0,top:2.4,kind:'door'},{center:7,width:2,bottom:1,top:3,kind:'window'}]);
  const inside=(x,y)=>rects.some(r=>x>r.start&&x<r.end&&y>r.bottom&&y<r.top);
  assert.equal(inside(2,1),false);assert.equal(inside(2,3),true);
  assert.equal(inside(7,2),false);assert.equal(inside(7,0.5),true);assert.equal(inside(7,3.7),true);
  assert.equal(inside(4,2),true);
});
test('all ground zones and 138 upper rooms have inspection feeds; interactions stay on correct floor',()=>{
  assert.equal(new Set(CAMERA_FEEDS.map(c=>c.id)).size,CAMERA_FEEDS.length);
  for(const z of CAMPUS_ZONES.filter(z=>z.floorY===0))assert.equal(CAMERA_FEEDS.some(c=>c.id===z.id),true);
  for(const f of FLOORS.slice(1))assert.equal(CAMERA_FEEDS.filter(c=>c.floor===f.index).length,8);
  assert.equal(CAMPUS_DOORS.filter(d=>d.y>0).length,138);
  for(const tool of ['drone','scanner'])assert.ok(WORLD_ITEMS.some(i=>i.type===tool));
  const item=WORLD_ITEMS.find(i=>i.id==='item_bat_3f');
  assert.equal(isNearFloorInteraction({x:item.x,y:0,z:item.z},item,2,0.9),false);
  assert.equal(isNearFloorInteraction({x:item.x,y:9.2,z:item.z},item,2,0.9),true);
});
