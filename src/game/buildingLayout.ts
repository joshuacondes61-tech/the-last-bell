// Shared architecture coordinates for the renderer, physics, map and server.
export const FLOORS = [
  { index: 0, y: 0, label: 'G', name: 'Ground Campus' },
  { index: 1, y: 4.6, label: '2F', name: 'Academic Terrace' },
  { index: 2, y: 9.2, label: '3F', name: 'Abandoned Laboratories' },
  { index: 3, y: 13.8, label: '4F', name: 'Records & Observatory' },
] as const;
export type FloorIndex = (typeof FLOORS)[number]['index'];
export const FLOOR_HEIGHT = 4.6;
export const BUILDING_BOUNDS = { minX: -10.8, maxX: 10.8, minZ: -20.8, maxZ: -11 };
export const LIFT = { centerX: 5.8, centerZ: -18.8, width: 3.8, depth: 2.65, height: 2.9, doorWidth: 1.7, doorHeight: 2.35, doorZ: -17.475 };
export const LIFT_CALL_X = 4.45;
export const LIFT_CALL_Z = -16.94;
export const SHAFT_BOUNDS = { minX: LIFT.centerX - LIFT.width / 2, maxX: LIFT.centerX + LIFT.width / 2, minZ: LIFT.centerZ - LIFT.depth / 2, maxZ: LIFT.doorZ };
export const STAIR_BOUNDS = { minX: -10.65, maxX: -5.45, minZ: -11, maxZ: -1.9 };
export const STAIR_NEAR_Z = -9.3;
export const STAIR_FAR_Z = -3.5;
export const STAIR_WIDTH = 2.4;
export const STAIR_LANES = [-9.4, -6.7] as const;
export const STAIR_STEPS = 12;
export const UPPER_ROOMS = FLOORS.slice(1).flatMap(f => [
  { id: 'upper_' + f.index + '_west', floor: f.index, y: f.y, name: ({1:'Lecture Room 201',2:'Physics Laboratory',3:'Records Archive'} as Record<number,string>)[f.index], minX: -10.8, maxX: -3, minZ: -20.8, maxZ: -16.7, doorX: -7 },
  { id: 'upper_' + f.index + '_east', floor: f.index, y: f.y, name: ({1:'Study Lounge',2:'Computer Archive',3:'Observation Room'} as Record<number,string>)[f.index], minX: -3, maxX: 3.65, minZ: -20.8, maxZ: -16.7, doorX: 0 },
]);
type Rect = {minX:number;maxX:number;minZ:number;maxZ:number};
export function withinRect(x:number,z:number,r:Rect,margin=0):boolean {
  return x >= r.minX-margin && x <= r.maxX+margin && z >= r.minZ-margin && z <= r.maxZ+margin;
}
export function isFloorIndex(n:unknown): n is FloorIndex { return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < FLOORS.length; }
export function closestFloor(y:number):FloorIndex { return Math.max(0, Math.min(3, Math.round(y / FLOOR_HEIGHT))) as FloorIndex; }
export const STAIR_FLIGHTS = FLOORS.slice(0,-1).flatMap(f => [
  { id: f.index + '_up', x: STAIR_LANES[0], fromZ: STAIR_NEAR_Z, toZ: STAIR_FAR_Z, fromY: f.y, toY: f.y + FLOOR_HEIGHT/2 },
  { id: f.index + '_back', x: STAIR_LANES[1], fromZ: STAIR_FAR_Z, toZ: STAIR_NEAR_Z, fromY: f.y + FLOOR_HEIGHT/2, toY: f.y + FLOOR_HEIGHT },
]);
export const STAIR_LANDINGS = [
  ...FLOORS.map(f=>({ id:'deck_'+f.index, ...STAIR_BOUNDS, maxZ:STAIR_NEAR_Z, y:f.y })),
  ...FLOORS.slice(0,-1).map(f=>({ id:'mid_'+f.index, ...STAIR_BOUNDS, minZ:STAIR_FAR_Z, y:f.y+FLOOR_HEIGHT/2 })),
];
export function stepHeightAt(f:typeof STAIR_FLIGHTS[number],z:number):number {
  const progress = Math.max(0,Math.min(1,(z-f.fromZ)/(f.toZ-f.fromZ)));
  return f.fromY + Math.ceil(progress*STAIR_STEPS-1e-8)/STAIR_STEPS*(f.toY-f.fromY);
}
// Select the highest reachable surface, never snap a ground-floor player up through a ceiling.
export function walkableHeight(x:number,z:number,currentY:number,liftY:number):number {
  const candidates = [0];
  if (withinRect(x,z,SHAFT_BOUNDS) && Math.abs(currentY-liftY)<1.4) candidates.push(liftY);
  if (withinRect(x,z,BUILDING_BOUNDS) && !withinRect(x,z,SHAFT_BOUNDS)) {
    for(const f of FLOORS) candidates.push(f.y);
  }
  for(const l of STAIR_LANDINGS) if(withinRect(x,z,l,0.015)) candidates.push(l.y);
  for(const f of STAIR_FLIGHTS) {
    if(Math.abs(x-f.x)<=STAIR_WIDTH/2+0.015 && z>=Math.min(f.fromZ,f.toZ)-0.015 && z<=Math.max(f.fromZ,f.toZ)+0.015) {
      candidates.push(stepHeightAt(f,z));
    }
  }
  return Math.max(...candidates.filter(y=>y<=currentY+0.5),0);
}
export interface Position {x:number;y:number;z:number}
export function inLiftCab(p:Position,liftY:number):boolean {
  return withinRect(p.x,p.z,SHAFT_BOUNDS,-0.12) && Math.abs(p.y-liftY)<1.35;
}
export function inLiftThreshold(p:Position,floor:FloorIndex):boolean {
  return Math.abs(p.y-FLOORS[floor].y)<1.1 && Math.abs(p.x-LIFT.centerX)<LIFT.doorWidth/2+0.25 && Math.abs(p.z-LIFT.doorZ)<0.48;
}
export function nearLiftCall(p:Position,floor:FloorIndex,radius=2.15):boolean {
  return Math.abs(p.y-FLOORS[floor].y)<1.25 && p.z>=LIFT.doorZ-0.05 && Math.hypot(p.x-LIFT_CALL_X,p.z-LIFT_CALL_Z)<radius;
}
export interface LiftState {floor:FloorIndex;target:FloorIndex;phase:'idle'|'closing'|'moving'|'opening';y:number;doorOpen:number;progress:number;startY:number}
export function initialLift():LiftState { return {floor:0,target:0,phase:'idle',y:0,doorOpen:1,progress:0,startY:0}; }
export function requestLift(state:LiftState,target:FloorIndex):LiftState {
  if(state.phase!=='idle'||target===state.floor) return state;
  return {...state,target,phase:'closing'};
}
export function liftDoorPassable(state:LiftState,floor:FloorIndex):boolean {
  return state.floor===floor && (state.phase==='idle'||state.phase==='opening'||state.phase==='closing') && state.doorOpen>=0.94;
}
export function advanceLift(state:LiftState,dt:number,obstructed=false):LiftState {
  if(state.phase==='idle') return state;
  if(state.phase==='closing') {
    if(obstructed) return {...state,target:state.floor,phase:'opening'};
    const doorOpen=Math.max(0,state.doorOpen-dt/0.85);
    return doorOpen===0? {...state,doorOpen,phase:'moving',startY:state.y,progress:0}: {...state,doorOpen};
  }
  if(state.phase==='moving') {
    const end=FLOORS[state.target].y;
    const duration=Math.max(2,Math.abs(end-state.startY)/2.7+0.6);
    const progress=Math.min(1,state.progress+dt/duration);
    const t=progress*progress*(3-2*progress);
    const y=state.startY+(end-state.startY)*t;
    return progress===1? {...state,progress,y:end,floor:state.target,phase:'opening'}: {...state,progress,y};
  }
  const doorOpen=Math.min(1,state.doorOpen+dt/0.85);
  return {...state,doorOpen,phase:doorOpen===1?'idle':'opening'};
}

// Decompose each wall around doors/windows into solid rectangles; frames and glass
// can then occupy the actual apertures, without an invisible wall behind them.
export interface WallOpening {center:number;width:number;bottom:number;top:number;kind:'door'|'window'|'arch'}
export interface WallRect {start:number;end:number;bottom:number;top:number}
export function wallRectangles(start:number,end:number,bottom:number,top:number,openings:readonly WallOpening[]):WallRect[] {
  const cuts=[start,end,...openings.flatMap(o=>[o.center-o.width/2,o.center+o.width/2]).filter(x=>x>start&&x<end)].sort((a,b)=>a-b);
  const result:WallRect[]=[];
  for(let i=0;i<cuts.length-1;i++){
    const a=cuts[i],b=cuts[i+1]; if(b-a<1e-6)continue;
    const holes=openings.filter(o=>a<o.center+o.width/2-1e-6&&b>o.center-o.width/2+1e-6).sort((l,r)=>l.bottom-r.bottom);
    let y=bottom;
    for(const h of holes){const lo=Math.max(bottom,Math.min(top,h.bottom)),hi=Math.max(bottom,Math.min(top,h.top));if(lo>y)result.push({start:a,end:b,bottom:y,top:lo});y=Math.max(y,hi);}
    if(y<top)result.push({start:a,end:b,bottom:y,top});
  }
  return result;
}
