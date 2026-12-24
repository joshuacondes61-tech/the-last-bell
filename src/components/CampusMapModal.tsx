import { useState } from 'react';
import { X } from 'lucide-react';
import { CAMPUS_ZONES, CAMPUS_DOORS, STATION_POSITIONS } from '../game/campusLayout';
import { BUILDING_BOUNDS, FLOORS, SHAFT_BOUNDS, STAIR_BOUNDS, UPPER_ROOMS, closestFloor, type FloorIndex } from '../game/buildingLayout';
import { CCTV_CONSOLE } from '../game/surveillance';

interface CampusMapModalProps {
  playerPos: { x:number;y:number;z:number;yaw:number };
  powerRestored:boolean;
  exitUnlocked:boolean;
  onClose:()=>void;
}
export function CampusMapModal({playerPos,powerRestored,exitUnlocked,onClose}:CampusMapModalProps){
  const playerFloor=closestFloor(playerPos.y);
  const [floor,setFloor]=useState<FloorIndex>(playerFloor);
  const sx=(x:number)=>(x+33)*10, sy=(z:number)=>(33-z)*10;
  const room=(id:string,name:string,minX:number,maxX:number,minZ:number,maxZ:number,fill='#181c24')=><g key={id}><rect x={sx(minX)} y={sy(maxZ)} width={(maxX-minX)*10} height={(maxZ-minZ)*10} fill={fill} stroke="#59616d" strokeWidth="1.2"/><text x={sx((minX+maxX)/2)} y={sy((minZ+maxZ)/2)} textAnchor="middle" dominantBaseline="middle" fill="#d9e4e9" fontSize={floor===0?9.5:7}>{name.length>16&&floor>0?name.split(' ').at(-1):name}</text></g>;
  const mark=(x:number,z:number,color:string)=><circle cx={sx(x)} cy={sy(z)} r="5.5" fill={color}/>;
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3">
    <div className="w-full max-w-3xl max-h-[95vh] overflow-auto bg-[#0e1015] border border-white/10 p-4 shadow-2xl">
      <div className="flex justify-between items-center border-b border-white/10 pb-3"><div><p className="text-xs text-teal-300">{FLOORS[floor].name}</p><h2 className="font-display text-xl text-stone-100">Campus Blueprint</h2></div><button onClick={onClose} aria-label="Close map" className="p-2 text-stone-400 hover:text-white"><X className="w-5 h-5"/></button></div>
      <div className="flex items-center gap-2 mt-3">
        <select aria-label="Map floor" value={floor} onChange={e=>setFloor(Number(e.target.value))} className="min-w-0 flex-1 border border-white/20 bg-[#101b20] p-2 text-sm">
          {FLOORS.map(f=><option key={f.index} value={f.index}>{f.label} · {f.name}{f.index===playerFloor?' · You':''}</option>)}
        </select>
        <button onClick={()=>setFloor(playerFloor)} className="text-xs p-2 border border-teal-700 text-teal-200">My floor</button>
      </div>
      <div className="mt-3 bg-[#07080b] border border-white/10 overflow-hidden">
        <svg viewBox={floor===0?'0 0 660 560':'15 338 630 249'} className="w-full max-h-[58vh]">
          {floor===0?CAMPUS_ZONES.filter(z=>z.floorY===0).map(z=>room(z.id,({courtyard:'Courtyard',entrance:'Entrance',admin:'Admin',security:'Security',restrooms:'Restrooms',hall_west:'W. Hall',hall_east:'E. Hall',eng_classroom:'Eng. Room',ee_lab:'EE Lab',computer_lab:'Comp. Lab',faculty:'Faculty',clinic:'Clinic',library:'Library',canteen:'Canteen',storage:'Storage',hidden_passage:'Passage',emergency_exit:'EXIT'} as Record<string,string>)[z.id]??z.name,z.x-z.w/2,z.x+z.w/2,z.z-z.d/2,z.z+z.d/2,z.outdoor?'#131b26':'#181c24')):<>
            {room('hall','',BUILDING_BOUNDS.minX,BUILDING_BOUNDS.maxX,BUILDING_BOUNDS.minZ,BUILDING_BOUNDS.maxZ,'#19252c')}
            {UPPER_ROOMS.filter(r=>r.floor===floor).map(r=>room(r.id,r.name,r.minX,r.maxX,r.minZ,r.maxZ))}
          </>}
          {room('shaft','Lift',SHAFT_BOUNDS.minX,SHAFT_BOUNDS.maxX,SHAFT_BOUNDS.minZ,SHAFT_BOUNDS.maxZ,'#243e3d')}
          {room('stairs','Stairs',STAIR_BOUNDS.minX,STAIR_BOUNDS.maxX,STAIR_BOUNDS.minZ,STAIR_BOUNDS.maxZ,'#26333f')}
          {CAMPUS_DOORS.filter(d=>closestFloor(d.y)===floor).map(d=><line key={d.id} x1={sx(d.x-Math.cos(d.rotationY)*d.width/2)} x2={sx(d.x+Math.cos(d.rotationY)*d.width/2)} y1={sy(d.z+Math.sin(d.rotationY)*d.width/2)} y2={sy(d.z-Math.sin(d.rotationY)*d.width/2)} stroke="#bfc7cc" strokeWidth="2.2"/>)}
          {floor===0&&<>{mark(STATION_POSITIONS.circuitPanel.x,STATION_POSITIONS.circuitPanel.z,'#38bdf8')}{mark(STATION_POSITIONS.generator.x,STATION_POSITIONS.generator.z,powerRestored?'#22c55e':'#f59e0b')}{mark(STATION_POSITIONS.emergencyExit.x,STATION_POSITIONS.emergencyExit.z,exitUnlocked?'#22c55e':'#dc2626')}{mark(CCTV_CONSOLE.x,CCTV_CONSOLE.z,'#5eead4')}</>}
          {floor===playerFloor&&<g transform={`translate(${sx(playerPos.x)},${sy(playerPos.z)}) rotate(${playerPos.yaw*180/Math.PI})`}><polygon points="0,-8 5,6 0,2 -5,6" fill="#f8fafc" stroke="#b91c1c" strokeWidth="1.2"/></g>}
        </svg>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-400"><span>White arrow · You</span><span>Grey line · Door</span>{floor===0&&<><span>Blue · Circuit</span><span>Amber/green · Generator</span><span>Mint · CCTV</span><span>Red/green · Exit</span></>}</div>
    </div>
  </div>;
}
