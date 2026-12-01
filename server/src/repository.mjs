import {createMongoRepository} from './mongodb-repository.mjs';
import pg from 'pg';
import {createMemoryRepository} from './memory-repository.mjs';
import {readFile} from 'node:fs/promises';
import {seed} from './store.mjs';
const collections=['users','projects','clips','threads','messages','notifications','logs','events'];
const schemaPath=new URL('../../database/schema.sql',import.meta.url);
const ordered=new Set(['logs','notifications']);
export function createRepository(cfg){
 if(cfg.CPMS_STORAGE==='memory')return createMemoryRepository(cfg);
 if(cfg.CPMS_STORAGE==='mongodb')return createMongoRepository(cfg);
 // Remove libpq URL SSL overrides so TLS validation cannot silently be disabled.
 const url=new URL(cfg.DATABASE_URL);for(const k of ['sslmode','sslcert','sslkey','sslrootcert','ssl'])url.searchParams.delete(k);
 if(cfg.testSchema&&!/^cpms_test_[a-f0-9]{16}$/.test(cfg.testSchema))throw Error('Invalid isolated test schema.');
 const pool=new pg.Pool({...(cfg.testSchema?{options:`-c search_path=${cfg.testSchema}`}:{ }),connectionString:url.toString(),ssl:cfg.DATABASE_SSL==='require'?{rejectUnauthorized:true}:false,max:10,connectionTimeoutMillis:10000,idleTimeoutMillis:30000,statement_timeout:15000});
 pool.on('error',e=>console.error('PostgreSQL pool error:',e.code||e.name));
 async function tx(fn){const conn=await pool.connect();try{await conn.query('BEGIN');await conn.query("SET LOCAL lock_timeout = '10s'");await conn.query('SELECT pg_advisory_xact_lock(419287106)');const value=await fn(conn);await conn.query('COMMIT');return value;}catch(e){await conn.query('ROLLBACK').catch(()=>{});throw e;}finally{conn.release();}}
 async function load(conn){const state={schema:1};for(const k of collections){const order=ordered.has(k)?'DESC':'ASC';const result=await conn.query(`SELECT data FROM cpms_${k} ORDER BY data->>'createdAt' ${order}, id ${order}`);state[k]=result.rows.map(r=>r.data);}state.saved=(await conn.query('SELECT user_id AS "userId",clip_id AS "clipId" FROM cpms_saved')).rows;return state;}
 async function persist(conn,before,after){
  // Parent rows first; upsert only changed records. All table names are internal constants.
  for(const k of collections){const old=new Map((before[k]||[]).map(x=>[x.id,JSON.stringify(x)]));for(const record of after[k]){const json=JSON.stringify(record);if(old.get(record.id)!==json)await conn.query(`INSERT INTO cpms_${k}(id,data) VALUES ($1,$2::jsonb) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data`,[record.id,json]);}}
  const key=s=>`${s.userId}\0${s.clipId}`;const oldSaved=new Map((before.saved||[]).map(s=>[key(s),s]));const newSaved=new Map(after.saved.map(s=>[key(s),s]));for(const [k,s] of oldSaved)if(!newSaved.has(k))await conn.query('DELETE FROM cpms_saved WHERE user_id=$1 AND clip_id=$2',[s.userId,s.clipId]);
  for(const [k,s] of newSaved)if(!oldSaved.has(k))await conn.query('INSERT INTO cpms_saved(user_id,clip_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',[s.userId,s.clipId]);
  for(const k of [...collections].reverse()){const keep=new Set(after[k].map(r=>r.id));for(const r of before[k]||[])if(!keep.has(r.id))await conn.query(`DELETE FROM cpms_${k} WHERE id=$1`,[r.id]);}
 }
 async function initialize(){await tx(async c=>{await c.query(await readFile(schemaPath,'utf8'));const meta=(await c.query('SELECT * FROM cpms_meta WHERE id=1')).rows[0];if(meta){if(meta.demo!==cfg.demo)throw Error('Database demo mode mismatch. Use a separate database for production.');return;}const data=seed(cfg.demo,cfg.CPMS_ADMIN_PASSWORD||'');if(!cfg.demo)data.users[0].email=cfg.CPMS_ADMIN_EMAIL.toLowerCase();await persist(c,{},data);await c.query('INSERT INTO cpms_meta(id,schema_version,demo) VALUES (1,1,$1)',[cfg.demo]);});}
 async function run(fn,{write=false}={}){return tx(async conn=>{const original=await load(conn),data=write?structuredClone(original):original;const result=await fn(data,conn);if(write)await persist(conn,original,data);return result;});}
 return {initialize,run,pool,health:()=>pool.query('SELECT 1'),cleanupSessions:()=>pool.query('DELETE FROM cpms_sessions WHERE expires_at<=now() OR absolute_expires_at<=now()'),close:()=>pool.end()};
}
