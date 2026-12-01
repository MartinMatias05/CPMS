import {mongoSettings} from './mongodb-settings.mjs';
import dotenv from 'dotenv';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
dotenv.config({path:fileURLToPath(new URL('../.env',import.meta.url))});
export function config(env=process.env){
 const p=z.object({NODE_ENV:z.enum(['development','test','production']).default('development'),CPMS_STORAGE:z.enum(['postgres','memory','mongodb']).default('postgres'),DATABASE_URL:z.string().optional(),MONGODB_URI:z.string().optional(),MONGODB_DB:z.string().default('cpms'),DATABASE_SSL:z.enum(['disable','require']).default('require'),PORT:z.coerce.number().int().min(1).max(65535).default(5000),HOST:z.string().default('127.0.0.1'),PUBLIC_ORIGIN:z.string().url(),CPMS_DEMO:z.enum(['0','1']).default('0'),CPMS_ADMIN_EMAIL:z.string().email().default('admin@cpms.local'),CPMS_ADMIN_PASSWORD:z.string().optional(),ENABLE_DOCS:z.enum(['0','1']).default('0')}).parse(env);
 if(p.CPMS_STORAGE==='memory'&&(p.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(p.HOST)))throw Error('Memory mode requires local development and a loopback HOST.');
 if(p.CPMS_STORAGE==='mongodb')mongoSettings(p);
 if(p.CPMS_STORAGE==='postgres'&&(!p.DATABASE_URL||!z.string().url().safeParse(p.DATABASE_URL).success||!['postgres:','postgresql:'].includes(new URL(p.DATABASE_URL).protocol)))throw Error('Valid PostgreSQL URL required.');
 const origin=new URL(p.PUBLIC_ORIGIN);if(origin.origin!==p.PUBLIC_ORIGIN||!['http:','https:'].includes(origin.protocol))throw Error('PUBLIC_ORIGIN must be an exact HTTP(S) origin without a trailing slash.');
 if(p.NODE_ENV==='production'&&(p.CPMS_DEMO==='1'||origin.protocol!=='https:'))throw Error('Production requires HTTPS and CPMS_DEMO=0.');
 if(p.CPMS_STORAGE==='postgres'&&p.NODE_ENV==='production'&&p.DATABASE_SSL==='disable'&&!new URL(p.DATABASE_URL).hostname.endsWith('.internal')&&!/^dpg-[a-z0-9-]+$/i.test(new URL(p.DATABASE_URL).hostname))throw Error('Production database must use verified TLS or a trusted Render private network.');
 return {...p,production:p.NODE_ENV==='production',demo:p.CPMS_DEMO==='1',docs:p.ENABLE_DOCS==='1',origin:origin.origin};
}
