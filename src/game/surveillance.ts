import { sites } from './grounds.ts';
import { CAMPUS_ZONES } from './campusLayout.ts';
import { FLOORS, UPPER_ROOMS } from './buildingLayout.ts';
export const CCTV_CONSOLE={x:19.6,y:0,z:-15.1};
export const DRONE_MAX_RANGE=22;
export const DRONE_SECONDS=95;
export const CAMERA_FEEDS=[
 ...CAMPUS_ZONES.filter(z=>z.floorY===0).map(z=>({id:z.id,name:z.name,floor:0,x:z.x-z.w/2+0.85,y:z.outdoor?5.4:Math.min(z.ceilingY-0.55,3.2),z:z.z-z.d/2+0.85,targetX:z.x,targetY:0.9,targetZ:z.z})),
 ...sites.map(s=>({id:s.id,name:s.name,floor:0,x:s.x-s.w/2+1,y:3.5,z:s.z-s.d/2+1,targetX:s.x,targetY:1,targetZ:s.z})),
 ...UPPER_ROOMS.map(r=>({id:r.id,name:r.name,floor:r.floor,x:r.maxX-0.65,y:r.y+3.4,z:r.minZ+0.65,targetX:(r.minX+r.maxX)/2,targetY:r.y+0.8,targetZ:(r.minZ+r.maxZ)/2})),
 ...FLOORS.slice(1).map(f=>({id:'hall_'+f.index,name:f.name+' Hall',floor:f.index,x:9.4,y:f.y+3.5,z:-12.1,targetX:-2,targetY:f.y+1,targetZ:-14.9})),
 ...FLOORS.map(f=>({id:'lift_'+f.index,name:f.label+' Lift Lobby',floor:f.index,x:8.7,y:f.y+3.2,z:-15.65,targetX:5.8,targetY:f.y+1,targetZ:-17.475})),
];
