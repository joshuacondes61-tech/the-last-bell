import { useEffect, useRef } from 'react';

// A small, repeating grain tile moves independently of the 3D render loop.
export function RetroScreen({still}:{still:boolean}){
  const grain=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    if(!ctx||!grain.current)return;
    const frame=ctx.createImageData(128,128);
    for(let p=0;p<frame.data.length;p+=4){
      const level=Math.floor(256*Math.random());
      frame.data.set([level,level,level,255],p);
    }
    ctx.putImageData(frame,0,0);
    grain.current.style.backgroundImage='url('+canvas.toDataURL()+')';
  },[]);
  return <div aria-hidden="true" className="retro-screen">
    <div ref={grain} className={'retro-grain'+(still?'':' rolling')}/>
  </div>;
}
