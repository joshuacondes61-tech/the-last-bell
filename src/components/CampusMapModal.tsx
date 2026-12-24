import {gate,people} from '../game/campusPeople';
import { sites, walks, EAST, NORTH } from '../game/grounds';
import { useState, useRef, useLayoutEffect } from 'react';
import { X } from 'lucide-react';
import { CAMPUS_ZONES, CAMPUS_DOORS, STATION_POSITIONS } from '../game/campusLayout';
import { BUILDING_BOUNDS, FLOORS, SHAFT_BOUNDS, STAIR_BOUNDS, UPPER_ROOMS, closestFloor, type FloorIndex } from '../game/buildingLayout';
import { CCTV_CONSOLE } from '../game/surveillance';

interface CampusMapModalProps {
  practice?:boolean;
  playerPos: { x:number;y:number;z:number;yaw:number };
  powerRestored:boolean;
  exitUnlocked:boolean;
  onClose:()=>void;
}
export function CampusMapModal({practice,playerPos,powerRestored,exitUnlocked,onClose}:CampusMapModalProps){
  const playerFloor=closestFloor(playerPos.y);
  const [floor,setFloor]=useState<FloorIndex>(playerFloor);
  const sx=(x:number)=>(x+33)*10, sy=(z:number)=>(33-z)*10;
  const [zoom,setZoom]=useState(1);
  const viewport=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number}|null>(null);
  const focus=useRef({x:.5,y:.5});
  const bounds=floor===0?[sx(-EAST-1),sy(NORTH+1),20*(EAST+1),20*(NORTH+1)]:[15,338,630,249];
  function magnify(factor:number){
    const v=viewport.current;
    if(v)focus.current={x:(v.scrollLeft+v.clientWidth/2)/v.scrollWidth,y:(v.scrollTop+v.clientHeight/2)/v.scrollHeight};
    setZoom(factor);
  }
  function centerPlayer(){
    setFloor(playerFloor);
    const v=viewport.current;
    if(v)v.scrollTo(0,0);
    setZoom(playerFloor===0?3:2);
    focus.current=playerFloor===0?{x:.5+playerPos.x/(2*EAST+2),y:.5-playerPos.z/(2*NORTH+2)}
      :{x:(sx(playerPos.x)-15)/630,y:(sy(playerPos.z)-338)/249};
    requestAnimationFrame(align);
  }
  function align(){
    const v=viewport.current;
    if(v)v.scrollTo(v.scrollWidth*focus.current.x-v.clientWidth/2,v.scrollHeight*focus.current.y-v.clientHeight/2);
  }
  useLayoutEffect(align,[floor,zoom]);
  const room=(id:string,name:string,minX:number,maxX:number,minZ:number,maxZ:number,fill='#1b2932')=>{
    const w=(maxX-minX)*10,h=(maxZ-minZ)*10;
    const size=Math.min(id.startsWith('site')?21:14,(w-6)/Math.max(1,name.length*.58),h*.57);
    return <g key={id}>
      <rect x={sx(minX)} y={sy(maxZ)} width={w} height={h} fill={fill} stroke="#64808d" strokeWidth="1.3"/>
      <text x={sx((minX+maxX)/2)} y={sy((minZ+maxZ)/2)} textAnchor="middle" dominantBaseline="middle"
        fill="#e4f5f4" fontSize={size} fontWeight="600">{name}</text>
    </g>;
  };
  const mark=(x:number,z:number,color:string)=><circle cx={sx(x)} cy={sy(z)} r="5.5" fill={color}/>;
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3">
    <div className="w-full max-w-3xl max-h-[95vh] overflow-auto bg-[#0e1015] border border-white/10 p-3 shadow-2xl">
      <div className="flex justify-between items-center border-b border-white/10 pb-3"><div><p className="text-xs text-teal-300">{FLOORS[floor].name}</p><h2 className="font-display text-xl text-stone-100">University Map <span className="text-xs font-sans text-teal-200">{zoom}×</span></h2></div><button onClick={onClose} aria-label="Close map" className="p-2 text-stone-400 hover:text-white"><X className="w-5 h-5"/></button></div>
      <div className="flex items-center gap-2 mt-3">
        <select aria-label="Map floor" value={floor} onChange={e=>{setZoom(1);setFloor(Number(e.target.value));focus.current={x:.5,y:.5};}} className="min-w-0 flex-1 border border-white/20 bg-[#101b20] p-2 text-sm">
          {FLOORS.map(f=><option key={f.index} value={f.index}>{f.label} · {f.name}{f.index===playerFloor?' · You':''}</option>)}
        </select>
        <button onClick={centerPlayer} className="text-xs p-2 border border-teal-700 text-teal-200">Find me</button>
        <button aria-label="Zoom out" className="border border-white/20 size-9 disabled:opacity-30" disabled={zoom<=1} onClick={()=>magnify(zoom-1)}>−</button>
        <button aria-label="Zoom in" className="border border-white/20 size-9 disabled:opacity-30" disabled={zoom>=5} onClick={()=>magnify(zoom+1)}>+</button>
      </div>
      <div ref={viewport}
        onPointerDown={e=>{
          if(e.pointerType!=='mouse'||e.button!==0)return;
          const v=e.currentTarget;
          v.setPointerCapture(e.pointerId);
          drag.current={x:e.clientX+v.scrollLeft,y:e.clientY+v.scrollTop};
        }}
        onPointerMove={e=>{
          if(drag.current)e.currentTarget.scrollTo(drag.current.x-e.clientX,drag.current.y-e.clientY);
        }}
        onLostPointerCapture={()=>{drag.current=null;}}
        className="cursor-grab active:cursor-grabbing select-none mt-3 bg-[#0d1c20] border border-white/10 overflow-auto overscroll-contain max-h-[58dvh] touch-auto">
        <svg viewBox={bounds.join(' ')} role="img" aria-label={FLOORS[floor].name+' floor plan'}
          style={{width:zoom*100+'%',height:'auto',maxWidth:'none',display:'block'}}>
          {floor===0&&<>
            {walks.map((p,i)=><rect key={i} x={sx(p.x-p.w/2)} y={sy(p.z+p.d/2)} width={p.w*10} height={p.d*10} fill="#33464a"/>)}
            {sites.map(s=>room('site_'+s.id,s.name,s.x-s.w/2,s.x+s.w/2,s.z-s.d/2,s.z+s.d/2,s.court?'#185449':'#233c46'))}
            {room('plaza','RFID',gate.x-6,gate.x+6,-54,gate.z,'#553a21')}
            {sites.filter(s=>!s.court).flatMap(s=>[-1,1].map(side=><path key={s.id+side} d={'M'+sx(s.x-1.8)+' '+sy(s.z-side*s.d/2)+'h36'} stroke="#71e7c3" strokeWidth="5"/>))}
          </>}
          {floor===0?CAMPUS_ZONES.filter(z=>z.floorY===0).map(z=>room(z.id,({courtyard:'Courtyard',entrance:'Entrance',admin:'Admin',security:'Security',restrooms:'Restrooms',hall_west:'W. Hall',hall_east:'E. Hall',eng_classroom:'Eng. Room',ee_lab:'EE Lab',computer_lab:'Comp. Lab',faculty:'Faculty',clinic:'Clinic',library:'Library',canteen:'Canteen',storage:'Storage',hidden_passage:'Passage',emergency_exit:'EXIT'} as Record<string,string>)[z.id]??z.name,z.x-z.w/2,z.x+z.w/2,z.z-z.d/2,z.z+z.d/2,z.outdoor?'#131b26':'#181c24')):<>
            {room('hall','',BUILDING_BOUNDS.minX,BUILDING_BOUNDS.maxX,BUILDING_BOUNDS.minZ,BUILDING_BOUNDS.maxZ,'#19252c')}
            {UPPER_ROOMS.filter(r=>r.floor===floor).map(r=>room(r.id,r.name,r.minX,r.maxX,r.minZ,r.maxZ))}
          </>}
          {room('shaft','Lift',SHAFT_BOUNDS.minX,SHAFT_BOUNDS.maxX,SHAFT_BOUNDS.minZ,SHAFT_BOUNDS.maxZ,'#243e3d')}
          {room('stairs','Stairs',STAIR_BOUNDS.minX,STAIR_BOUNDS.maxX,STAIR_BOUNDS.minZ,STAIR_BOUNDS.maxZ,'#26333f')}
          {CAMPUS_DOORS.filter(d=>closestFloor(d.y)===floor).map(d=><line key={d.id} x1={sx(d.x-Math.cos(d.rotationY)*d.width/2)} x2={sx(d.x+Math.cos(d.rotationY)*d.width/2)} y1={sy(d.z+Math.sin(d.rotationY)*d.width/2)} y2={sy(d.z-Math.sin(d.rotationY)*d.width/2)} stroke="#bfc7cc" strokeWidth="2.2"/>)}
          {floor===0&&<>{mark(STATION_POSITIONS.circuitPanel.x,STATION_POSITIONS.circuitPanel.z,'#38bdf8')}{mark(STATION_POSITIONS.generator.x,STATION_POSITIONS.generator.z,powerRestored?'#22c55e':'#f59e0b')}{mark(STATION_POSITIONS.emergencyExit.x,STATION_POSITIONS.emergencyExit.z,exitUnlocked?'#22c55e':'#dc2626')}{mark(CCTV_CONSOLE.x,CCTV_CONSOLE.z,'#5eead4')}</>}
          {floor===0&&[[0,-21.2],[-14,23],[14,23]].map(([x,z])=><path key={x} d={'M'+sx(x-1.8)+' '+sy(z)+'h36'} stroke="#71e7c3" strokeWidth="5"/>)}
          {floor===0&&people.filter(p=>practice||p.id==='guard').map(p=><g key={p.id} transform={`translate(${sx(p.x)},${sy(p.z)})`}>
            <circle r="12" fill="#facc77" stroke="#452907" strokeWidth="2"/>
            <text fill="#261600" fontWeight="bold" fontSize="15" textAnchor="middle" y="5">{p.id[0].toUpperCase()}</text>
          </g>)}
          {floor===playerFloor&&<g transform={`translate(${sx(playerPos.x)},${sy(playerPos.z)}) rotate(${playerPos.yaw*180/Math.PI})`}><polygon points="0,-14 10,10 0,6 -10,10" fill="#f8fafc" stroke="#b91c1c" strokeWidth="1.2"/></g>}
        </svg>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-400"><span>Drag to pan · White arrow is you</span><span>Grey line · Door</span>{floor===0&&<><span>Mint line · Walkway entrance</span><span className="text-amber-200">G · Guard{practice?' / S · Student / I · Instructor':''}</span><span>Blue · Circuit</span><span>Amber/green · Generator</span><span>Mint · CCTV</span><span>Red/green · Exit</span></>}</div>
    </div>
  </div>;
}
