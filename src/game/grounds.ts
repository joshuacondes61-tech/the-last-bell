// Metres from the original courtyard. North is positive Z.
export const EAST=66,NORTH=54;
export const sites=[
  {id:'covered',name:'Covered Court',x:0,z:42,w:30,d:16,court:true},
  {id:'sports',name:'Sports Court',x:-45,z:39,w:28,d:18,court:true},
  {id:'education',name:'Teacher Education',x:45,z:39,w:28,d:18},
  {id:'council',name:'Student Council',x:-51,z:12,w:18,d:16},
  {id:'arts',name:'Arts & Sciences',x:51,z:12,w:18,d:16},
  {id:'gis',name:'GIS Tech Center',x:-51,z:-12,w:18,d:16},
  {id:'computing',name:'Computer Studies',x:51,z:-12,w:18,d:16},
  {id:'research',name:'Research Library',x:-45,z:-39,w:28,d:18},
  {id:'tourism',name:'Hospitality & Tourism',x:45,z:-39,w:28,d:18},
  {id:'commons',name:'Student Commons',x:0,z:-42,w:30,d:16},
];
export const walks=[
  ...[-36,36].map(x=>({x,z:0,w:5,d:54})),
  ...[-26,26].flatMap(z=>[-1,1].map(s=>({x:s*29,z,w:46,d:4}))),
  {x:0,z:-28,w:4,d:13},
  ...[-1,1].flatMap(s=>[
    {x:44*s,z:0,w:18,d:4},{x:51*s,z:0,w:4,d:8},
    {x:14*s,z:24,w:3.6,d:3},{x:45*s,z:29,w:4,d:5},
    {x:45*s,z:-29,w:4,d:5},{x:17*s,z:42,w:6,d:4},
  ]),
  ...[-1,1].map(s=>({x:s*20,z:36,w:4,d:20})),
  ...[-1,1].map(s=>({x:s*11,z:-26,w:20,d:4})),
];
export function district(x:number,z:number){
  return sites.find(s=>Math.abs(x-s.x)<=s.w/2&&Math.abs(z-s.z)<=s.d/2);
}
