import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mongoSettings} from '../src/mongodb-settings.mjs';
import {stateFromRecords,recordChanges,createMongoRepository} from '../src/mongodb-repository.mjs';
import {issueSession,sessionUser,revokeUserSessions} from '../src/session.mjs';
import {createApp} from '../src/app.mjs';
const uri='mongodb://cpms:dummy@host1.example.test:27017,host2.example.test:27017/cpms?ssl=true&replicaSet=rs0&authSource=admin';
test('MongoDB settings accept Atlas multi-host and SRV URIs without exposing secrets',()=>{
 assert.deepEqual(mongoSettings({MONGODB_URI:uri,MONGODB_DB:'cpms'}),{uri,database:'cpms'});
 assert.equal(mongoSettings({MONGODB_URI:'mongodb+srv://cpms:dummy@cluster.example.test/cpms'}).database,'cpms');
 for(const u of [undefined,'postgresql://host/cpms','mongodb://cpms:<db_password>@host/cpms',uri+'&tls=false',uri+'&tlsAllowInvalidCertificates=true',uri+'&tlsInsecure=true',uri+'&TLSALLOWINVALIDHOSTNAMES=true',uri+'&ssl=false'])assert.throws(()=>mongoSettings({MONGODB_URI:u}));
 assert.throws(()=>mongoSettings({MONGODB_URI:uri,MONGODB_DB:'admin'}));
});
test('MongoDB record mapping preserves private nested fields, saved keys, order and deletions',()=>{
 const base=stateFromRecords([{kind:'users',data:{id:'u',passwordHash:'hash',savedCollections:[{id:'c'}]}},{kind:'logs',data:{id:'1',createdAt:'2020'}},{kind:'logs',data:{id:'2',createdAt:'2021'}},{kind:'saved',data:{userId:'u',clipId:'c'}}]);
 assert.equal(base.logs[0].id,'2');assert.equal(base.users[0].savedCollections[0].id,'c');assert.deepEqual(base.projects,[]);
 const next=structuredClone(base);next.users[0].name='New';next.saved=[];next.messages.push({id:'m',text:'hello'});
 const ops=recordChanges(base,next);assert.equal(ops.length,3);assert.equal(ops.filter(x=>x.replaceOne).length,2);assert.equal(ops.filter(x=>x.deleteOne).length,1);assert.equal(recordChanges(base,structuredClone(base)).length,0);
 assert.notEqual(recordChanges({}, {saved:[{userId:'a,b',clipId:'c'}]})[0].replaceOne.replacement._id,recordChanges({}, {saved:[{userId:'a',clipId:'b,c'}]})[0].replaceOne.replacement._id);
});
test('MongoDB: session persistence, rollback, concurrency, revocation and media', {skip:!process.env.CPMS_TEST_MONGODB_URI,timeout:120000},async t=>{
 const database=process.env.CPMS_TEST_MONGODB_DB;
 assert.match(database||'',/^cpms_test_[a-z0-9_]+$/,'Use a dedicated test database, never cpms.');
 const cfg={MONGODB_URI:process.env.CPMS_TEST_MONGODB_URI,MONGODB_DB:database,demo:false,production:false,CPMS_ADMIN_EMAIL:'testadmin@cpms.local',CPMS_ADMIN_PASSWORD:'TestOnly-Unique-Password-123!'};
 const {MongoClient}=await import('mongodb');const control=new MongoClient(cfg.MONGODB_URI,{tls:true,tlsAllowInvalidCertificates:false,tlsAllowInvalidHostnames:false});
 await control.connect();const db=control.db(database);let repo;
 try{
  assert.equal((await db.listCollections().toArray()).length,0,'Test database must be empty.');
  repo=createMongoRepository(cfg);await repo.initialize();await repo.health();assert.equal(await repo.run(s=>s.users.length),1);
  const raw=await repo.run((s,c)=>issueSession(c,{headers:{}},s.users[0]));const req={headers:{cookie:`cpms_session=${raw}`}};
  await assert.rejects(repo.run(async(s,c)=>{s.users[0].name='bad';await revokeUserSessions(c,s.users[0].id);throw Error('rollback');},{write:true}));
  assert.equal((await repo.run((s,c)=>sessionUser(s,c,req))).name,'Administrator');
  await Promise.all(Array.from({length:5},()=>repo.run(s=>{s.users[0].testCount=(s.users[0].testCount||0)+1;},{write:true})));
  await repo.close();repo=createMongoRepository(cfg);await repo.initialize();assert.equal(await repo.run(s=>s.users[0].testCount),5);
  assert.equal((await repo.run((s,c)=>sessionUser(s,c,req))).role,'admin');await repo.run((s,c)=>revokeUserSessions(c,s.users[0].id));assert.equal(await repo.run((s,c)=>sessionUser(s,c,req)),null);
 }finally{await repo?.close();await control.close();}
 await t.test('editor uploads persist across restart and stay private until approval',()=>exercisePortfolioUploads(cfg));
 // Test records remain in the dedicated test database for inspection. Kim may delete it afterwards.
});

async function exercisePortfolioUploads(cfg){
 const settings={...cfg,CPMS_STORAGE:'mongodb',origin:'http://localhost:5173',docs:true};
 const cookies=new Map();
 let repo,server,base;
 async function start(){
  repo=createMongoRepository(settings);
  await repo.initialize();
  server=await new Promise((resolve,reject)=>{
   const listener=createApp(settings,repo).listen(0,'127.0.0.1',()=>resolve(listener));
   listener.once('error',reject);
  });
  base='http://127.0.0.1:'+server.address().port;
 }
 async function stop(){
  if(server){await new Promise(resolve=>server.close(resolve));server=null;}
  if(repo){await repo.close();repo=null;}
 }
 async function request(path,{actor,method='GET',data,status=200,headers={}}={}){
  const raw=Buffer.isBuffer(data);
  const response=await fetch(base+path,{method,headers:{
   ...(cookies.has(actor)?{Cookie:cookies.get(actor)}:{}),
   ...(data===undefined?{}:{'Content-Type':raw?'application/octet-stream':'application/json',
    'X-CPMS-Request':'1',Origin:settings.origin}),
   ...headers
  },...(data===undefined?{}:{body:raw?data:JSON.stringify(data)})});
  assert.equal(response.status,status,response.status===status?path:await response.text());
  const cookie=response.headers.get('set-cookie');
  if(cookie&&actor)cookies.set(actor,cookie.split(';')[0]);
  return response;
 }
 const mutate=async(path,actor,data,status=200,method='POST')=>(await request(path,{actor,method,data,status})).json();
 const begin=(actor,type,size,status=201)=>mutate('/api/portfolio-media/uploads',actor,{type,size},status);
 const put=(actor,file,index,data,status=200)=>mutate('/api/portfolio-media/uploads/'+file+'/'+index,actor,data,status,'PUT');
 try{
  await start();
  const spec=await (await request('/openapi.json')).json();
  assert.ok(spec.paths['/portfolio-media/uploads/{file}/{index}'].put.requestBody.content['application/octet-stream']);
  await mutate('/api/login','admin',{email:cfg.CPMS_ADMIN_EMAIL,password:cfg.CPMS_ADMIN_PASSWORD});
  for(const actor of ['uploader','other']){
   const email=actor+'@cpms.com',password='PortfolioTest123!';
   await mutate('/api/users','admin',{name:actor,email,password,role:'editor',personalEmail:actor+'@gmail.com',
    phone:'09123456789',age:30,gender:'female',adminPassword:cfg.CPMS_ADMIN_PASSWORD},201);
   await mutate('/api/login',actor,{email,password});
  }
  const view=await (await request('/api/bootstrap',{actor:'uploader'})).json();
  assert.equal(view.mediaUploadMode,'chunked');
  assert.equal(view.mediaUploads,false);
  const png=Buffer.from('89504e470d0a1a0a00000000','hex');
  await begin('admin','image/png',png.length,403);
  const coverLimit=20*1024*1024;
  await begin('uploader','image/png',coverLimit+1,413);
  await begin('uploader','image/png',coverLimit);
  const cover=await begin('uploader','image/png',png.length);
  assert.deepEqual(await put('uploader',cover.filename,0,png),{received:png.length,complete:true});
  const clip=Buffer.alloc(cover.chunkSize+12,42);
  clip.write('ftyp',4,'ascii');
  const video=await begin('uploader','video/mp4',clip.length);
  const first=clip.subarray(0,video.chunkSize),last=clip.subarray(video.chunkSize);
  await put('other',video.filename,0,first,404);
  await put('uploader',video.filename,1,last,409);
  const partial={received:first.length,complete:false};
  assert.deepEqual(await put('uploader',video.filename,0,first),partial);
  assert.deepEqual(await put('uploader',video.filename,0,first),partial);
  const changed=Buffer.from(first);changed[12]++;
  await put('uploader',video.filename,0,changed,409);
  const submission={title:'Independent edit',category:'Short film',ratio:'landscape',video:video.url,cover:cover.url,rights:true};
  await mutate('/api/portfolio','uploader',submission,400);
  assert.deepEqual(await put('uploader',video.filename,1,last),{received:clip.length,complete:true});
  await mutate('/api/portfolio','other',submission,400);
  const work=await mutate('/api/portfolio','uploader',submission,201);
  await mutate('/api/portfolio','uploader',submission,400);
  await request(video.url,{method:'HEAD',status:404});
  await request(video.url,{actor:'other',status:404});
  await request(video.url,{actor:'admin',method:'HEAD'});
  await stop();
  await start();
  const startByte=video.chunkSize-4,endByte=video.chunkSize+3;
  const response=await request(video.url,{actor:'uploader',headers:{Range:`bytes=${startByte}-${endByte}`},status:206});
  assert.equal(response.headers.get('content-range'),`bytes ${startByte}-${endByte}/${clip.length}`);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),clip.subarray(startByte,endByte+1));
  await mutate('/api/portfolio/'+work.id,'admin',{action:'approve'},200,'PATCH');
  const publicCover=await request(cover.url);
  assert.equal(publicCover.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await publicCover.arrayBuffer()),png);
 }finally{await stop();}
}
