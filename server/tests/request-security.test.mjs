import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allowedOrigins,verifyMutation} from '../src/request-security.mjs';
const cfg={origin:'http://localhost:5173',HOST:'127.0.0.1',PORT:5000,docs:true,production:false};
const good={origin:cfg.origin,fetchSite:'same-origin',verification:'1',json:true};
const check=(overrides={},conf=cfg)=>verifyMutation({...good,...overrides},allowedOrigins(conf));
test('local Vite origin aliases and direct Swagger origins are explicitly allowed',()=>{
 for(const origin of ['http://localhost:5173','http://127.0.0.1:5173','http://[::1]:5173','http://127.0.0.1:5000','http://localhost:5000'])assert.equal(check({origin}),null);
});
test('external, null, lookalike and wrong-port origins remain denied',()=>{
 for(const origin of ['https://evil.example','null','http://localhost.evil.example:5173','http://127.0.0.1:5174','http://localhost:5173.evil','http://192.168.1.2:5173'])assert.equal(check({origin}).status,403);
});
test('browser cross-site requests, missing verification header and invalid media type fail closed',()=>{
 assert.equal(check({fetchSite:'cross-site'}).status,403);assert.equal(check({verification:undefined}).status,403);assert.equal(check({json:false}).status,415);
 assert.equal(check({origin:undefined,fetchSite:undefined}),null);
});
test('production permits only the configured HTTPS origin',()=>{
 const prod={...cfg,production:true,origin:'https://cpms.example'};
 assert.equal(check({origin:prod.origin},prod),null);assert.equal(check({origin:'http://127.0.0.1:5173'},prod).status,403);
 assert.equal(allowedOrigins(prod).size,1);
});
test('direct Swagger allowance disappears when docs are disabled; no aliases on public host',()=>{
 assert.equal(check({origin:'http://localhost:5000'},{...cfg,docs:false}).status,403);
 assert.equal(check({origin:'http://127.0.0.1:5173'},{...cfg,HOST:'0.0.0.0'}).status,403);
});
