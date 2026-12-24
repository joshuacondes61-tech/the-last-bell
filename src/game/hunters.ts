import { FLOORS } from './buildingLayout.ts';
import { PATROL_WAYPOINTS } from './campusLayout.ts';
import { WardenNavigator, blocked } from './navigation.ts';
import type { DifficultyLevel, NetMonsterState } from './types.ts';

type Target={id:string;x:number;y:number;z:number;hiding:boolean;incapacitated:boolean;moving:boolean;sprinting:boolean;crouching:boolean;flashlightOn:boolean};
type Doors=ReadonlyMap<string,{open:boolean}>;
const distance=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);
const hall=[{x:-26,z:-14},{x:26,z:-14}];
export function createHunters():NetMonsterState[]{
  return [{x:-8,z:17,y:0},{x:14,z:6,y:0},...FLOORS.slice(1).map(f=>({x:f.index%2?23:-23,z:-14,y:f.y}))]
    .map(p=>({...p,yaw:0,state:'patrol',targetPlayerId:null}));
}
type Brain={nav:WardenNavigator;waypoint:number;cooldown:number;windup:number;memory:number;last?:{x:number;z:number}};
const brains=new WeakMap<NetMonsterState,Brain>();
// Both server and solo use the same reach, warning, dodge window and recovery.
export function stepHunters<T extends Target>(hunters:NetMonsterState[],players:T[],doors:Doors,dt:number,difficulty:DifficultyLevel,hit:(p:T)=>void){
  const speed=difficulty==='nightmare'?1.35:difficulty==='hard'?1.17:1;
  for(const [i,h] of hunters.entries()){
    let b=brains.get(h);
    if(!b){b={nav:new WardenNavigator(),waypoint:i===0?6:i===1?14:i%2?1:0,cooldown:0,windup:0,memory:0};brains.set(h,b);}
    const upper=h.y>0;
    const visible=(p:T)=>upper?p.z>=-16.55&&p.z<=-11.25&&Math.abs(p.x)<29.65:!blocked(h,p,doors);
    let target:T|undefined,nearest=Infinity,seen=false;
    for(const p of players){
      if(p.hiding||p.incapacitated||Math.abs(h.y-p.y)>1.5)continue;
      const d=distance(h,p);
      const sight=d<(p.flashlightOn?15.5:8.5)*speed&&visible(p);
      const sound=d<(p.sprinting?19:p.moving?(p.crouching?3:8):0);
      if((sight||sound)&&(sight&&!seen||sight===seen&&d<nearest)){target=p;nearest=d;seen=sight;}
    }
    if(b.windup>0){
      b.windup=Math.max(0,b.windup-dt);
      if(!b.windup){
        if(seen&&target&&target.id===h.targetPlayerId&&nearest<1.7)hit(target);
        h.state='retreat';b.cooldown=2.25;
      }
      continue;
    }
    if(b.cooldown>0){
      b.cooldown=Math.max(0,b.cooldown-dt);
      h.state='retreat';
      if(b.cooldown>1.55){
        const back={x:h.x-Math.sin(h.yaw)*dt*2.45,z:h.z-Math.cos(h.yaw)*dt*2.45};
        if(upper?Math.abs(back.x)<29.4&&back.z> -16.1&&back.z< -11.6:!blocked(h,back,doors,.29))Object.assign(h,back);
      }
      continue;
    }
    const patrol=upper?hall:PATROL_WAYPOINTS;
    let goal:{x:number;z:number},pace=2.15;
    if(target){
      h.targetPlayerId=target.id;
      h.yaw=Math.atan2(target.x-h.x,target.z-h.z);
      if(seen&&nearest<=1.37){h.state='strike';b.windup=.46;continue;}
      h.state=seen?'chase':'investigate';pace=seen?4.3:3;
      b.last={x:target.x,z:target.z};b.memory=3.8;goal=b.last;
    }else if(b.last&&b.memory>0){
      b.memory-=dt;goal=b.last;h.state='search';pace=2.6;
    }else{
      h.targetPlayerId=null;h.state='patrol';goal=patrol[b.waypoint];
      if(distance(h,goal)<.85)b.waypoint=(b.waypoint+1)%patrol.length;
    }
    if(upper)goal={x:Math.max(-29.3,Math.min(29.3,goal.x)),z:Math.max(-16.05,Math.min(-11.65,goal.z))};
    const d=distance(h,goal),step=Math.min(pace*speed*dt,Math.max(0,d-(seen?1.12:0)));
    if(step<.001)continue;
    const x=h.x,z=h.z;
    if(upper){h.x+=(goal.x-x)*step/d;h.z+=(goal.z-z)*step/d;}
    else if(!b.nav.move(h,goal,step,dt,doors)&&h.state==='patrol')b.waypoint=(b.waypoint+1)%patrol.length;
    if(h.x!==x||h.z!==z)h.yaw=Math.atan2(h.x-x,h.z-z);
  }
}
