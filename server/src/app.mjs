import {createPresence,conversationProfiles} from './presence.mjs';
import {portfolioMedia,mediaChunkPath} from './portfolio-media.mjs';
import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import YAML from 'yaml';
import {z} from 'zod';
import {listCollections,changeCollection,clearCollectionMembership} from './collections.mjs';
import {schemas} from './validation.mjs';
import {allowedOrigins,verifyMutation} from './request-security.mjs';
import {randomBytes} from 'node:crypto';
import {hashPassword,checkPassword,publicUser,id,now} from './store.mjs';
import {HttpError,fail,requireRole,text,bootstrap,openThread,sendMessage,requestProject,updateProject,updateClip,submitPortfolio,reviewPortfolio,registerCustomer,createStaff,manageAccount,get,log,notify,demographicFields} from './domain.mjs';
import {sessionUser,issueSession,revokeSession,revokeOtherSessions,revokeUserSessions,cookieOptions,sessionCookie,presenceSessionKey,issuedPresenceKey} from './session.mjs';
const buildPath=fileURLToPath(new URL('../../client/dist/',import.meta.url));
const apiDoc=YAML.parse(readFileSync(new URL('../openapi.yaml',import.meta.url),'utf8'));
const emptyHash=hashPassword(randomBytes(32).toString('hex'));
const payload=z.record(z.string(),z.unknown());
const objectBody=req=>payload.parse(req.body??{});
export function createApp(cfg,repo){
 const presence=createPresence();
 const staffEvent=(db,u,event)=>{if(u&&['editor','manager'].includes(u.role)){notify(db,db.users.filter(a=>a.role==='admin'&&a.active).map(a=>a.id),`Staff ${event}`,`${u.name} (${u.role}) ${event} a session.`);log(db,u,`session.${event==='signed in'?'login':'logout'}`,`Staff ${event}.`);}};
 const app=express();const origins=allowedOrigins(cfg);app.disable('x-powered-by');if(cfg.production)app.set('trust proxy',1);
 app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","https:","data:"],mediaSrc:["'self'","https:","blob:"],connectSrc:["'self'"],fontSrc:["'self'","data:"],frameSrc:["'none'"],objectSrc:["'none'"],baseUri:["'none'"],formAction:["'self'"],frameAncestors:["'none'"],upgradeInsecureRequests:cfg.production?[]:null}},strictTransportSecurity:cfg.production?{maxAge:31536000,includeSubDomains:false}:false,crossOriginEmbedderPolicy:false,referrerPolicy:{policy:'no-referrer'}}));
 app.use((req,res,next)=>{res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');next();});
 const limiter=(limit,windowMs)=>rateLimit({windowMs,limit,standardHeaders:'draft-7',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:'Too many requests. Try again later.'})});
 const media=portfolioMedia(cfg,repo);const api=express.Router();app.use('/api',api);
 api.use(limiter(360,60000));
 // Bound ordinary API work independently of upload and playback streams.
 let activeRequests=0;
 api.use((req,res,next)=>{if(req.path==='/portfolio-media'||(['GET','HEAD'].includes(req.method)&&req.path.startsWith('/portfolio-media/')))return next();if(activeRequests>=64){res.set('Retry-After','5');return res.status(503).json({error:'Server busy. Try again shortly.'});}activeRequests++;let released=false;const release=()=>{if(!released){released=true;activeRequests--;}};res.once('finish',release);res.once('close',release);next();});
 api.use((req,res,next)=>{res.setHeader('Cache-Control','no-store');if(!['GET','HEAD','OPTIONS'].includes(req.method)){
    const legacyUpload=req.method==='POST'&&req.path==='/portfolio-media'&&/^(video\/(mp4|webm)|image\/(jpeg|png|webp))$/i.test(req.get('Content-Type')||'');
    const mediaChunk=req.method==='PUT'&&mediaChunkPath.test(req.path)&&req.is('application/octet-stream');
    const rejection=verifyMutation({origin:req.get('Origin'),fetchSite:req.get('Sec-Fetch-Site'),verification:req.get('X-CPMS-Request'),json:Boolean(req.is('application/json')||legacyUpload||mediaChunk)},origins);
   if(rejection)return next(new HttpError(rejection.status,rejection.error));
 }next();});
 media.install(api,limiter);
 api.use(express.json({limit:'64kb',strict:true}));
 api.get('/health',async(_req,res)=>{try{await repo.health();}catch(error){console.error('Storage health check failed:',error.code||error.name);return res.status(503).json({error:'Storage unavailable.'});}res.json({ok:true,version:'0.2.0'});});
 // Run authorization and domain transitions inside the same PostgreSQL transaction.
 function endpoint(handler,{write=false,roles=null,touch=true,status=200,schema=null}={}){return async(req,res)=>{let cookie=null;let clear=false;const result=await repo.run(async(db,conn)=>{const user=await sessionUser(db,conn,req,{touch});if(roles)requireRole(user,...roles);return handler({db,conn,user,b:['GET','HEAD'].includes(req.method)?{}:schema?schema.parse(req.body??{}):objectBody(req),req,setCookie:v=>cookie=v,clearCookie:()=>clear=true});},{write});if(clear)res.clearCookie(sessionCookie,cookieOptions(cfg));if(cookie)res.cookie(sessionCookie,cookie,cookieOptions(cfg));res.status(status).json(result);};}
 const all=['admin','manager','editor','client'];
 api.get('/bootstrap',endpoint(({db,user})=>{const view=bootstrap(db,user);const visible=user?new Set(view.users.map(u=>u.id)):new Set();return {...view,collections:listCollections(db,user),demo:cfg.demo,mediaUploads:media.temporary,mediaUploadMode:media.mode,presence:presence.snapshot(db.users.filter(u=>visible.has(u.id))),chatProfiles:conversationProfiles(db,user)};},{touch:false}));
 api.post('/login',limiter(12,15*60*1000),endpoint(async({db,conn,b,req,setCookie})=>{const {email,password}=b;const u=db.users.find(x=>x.email===email&&x.active);const valid=checkPassword(password,u?.passwordHash||emptyHash);if(!u||!valid)fail(401,'Incorrect email or password.');const raw=await issueSession(conn,req,u);presence.remove(presenceSessionKey(req));presence.touch(issuedPresenceKey(raw),u);staffEvent(db,u,'signed in');setCookie(raw);return {user:publicUser(u)};},{schema:schemas.login,write:true}));
 api.post('/register',limiter(8,60*60*1000),endpoint(async({db,conn,b,req,setCookie})=>{const u=registerCustomer(db,b);const raw=await issueSession(conn,req,u);presence.remove(presenceSessionKey(req));presence.touch(issuedPresenceKey(raw),u);setCookie(raw);return {user:publicUser(u)};},{schema:schemas.register,write:true,status:201}));
 api.post('/logout',endpoint(async({db,conn,user,req,clearCookie})=>{await revokeSession(conn,req);presence.remove(presenceSessionKey(req));staffEvent(db,user,'signed out');clearCookie();return {ok:true};},{schema:schemas.empty,write:true}));
 api.get('/me',endpoint(({user})=>({user:publicUser(user)}),{roles:all}));
 api.post('/session/activity',endpoint(({req,user})=>{presence.touch(presenceSessionKey(req),user);return {ok:true};},{schema:schemas.empty,roles:all}));
 api.post('/view',limiter(30,60000),endpoint(({db,user,b})=>{const c=db.clips.find(c=>c.id===b.clipId&&c.status==='published'&&c.consent);if(!c)fail(404,'Clip unavailable.');if(!user||user.role==='client'){db.events.push({id:id(),type:'view',clipId:c.id,createdAt:now()});if(db.events.length>20000)db.events.splice(0,db.events.length-20000);}return {ok:true};},{schema:schemas.view,write:true}));
 api.post('/threads',endpoint(({db,user,b})=>openThread(db,user,b),{schema:schemas.thread,roles:['client'],write:true,status:201}));
 api.post('/threads/:id/messages',endpoint(({db,user,b,req})=>sendMessage(db,user,req.params.id,b),{schema:schemas.message,roles:['client','editor'],write:true,status:201}));
 api.post('/projects',endpoint(({db,user,b})=>requestProject(db,user,b),{schema:schemas.request,roles:['client'],write:true,status:201}));
 api.patch('/projects/:id',endpoint(({db,user,b,req})=>updateProject(db,user,req.params.id,b),{schema:schemas.project,roles:all,write:true}));
 api.post('/portfolio',endpoint(async({db,conn,user,b})=>{
  const cover=await media.verify(db,conn,user,b.cover,'image');
  const video=await media.verify(db,conn,user,b.video,'video');
  return submitPortfolio(db,user,b,(_url,kind)=>kind==='image'?cover:video);
 },{schema:schemas.portfolioSubmit,roles:['editor'],write:true,status:201}));
 api.patch('/portfolio/:id',endpoint(({db,user,b,req})=>reviewPortfolio(db,user,req.params.id,b),{schema:schemas.portfolioReview,roles:['admin','manager'],write:true}));
 api.post('/clips',endpoint(({db,user,b})=>updateClip(db,user,b),{schema:schemas.createPost,roles:['manager'],write:true,status:201}));
 api.patch('/clips/:id',endpoint(({db,user,b,req})=>updateClip(db,user,b,req.params.id),{schema:schemas.updatePost,roles:['manager'],write:true}));
 api.post('/collections',endpoint(({db,user,b})=>changeCollection(db,user,b),{schema:schemas.collections,roles:['client'],write:true}));
 api.post('/saved',endpoint(({db,user,b})=>{const c=get(db,'clips',b.clipId);if(c.status!=='published'||!c.consent)fail(404,'Clip unavailable.');const exists=db.saved.some(s=>s.userId===user.id&&s.clipId===c.id);if(exists){db.saved=db.saved.filter(s=>!(s.userId===user.id&&s.clipId===c.id));clearCollectionMembership(user,c.id);}else db.saved.push({userId:user.id,clipId:c.id});return {saved:!exists};},{schema:schemas.saved,roles:['client'],write:true}));
 api.post('/notifications/read',endpoint(({db,user,b})=>{if(b.id!==undefined&&typeof b.id!=='string')fail(400,'Invalid notification ID.');db.notifications.filter(n=>n.userId===user.id&&(!b.id||n.id===b.id)).forEach(n=>n.read=true);return {ok:true};},{schema:schemas.notification,roles:all,write:true}));
 api.post('/users',limiter(20,15*60*1000),endpoint(({db,user,b})=>{if(!checkPassword(b.adminPassword,user.passwordHash))fail(403,'Administrator password is incorrect.');const u=createStaff(db,user,b);log(db,user,'user.create',`Created ${u.role} account (${u.id}).`);return publicUser(u);},{schema:schemas.user,roles:['admin'],write:true,status:201}));
 api.patch('/users/:id',limiter(20,15*60*1000),endpoint(async({db,conn,user,b,req})=>{if(!checkPassword(b.adminPassword,user.passwordHash))fail(403,'Administrator password is incorrect.');const target=get(db,'users',req.params.id);manageAccount(db,user,target,b);if(b.email!==undefined||b.newPassword!==undefined||b.active===false){await revokeUserSessions(conn,target.id);presence.revokeUser(target.id);}const fields=['name','email','personalEmail','phone','newPassword','active','age','gender'].filter(k=>b[k]!==undefined).map(k=>k==='newPassword'?'password':k);log(db,user,'user.manage',`Updated account ${target.id}: ${fields.join(', ')}. Reason: ${b.reason}`);return publicUser(target);},{schema:schemas.userStatus,roles:['admin'],write:true}));
 api.patch('/profile',endpoint(async({db,conn,user,b,req})=>{const target=get(db,'users',user.id);target.name=text(b.name,'Name',100);if(b.age!==undefined||b.gender!==undefined||b.shareAge!==undefined){if(user.role!=='client')fail(403,'Staff demographic changes require administrator review.');Object.assign(target,demographicFields(b,{partial:true,client:true}));}if(b.newPassword){if(typeof b.currentPassword!=='string'||b.currentPassword.length>128||!checkPassword(b.currentPassword,target.passwordHash))fail(400,'Current password is incorrect.');if(typeof b.newPassword!=='string'||b.newPassword.length<12||b.newPassword.length>128)fail(400,'New password must be 12–128 characters.');target.passwordHash=hashPassword(b.newPassword);await revokeOtherSessions(conn,req,user.id);presence.revokeUser(user.id,presenceSessionKey(req));}return publicUser(target);},{schema:schemas.profile,roles:all,write:true}));
 api.use((_req,res)=>res.status(404).json({error:'API endpoint not found.'}));
 if(cfg.docs){
  const swaggerOptions={
   customSiteTitle:'CPMS REST API',
   swaggerOptions:{
    persistAuthorization:false,
    validatorUrl:null,
    requestInterceptor:function(req){
     if(!['GET','HEAD','OPTIONS'].includes(req.method)){
      req.headers['X-CPMS-Request']='1';
      if(!req.url.endsWith('/portfolio-media')&&!req.url.includes('/portfolio-media/uploads/')){
       req.headers['Content-Type']='application/json';
      }
     }
     return req;
    }
   }
  };
  // Netlify can serve the same page at /docs and /docs/. Both must load assets from /docs/.
  const swaggerPage=swaggerUi.generateHTML(apiDoc,swaggerOptions).replace(/(href|src)="\.\//g,'$1="/docs/');
  app.get('/openapi.json',(_req,res)=>res.json(apiDoc));
  app.get(['/docs','/docs/index.html'],(_req,res)=>res.type('html').send(swaggerPage));
  app.use('/docs',swaggerUi.serveFiles(apiDoc,swaggerOptions));
 }
 // Static files are limited to Vite output, never server source or environment files.
 if(!cfg.demo)app.use('/assets',(req,res,next)=>{if(/^\/(?:dystopia|golden|ember|breathe|escape|urban|goldreel|emberreel)\.(?:jpg|mp4)$/i.test(req.path))return res.sendStatus(404);next();});
 if(existsSync(buildPath)){app.use(express.static(buildPath,{dotfiles:'deny',index:false,fallthrough:true,setHeaders(res,file){if(file.includes(`${path.sep}assets${path.sep}`))res.setHeader('Cache-Control','public,max-age=3600');}}));app.get('/',(_req,res)=>res.sendFile(path.join(buildPath,'index.html')));}
 app.use((_req,res)=>res.status(404).json({error:'Not found.'}));
 app.use((error,_req,res,_next)=>{if(res.headersSent)return _next(error);if(error instanceof z.ZodError)return res.status(400).json({error:'Invalid request fields.',issues:error.issues.map(({path,message})=>({field:path.join('.'),message}))});if(error instanceof HttpError)return res.status(error.status).json({error:error.message});if(error.type==='entity.too.large')return res.status(413).json({error:'Request is too large.'});if(error instanceof URIError)return res.status(400).json({error:'Invalid request path.'});if(error.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON.'});if(error.code==='23505')return res.status(409).json({error:'A conflicting record already exists.'});console.error('API failure:',error.code||error.name);res.status(500).json({error:'Unexpected server error.'});});
 return app;
}
