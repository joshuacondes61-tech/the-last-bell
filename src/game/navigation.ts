import { EAST,NORTH } from './grounds.ts';
import { GROUND_WALLS } from './groundPlan.ts';
import { CAMPUS_DOORS } from './campusLayout.ts';
import { SHAFT_BOUNDS } from './buildingLayout.ts';

type Point = { x:number; z:number };
type Box = {minX:number;maxX:number;minZ:number;maxZ:number};
type Doors = ReadonlyMap<string,{open:boolean}>;

// Slab clipping catches thin walls even when both endpoints are close to the wall.
export function segmentHitsBox(ax:number,az:number,bx:number,bz:number,b:Box,r=0):boolean {
  let lo=0, hi=1;
  const dx=bx-ax,dz=bz-az;
  if(Math.abs(dx)<1e-8) {
    if(ax<b.minX-r||ax>b.maxX+r)return false;
  } else {
    const a=(b.minX-r-ax)/dx,c=(b.maxX+r-ax)/dx;
    lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));
    if(lo>hi)return false;
  }
  if(Math.abs(dz)<1e-8)return az>=b.minZ-r&&az<=b.maxZ+r;
  const a=(b.minZ-r-az)/dz,c=(b.maxZ+r-az)/dz;
  return Math.max(lo,Math.min(a,c))<=Math.min(hi,Math.max(a,c));
}

const walls: Box[]=[];
for(const w of GROUND_WALLS) {
  const add=(a:number,b:number)=>{
    if(b<=a)return;
    const lo=w.fixed-0.14,hi=w.fixed+0.14;
    walls.push(w.axis==='x'?{minX:a,maxX:b,minZ:lo,maxZ:hi}:{minX:lo,maxX:hi,minZ:a,maxZ:b});
  };
  let start=w.a;
  for(const h of w.openings.filter(h=>h.kind!=='window').sort((a,b)=>a.center-b.center)) {
    add(start,h.center-h.width/2);
    start=h.center+h.width/2;
  }
  add(start,w.b);
}
walls.push(SHAFT_BOUNDS,{minX:-1.2,maxX:1.2,minZ:-1.2,maxZ:1.2});
for(const x of [-11,11])for(const z of [-8,0,8])walls.push({minX:x-.275,maxX:x+.275,minZ:z-.275,maxZ:z+.275});
for(const x of [-13,-7.2])walls.push({minX:x-.275,maxX:x+.275,minZ:12.9,maxZ:17.1});
const doors=CAMPUS_DOORS.filter(d=>d.y===0).map(d=>{
  const w=d.rotationY===0?d.width/2:.08, h=d.rotationY===0?.08:d.width/2;
  return {id:d.id,minX:d.x-w,maxX:d.x+w,minZ:d.z-h,maxZ:d.z+h};
});
export function blocked(a:Point,b:Point,state:Doors,r=0) {
  for(const wall of walls)if(segmentHitsBox(a.x,a.z,b.x,b.z,wall,r))return true;
  for(const d of doors)if(!state.get(d.id)?.open&&segmentHitsBox(a.x,a.z,b.x,b.z,d,r))return true;
  return false;
}

// A precomputed half-metre grid keeps path searches off the rendering hot path.
const width=4*EAST+1, count=width*(4*NORTH+1), radius=.29;
const index=(p:Point)=>Math.round((p.z+NORTH)*2)*width+Math.round((p.x+EAST)*2);
const position=(i:number)=>({x:(i%width)/2-EAST,z:Math.floor(i/width)/2-NORTH});
function fill(grid:Uint8Array,b:Box){
  for(let z=Math.ceil((b.minZ-radius+NORTH)*2);z<=Math.floor((b.maxZ+radius+NORTH)*2);z++)
    for(let x=Math.ceil((b.minX-radius+EAST)*2);x<=Math.floor((b.maxX+radius+EAST)*2);x++)grid[z*width+x]=1;
}
const base=new Uint8Array(count);
for(const wall of walls)fill(base,wall);
const neighbours=[1,-1,width,-width];

export class WardenNavigator {
  private route:Point[]=[];
  private wait=0;
  private goal:Point|null=null;
  private path(from:Point,to:Point,state:Doors) {
    const grid=base.slice();
    for(const d of doors)if(!state.get(d.id)?.open)fill(grid,d);
    const queue=new Int32Array(count),prev=new Int32Array(count).fill(-1);
    const start=index(from);
    let head=0,tail=1,best=start,cost=Infinity;
    queue[0]=start;prev[start]=start;
    while(head<tail){
      const i=queue[head++],p=position(i);
      const d=(p.x-to.x)**2+(p.z-to.z)**2;
      if(d<cost){cost=d;best=i;if(d<.13)break;}
      for(const n of neighbours){
        const j=i+n;
        if(j<0||j>=count||grid[j]||prev[j]!==-1)continue;
        prev[j]=i;queue[tail++]=j;
      }
    }
    this.route=[];
    for(let j=best;j!==start;j=prev[j])this.route.push(position(j));
  }
  move(from:Point,to:Point,distance:number,dt:number,state:Doors) {
    this.wait-=dt;
    let next=to;
    if(blocked(from,to,state,radius)){
      if(this.wait<=0||!this.goal||Math.hypot(to.x-this.goal.x,to.z-this.goal.z)>2){
        this.path(from,to,state);this.wait=.8;this.goal={...to};
      }
      while(this.route.length){
        const last=this.route[this.route.length-1];
        if(Math.hypot(last.x-from.x,last.z-from.z)<.08)this.route.pop();
        else break;
      }
      if(!this.route.length)return false;
      next=this.route[this.route.length-1];
      if(blocked(from,next,state,radius)){this.wait=0;return false;}
    }else {this.route=[];this.goal=null;}
    const dx=next.x-from.x,dz=next.z-from.z,length=Math.hypot(dx,dz);
    if(length<.001)return false;
    const t=Math.min(1,distance/length);
    from.x+=dx*t;from.z+=dz*t;
    return true;
  }
}
