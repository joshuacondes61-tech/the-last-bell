import { gate } from './campusPeople.ts';
import { EAST,NORTH,sites } from './grounds.ts';
import { CAMPUS_DOORS } from './campusLayout.ts';
import type { WallOpening } from './buildingLayout.ts';

type WallMaterial = 'wallConcrete' | 'wallLab' | 'wallHall' | 'wallWood';
interface Wall {id:string;axis:'x'|'z';fixed:number;a:number;b:number;openings:WallOpening[];mat:WallMaterial;h:number}

// Shared by Babylon geometry and server-side visibility and movement.
function groundPlan() {
    const walls: Wall[] = [];
    const door=(id:string):WallOpening=>{
      const d=CAMPUS_DOORS.find(v=>v.id===id)!;
      return {center:Math.abs(Math.cos(d.rotationY))>0.5?d.x:d.z,width:d.width+0.12,bottom:d.y,top:d.y+d.height+0.06,kind:'door'};
    };
    const win=(center:number,width=2.1):WallOpening=>({center,width,bottom:1.12,top:3.12,kind:'window'});
    const arch=(center:number,width:number):WallOpening=>({center,width,bottom:0,top:3.25,kind:'arch'});
    const wall=(id:string,axis:'x'|'z',fixed:number,a:number,b:number,openings:WallOpening[]=[],mat:WallMaterial='wallHall',h=4.4)=>walls.push({id,axis,fixed,a,b,openings,mat,h});
    wall('wall_outer_west','z',-31.2,-21.4,23.2,[win(-16),win(-6),win(6),win(17)],'wallConcrete');
    wall('wall_outer_east','z',31.2,-21.4,23.2,[win(-6),win(5),win(15)],'wallConcrete');
    wall('wall_outer_south','x',-21.2,-31.4,31.4,[win(-25),win(-15),win(-4),arch(0,4),win(4),win(16),win(26)],'wallConcrete');
    wall('wall_outer_north','x',23,-31.4,31.4,[win(-24),arch(-14,3.6),win(-10,2.6),door('door_emergency_exit'),win(9,2.6),arch(14,3.6),win(24)],'wallConcrete');
    wall('exit_alc_left','z',-5.2,23,31.2,[],'wallConcrete');
    wall('exit_alc_right','z',5.2,23,31.2,[],'wallConcrete');
    wall('exit_alc_back','x',31,-5.4,5.4,[],'wallConcrete');
    wall('court_s_facade','x',-11,-11,9,[win(-5.7,1.8),door('door_entrance_court'),win(5.7,1.8)]);
    wall('security_north','x',-11,9,31.2,[win(16,2.4),win(26,2.4)],'wallLab');
    wall('admin_partition','z',-8,-21.2,-11,[door('door_admin')],'wallWood');
    wall('security_partition','z',9,-21.2,-11,[door('door_security')],'wallLab');
    wall('restroom_partition','z',-19,-21.2,-11,[door('door_restrooms')]);
    // Close classroom walls except precisely sized doorway cutouts.
    wall('west_corridor_partition','z',-17,-11,13,[door('door_eng_class'),door('door_ee_lab')]);
    wall('east_corridor_partition','z',17,-11,10,[door('door_comp_lab'),door('door_faculty')]);
    wall('clinic_partition','z',18,10,23,[door('door_clinic')]);
    wall('storage_partition','z',-19,13,23,[door('door_storage')]);
    wall('cross_eng_ee','x',-1,-31.2,-17,[],'wallLab');
    wall('cross_comp_fac','x',-0.5,17,31.2,[],'wallLab');
    wall('cross_fac_clinic','x',10,18,31.2,[],'wallHall');
    wall('north_court_arcade','x',11,-17,17,[arch(-10,3.8),arch(0,4.2),arch(10,3.8)],'wallHall',3.8);
    for(const sign of [-1,1]){
      wall('boundary_x'+sign,'x',sign*NORTH,-EAST,EAST,[],'wallConcrete',3.6);
      wall('boundary_z'+sign,'z',sign*EAST,-NORTH,NORTH,[],'wallConcrete',3.6);
    }
    // Enclose the visitor plaza on three sides against the south boundary.
    wall('visitor_gate','x',gate.z,gate.x-6,gate.x+6,[arch(gate.x,gate.half*2),win(gate.x+3.05,2.15)],'wallConcrete');
    for(const x of [gate.x-6,gate.x+6])wall('plaza_side'+x,'z',x,-NORTH,gate.z,[],'wallConcrete');
    for(const s of sites){
      if(s.court)continue;
      const a=s.x-s.w/2,b=s.x+s.w/2,c=s.z-s.d/2,d=s.z+s.d/2;
      const front=s.z>0?c:d;
      wall(s.id+'_front','x',front,a,b,[win(s.x-5),arch(s.x,3.6),win(s.x+5)]);
      wall(s.id+'_rear','x',s.z>0?d:c,a,b,[win(s.x-5),arch(s.x,3.6),win(s.x+5)]);
      for(const x of [a,b])wall(s.id+'_end'+x,'z',x,c,d,[],'wallConcrete');
    }
    return walls;
}
export const GROUND_WALLS = groundPlan();
