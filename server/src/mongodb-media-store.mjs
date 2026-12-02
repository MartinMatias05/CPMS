import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {fail} from './domain.mjs';

const MiB=1024*1024;
export const mediaChunkSize=2*MiB;
const capacity=384*MiB;
const perEditor=256*MiB;
const maxFiles=100;
const expiryMs=60*60*1000;

export function createMongoMediaStore(db){
 const files=db.collection('cpms_media');
 const chunks=db.collection('cpms_media_chunks');

 function inSession(session){
  return {
   find:filename=>files.findOne({_id:filename},{session}),
   async reserve(upload,referenced){
    const existing=await files.find({},{session}).toArray();
    const cutoff=Date.now()-expiryMs;
    const expired=existing.filter(file=>file.updatedAt.getTime()<=cutoff&&!referenced.has(file._id)).map(file=>file._id);
    if(expired.length){
     await chunks.deleteMany({file:{$in:expired}},{session});
     await files.deleteMany({_id:{$in:expired}},{session});
    }

    const remaining=existing.filter(file=>!expired.includes(file._id));
    const used=remaining.reduce((total,file)=>total+file.size,0);
    const owned=remaining.filter(file=>file.owner===upload.owner).reduce((total,file)=>total+file.size,0);
    if(remaining.length>=maxFiles||used+upload.size>capacity||owned+upload.size>perEditor){
     fail(507,'Portfolio upload storage is full. Use an HTTPS link or remove older uploads.');
    }
    await files.insertOne({...upload,received:0,updatedAt:new Date()},{session});
   },
   async append(upload,index,bytes){
    const start=index*mediaChunkSize;
    if(!Number.isSafeInteger(start)||start>=upload.size||
       bytes.length!==Math.min(mediaChunkSize,upload.size-start)){
     fail(400,'Upload chunk does not match the file size.');
    }
    const digest=createHash('sha256').update(bytes).digest('hex');
    if(start<upload.received){
     const previous=await chunks.findOne({file:upload._id,index},{session,projection:{digest:1}});
     if(previous?.digest!==digest)fail(409,'Upload chunk does not match the recorded bytes.');
     return upload.received;
    }
    if(start!==upload.received)fail(409,'Upload chunks must be sent in order.');
    const received=start+bytes.length;
    await chunks.insertOne({file:upload._id,index,digest,bytes},{session});
    await files.updateOne({_id:upload._id},{$set:{received,updatedAt:new Date()}},{session});
    return received;
   }
  };
 }

 function stream(filename,start,end){
  const first=Math.floor(start/mediaChunkSize);
  const last=Math.floor(end/mediaChunkSize);
  const cursor=chunks.find({file:filename,index:{$gte:first,$lte:last}},{
   sort:{index:1},batchSize:1,promoteBuffers:true,projection:{index:1,bytes:1}
  });
  async function* read(){
   let next=first;
   try{
    for await(const {index,bytes} of cursor){
     if(index!==next)throw Error('Portfolio media chunk missing.');
     next++;
     const offset=index*mediaChunkSize;
     yield bytes.subarray(Math.max(start-offset,0),Math.min(end-offset+1,bytes.length));
    }
    if(next!==last+1)throw Error('Portfolio media chunk missing.');
   }finally{await cursor.close();}
  }
  return Readable.from(read());
 }

 return {inSession,stream,initialize:()=>chunks.createIndex({file:1,index:1},{unique:true})};
}
