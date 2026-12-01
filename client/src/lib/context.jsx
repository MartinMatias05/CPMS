import React,{createContext,useContext,useState,useEffect,useCallback,useRef} from 'react';
import {api,ApiError} from './api';
const Context=createContext(null);
export const useCPMS=()=>useContext(Context);
const defaultPage=role=>role==='client'?'home':'dashboard';
// CPMS navigation policy v2: Settings is admin-only; personal edits live in Profile.
export const normalizePage=(page,role)=>page==='settings'&&role!=='admin'?'profile':page;
const names={admin:'Admin',manager:'Modifier / Manager',editor:'Editor',client:'Client / Customer'};
export const roleNames=names;
export const statuses={requested:'Requested',pending:'Pending',in_progress:'In Progress',for_review:'For Review',revision:'Revision',client_approved:'Client Approved',completed:'Completed',declined:'Declined',draft:'Draft',published:'Published',archived:'Archived'};
export const dateFmt=v=>v?new Date(v).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'}):'—';
export function approvedProjectSubmission(project){
 if(!project?.clientApproved)return;
 const {approvedSubmissionId,submissions}=project;
 return approvedSubmissionId===undefined?submissions.at(-1):submissions.find(submission=>submission.id===approvedSubmissionId);
}
export function Provider({children}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[preview,setPreview]=useState(null),[location,setLocation]=useState({page:'home',id:null}),[modal,setModal]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(null),[expanded,setExpanded]=useState(false);
 const pending=useRef(null),lock=useRef(false),generation=useRef(0),requestSequence=useRef(0),applied=useRef(0),mounted=useRef(true),active=useRef(false);
 const actual=data?.user?.role,role=preview||actual||'client';
 const notify=useCallback((message,kind='success')=>setNotice({message,kind,key:Date.now()}),[]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(null),4500);return()=>clearTimeout(t);},[notice]);
 const refresh=useCallback(async()=>{const gen=generation.current,seq=++requestSequence.current;const next=await api('/bootstrap');if(mounted.current&&gen===generation.current&&seq>applied.current){applied.current=seq;setData(next);setError('');}return next;},[]);
 const navigate=useCallback((page,id=null)=>{const next=normalizePage(page,role);setLocation({page:next,id:next===page?id:null});window.scrollTo({top:0,behavior:'instant'});},[role]);
 const openAuth=useCallback((next=null)=>{pending.current=next;setModal({type:'auth',register:false});},[]);
 useEffect(()=>{mounted.current=true;refresh().then(d=>{if(mounted.current)setLocation({page:defaultPage(d.user?.role||'client'),id:null});}).catch(e=>setError(e.message));return()=>{mounted.current=false;};},[refresh]);
 useEffect(()=>{if(!actual||preview)return;const t=setInterval(async()=>{if(document.hidden||lock.current||modal)return;try{const fresh=await refresh();if(!fresh.user){setPreview(null);navigate('home');notify('Session expired. Sign in again.','error');}}catch{}},5000);return()=>clearInterval(t);},[actual,preview,modal,refresh,navigate,notify]);
 // Visitors previously received the catalogue only on initial load. Refresh quietly while browsing.
 useEffect(()=>{if(actual||preview||!data||!['home','discover','editors'].includes(location.page))return;let inFlight=false;const poll=async()=>{if(document.hidden||lock.current||modal||inFlight)return;inFlight=true;try{await refresh();}catch{}finally{inFlight=false;}};const t=setInterval(poll,30000);return()=>clearInterval(t);},[actual,preview,!!data,location.page,modal,refresh]);
 useEffect(()=>{if(!actual)return;let last=0,inFlight=false;const touch=()=>{if(inFlight||Date.now()-last<30000)return;last=Date.now();inFlight=true;api('/session/activity',{method:'POST',data:{}}).catch(()=>{}).finally(()=>{inFlight=false;});};const activity=()=>{if(!document.hidden)touch();};const visible=()=>{if(!document.hidden)touch();};const events=['pointerdown','keydown','scroll','pointermove','touchstart'];touch();for(const event of events)window.addEventListener(event,activity,{passive:true,capture:true});document.addEventListener('visibilitychange',visible);const timer=actual==='client'?null:setInterval(touch,30000);return()=>{for(const event of events)window.removeEventListener(event,activity,true);document.removeEventListener('visibilitychange',visible);if(timer)clearInterval(timer);};},[actual,data?.user?.id]);
 async function mutate(path,method,body,{message='Saved.',close=true,onDone}={}){if(lock.current)return null;if(preview){notify('Preview mode is read-only.','error');return null;}lock.current=true;setBusy(true);try{const result=await api(path,{method,data:body});generation.current++;const next=await refresh();if(close)setModal(null);if(onDone)await onDone(result,next);if(message)notify(message);return result;}catch(e){notify(e.message,'error');if(e instanceof ApiError&&e.status===401){generation.current++;await refresh().catch(()=>{});setPreview(null);navigate('home');}throw e;}finally{lock.current=false;setBusy(false);}}
 async function authenticate(fields,register){return mutate(register?'/register':'/login','POST',fields,{message:'Welcome to CPMS.',onDone:async(_result,next)=>{setPreview(null);setExpanded(false);const intent=pending.current;pending.current=null;navigate(defaultPage(next.user.role));if(intent&&next.user.role==='client'){if(intent.type==='style')setModal({type:'style',clip:intent.clip});if(intent.type==='chat')setModal({type:'chat-start',editorId:intent.editorId});if(intent.type==='page')navigate(intent.page);if(intent.type==='save'){if(!next.saved.includes(intent.clipId))await api('/saved',{method:'POST',data:{clipId:intent.clipId}});await refresh();navigate('profile');}}}});}
 async function logout(){return mutate('/logout','POST',{}, {message:'Signed out.',onDone:()=>{setPreview(null);setModal(null);navigate('home');}});}
 function switchRole(next){if(actual==='admin'&&['admin','manager','editor','client'].includes(next)||actual==='manager'&&['manager','client'].includes(next)){setModal(null);setPreview(next===actual?null:next);navigate(defaultPage(next));}}
 function go(page,id=null){if(!actual&&!['home','discover','editors'].includes(page)){openAuth({type:'page',page});return;}navigate(page,id);}
 function requireClient(intent){if(!actual){openAuth(intent);return false;}if(actual!=='client'||preview){notify('Only a customer can start an editing request.','error');return false;}return true;}
 const publicClips=(data?.clips||[]).filter(c=>c.status==='published'&&c.consent);
 // No individual customer records or private conversations appear in a role preview.
 const projects=preview?preview==='client'?[]:(data?.projects||[]):data?.projects||[];
 const threads=preview?[]:data?.threads||[];
 const name=id=>data?.users.find(u=>u.id===id)?.name||data?.editors.find(u=>u.id===id)?.name||'Unavailable user';
 const value={data,error,refresh,actual,role,preview,location,go,navigate,modal,setModal,busy,notice,notify,mutate,authenticate,logout,openAuth,requireClient,switchRole,expanded,setExpanded,publicClips,projects,threads,name};
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
