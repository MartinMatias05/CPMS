import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
// Opt in with an independent TEST database URL. This suite creates/drops only a random test schema.
const url=process.env.CPMS_TEST_DATABASE_URL;
test('Express + PostgreSQL: authentication, rollback, workflow, publication and restart', {skip:!url,timeout:120000}, async()=>{
 const {default:pg}=await import('pg');const {createRepository}=await import('../src/repository.mjs');const {createApp}=await import('../src/app.mjs');
 const testSchema=`cpms_test_${randomBytes(8).toString('hex')}`;
 const ssl=process.env.CPMS_TEST_DATABASE_SSL||'require';const cleaned=new URL(url);for(const k of ['sslmode','sslcert','sslkey','sslrootcert','ssl'])cleaned.searchParams.delete(k);
 const control=new pg.Pool({connectionString:cleaned.toString(),ssl:ssl==='require'?{rejectUnauthorized:true}:false});let repo,server,base;
 const cookie={};const cfg={DATABASE_URL:url,DATABASE_SSL:ssl,production:false,demo:true,docs:true,origin:'http://localhost:5173',testSchema};
 async function boot(){repo=createRepository(cfg);await repo.initialize();server=await new Promise((resolve,reject)=>{const s=createApp(cfg,repo).listen(0,'127.0.0.1',()=>resolve(s));s.on('error',reject);});base=`http://127.0.0.1:${server.address().port}`;}
 async function stop(){if(server){await new Promise(r=>server.close(r));server=null;}if(repo){await repo.close();repo=null;}}
 async function request(route,method='GET',body,actor,status=200,extra={}){const result=await fetch(base+route,{method,headers:{...(method==='GET'?{}:{'Content-Type':'application/json','X-CPMS-Request':'1','Origin':cfg.origin}),...(actor&&cookie[actor]?{Cookie:cookie[actor]}:{}),...extra},...(method==='GET'?{}:{body:JSON.stringify(body||{})})});const data=await result.json();assert.equal(result.status,status,JSON.stringify(data));const value=result.headers.get('set-cookie');if(value&&actor)cookie[actor]=value.split(';')[0];return data;}
 const login=(actor,password)=>request('/api/login','POST',{email:`${actor}@cpms.local`,password},actor);
 const action=(project,actor,action,fields={},status=200)=>request(`/api/projects/${project}`,'PATCH',{action,...fields},actor,status);
 try{
  await control.query(`CREATE SCHEMA ${testSchema}`);await boot();
  assert.equal((await request('/api/health')).ok,true);
  const {paths}=await request('/openapi.json');
  assert.ok(paths['/projects/{id}'].patch.responses['409']);
  assert.ok(paths['/clips'].post.responses['201']);
  const guest=await request('/api/bootstrap');assert.equal(guest.clips.length,8);assert.equal(guest.projects.length,0);assert.ok(!JSON.stringify(guest).includes('passwordHash'));
  for(const [r,p] of [['admin','DemoAdmin123!'],['manager','DemoManager123!'],['editor','DemoEditor123!'],['client','DemoClient123!']])assert.equal((await login(r,p)).user.role,r);
  await request('/api/login','POST',{email:'client@cpms.local',password:'WrongPassword!'},'guest',401);
  await request('/api/register','POST',{name:'No admin',email:'noadmin@example.test',password:'Password12345!',role:'admin'},'rogue',400);
  const reg=await request('/api/register','POST',{name:'New client',email:'newclient@gmail.com',password:'NewClient12345!',age:23,gender:'undisclosed',shareAge:true},'newclient',201);assert.equal(reg.user.role,'client');assert.ok((await request('/api/me','GET',undefined,'newclient')).user.id===reg.user.id);
  await request('/api/logout','POST',{},'client',403,{'Origin':'https://example.test'});await request('/api/logout','POST',{},'client',403,{'X-CPMS-Request':'0'});
  const t=await request('/api/threads','POST',{editorId:'editor',clipId:'dystopia'},'client',201);await request(`/api/threads/${t.id}/messages`,'POST',{text:'Raw footage',attachment:'https://example.test/raw.mp4',attachmentType:'source'},'client',201);
  await request(`/api/threads/${t.id}/messages`,'POST',{text:'Denied'},'manager',403);
  const p=await request('/api/projects','POST',{threadId:t.id,title:'Integration project',description:'Test',ratio:'landscape',category:'Cinematic',deadline:'2027-12-31'},'client',201);
  await action(p.id,'editor','accept');await action(p.id,'editor','start');await action(p.id,'editor','submit',{url:'https://example.test/raw.mp4'},400);
  const first=await action(p.id,'editor','submit',{url:'https://example.test/edited.mp4'});
  const firstId=first.submissions.at(-1).id;
  await action(p.id,'admin','confirm',{},409);
  for(const actor of ['admin','manager','client'])assert.ok((await request('/api/bootstrap','GET',undefined,actor)).notifications.some(n=>n.projectId===p.id&&n.title.includes('Finished work')));
  await action(p.id,'client','revision',{submissionId:firstId,note:'Update the opening.'});
  await action(p.id,'editor','start');
  const latest=await action(p.id,'editor','submit',{url:'https://example.test/edited-v2.mp4'});
  const latestId=latest.submissions.at(-1).id;
  await action(p.id,'client','approve',{submissionId:firstId,consent:true},409);
  const approved=await action(p.id,'client','approve',{submissionId:latestId,consent:true});
  assert.equal(approved.approvedSubmissionId,latestId);
  await action(p.id,'admin','confirm');
  const post={projectId:p.id,title:'Published edit',description:'Test',ratio:'portrait',category:'Cinematic',accent:'#123456',cover:'https://example.test/cover.jpg',status:'published',featured:true};
  await request('/api/clips','POST',post,'manager',400);assert.ok(!(await request('/api/bootstrap','GET',undefined,'manager')).clips.some(c=>c.projectId===p.id));
  post.ratio='landscape';const c=await request('/api/clips','POST',post,'manager',201);assert.equal(c.video,'https://example.test/edited-v2.mp4');assert.ok((await request('/api/bootstrap')).clips.some(x=>x.id===c.id));
  await stop();await boot();assert.equal((await request('/api/me','GET',undefined,'admin')).user.role,'admin');const after=(await request('/api/bootstrap','GET',undefined,'client')).projects.find(x=>x.id===p.id);assert.equal(after.status,'completed');assert.equal(after.approvedSubmissionId,latestId);
  await action(p.id,'client','consent',{consent:false});assert.ok(!(await request('/api/bootstrap')).clips.some(x=>x.id===c.id));await request(`/api/clips/${c.id}`,'PATCH',{action:'delete'},'manager');assert.ok((await request('/api/bootstrap','GET',undefined,'client')).projects.some(x=>x.id===p.id));
 }finally{await stop();await control.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);await control.end();}
});
