import {mkdtempSync,rmSync,createWriteStream,createReadStream} from 'node:fs';
import {unlink,open} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {randomBytes} from 'node:crypto';
import express from 'express';
import {z} from 'zod';
import {fail,requireRole,isSupervisor} from './domain.mjs';
import {sessionUser} from './session.mjs';
import {mediaChunkSize} from './mongodb-media-store.mjs';
export const mediaPath=/^\/api\/portfolio-media\/[a-f0-9]{48}\.(mp4|webm|jpg|png|webp)$/;
export const mediaChunkPath=/^\/portfolio-media\/uploads\/[a-f0-9]{48}\.(mp4|webm|jpg|png|webp)\/\d+\/?$/;
const MiB=1024*1024;
const types={'video/mp4':'mp4','video/webm':'webm','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const uploadRequest=z.object({type:z.enum(Object.keys(types)),size:z.number().int().min(12)}).strict();
const mediaUrl=filename=>'/api/portfolio-media/'+filename;
const makeFilename=type=>randomBytes(24).toString('hex')+'.'+types[type];
const fileLimit=type=>type.startsWith('image/')?limits.image:limits.video;
const isComplete=file=>file&&file.received===file.size;
export function detectMedia(type,b){if(!Buffer.isBuffer(b)||b.length<12)return false;switch(type){case 'video/mp4':return b.toString('ascii',4,8)==='ftyp';case 'video/webm':return b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));case 'image/jpeg':return b[0]===255&&b[1]===216&&b[2]===255;case 'image/png':return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));case 'image/webp':return b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';default:return false;}}
export const limits=Object.freeze({video:200*MiB,image:20*MiB,capacity:1024*MiB,uploads:2,reads:16,owner:420*MiB});
function requestedRange(range,size){
 const match=/^bytes=(\d*)-(\d*)$/.exec(range);
 if(!match||!(match[1]||match[2]))return null;
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
 const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&start<size&&end>=start?{start,end}:null;
}

export function portfolioMedia(cfg,repo){
 const records=new Map(),owners=new Set(),reserved=new Map();let total=0,inflight=0,readers=0;
 const temporary=!cfg.production&&cfg.CPMS_STORAGE==='memory';
 const durable=cfg.CPMS_STORAGE==='mongodb'&&typeof repo.streamPortfolioMedia==='function';
 const mode=durable?'chunked':temporary?'temporary':null;
 const dir=temporary?mkdtempSync(join(tmpdir(),'cpms-media-')):null;
 if(dir)process.once('exit',()=>{try{rmSync(dir,{recursive:true,force:true});}catch{}});
 function prune(db){const referenced=new Set(db.clips.flatMap(c=>[c.cover,c.video]));for(const [url,r] of records)if(!referenced.has(url)&&!r.readers&&Date.now()-r.created>60*60*1000){try{rmSync(r.file);total-=r.size;records.delete(url);}catch{}}}
 async function find(conn,url){
  if(durable){
   const file=await conn.portfolioMedia.find(url.slice('/api/portfolio-media/'.length));
   return isComplete(file)?file:null;
  }
  return records.get(url);
 }
 async function verify(db,conn,u,url,kind){
  if(!mediaPath.test(url))return false;
  const file=await find(conn,url);
  if(!file||file.owner!==u.id||!file.type.startsWith(kind+'/')||db.clips.some(c=>c.cover===url||c.video===url)){
   fail(400,'Upload unavailable. Select your own completed file.');
  }
  return true;
 }
 function installDurable(api,limiter){
  api.post('/portfolio-media/uploads',limiter(12,60000),express.json({limit:'4kb'}),async(req,res)=>{
   const upload=await repo.run(async(db,conn)=>{
    const editor=await sessionUser(db,conn,req);
    requireRole(editor,'editor');
    const {type,size}=uploadRequest.parse(req.body);
    if(size>fileLimit(type))fail(413,'File exceeds the upload limit.');
    const filename=makeFilename(type);
    const referenced=new Set(db.clips.flatMap(clip=>[clip.cover,clip.video])
     .filter(url=>mediaPath.test(url)).map(url=>url.slice('/api/portfolio-media/'.length)));
    await conn.portfolioMedia.reserve({_id:filename,owner:editor.id,type,size},referenced);
    return {filename,url:mediaUrl(filename),chunkSize:mediaChunkSize};
   });
   res.status(201).json(upload);
  });
  api.put('/portfolio-media/uploads/:file/:index',(req,_res,next)=>{
   if(!req.is('application/octet-stream')||req.get('Content-Encoding')&&!/^identity$/i.test(req.get('Content-Encoding'))){
    fail(415,'Send uncompressed upload chunk bytes.');
   }
   next();
  },express.raw({type:'application/octet-stream',limit:mediaChunkSize,inflate:false}),async(req,res)=>{
   const filename=req.params.file;
   const index=Number(req.params.index);
   if(!mediaPath.test(mediaUrl(filename))||!/^\d+$/.test(req.params.index)||!Number.isSafeInteger(index))fail(404,'Upload unavailable.');
   if(!Buffer.isBuffer(req.body)||req.body.length===0)fail(400,'Upload chunk is empty.');
   const result=await repo.run(async(db,conn)=>{
    const editor=await sessionUser(db,conn,req);
    requireRole(editor,'editor');
    const upload=await conn.portfolioMedia.find(filename);
    if(!upload||upload.owner!==editor.id)fail(404,'Upload unavailable.');
    if(index===0&&!detectMedia(upload.type,req.body))fail(400,'File signature does not match its media type.');
    const received=await conn.portfolioMedia.append(upload,index,req.body);
    return {received,complete:received===upload.size};
   });
   res.json(result);
  });
 }
 function install(api,limiter){api.post('/portfolio-media',limiter(12,60000),async(req,res)=>{
 if(!temporary)fail(503,durable?'Use the portfolio upload form to send the file in chunks.':'File uploads are unavailable. Use an HTTPS link.');
 const user=await repo.run(async(db,conn)=>{const u=await sessionUser(db,conn,req);requireRole(u,'editor');prune(db);return u;});
 const type=req.get('Content-Type')?.toLowerCase();if(!types[type])fail(415,'Unsupported media type.');
 if(req.get('Content-Encoding')&&!/^identity$/i.test(req.get('Content-Encoding')))fail(415,'Compressed request bodies are not supported.');
 const limit=fileLimit(type);
 const raw=req.get('Content-Length');if(!raw||!/^\d+$/.test(raw))fail(411,'Upload requires Content-Length.');
 const size=Number(raw);if(!Number.isSafeInteger(size)||size<12)fail(400,'Invalid file size.');if(size>limit)fail(413,'File exceeds the upload limit.');
 if(inflight>=limits.uploads||owners.has(user.id)){res.set('Retry-After','10');fail(429,'Uploads busy. Try again shortly.');}
 const owned=[...records.values()].filter(r=>r.owner===user.id).reduce((n,r)=>n+r.size,0);
 if(total+[...reserved.values()].reduce((a,b)=>a+b,0)+size>limits.capacity||owned+size>limits.owner||records.size+inflight>=100)fail(507,'Local media capacity reached. Use an HTTPS link.');
 const filename=makeFilename(type),url=mediaUrl(filename),file=join(dir,filename);
 inflight++;owners.add(user.id);reserved.set(user.id,size);let committed=false,count=0;
 try{
 const meter=new Transform({transform(chunk,_enc,cb){count+=chunk.length;if(count>size||count>limit)return cb(new Error('Upload length exceeded'));cb(null,chunk);}});
 await pipeline(req,meter,createWriteStream(file,{flags:'wx',mode:0o600}),{signal:AbortSignal.timeout(300000)});
 if(count!==size)fail(400,'Incomplete upload.');
 const handle=await open(file,'r');let signature;try{signature=Buffer.alloc(12);await handle.read(signature,0,12,0);}finally{await handle.close();}
 if(!detectMedia(type,signature))fail(400,'File signature does not match its media type.');
 records.set(url,{owner:user.id,type,file,size,created:Date.now(),readers:0});total+=size;committed=true;res.status(201).json({url});
 }catch(e){if(e.code==='ENOSPC')fail(507,'Local disk full.');throw e;}finally{if(!committed)await unlink(file).catch(()=>{});reserved.delete(user.id);owners.delete(user.id);inflight--;}
 });
 if(durable)installDurable(api,limiter);
 api.get('/portfolio-media/:file',async(req,res)=>{
  const filename=req.params.file,url=mediaUrl(filename);
  if(!mode||!mediaPath.test(url))fail(404,'Media unavailable.');
  const file=await repo.run(async(db,conn)=>{
   const media=await find(conn,url);
   if(!media)return null;
   const clips=db.clips.filter(c=>c.cover===url||c.video===url);
   if(clips.some(c=>c.status==='published'&&c.consent))return media;
   const user=await sessionUser(db,conn,req,{touch:false});
   return user&&(user.id===media.owner||isSupervisor(user)&&clips.length>0)?media:null;
  });
  if(!file||temporary&&records.get(url)!==file)fail(404,'Media unavailable.');
  if(readers>=limits.reads){res.set('Retry-After','5');fail(429,'Media playback busy. Try again shortly.');}
  res.set({'Content-Type':file.type,'Cache-Control':'no-store','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'});
  const range=req.get('Range');
  const bounds=range?requestedRange(range,file.size):{start:0,end:file.size-1};
  if(!bounds){
   res.set('Content-Range',`bytes */${file.size}`);
   return res.sendStatus(416);
  }
  const {start}=bounds;
  const end=durable&&range?Math.min(bounds.end,start+mediaChunkSize-1):bounds.end;
  if(range)res.status(206).set('Content-Range',`bytes ${start}-${end}/${file.size}`);
  res.set('Content-Length',String(end-start+1));
  if(req.method==='HEAD')return res.end();
  readers++;
  if(temporary)file.readers++;
  try{
   const stream=durable?repo.streamPortfolioMedia(filename,start,end):createReadStream(file.file,{start,end});
   await pipeline(stream,res,{signal:AbortSignal.timeout(300000)});
  }finally{
   readers--;
   if(temporary)file.readers--;
  }
 });
 }
 return {install,verify,temporary,mode};
}
