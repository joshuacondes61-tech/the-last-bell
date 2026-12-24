import { useRef, useState, type PointerEvent } from 'react';
import { ArrowDown, ArrowUp, Battery, Flashlight, Signal, X, Zap } from 'lucide-react';
import type { MobileInputState } from '../game/GameEngine';
import type { PlayerHudState } from '../game/types';

interface Props {
  telemetry:NonNullable<PlayerHudState['surveillance']>;
  health:number;
  onInput:(partial:Partial<MobileInputState>)=>void;
  onRecall:()=>void;
  onLight:()=>void;
}
const holdProps=(change:(pressed:boolean)=>void)=>({
  onPointerDown:(event:PointerEvent<HTMLButtonElement>)=>{event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);change(true);},
  onPointerUp:()=>change(false),
  onPointerCancel:()=>change(false),
  onLostPointerCapture:()=>change(false),
});
/** Dedicated clean camera UI. No player mission/vitals panels over the video. */
export function DroneHud({telemetry,health,onInput,onRecall,onLight}:Props){
  const joystick=useRef<{id:number;x:number;y:number}|null>(null);
  const look=useRef<{id:number;x:number;y:number}|null>(null);
  const knob=useRef<HTMLSpanElement>(null);
  const [ascending,setAscending]=useState(false);
  const [descending,setDescending]=useState(false);
  const [boosting,setBoosting]=useState(false);
  const startLook=(e:PointerEvent<HTMLDivElement>)=>{
    if(document.pointerLockElement||look.current||e.button!==0)return;
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    look.current={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  const moveLook=(e:PointerEvent<HTMLDivElement>)=>{
    const previous=look.current;if(!previous||previous.id!==e.pointerId)return;
    onInput({lookDeltaX:e.clientX-previous.x,lookDeltaY:e.clientY-previous.y});
    look.current={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  const endLook=(e:PointerEvent<HTMLDivElement>)=>{if(look.current?.id===e.pointerId)look.current=null;};
  const endStick=(e:PointerEvent<HTMLDivElement>)=>{
    if(joystick.current?.id!==e.pointerId)return;
    joystick.current=null;if(knob.current)knob.current.style.transform='none';onInput({moveX:0,moveZ:0});
  };
  const altitude=(direction:1|-1,pressed:boolean)=>{
    if(direction===1)setAscending(pressed);else setDescending(pressed);
    onInput({droneLift:pressed?direction:0});
  };
  const blocked=telemetry.droneStatus!=='Flying'&&telemetry.droneStatus!=='Hovering';
  const btn='flex items-center justify-center rounded-lg border border-white/20 bg-black/65 text-white select-none touch-none active:bg-teal-700/75';
  return <div className="fixed inset-0 z-30 pointer-events-none">
    <div className="absolute inset-0 pointer-events-auto touch-none cursor-grab active:cursor-grabbing"
      onPointerDown={startLook} onPointerMove={moveLook} onPointerUp={endLook} onPointerCancel={endLook} onLostPointerCapture={endLook}/>
    <div className="absolute inset-1 border border-teal-300/20 pointer-events-none rounded-sm"/>
    <div className="absolute top-3 left-3 flex flex-col gap-1 max-w-[calc(100vw-165px)] text-[11px] sm:text-xs text-white font-mono pointer-events-none">
      <div className="flex items-center flex-wrap gap-x-2 gap-y-1 bg-black/55 rounded px-2 py-1.5">
        <span className="text-teal-300 font-semibold">● DRONE</span>
        <span className="flex items-center gap-1"><Battery className="w-3.5 h-3.5"/>{telemetry.droneBattery}%</span>
        <span className="flex items-center gap-1"><Signal className="w-3.5 h-3.5"/>{telemetry.droneDistance}m</span>
        <span>ALT {telemetry.droneAltitude.toFixed(1)}m</span>
        <span>{telemetry.droneSpeed.toFixed(1)}m/s</span>
      </div>
      {blocked&&<div className="w-fit px-2 py-1 bg-black/50 rounded text-amber-300">{telemetry.droneStatus}</div>}
      {health<50&&<div className="w-fit px-2 py-1 bg-red-950/75 rounded text-red-100">Operator HP {health}%</div>}
    </div>
    <div className="absolute right-3 top-3 flex items-center gap-1.5 pointer-events-auto">
      <button title="Drone light (F)" aria-label="Toggle drone light" aria-pressed={telemetry.droneLightOn} onClick={onLight} className={btn+' w-10 h-10 '+(telemetry.droneLightOn?'text-amber-200 border-amber-400/50':'')}><Flashlight size={18}/></button>
      <button title="Recall (R)" onClick={onRecall} className={btn+' h-10 px-2.5 gap-1 text-xs'}><X size={16}/> <span>Recall</span></button>
    </div>
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      <div className="w-3.5 h-3.5 border border-white/70 rounded-full flex items-center justify-center"><div className="w-0.5 h-0.5 rounded-full bg-white/90"/></div>
    </div>
    <div className="desktop-vitals absolute bottom-3 left-3 pointer-events-none bg-black/40 rounded px-2 py-1 text-[11px] text-white/80">
      WASD fly · Space / Ctrl altitude · Drag look · Shift boost · R recall
    </div>
    <div className="touch-controls absolute inset-0 pointer-events-none">
      <div className="drone-stick absolute left-5 bottom-5 w-28 h-28 rounded-full bg-black/35 border border-white/25 pointer-events-auto touch-none flex items-center justify-center select-none"
        onPointerDown={e=>{if(joystick.current)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);joystick.current={id:e.pointerId,x:e.clientX,y:e.clientY};}}
        onPointerMove={e=>{const p=joystick.current;if(!p||p.id!==e.pointerId)return;const dx=e.clientX-p.x,dy=e.clientY-p.y,r=Math.max(18,e.currentTarget.getBoundingClientRect().width*0.32),len=Math.max(1,Math.hypot(dx,dy)/r);const x=dx/len,y=dy/len;if(knob.current)knob.current.style.transform=`translate3d(${x*e.currentTarget.clientWidth/e.currentTarget.getBoundingClientRect().width}px,${y*e.currentTarget.clientWidth/e.currentTarget.getBoundingClientRect().width}px,0)`;onInput({moveX:x/r,moveZ:-y/r});}}
        onPointerUp={endStick} onPointerCancel={endStick} onLostPointerCapture={endStick} aria-label="Drone movement joystick">
        <span className="block w-11 h-11 rounded-full border border-white/50 bg-white/25" ref={knob}/>
      </div>
      <div className="drone-actions absolute right-5 bottom-5 flex items-end gap-2 pointer-events-auto">
        <button {...holdProps(pressed=>{setBoosting(pressed);onInput({sprint:pressed});})} aria-label="Boost drone" className={btn+' w-12 h-12 '+(boosting?'bg-teal-700':'')}><Zap size={19}/></button>
        <div className="flex flex-col gap-2">
          <button {...holdProps(pressed=>altitude(1,pressed))} aria-label="Raise drone" className={btn+' w-12 h-12 '+(ascending?'bg-teal-700':'')}><ArrowUp size={23}/></button>
          <button {...holdProps(pressed=>altitude(-1,pressed))} aria-label="Lower drone" className={btn+' w-12 h-12 '+(descending?'bg-teal-700':'')}><ArrowDown size={23}/></button>
        </div>
      </div>
    </div>
  </div>;
}
