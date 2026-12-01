import {id,now} from './store.mjs';
import {fail,requireRole,text,get} from './domain.mjs';
// Collections live in the customer's private user record; saves remain canonical in db.saved.
export function listCollections(db,user){
 if(user?.role!=='client')return [];
 const saved=new Set(db.saved.filter(s=>s.userId===user.id).map(s=>s.clipId));
 const visible=new Set(db.clips.filter(c=>c.status==='published'&&c.consent).map(c=>c.id));
 return (user.savedCollections||[]).map(({id,name,createdAt,clipIds})=>({id,name,createdAt,clipIds:clipIds.filter(c=>saved.has(c)&&visible.has(c))}));
}
export function changeCollection(db,user,b){
 requireRole(user,'client');
 const owner=get(db,'users',user.id);
 const boards=owner.savedCollections??=[];
 const saved=new Set(db.saved.filter(s=>s.userId===owner.id).map(s=>s.clipId));
 for(const board of boards)board.clipIds=board.clipIds.filter(c=>saved.has(c));
 const find=key=>{const board=boards.find(x=>x.id===key);if(!board)fail(404,'Collection not found.');return board;};
 const validName=(value,except)=>{const name=text(value,'Collection name',80);if(name.toLowerCase()==='my saves'||boards.some(x=>x.id!==except&&x.name.toLowerCase()===name.toLowerCase()))fail(409,'A collection with this name already exists.');return name;};
 switch(b.action){
  case 'create': {if(boards.length>=50)fail(409,'Maximum of 50 collections reached.');const board={id:id(),name:validName(b.name),createdAt:now(),clipIds:[]};boards.push(board);break;}
  case 'rename': {const board=find(b.collectionId);board.name=validName(b.name,board.id);break;}
  case 'delete': {const board=find(b.collectionId);owner.savedCollections=boards.filter(x=>x!==board);break;}
  case 'organize': {if(!saved.has(b.clipId))fail(404,'Save this clip before organizing it.');const clip=get(db,'clips',b.clipId);if(clip.status!=='published'||!clip.consent)fail(404,'Clip unavailable.');const selected=new Set(b.collectionIds);for(const key of selected)find(key);for(const board of boards){const members=board.clipIds.filter(c=>c!==b.clipId);if(selected.has(board.id)){if(members.length>=1000)fail(409,'Collection is full.');members.push(b.clipId);}board.clipIds=members;}break;}
  default:fail(400,'Invalid collection action.');
 }
 return {collections:listCollections(db,owner)};
}
export function clearCollectionMembership(user,clipId){for(const board of user.savedCollections||[])board.clipIds=board.clipIds.filter(c=>c!==clipId);}
