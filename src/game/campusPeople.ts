import type {CharacterAppearance} from './types.ts';
export const gate={x:-22,z:-46,half:1.7};
export type Person='guard'|'student'|'instructor';
export type Reply='pass'|'scan'|'directions'|'advice'|'drone'|'more';
export type Conversation={title:string; body:string; person:Person; choices:{id:Reply;label:string}[]; said?:string};
type Resident={id:Person;name:string;x:number;z:number;appearance:CharacterAppearance};
export const people:Resident[]=[
  {id:'guard',name:'Officer Reyes',x:-19.6,z:-46.7,appearance:{skinTone:'#b27853',hairColor:'#19191b',hairStyle:'buzz',outfitType:'jacket',outfitColor:'#33598b',backpackStyle:'none',accessory:'cap'}},
  {id:'student',name:'Mika · Student',x:-21,z:-37,appearance:{skinTone:'#d9a87b',hairColor:'#39251f',hairStyle:'tied',outfitType:'uniform',outfitColor:'#e1e8ef',backpackStyle:'canvas',accessory:'id_lanyard'}},
  {id:'instructor',name:'Prof. Santos · Instructor',x:-3,z:-39,appearance:{skinTone:'#c58c6b',hairColor:'#686364',hairStyle:'parted',outfitType:'labcoat',outfitColor:'#d3efdf',backpackStyle:'none',accessory:'glasses'}},
];
export function dialogue(person:Person,hasPass:boolean,entering:boolean,hasDrone:boolean):Conversation{
  const title=people.find(p=>p.id===person)!.name;
  if(person==='guard')return {person,title,
    body:hasPass?'Hold your pass against the reader. One scan per crossing.':'Evening. The reader still runs on backup power. Need a temporary campus pass?',
    choices:[hasPass?{id:'scan',label:entering?'Tap RFID · Enter campus':'Tap RFID · Exit to gate plaza'}:{id:'pass',label:'Issue me a campus RFID pass.'},
      {id:'directions',label:'Where does this gate lead?'}]};
  if(person==='student')return {person,title,body:'You made it! I saw a light in Student Commons. Did you come for the field exercise too?',
    choices:[{id:'directions',label:'Where is the instructor?'},{id:'advice',label:'How do I get to the tower?'}]};
  return {person,title,body:hasDrone?'How did the flight go? You can try another route.':'You’re right on time. We’re mapping the campus from the air. Want to try the controls?',
    choices:[...(hasDrone?[]:[{id:'drone' as const,label:'Can I borrow a drone?'}]),{id:'advice',label:'How do I fly it?'},{id:'directions',label:'What should I inspect?'}]};
}
export const answers={
  guard:{directions:'The south reader connects the gate plaza to University Walk. The marked north emergency exit is separate. This pass won’t open it.'},
  student:{directions:'Head east to Student Commons. The professor is near the northwest desks. Ask about the loan drone.',advice:'Walk north to the crosswalk, then turn right. The opening in the middle of the long building leads to the elevator.'},
  instructor:{advice:'Go outdoors. Use R or the Drone button. Hold Up or Space to climb. Boost works vertically too. Recall with R or Recall.',directions:'Look for the two courts north of the tower. Follow the east walkway to Computer Studies, then return to the commons.'}
};
