import {randomBytes,createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
export const sessionCookie='cpms_session';
function token(req){const t=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(sessionCookie+'='))?.slice(sessionCookie.length+1);return /^[a-f0-9]{64}$/.test(t||'')?hash(t):null;}
export const presenceSessionKey=token;
export const issuedPresenceKey=hash;
export function cookieOptions(cfg){return {httpOnly:true,secure:cfg.production||cfg.origin.startsWith('https:'),sameSite:'strict',path:'/'};}
export async function sessionUser(db,conn,req,{touch=true}={}){const h=token(req);if(!h)return null;const userId=conn.sessionStore?await conn.sessionStore.find(h):(await conn.query('SELECT user_id FROM cpms_sessions WHERE token_hash=$1 AND expires_at>now() AND absolute_expires_at>now()',[h])).rows[0]?.user_id;if(!userId)return null;const user=db.users.find(u=>u.id===userId&&u.active);if(!user){await removeToken(conn,h);return null;}if(touch){if(conn.sessionStore)await conn.sessionStore.touch(h);else await conn.query("UPDATE cpms_sessions SET expires_at=LEAST(absolute_expires_at, now()+interval '30 minutes') WHERE token_hash=$1",[h]);}return user;}
export async function issueSession(conn,req,user){const previous=token(req);if(previous)await removeToken(conn,previous);const raw=randomBytes(32).toString('hex');if(conn.sessionStore)await conn.sessionStore.create(hash(raw),user.id);else await conn.query("INSERT INTO cpms_sessions(token_hash,user_id,expires_at,absolute_expires_at) VALUES ($1,$2,now()+interval '30 minutes',now()+interval '12 hours')",[hash(raw),user.id]);return raw;}
export async function revokeSession(conn,req){const h=token(req);if(h)await removeToken(conn,h);}
export async function revokeOtherSessions(conn,req,userId){if(conn.sessionStore)await conn.sessionStore.revokeUser(userId,token(req));else await conn.query('DELETE FROM cpms_sessions WHERE user_id=$1 AND token_hash<>$2',[userId,token(req)||'']);}

async function removeToken(conn,h){if(conn.sessionStore)await conn.sessionStore.remove(h);else await conn.query('DELETE FROM cpms_sessions WHERE token_hash=$1',[h]);}
export async function revokeUserSessions(conn,userId){if(conn.sessionStore)await conn.sessionStore.revokeUser(userId);else await conn.query('DELETE FROM cpms_sessions WHERE user_id=$1',[userId]);}
