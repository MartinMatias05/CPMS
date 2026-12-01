import {allowedOrigins} from './request-security.mjs';
import {config} from './config.mjs';
import {createRepository} from './repository.mjs';
import {createApp} from './app.mjs';
const cfg=config(),repo=createRepository(cfg);
try{await repo.initialize();}catch(e){console.error('Storage initialization failed:',e.code||e.message);await repo.close();process.exit(1);}
const server=createApp(cfg,repo).listen(cfg.PORT,cfg.HOST,()=>{console.log(`CPMS API running on port ${cfg.PORT} [${cfg.CPMS_STORAGE}]${cfg.docs?' — Swagger /docs':''}`);console.log('Allowed browser origins:', [...allowedOrigins(cfg)].join(', '));});
server.requestTimeout=cfg.production?30000:310000;server.headersTimeout=10000;
const cleanup=setInterval(()=>repo.cleanupSessions().catch(e=>console.error('Session cleanup failed:',e.code||e.name)),600000);cleanup.unref();
let stopping=false;function stop(){if(stopping)return;stopping=true;clearInterval(cleanup);server.close(async()=>{await repo.close();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();}process.on('SIGINT',stop);process.on('SIGTERM',stop);
