import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {createMemoryRepository} from '../src/memory-repository.mjs';
import {createApp} from '../src/app.mjs';
test('HTTP integration: login, CSRF, validation, roles, review, publication, logout', {timeout:120000}, async()=>{
 let repo,server,base;
 const cookie={};const cfg={CPMS_STORAGE:'memory',HOST:'127.0.0.1',PORT:5000,production:false,demo:true,docs:true,origin:'http://localhost:5173'};
 async function boot(){repo=createMemoryRepository(cfg);await repo.initialize();server=await new Promise((resolve,reject)=>{const s=createApp(cfg,repo).listen(0,'127.0.0.1',()=>resolve(s));s.on('error',reject);});base=`http://127.0.0.1:${server.address().port}`;}
 async function stop(){if(server){await new Promise(r=>server.close(r));server=null;}if(repo){await repo.close();repo=null;}}
 async function request(route,method='GET',body,actor,status=200,extra={}){const result=await fetch(base+route,{method,headers:{...(method==='GET'?{}:{'Content-Type':'application/json','X-CPMS-Request':'1','Origin':cfg.origin}),...(actor&&cookie[actor]?{Cookie:cookie[actor]}:{}),...extra},...(method==='GET'?{}:{body:JSON.stringify(body||{})})});const data=await result.json();assert.equal(result.status,status,JSON.stringify(data));const value=result.headers.get('set-cookie');if(value&&actor)cookie[actor]=value.split(';')[0];return data;}
 const login=(actor,password,origin=cfg.origin)=>request('/api/login','POST',{email:`${actor}@cpms.local`,password},actor,200,{Origin:origin});
 const action=(project,actor,action,fields={},status=200)=>request(`/api/projects/${project}`,'PATCH',{action,...fields},actor,status);
 try{
  await boot();
  assert.equal((await request('/api/health')).ok,true);
  for(const route of ['/docs','/docs/','/docs/index.html']){
   const page=await fetch(base+route,{redirect:'manual'});
   assert.equal(page.status,200,route);
   const html=await page.text();
   assert.match(html,/<title>CPMS REST API<\/title>/);
   assert.ok(html.includes('href="/docs/swagger-ui.css"'));
   assert.ok(html.includes('src="/docs/swagger-ui-init.js"'));
  }
  const initializer=await fetch(base+'/docs/swagger-ui-init.js');
  assert.equal(initializer.status,200);
  const script=await initializer.text();
  assert.match(script,/X-CPMS-Request/);
  assert.doesNotThrow(()=>new Script(script));
  const spec=await request('/openapi.json');
  const projectPatch=spec.paths['/projects/{id}'].patch;
  const reviewRequest=projectPatch.requestBody.content['application/json'];
  for(const action of ['approve','revision']){
   const schema=reviewRequest.schema.oneOf.find(option=>option.properties.action.enum.includes(action));
   assert.ok(schema.required.includes('submissionId'));
   assert.ok(Object.values(reviewRequest.examples).some(({value})=>value.action===action&&value.submissionId));
  }
  assert.ok(projectPatch.responses['409']);
  assert.ok(spec.components.schemas.Project.properties.submissions.items.required.includes('id'));
  const guest=await request('/api/bootstrap');assert.equal(guest.clips.length,8);assert.equal(guest.projects.length,0);assert.ok(!JSON.stringify(guest).includes('passwordHash'));
  for(const [r,p] of [['admin','DemoAdmin123!'],['manager','DemoManager123!'],['editor','DemoEditor123!'],['client','DemoClient123!']])assert.equal((await login(r,p,r==='admin'?'http://127.0.0.1:5173':r==='manager'?'http://localhost:5000':cfg.origin)).user.role,r);
  assert.deepEqual(guest.presence,{});assert.deepEqual(guest.chatProfiles,{});
  const online=await request('/api/bootstrap','GET',undefined,'admin');assert.equal(online.presence.editor,true);assert.equal(online.presence.manager,true);assert.ok(online.notifications.some(n=>n.title==='Staff signed in'&&n.body.includes('Kai Santos')));
  await request('/api/logout','POST',{},'manager');const offline=await request('/api/bootstrap','GET',undefined,'admin');assert.equal(offline.presence.manager,false);assert.ok(offline.notifications.some(n=>n.title==='Staff signed out'&&n.body.includes('Jordan Reyes')));await login('manager','DemoManager123!');
  // Staff provisioning and administrator-assisted recovery.
  const staff={name:'Recovery test',email:'recovery@cpms.com',personalEmail:'recovery@gmail.com',phone:'09123456789',age:27,gender:'female',password:'InitialStrong123!',role:'editor',adminPassword:'DemoAdmin123!'};
  await request('/api/users','POST',{...staff,role:'client'},'admin',400);
  await request('/api/users','POST',staff,'manager',403);
  await request('/api/users','POST',{...staff,adminPassword:'Incorrect'},'admin',403);
  await request('/api/users','POST',{...staff,email:'recovery@gmail.com'},'admin',400);
  const recovery=await request('/api/users','POST',staff,'admin',201);
  assert.equal(recovery.age,27);assert.equal(recovery.gender,'female');assert.equal(recovery.personalEmail,staff.personalEmail);assert.equal(recovery.phone,staff.phone);
  for(const viewer of ['client','manager','editor']){const view=await request('/api/bootstrap','GET',undefined,viewer);assert.ok(!JSON.stringify(view).includes(staff.personalEmail));assert.ok(!JSON.stringify(view).includes(staff.phone));}
  await request('/api/login','POST',{email:staff.email,password:staff.password},'recovery');
  await request('/api/users/'+recovery.id,'PATCH',{newPassword:'Replacement123!',adminPassword:'DemoAdmin123!',reason:'Verified identity'},'admin');
  await request('/api/me','GET',undefined,'recovery',401);
  await request('/api/login','POST',{email:staff.email,password:staff.password},'recovery',401);
  await request('/api/login','POST',{email:staff.email,password:'Replacement123!'},'recovery');
  // Local media upload: actual HTTP access checks, signature and byte ranges.
  const upload=async(actor,type,bytes,origin=cfg.origin)=>fetch(base+'/api/portfolio-media',{method:'POST',headers:{'Content-Type':type,'X-CPMS-Request':'1',Origin:origin,...(cookie[actor]?{Cookie:cookie[actor]}:{})},body:bytes});
  const mp4=Buffer.from('000000186674797069736f6d00000000','hex');const png=Buffer.from('89504e470d0a1a0a00000000','hex');
  assert.equal((await upload('client','video/mp4',mp4)).status,403);assert.equal((await upload('editor','video/mp4',mp4,'https://example.test')).status,403);assert.equal((await upload('editor','video/mp4',png)).status,400);
  const vr=await upload('editor','video/mp4',mp4);assert.equal(vr.status,201);const video=(await vr.json()).url;const cr=await upload('editor','image/png',png);assert.equal(cr.status,201);const cover=(await cr.json()).url;
  assert.equal((await fetch(base+video)).status,404);assert.equal((await fetch(base+video,{headers:{Cookie:cookie.editor,Range:'bytes=0-3'}})).status,206);
  await login('editor2','DemoEditor123!');
  await request('/api/portfolio','POST',{title:'Foreign upload',category:'Test',ratio:'landscape',video,cover,rights:true},'editor2',400);
  const uploaded=await request('/api/portfolio','POST',{title:'Uploaded work',category:'Test',ratio:'landscape',video,cover,rights:true},'editor',201);
  assert.equal((await fetch(base+video,{headers:{Cookie:cookie.manager}})).status,200);assert.equal((await fetch(base+video,{headers:{Cookie:cookie.client}})).status,404);
  await request('/api/portfolio/'+uploaded.id,'PATCH',{action:'approve'},'admin');assert.equal((await fetch(base+video)).status,200);
  await request('/api/login','POST',{email:'client@cpms.local',password:'WrongPassword!'},'guest',401);
  await request('/api/register','POST',{name:'No admin',email:'noadmin@example.test',password:'Password12345!',role:'admin'},'rogue',400);
  await request('/api/register','POST',{name:'Invalid customer',email:'invalid@cpms.com',password:'NewClient12345!'},'rogue',400);
  const reg=await request('/api/register','POST',{name:'New client',email:'newclient@gmail.com',password:'NewClient12345!',age:23,gender:'undisclosed',shareAge:true},'newclient',201);assert.equal(reg.user.role,'client');assert.equal(reg.user.age,23);await request('/api/threads','POST',{editorId:recovery.id},'newclient',201);const customerView=await request('/api/bootstrap','GET',undefined,'newclient');assert.deepEqual(customerView.chatProfiles[recovery.id],{gender:'female'});assert.equal(customerView.users.find(u=>u.id===recovery.id).age,undefined);const staffView=await request('/api/bootstrap','GET',undefined,'editor');assert.equal(staffView.chatProfiles[reg.user.id],undefined);const participantView=await request('/api/bootstrap','GET',undefined,'recovery');assert.deepEqual(participantView.chatProfiles[reg.user.id],{age:23});await request('/api/profile','PATCH',{name:reg.user.name,shareAge:false},'newclient');assert.deepEqual((await request('/api/bootstrap','GET',undefined,'recovery')).chatProfiles[reg.user.id],{age:23});assert.ok((await request('/api/me','GET',undefined,'newclient')).user.id===reg.user.id);
  await request('/api/logout','POST',{},'client',403,{'Origin':'https://example.test'});await request('/api/logout','POST',{},'client',403,{'X-CPMS-Request':'0'});
  await request('/api/me','GET',undefined,'guest',401);
  await request('/api/logout','POST',{},'client',403,{'Origin':'null'});
  await request('/api/logout','POST',{},'client',403,{'Sec-Fetch-Site':'cross-site'});
  await request('/api/logout','POST',{},'client',415,{'Content-Type':'text/plain'});
  assert.equal((await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-CPMS-Request':'1','Origin':cfg.origin},body:'{invalid'})).status,400);
  assert.equal((await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-CPMS-Request':'1','Origin':cfg.origin},body:JSON.stringify({email:'x'.repeat(70000)})})).status,413);
  assert.equal((await request('/api/me','GET',undefined,'client')).user.role,'client');

  // Private collection management is exercised through the real HTTP middleware.
  await request('/api/collections','POST',{action:'create',name:'Private styles'},'guest',401);
  await request('/api/collections','POST',{action:'create',name:'Private styles'},'manager',403);
  await request('/api/saved','POST',{clipId:'dystopia'},'client');
  const collection=(await request('/api/collections','POST',{action:'create',name:'Private styles'},'client')).collections[0];
  await request('/api/collections','POST',{action:'create',name:' private styles '},'client',409);
  await request('/api/collections','POST',{action:'rename',collectionId:collection.id,name:'Stolen'},'newclient',404);
  await request('/api/collections','POST',{action:'organize',clipId:'dystopia',collectionIds:[collection.id]},'client');
  assert.deepEqual((await request('/api/bootstrap','GET',undefined,'client')).collections[0].clipIds,['dystopia']);
  assert.deepEqual((await request('/api/bootstrap','GET',undefined,'newclient')).collections,[]);
  assert.ok(!JSON.stringify(await request('/api/bootstrap','GET',undefined,'admin')).includes('Private styles'));
  await request('/api/collections','POST',{action:'rename',collectionId:collection.id,name:'Cinematic styles'},'client');
  await request('/api/collections','POST',{action:'delete',collectionId:collection.id},'client');
  assert.ok((await request('/api/bootstrap','GET',undefined,'client')).saved.includes('dystopia'));
  await request('/api/saved','POST',{clipId:'dystopia'},'client');

  const t=await request('/api/threads','POST',{editorId:'editor',clipId:'dystopia'},'client',201);await request(`/api/threads/${t.id}/messages`,'POST',{text:'Raw footage',attachment:'https://example.test/raw.mp4',attachmentType:'source'},'client',201);
  await request(`/api/threads/${t.id}/messages`,'POST',{text:'Denied'},'manager',403);
  const p=await request('/api/projects','POST',{threadId:t.id,title:'Integration project',description:'Test',ratio:'landscape',category:'Cinematic',deadline:'2027-12-31'},'client',201);
  await action(p.id,'editor','accept');await action(p.id,'editor','start');
  await login('editor2','DemoEditor123!');await action(p.id,'editor','collaborate',{editorId:'editor2'});const invited=await request('/api/bootstrap','GET',undefined,'editor2');const invitation=invited.invitations.find(i=>i.projectId===p.id);assert.ok(invitation);assert.ok(!invited.projects.some(x=>x.id===p.id));await action(p.id,'editor2','team_message',{note:'Too early'},403);await action(p.id,'editor2','accept_invite',{invitationId:invitation.id});await action(p.id,'editor2','team_message',{note:'Team update'});await action(p.id,'editor2','working_file',{label:'Project file',url:'https://example.test/project.zip'});assert.ok(!(await request('/api/bootstrap','GET',undefined,'client')).projects.find(x=>x.id===p.id).teamMessages);await action(p.id,'editor','remove_collaborator',{editorId:'editor2'});await action(p.id,'editor2','team_message',{note:'Removed'},403);
  const portfolio={title:'Independent edit',category:'Cinematic',ratio:'landscape',video:'https://example.test/independent.mp4',cover:'https://example.test/independent.jpg',rights:true};await request('/api/portfolio','POST',portfolio,'client',403);const entry=await request('/api/portfolio','POST',portfolio,'editor',201);assert.ok(!(await request('/api/bootstrap')).clips.some(c=>c.id===entry.id));for(const actor of ['admin','manager'])assert.ok((await request('/api/bootstrap','GET',undefined,actor)).notifications.some(n=>n.title==='Portfolio approval requested'));await request(`/api/portfolio/${entry.id}`,'PATCH',{action:'approve'},'editor',403);await request(`/api/portfolio/${entry.id}`,'PATCH',{action:'approve'},'admin');await request(`/api/portfolio/${entry.id}`,'PATCH',{action:'approve'},'manager',409);assert.ok((await request('/api/bootstrap')).clips.some(c=>c.id===entry.id));
  await action(p.id,'editor','submit',{url:'https://example.test/raw.mp4'},400);
  const first=await action(p.id,'editor','submit',{url:'https://example.test/edited.mp4'});
  const firstId=first.submissions.at(-1).id;
  await action(p.id,'admin','confirm',{},409);
  for(const actor of ['admin','manager','client'])assert.ok((await request('/api/bootstrap','GET',undefined,actor)).notifications.some(n=>n.projectId===p.id&&n.title.includes('Finished work')));
  await action(p.id,'client','approve',{consent:true},400);
  await action(p.id,'client','revision',{note:'Update the opening.'},400);
  await action(p.id,'client','revision',{submissionId:firstId,note:'Update the opening.'});
  await action(p.id,'editor','start');
  const latest=await action(p.id,'editor','submit',{url:'https://example.test/edited-v2.mp4'});
  const latestId=latest.submissions.at(-1).id;
  await action(p.id,'client','approve',{submissionId:firstId,consent:true},409);
  await action(p.id,'client','revision',{submissionId:firstId,note:'Revise the old version.'},409);
  const beforeApproval=(await request('/api/bootstrap','GET',undefined,'client')).projects.find(x=>x.id===p.id);
  assert.equal(beforeApproval.status,'for_review');
  assert.equal(beforeApproval.publicationConsent,false);
  assert.equal(beforeApproval.revisions.length,1);
  const approved=await action(p.id,'client','approve',{submissionId:latestId,consent:true});
  assert.equal(approved.approvedSubmissionId,latestId);
  await action(p.id,'admin','confirm');
  const post={projectId:p.id,title:'Published edit',description:'Test',ratio:'portrait',category:'Cinematic',accent:'#123456',cover:'https://example.test/cover.jpg',status:'published',featured:true};
  await request('/api/clips','POST',post,'manager',400);assert.ok(!(await request('/api/bootstrap','GET',undefined,'manager')).clips.some(c=>c.projectId===p.id));
  post.ratio='landscape';const c=await request('/api/clips','POST',post,'manager',201);assert.equal(c.video,'https://example.test/edited-v2.mp4');assert.ok((await request('/api/bootstrap')).clips.some(x=>x.id===c.id));
  assert.equal((await request('/api/me','GET',undefined,'admin')).user.role,'admin');const after=(await request('/api/bootstrap','GET',undefined,'client')).projects.find(x=>x.id===p.id);assert.equal(after.status,'completed');
  await action(p.id,'client','consent',{consent:false});assert.ok(!(await request('/api/bootstrap')).clips.some(x=>x.id===c.id));await request(`/api/clips/${c.id}`,'PATCH',{action:'delete'},'manager');assert.ok((await request('/api/bootstrap','GET',undefined,'client')).projects.some(x=>x.id===p.id));
   await request('/api/logout','POST',{},'admin');await request('/api/me','GET',undefined,'admin',401);
 }finally{await stop();}
});
