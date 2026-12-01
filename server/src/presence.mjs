// Ephemeral, bounded connection presence; never persist session tokens or activity history.
export const CUSTOMER_IDLE_MS=300_000, STAFF_TIMEOUT_MS=120_000;
export function createPresence({clock=Date.now,max=10000}={}){
 const sessions=new Map();
 function prune(){const t=clock();for(const [key,s] of sessions)if(s.until<=t)sessions.delete(key);}
 function touch(key,user){if(!key||!user?.active)return;prune();if(!sessions.has(key)&&sessions.size>=max)return; sessions.set(key,{userId:user.id,until:clock()+(user.role==='client'?CUSTOMER_IDLE_MS:STAFF_TIMEOUT_MS)});}
 function remove(key){sessions.delete(key);}
 function revokeUser(id,except){for(const [key,s] of sessions)if(s.userId===id&&key!==except)sessions.delete(key);}
 function snapshot(users){prune();const online=new Set([...sessions.values()].map(s=>s.userId));return Object.fromEntries(users.map(u=>[u.id,!!u.active&&online.has(u.id)]));}
 return {touch,remove,revokeUser,snapshot};
}
// No demographic data is exposed in public catalogue or general user lists.
export function conversationProfiles(db,user){if(!user||!['client','editor'].includes(user.role))return {};const result={};for(const thread of db.threads){if(user.role==='client'&&thread.clientId===user.id){const editor=db.users.find(u=>u.id===thread.editorId&&u.active);if(editor)result[editor.id]={gender:editor.gender??null};}else if(user.role==='editor'&&thread.editorId===user.id){const client=db.users.find(u=>u.id===thread.clientId&&u.active);if(client)result[client.id]={age:client.age??null};}}return result;}
