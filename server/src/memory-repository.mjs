import {seed} from './store.mjs';
const idle=30*60*1000, absolute=12*60*60*1000;
// Explicit, loopback-only development repository. No SQL, files or external services.
export function createMemoryRepository(cfg){
 if(cfg.production||!['127.0.0.1','localhost','::1'].includes(cfg.HOST))throw Error('Memory repository is for local development only.');
 let state, sessions=new Map(), tail=Promise.resolve(), closed=false;
 function serial(fn){const next=tail.then(fn);tail=next.catch(()=>{});return next;}
 function prune(map){const now=Date.now();for(const [key,s] of map)if(s.expires<=now||s.absolute<=now)map.delete(key);}
 return {
  async initialize(){await serial(()=>{if(closed)throw Error('Repository closed');if(!state){state=seed(cfg.demo,cfg.CPMS_ADMIN_PASSWORD||'');if(!cfg.demo)state.users[0].email=(cfg.CPMS_ADMIN_EMAIL||'admin@cpms.local').toLowerCase();}});},
  run(fn,{write=false}={}){return serial(async()=>{
   if(closed||!state)throw Error('Repository unavailable');
   const data=structuredClone(state), next=structuredClone(sessions);prune(next);
   const sessionStore={
    find(hash){return next.get(hash)?.userId??null;},
    touch(hash){const s=next.get(hash);if(s)s.expires=Math.min(s.absolute,Date.now()+idle);},
    create(hash,userId){const now=Date.now();next.set(hash,{userId,expires:now+idle,absolute:now+absolute});},
    remove(hash){next.delete(hash);},
    revokeUser(userId,except=null){for(const [hash,s] of next)if(s.userId===userId&&hash!==except)next.delete(hash);}
   };
   const result=await fn(data,{sessionStore});
   if(write)state=data;sessions=next;return result;
  });},
  async health(){if(closed||!state)throw Error('Repository unavailable');},
  cleanupSessions(){return serial(()=>prune(sessions));},
  close(){return serial(()=>{closed=true;sessions.clear();state=undefined;});}
 };
}
