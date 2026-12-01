import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/memory-repository.mjs';
import {issueSession,sessionUser,revokeUserSessions} from '../src/session.mjs';
const cfg={HOST:'127.0.0.1',demo:true,production:false};
test('memory mode disallows production and non-loopback',()=>{assert.throws(()=>createMemoryRepository({...cfg,production:true}));assert.throws(()=>createMemoryRepository({...cfg,HOST:'0.0.0.0'}));});
test('memory repository seeds, commits, rolls back and revokes sessions',async()=>{const repo=createMemoryRepository(cfg);await repo.initialize();await repo.health();try{const raw=await repo.run((db,c)=>issueSession(c,{headers:{}},db.users[0]));const req={headers:{cookie:`cpms_session=${raw}`}};assert.equal((await repo.run((db,c)=>sessionUser(db,c,req))).role,'admin');await assert.rejects(repo.run(db=>{db.users[0].name='bad';throw Error('rollback');},{write:true}));assert.notEqual(await repo.run(db=>db.users[0].name),'bad');await repo.run(db=>{db.users[0].name='changed';},{write:true});assert.equal(await repo.run(db=>db.users[0].name),'changed');await repo.run((db,c)=>revokeUserSessions(c,db.users[0].id));assert.equal(await repo.run((db,c)=>sessionUser(db,c,req)),null);}finally{await repo.close();}});

test('non-demo local development has no fixture accounts or media and requires configured admin password',async()=>{
 const invalid=createMemoryRepository({...cfg,demo:false});await assert.rejects(invalid.initialize());await invalid.close();
 const repo=createMemoryRepository({...cfg,demo:false,CPMS_ADMIN_EMAIL:'owner@example.test',CPMS_ADMIN_PASSWORD:'Unique-Local-Password-123!'});
 try{await repo.initialize();const state=await repo.run(db=>db);assert.equal(state.users.length,1);assert.equal(state.users[0].email,'owner@example.test');assert.equal(state.clips.length,0);assert.equal(state.projects.length,0);}finally{await repo.close();}
});
