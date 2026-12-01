import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import YAML from 'yaml';
import {z} from 'zod';
import {schemas} from './validation.mjs';
import {randomBytes} from 'node:crypto';
import {hashPassword,checkPassword,publicUser,id,now} from './store.mjs';
import {HttpError,fail,requireRole,text,bootstrap,openThread,sendMessage,requestProject,updateProject,updateClip,createUser,get,log} from './domain.mjs';
import {sessionUser,issueSession,revokeSession,revokeOtherSessions,revokeUserSessions,cookieOptions,sessionCookie} from './session.mjs';
const buildPath=fileURLToPath(new URL('../../client/dist/',import.meta.url));
const apiDoc=YAML.parse(readFileSync(new URL('../openapi.yaml',import.meta.url),'utf8'));
const emptyHash=hashPassword(randomBytes(32).toString('hex'));
const payload=z.record(z.unknown());
const objectBody=req=>payload.parse(req.body??{});
export function createApp(cfg,repo){
 const app=express();app.disable('x-powered-by');if(cfg.production)app.set('trust proxy',1);
 app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","https:","data:"],mediaSrc:["'self'","https:","blob:"],connectSrc:["'self'"],fontSrc:["'self'","data:"],frameSrc:["'none'"],objectSrc:["'none'"],baseUri:["'none'"],formAction:["'self'"],frameAncestors:["'none'"],upgradeInsecureRequests:cfg.production?[]:null}},strictTransportSecurity:cfg.production?{maxAge:31536000,includeSubDomains:false}:false,crossOriginEmbedderPolicy:false,referrerPolicy:{policy:'no-referrer'}}));
 app.use((req,res,next)=>{res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');next();});
 const limiter=(limit,windowMs)=>rateLimit({windowMs,limit,standardHeaders:'draft-7',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:'Too many requests. Try again later.'})});
 const api=express.Router();app.use('/api',api);
 api.use(limiter(360,60000));
 api.use((req,res,next)=>{res.setHeader('Cache-Control','no-store');if(!['GET','HEAD','OPTIONS'].includes(req.method)){
   const origin=req.get('Origin');if((origin&&origin!==cfg.origin)||req.get('Sec-Fetch-Site')==='cross-site')return next(new HttpError(403,'Cross-origin request rejected.'));
   if(req.get('X-CPMS-Request')!=='1')return next(new HttpError(403,'Request verification header is required.'));
   if(!req.is('application/json'))return next(new HttpError(415,'Expected application/json.'));
 }next();});
 api.use(express.json({limit:'64kb',strict:true}));
 api.get('/health',async(_req,res)=>{await repo.health();res.json({ok:true,version:'0.2.0'});});
 // Run authorization and domain transitions inside the same PostgreSQL transaction.
 function endpoint(handler,{write=false,roles=null,touch=true,status=200,schema=null}={}){return async(req,res)=>{let cookie=null;let clear=false;const result=await repo.run(async(db,conn)=>{const user=await sessionUser(db,conn,req,{touch});if(roles)requireRole(user,...roles);return handler({db,conn,user,b:['GET','HEAD'].includes(req.method)?{}:schema?schema.parse(req.body??{}):objectBody(req),req,setCookie:v=>cookie=v,clearCookie:()=>clear=true});},{write});if(clear)res.clearCookie(sessionCookie,cookieOptions(cfg));if(cookie)res.cookie(sessionCookie,cookie,cookieOptions(cfg));res.status(status).json(result);};}
 const all=['admin','manager','editor','client'];
 api.get('/bootstrap',endpoint(({db,user})=>({...bootstrap(db,user),demo:cfg.demo}),{touch:false}));
 api.post('/login',limiter(12,15*60*1000),endpoint(async({db,conn,b,req,setCookie})=>{const {email,password}=b;const u=db.users.find(x=>x.email===email&&x.active);const valid=checkPassword(password,u?.passwordHash||emptyHash);if(!u||!valid)fail(401,'Incorrect email or password.');setCookie(await issueSession(conn,req,u));return {user:publicUser(u)};},{schema:schemas.login}));
 api.post('/register',limiter(8,60*60*1000),endpoint(async({db,conn,b,req,setCookie})=>{const u=createUser(db,b,'client');setCookie(await issueSession(conn,req,u));return {user:publicUser(u)};},{schema:schemas.register,write:true,status:201}));
 api.post('/logout',endpoint(async({conn,req,clearCookie})=>{await revokeSession(conn,req);clearCookie();return {ok:true};},{schema:schemas.empty}));
 api.get('/me',endpoint(({user})=>({user:publicUser(user)}),{roles:all}));
 api.post('/session/activity',endpoint(()=>({ok:true}),{schema:schemas.empty,roles:all}));
 api.post('/view',limiter(30,60000),endpoint(({db,user,b})=>{const c=db.clips.find(c=>c.id===b.clipId&&c.status==='published'&&c.consent);if(!c)fail(404,'Clip unavailable.');if(!user||user.role==='client'){db.events.push({id:id(),type:'view',clipId:c.id,createdAt:now()});if(db.events.length>20000)db.events.splice(0,db.events.length-20000);}return {ok:true};},{schema:schemas.view,write:true}));
 api.post('/threads',endpoint(({db,user,b})=>openThread(db,user,b),{schema:schemas.thread,roles:['client'],write:true,status:201}));
 api.post('/threads/:id/messages',endpoint(({db,user,b,req})=>sendMessage(db,user,req.params.id,b),{schema:schemas.message,roles:['client','editor'],write:true,status:201}));
 api.post('/projects',endpoint(({db,user,b})=>requestProject(db,user,b),{schema:schemas.request,roles:['client'],write:true,status:201}));
 api.patch('/projects/:id',endpoint(({db,user,b,req})=>updateProject(db,user,req.params.id,b),{schema:schemas.project,roles:all,write:true}));
 api.post('/clips',endpoint(({db,user,b})=>updateClip(db,user,b),{schema:schemas.createPost,roles:['manager'],write:true,status:201}));
 api.patch('/clips/:id',endpoint(({db,user,b,req})=>updateClip(db,user,b,req.params.id),{schema:schemas.updatePost,roles:['manager'],write:true}));
 api.post('/saved',endpoint(({db,user,b})=>{const c=get(db,'clips',b.clipId);if(c.status!=='published'||!c.consent)fail(404,'Clip unavailable.');const exists=db.saved.some(s=>s.userId===user.id&&s.clipId===c.id);if(exists)db.saved=db.saved.filter(s=>!(s.userId===user.id&&s.clipId===c.id));else db.saved.push({userId:user.id,clipId:c.id});return {saved:!exists};},{schema:schemas.saved,roles:['client'],write:true}));
 api.post('/notifications/read',endpoint(({db,user,b})=>{if(b.id!==undefined&&typeof b.id!=='string')fail(400,'Invalid notification ID.');db.notifications.filter(n=>n.userId===user.id&&(!b.id||n.id===b.id)).forEach(n=>n.read=true);return {ok:true};},{schema:schemas.notification,roles:all,write:true}));
 api.post('/users',endpoint(({db,user,b})=>{const u=createUser(db,b,b.role);log(db,user,'user.create',`Created ${u.role} account.`);return publicUser(u);},{schema:schemas.user,roles:['admin'],write:true,status:201}));
 api.patch('/users/:id',endpoint(async({db,conn,user,b,req})=>{const target=get(db,'users',req.params.id);if(target.id===user.id)fail(400,'You cannot deactivate your own account.');if(typeof b.active!=='boolean')fail(400,'Invalid account state.');target.active=b.active;if(!target.active)await revokeUserSessions(conn,target.id);log(db,user,'user.active',`${target.name}: ${target.active?'activated':'deactivated'}`);return publicUser(target);},{schema:schemas.userStatus,roles:['admin'],write:true}));
 api.patch('/profile',endpoint(async({db,conn,user,b,req})=>{const target=get(db,'users',user.id);target.name=text(b.name,'Name',100);if(b.newPassword){if(typeof b.currentPassword!=='string'||b.currentPassword.length>128||!checkPassword(b.currentPassword,target.passwordHash))fail(400,'Current password is incorrect.');if(typeof b.newPassword!=='string'||b.newPassword.length<12||b.newPassword.length>128)fail(400,'New password must be 12–128 characters.');target.passwordHash=hashPassword(b.newPassword);await revokeOtherSessions(conn,req,user.id);}return publicUser(target);},{schema:schemas.profile,roles:all,write:true}));
 api.use((_req,res)=>res.status(404).json({error:'API endpoint not found.'}));
 if(cfg.docs){app.get('/openapi.json',(_req,res)=>res.json(apiDoc));app.use('/docs',swaggerUi.serve,swaggerUi.setup(apiDoc,{swaggerOptions:{persistAuthorization:false,requestInterceptor:function(req){if(!['GET','HEAD','OPTIONS'].includes(req.method)){req.headers['X-CPMS-Request']='1';req.headers['Content-Type']='application/json';}return req;}}}));}
 // Static files are limited to Vite output, never server source or environment files.
 if(!cfg.demo)app.use('/assets',(req,res,next)=>{if(/^\/(?:dystopia|golden|ember|breathe|escape|urban|goldreel|emberreel)\.(?:jpg|mp4)$/i.test(req.path))return res.sendStatus(404);next();});
 if(existsSync(buildPath)){app.use(express.static(buildPath,{dotfiles:'deny',index:false,fallthrough:true,setHeaders(res,file){if(file.includes(`${path.sep}assets${path.sep}`))res.setHeader('Cache-Control','public,max-age=3600');}}));app.get('/',(_req,res)=>res.sendFile(path.join(buildPath,'index.html')));}
 app.use((_req,res)=>res.status(404).json({error:'Not found.'}));
 app.use((error,_req,res,_next)=>{if(res.headersSent)return _next(error);if(error instanceof z.ZodError)return res.status(400).json({error:'Invalid request fields.',issues:error.issues.map(({path,message})=>({field:path.join('.'),message}))});if(error instanceof HttpError)return res.status(error.status).json({error:error.message});if(error.type==='entity.too.large')return res.status(413).json({error:'Request is too large.'});if(error.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON.'});if(error.code==='23505')return res.status(409).json({error:'A conflicting record already exists.'});console.error('API failure:',error.code||error.name);res.status(500).json({error:'Unexpected server error.'});});
 return app;
}
