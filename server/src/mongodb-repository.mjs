import {seed} from './store.mjs';
import {HttpError} from './domain.mjs';
import {mongoSettings} from './mongodb-settings.mjs';
import {createMongoMediaStore} from './mongodb-media-store.mjs';

const kinds=['users','projects','clips','threads','messages','notifications','logs','events','saved'];
const idle=30*60*1000, absolute=12*60*60*1000;
const descending=new Set(['notifications','logs']);
const key=(kind,data)=>JSON.stringify(kind==='saved'?[kind,data.userId,data.clipId]:[kind,data.id]);
const asRecords=state=>kinds.flatMap(kind=>(state[kind]||[]).map(data=>({_id:key(kind,data),kind,data})));
export function stateFromRecords(records){
 const state={schema:1};for(const kind of kinds)state[kind]=[];
 for(const record of records){if(!kinds.includes(record.kind))throw Error('Unknown CPMS record kind.');state[record.kind].push(record.data);}
 for(const kind of kinds){if(kind==='saved')continue;const direction=descending.has(kind)?-1:1;state[kind].sort((a,b)=>direction*(String(a.createdAt??'').localeCompare(String(b.createdAt??''))||String(a.id).localeCompare(String(b.id))));}
 return state;
}
export function recordChanges(before,after){
 const old=new Map(asRecords(before).map(r=>[r._id,r])), next=new Map(asRecords(after).map(r=>[r._id,r]));
 const changes=[];for(const [id,record] of next)if(JSON.stringify(old.get(id)?.data)!==JSON.stringify(record.data))changes.push({replaceOne:{filter:{_id:id},replacement:record,upsert:true}});
 for(const id of old.keys())if(!next.has(id))changes.push({deleteOne:{filter:{_id:id}}});return changes;
}
export function createMongoRepository(cfg){
 const settings=mongoSettings(cfg);let client,db,records,sessions,meta,media,initialized=false,closed=false,tail=Promise.resolve(),pending=0;
 function serial(fn){if(closed)return Promise.reject(Error('Repository closed.'));if(pending>=64)return Promise.reject(new HttpError(503,'Storage busy. Try again shortly.'));pending++;const next=tail.then(fn);tail=next.catch(()=>{});return next.finally(()=>{pending--;});}
 // The existing domain layer requires a consistent snapshot and serialized mutations.
 // Lock the metadata document first, within the same transaction as domain/session writes.
 // Do not automatically replay domain callbacks (presence events are in-process side effects).
 async function tx(fn){const session=client.startSession();try{
  session.startTransaction({readConcern:{level:'snapshot'},writeConcern:{w:'majority'},readPreference:'primary',maxCommitTimeMS:10000});
  const locked=await meta.updateOne({_id:'state'},{$inc:{revision:1}},{session});if(locked.matchedCount!==1)throw Error('MongoDB metadata missing.');
  const value=await fn(session);
  for(let attempt=0;;attempt++){try{await session.commitTransaction();break;}catch(e){if(attempt>=2||!e.hasErrorLabel?.('UnknownTransactionCommitResult'))throw e;}}
  return value;
 }catch(e){if(session.inTransaction())await session.abortTransaction().catch(()=>{});throw e;}finally{await session.endSession();}}
 async function load(session){const all=await records.find({},{session,projection:{kind:1,data:1},maxTimeMS:10000}).toArray();return stateFromRecords(all);}
 async function persist(before,after,session){const changes=recordChanges(before,after);for(let i=0;i<changes.length;i+=500)await records.bulkWrite(changes.slice(i,i+500),{session,ordered:true});}
 function sessionStore(session){return {
  async find(hash){const now=new Date();return (await sessions.findOne({_id:hash,expiresAt:{$gt:now},absoluteAt:{$gt:now}},{session,projection:{userId:1}}))?.userId??null;},
  async touch(hash){const now=new Date();await sessions.updateOne({_id:hash,expiresAt:{$gt:now},absoluteAt:{$gt:now}},[{$set:{expiresAt:{$min:['$absoluteAt',new Date(now.getTime()+idle)]}}}],{session});},
  async create(hash,userId){const now=Date.now();await sessions.insertOne({_id:hash,userId,expiresAt:new Date(now+idle),absoluteAt:new Date(now+absolute)},{session});},
  async remove(hash){await sessions.deleteOne({_id:hash},{session});},
  async revokeUser(userId,except=null){await sessions.deleteMany({userId,...(except?{_id:{$ne:except}}:{})},{session});}
 };}
 return {
  async initialize(){return serial(async()=>{if(initialized)return;try{
   const {MongoClient}=await import('mongodb');client=new MongoClient(settings.uri,{tls:true,tlsAllowInvalidCertificates:false,tlsAllowInvalidHostnames:false,maxPoolSize:5,minPoolSize:0,serverSelectionTimeoutMS:10000,connectTimeoutMS:10000,waitQueueTimeoutMS:10000,maxIdleTimeMS:30000});await client.connect();db=client.db(settings.database);
   records=db.collection('cpms_records');sessions=db.collection('cpms_sessions');meta=db.collection('cpms_meta');media=createMongoMediaStore(db);
   // Create indexes outside snapshot transactions. Existing collections/data are not dropped.
   await records.createIndex({kind:1});await sessions.createIndex({expiresAt:1},{expireAfterSeconds:0});await sessions.createIndex({userId:1});await media.initialize();
   await meta.updateOne({_id:'state'},{$setOnInsert:{initialized:false,revision:0}},{upsert:true});
   await tx(async session=>{const info=await meta.findOne({_id:'state'},{session});if(info.initialized){if(info.demo!==cfg.demo||info.schema!==1)throw Error('MongoDB schema or demo mode mismatch.');return;}
    if(await records.findOne({},{session})||await sessions.findOne({},{session}))throw Error('Uninitialized database contains CPMS records; refusing to seed.');
    const data=seed(cfg.demo,cfg.CPMS_ADMIN_PASSWORD||'');if(!cfg.demo)data.users[0].email=(cfg.CPMS_ADMIN_EMAIL||'admin@cpms.local').toLowerCase();await persist({},data,session);await meta.updateOne({_id:'state'},{$set:{initialized:true,schema:1,demo:cfg.demo}},{session});});initialized=true;
  }catch(e){await client?.close().catch(()=>{});throw Error(`MongoDB initialization failed (${e.code??e.name}). Verify driver, database access, TLS, network and initial admin settings.`);}});},
  run(fn,{write=false}={}){return serial(async()=>{if(!initialized)throw Error('Repository unavailable.');return tx(async session=>{const original=await load(session),data=structuredClone(original);const result=await fn(data,{sessionStore:sessionStore(session),portfolioMedia:media.inSession(session)});if(write)await persist(original,data,session);return result;});});},
  streamPortfolioMedia(filename,start,end){return media.stream(filename,start,end);},
  async health(){if(!initialized||closed)throw Error('Repository unavailable.');await db.command({ping:1});if(!await meta.findOne({_id:'state',initialized:true},{maxTimeMS:5000}))throw Error('Repository not initialized.');},
  cleanupSessions(){return serial(async()=>{if(!initialized)return;const now=new Date();await sessions.deleteMany({$or:[{expiresAt:{$lte:now}},{absoluteAt:{$lte:now}}]});});},
  async close(){closed=true;await tail;await client?.close();initialized=false;}
 };
}
