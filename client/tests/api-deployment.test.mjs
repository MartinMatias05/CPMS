import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api,ApiError,uploadPortfolioMedia} from '../src/lib/api.js';
const bootstrap={user:null,users:[],editors:[],clips:[],projects:[],threads:[],messages:[],notifications:[],saved:[],logs:[],invitations:[]};
function mock(t,fn){t.mock.method(globalThis,'fetch',fn);}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});
test('valid bootstrap is accepted and never cached',async t=>{mock(t,async(url,opts)=>{assert.equal(url,'/api/bootstrap');assert.equal(opts.credentials,'same-origin');assert.equal(opts.cache,'no-store');return json(bootstrap);});assert.deepEqual(await api('/bootstrap'),bootstrap);});
test('Netlify HTML fallback with status 200 is rejected',async t=>{mock(t,async()=>new Response('<html>CPMS</html>',{headers:{'Content-Type':'text/html'}}));await assert.rejects(api('/bootstrap'),e=>e instanceof ApiError&&e.status===502);});
test('missing proxy 404 reports API connection problem',async t=>{mock(t,async()=>new Response('Not found',{status:404}));await assert.rejects(api('/bootstrap'),e=>e.status===404&&e.message.includes('not connected'));});
test('invalid JSON and incomplete bootstrap cannot enter the workspace',async t=>{const responses=[new Response('{',{headers:{'Content-Type':'application/json'}}),json({error:'unavailable'}),json({...bootstrap,user:{role:'admin'}})];mock(t,async()=>responses.shift());for(let i=0;i<3;i++)await assert.rejects(api('/bootstrap'),e=>e.status===502);});
test('network failure has safe retry message',async t=>{mock(t,async()=>{throw new TypeError('network failure');});await assert.rejects(api('/bootstrap'),e=>e instanceof ApiError&&e.status===0);});
test('mutation security headers and server error are preserved',async t=>{mock(t,async(url,opts)=>{assert.equal(url,'/api/login');assert.equal(opts.headers['X-CPMS-Request'],'1');assert.equal(opts.headers['Content-Type'],'application/json');assert.equal(opts.credentials,'same-origin');return json({error:'Incorrect email or password.'},401);});await assert.rejects(api('/login',{method:'POST',data:{}}),e=>e.status===401&&e.message==='Incorrect email or password.');});

test('portfolio upload retries the same chunk and advances on confirmed bytes',async t=>{
 const filename='a'.repeat(48)+'.mp4';
 const url='/api/portfolio-media/'+filename;
 const file=new File(['0123456789abcdefg'],'edit.mp4',{type:'video/mp4'});
 const progress=[];
 let call=0;
 mock(t,async(path,opts)=>{
  assert.equal(opts.credentials,'same-origin');
  assert.equal(opts.headers['X-CPMS-Request'],'1');
  switch(call++){
   case 0:
    assert.equal(path,'/api/portfolio-media/uploads');
    assert.equal(opts.method,'POST');
    assert.deepEqual(JSON.parse(opts.body),{type:file.type,size:file.size});
    return json({filename,url,chunkSize:12},201);
   case 1:
   case 2:
    assert.equal(path,'/api/portfolio-media/uploads/'+filename+'/0');
    assert.equal(opts.method,'PUT');
    assert.equal(opts.headers['Content-Type'],'application/octet-stream');
    assert.equal(await opts.body.text(),'0123456789ab');
    assert.deepEqual(progress,[]);
    return call===2?json({error:'Unavailable'},503):json({received:12,complete:false});
   default:
    assert.equal(path,'/api/portfolio-media/uploads/'+filename+'/1');
    assert.equal(await opts.body.text(),'cdefg');
    assert.deepEqual(progress,[70]);
    return json({received:17,complete:true});
  }
 });
 assert.equal(await uploadPortfolioMedia(file,'video',p=>progress.push(p),'chunked'),url);
 assert.deepEqual(progress,[70,100]);
 assert.equal(call,4);
});
