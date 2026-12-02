import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {portfolioMedia,limits} from '../src/portfolio-media.mjs';

// Exercise real HTTP bodies and disk streams without an Express dependency.
test('streamed media limits, ownership, ranges, approval visibility and concurrent upload guard',async()=>{
 const raw='a'.repeat(64),hash=createHash('sha256').update(raw).digest('hex');
 const db={users:[{id:'editor',role:'editor',active:true}],clips:[]};
 const repo={run:fn=>fn(db,{sessionStore:{find:h=>h===hash?'editor':null,touch(){}}})};
 const media=portfolioMedia({production:false,CPMS_STORAGE:'memory'},repo);const routes={};
 media.install({post:(_p,_l,fn)=>routes.post=fn,get:(_p,fn)=>routes.get=fn},()=>{});
 const server=createServer(async(req,res)=>{req.get=n=>req.headers[n.toLowerCase()];req.params={file:req.url.split('/').at(-1)};res.set=(a,b)=>{if(typeof a==='string')res.setHeader(a,b);else for(const [k,v] of Object.entries(a))res.setHeader(k,v);return res;};res.status=n=>{res.statusCode=n;return res;};res.json=o=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(o));};res.sendStatus=n=>{res.statusCode=n;res.end();};try{await routes[req.method==='POST'?'post':'get'](req,res);}catch(e){if(!res.destroyed&&!res.headersSent)res.status(e.status||500).json({error:e.message});}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;const auth={Cookie:`cpms_session=${raw}`};
 const png=Buffer.from('89504e470d0a1a0a00000000','hex');const upload=(body,type='image/png')=>fetch(base+'/api/portfolio-media',{method:'POST',headers:{...auth,'Content-Type':type},body});
 try{
 assert.equal(limits.video,200*1024*1024);assert.equal(limits.image,20*1024*1024);
 assert.equal((await upload(png,'video/mp4')).status,400);
 assert.equal((await upload(Buffer.alloc(limits.image+1))).status,413);
 const response=await upload(png);assert.equal(response.status,201);const {url}=await response.json();
 assert.equal((await fetch(base+url)).status,404);assert.equal(await media.verify(db,null,db.users[0],url,'image'),true);
 await assert.rejects(()=>media.verify(db,null,{id:'other'},url,'image'),{status:400});
 const partial=await fetch(base+url,{headers:{...auth,Range:'bytes=0-3'}});assert.equal(partial.status,206);assert.deepEqual(Buffer.from(await partial.arrayBuffer()),png.subarray(0,4));
 db.clips.push({cover:url,status:'published',consent:true});assert.deepEqual(Buffer.from(await (await fetch(base+url)).arrayBuffer()),png);
 db.clips[0].consent=false;assert.equal((await fetch(base+url)).status,404);
 // Hold a real body open, then attempt another upload for the same editor.
 const {request}=await import('node:http');let held;const first=new Promise((resolve,reject)=>{held=request(base+'/api/portfolio-media',{method:'POST',headers:{...auth,'Content-Type':'image/png','Content-Length':png.length}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});held.on('error',reject);held.write(png.subarray(0,6));});
 await new Promise(r=>setTimeout(r,100));try{assert.equal((await upload(png)).status,429);}finally{held.end(png.subarray(6));}assert.equal(await first,201);
 assert.equal((await upload(png)).status,201);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
