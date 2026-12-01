import {mkdtempSync,rmSync,createWriteStream,createReadStream} from 'node:fs';
import {unlink,open} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {fail,requireRole,isSupervisor} from './domain.mjs';
import {sessionUser} from './session.mjs';
export const mediaPath=/^\/api\/portfolio-media\/[a-f0-9]{48}\.(mp4|webm|jpg|png|webp)$/;
const MiB=1024*1024;
const types={'video/mp4':'mp4','video/webm':'webm','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
export function detectMedia(type,b){if(!Buffer.isBuffer(b)||b.length<12)return false;switch(type){case 'video/mp4':return b.toString('ascii',4,8)==='ftyp';case 'video/webm':return b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));case 'image/jpeg':return b[0]===255&&b[1]===216&&b[2]===255;case 'image/png':return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));case 'image/webp':return b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';default:return false;}}
export const limits=Object.freeze({video:200*MiB,image:10*MiB,capacity:1024*MiB,uploads:2,reads:16,owner:420*MiB});
export function portfolioMedia(cfg,repo){
 const records=new Map(),owners=new Set(),reserved=new Map();let total=0,inflight=0,readers=0;
 const enabled=!cfg.production&&cfg.CPMS_STORAGE==='memory';
 const dir=enabled?mkdtempSync(join(tmpdir(),'cpms-media-')):null;
 if(dir)process.once('exit',()=>{try{rmSync(dir,{recursive:true,force:true});}catch{}});
 function prune(db){const referenced=new Set(db.clips.flatMap(c=>[c.cover,c.video]));for(const [url,r] of records)if(!referenced.has(url)&&!r.readers&&Date.now()-r.created>60*60*1000){try{rmSync(r.file);total-=r.size;records.delete(url);}catch{}}}
 function verify(db,u,url,kind){if(!mediaPath.test(url))return false;const r=records.get(url);if(!enabled||!r||r.owner!==u.id||!r.type.startsWith(kind+'/')||db.clips.some(c=>c.cover===url||c.video===url))fail(400,'Upload unavailable. Select your own new file.');return true;}
 function install(api,limiter){api.post('/portfolio-media',limiter(12,60000),async(req,res)=>{
 if(!enabled)fail(503,'File uploads require local development mode. Use an HTTPS link.');
 const user=await repo.run(async(db,conn)=>{const u=await sessionUser(db,conn,req);requireRole(u,'editor');prune(db);return u;});
 const type=req.get('Content-Type')?.toLowerCase();if(!types[type])fail(415,'Unsupported media type.');
 if(req.get('Content-Encoding')&&!/^identity$/i.test(req.get('Content-Encoding')))fail(415,'Compressed request bodies are not supported.');
 const limit=type.startsWith('image/')?limits.image:limits.video;
 const raw=req.get('Content-Length');if(!raw||!/^\d+$/.test(raw))fail(411,'Upload requires Content-Length.');
 const size=Number(raw);if(!Number.isSafeInteger(size)||size<12)fail(400,'Invalid file size.');if(size>limit)fail(413,'File exceeds the upload limit.');
 if(inflight>=limits.uploads||owners.has(user.id)){res.set('Retry-After','10');fail(429,'Uploads busy. Try again shortly.');}
 const owned=[...records.values()].filter(r=>r.owner===user.id).reduce((n,r)=>n+r.size,0);
 if(total+[...reserved.values()].reduce((a,b)=>a+b,0)+size>limits.capacity||owned+size>limits.owner||records.size+inflight>=100)fail(507,'Local media capacity reached. Use an HTTPS link.');
 const filename=`${randomBytes(24).toString('hex')}.${types[type]}`,url='/api/portfolio-media/'+filename,file=join(dir,filename);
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
 api.get('/portfolio-media/:file',async(req,res)=>{const url='/api/portfolio-media/'+req.params.file;if(!enabled||!mediaPath.test(url))fail(404,'Media unavailable.');const r=records.get(url);if(!r)fail(404,'Media unavailable.');const allowed=await repo.run(async(db,conn)=>{const u=await sessionUser(db,conn,req,{touch:false});const clips=db.clips.filter(c=>c.cover===url||c.video===url);return clips.some(c=>c.status==='published'&&c.consent)||!!u&&(u.id===r.owner||isSupervisor(u)&&clips.length>0);});if(!allowed)fail(404,'Media unavailable.');if(records.get(url)!==r)fail(404,'Media unavailable.');if(readers>=limits.reads){res.set('Retry-After','5');fail(429,'Media playback busy. Try again shortly.');}res.set({'Content-Type':r.type,'Cache-Control':'no-store','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'});const size=r.size; const send=async(start,end)=>{readers++;r.readers++;try{if(req.method==='HEAD')return res.end();await pipeline(createReadStream(r.file,{start,end}),res,{signal:AbortSignal.timeout(300000)});}finally{readers--;r.readers--;}};const range=req.get('Range');if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);let start,end;if(m&&(m[1]||m[2])){start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;}if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start){res.set('Content-Range',`bytes */${size}`);return res.sendStatus(416);}res.status(206).set('Content-Range',`bytes ${start}-${end}/${size}`).set('Content-Length',String(end-start+1));return send(start,end);}res.set('Content-Length',String(size));await send(0,size-1);});}
 return {install,verify,enabled};}
