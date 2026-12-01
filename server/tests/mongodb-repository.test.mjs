import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mongoSettings} from '../src/mongodb-settings.mjs';
import {stateFromRecords,recordChanges,createMongoRepository} from '../src/mongodb-repository.mjs';
import {issueSession,sessionUser,revokeUserSessions} from '../src/session.mjs';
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
test('MongoDB Atlas: seed, session persistence, rollback, concurrency and revocation', {skip:!process.env.CPMS_TEST_MONGODB_URI,timeout:120000},async()=>{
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
 // Test records remain in the dedicated test database for inspection. Kim may delete it afterwards.
});
