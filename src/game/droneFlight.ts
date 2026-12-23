// Reconnaissance flight is independent of player walking/gravity. The collision
// callback uses the scene's real walls, doors and furniture at the drone height.
export interface DronePoint {x:number;y:number;z:number}
export interface FlightInput {strafe:number;forward:number;lift:number;boost:boolean}
export interface FlightLimits {origin:DronePoint;floorY:number;maxRange:number;allowed:(point:DronePoint)=>boolean}
export interface FlightResult {position:DronePoint;speed:number;status:'Hovering'|'Flying'|'Obstacle'|'Signal limit'|'Altitude limit'}
export const DRONE_RADIUS=0.34;
export const DRONE_HALF_HEIGHT=0.13;
export const DRONE_MIN_ALTITUDE=0.42;
export const DRONE_MAX_ALTITUDE=2.25;
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
export function readFlightInput(keys:ReadonlySet<string>,touch:{moveX:number;moveZ:number;droneLift:number;sprint:boolean}):FlightInput {
  const down=(...codes:string[])=>codes.some(code=>keys.has(code))?1:0;
  const strafe=touch.moveX+down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
  const forward=touch.moveZ+down('KeyW','ArrowUp')-down('KeyS','ArrowDown');
  const length=Math.max(1,Math.hypot(strafe,forward));
  return {strafe:strafe/length,forward:forward/length,lift:clamp(touch.droneLift+down('Space','KeyQ')-down('ControlLeft','ControlRight','KeyC','KeyE'),-1,1),boost:touch.sprint||Boolean(down('ShiftLeft','ShiftRight'))};
}
// Try the normal forward launch first, then look for nearby clear air. A narrow
// clearance check prevents placing the drone through a wall or closed door.
export function findDroneLaunch(origin:DronePoint,floorY:number,yaw:number,allowed:(point:DronePoint)=>boolean,clearPath:(point:DronePoint)=>boolean):DronePoint|null {
  const heights=[1.42,1.85,1.05,2.12,0.7];
  for(const height of heights) {
    for(const distance of [0.62,0,0.95,1.25]) {
      for(const offset of [0,Math.PI/2,-Math.PI/2,Math.PI,Math.PI/4,-Math.PI/4,3*Math.PI/4,-3*Math.PI/4]) {
        const heading=yaw+offset;
        const point={x:origin.x+Math.sin(heading)*distance,y:floorY+height,z:origin.z+Math.cos(heading)*distance};
        if(allowed(point)&&clearPath(point))return point;
      }
    }
  }
  return null;
}
// Substepping and per-axis collision allow sliding along walls and prevent
// tunnelling through thin doors or window frames even after a slow frame.
export function advanceDroneFlight(position:DronePoint,yaw:number,input:FlightInput,dt:number,limits:FlightLimits):FlightResult {
  const elapsed=clamp(dt,0,0.12);
  const speed=input.boost?5.8:3.6;
  const length=Math.max(1,Math.hypot(input.strafe,input.forward));
  const x=(Math.cos(yaw)*input.strafe+Math.sin(yaw)*input.forward)/length*speed*elapsed;
  const z=(-Math.sin(yaw)*input.strafe+Math.cos(yaw)*input.forward)/length*speed*elapsed;
  const y=clamp(input.lift,-1,1)*2.15*elapsed;
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(x),Math.abs(z),Math.abs(y))/0.075));
  let p={x:position.x,y:position.y,z:position.z};
  let obstruction:FlightResult['status']|null=null;
  for(let i=0;i<steps;i++){
    // Vertical first, so the operator can climb above a desk before moving.
    for(const [axis,delta] of [['y',y],['x',x],['z',z]] as const){
      if(Math.abs(delta)<1e-7)continue;
      const next={...p,[axis]:p[axis]+delta/steps};
      if(next.y<limits.floorY+DRONE_MIN_ALTITUDE||next.y>limits.floorY+DRONE_MAX_ALTITUDE){obstruction='Altitude limit';continue;}
      if(Math.hypot(next.x-limits.origin.x,next.z-limits.origin.z)>limits.maxRange){obstruction='Signal limit';continue;}
      if(!limits.allowed(next)){obstruction='Obstacle';continue;}
      p=next;
    }
  }
  const distance=Math.hypot(p.x-position.x,p.y-position.y,p.z-position.z);
  return {position:p,speed:elapsed>0?distance/elapsed:0,status:obstruction??(distance>0.001?'Flying':'Hovering')};
}
