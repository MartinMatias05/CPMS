import React,{useEffect,useRef,useState} from 'react';
import {Search,Plus,Send,Paperclip,MessageSquare,FileVideo,Info,Film,ArrowLeft} from 'lucide-react';
import {useCPMS,dateFmt} from '../lib/context';
import {pathId} from '../lib/api';
import {Button,Avatar,Cover,Panel,Empty,Tag,ExternalLink,IconButton,Presence,genderLabel} from '../components/UI';
import {ProjectActions,AssetPanels} from './Projects';
import './conversations.css';

export default function Conversations(){
 const {data,threads,projects,location,actual,preview,name,go,setModal,mutate,busy,publicClips}=useCPMS();
 const [query,setQuery]=useState(''),[text,setText]=useState(''),[details,setDetails]=useState(true);
 const [phoneView,setPhoneView]=useState(()=>location.id?'messages':'list');
 const body=useRef(null),sending=useRef(false);
 const editor=actual==='editor', other=t=>editor?t.clientId:t.editorId;
 const allMessages=data.messages||[];
 const lastMessage=t=>allMessages.filter(m=>m.threadId===t.id).at(-1);
 const ordered=[...threads].sort((a,b)=>String(lastMessage(b)?.createdAt||b.createdAt||'').localeCompare(String(lastMessage(a)?.createdAt||a.createdAt||'')));
 const current=location.id?threads.find(t=>t.id===location.id):ordered[0];
 const messages=allMessages.filter(m=>m.threadId===current?.id);
 const project=projects.find(p=>p.id===current?.projectId);
 const clip=data.clips.find(c=>c.id===current?.referenceClipId);
 const person=current?name(other(current)):'';const online=id=>data.presence?.[id]===true;const chatProfile=current?data.chatProfiles?.[other(current)]:null;
 const portfolio=!editor&&current?(publicClips||[]).filter(c=>c.editorId===current.editorId):[];
 const visible=ordered.filter(t=>`${name(other(t))} ${lastMessage(t)?.text||''} ${projects.find(p=>p.id===t.projectId)?.title||''}`.toLowerCase().includes(query.trim().toLowerCase()));
 useEffect(()=>{setText('');},[current?.id]);
 useEffect(()=>{if(location.id)setPhoneView('messages');else setPhoneView('list');},[location.id]);
 useEffect(()=>{if(body.current)body.current.scrollTop=body.current.scrollHeight;},[current?.id,messages.length,phoneView]);
 async function send(e){e.preventDefault();if(!text.trim()||!current||busy||preview||sending.current)return; sending.current=true;const value=text;try{const result=await mutate(`/threads/${pathId(current.id)}/messages`,'POST',{text:value},{message:null,close:false});if(result)setText(old=>old===value?'':old);}catch{}finally{sending.current=false;}}
 const start=()=>setModal({type:'chat-start'});
 const screen=current?phoneView:'list';
 const backToList=()=>{setPhoneView('list');go('messages');};
 return <div className={`cp-chat ${details&&current?'cp-chat-with-details':''}`} data-phone-view={screen}>
  <aside className="cp-chat-list" aria-label="Conversations">
   <div className="cp-chat-list-head"><h2>Chats</h2>{actual==='client'&&!preview&&<IconButton icon={Plus} label="New conversation" onClick={start}/>}</div>
   <label className="cp-chat-search"><Search size={17}/><input type="search" placeholder={editor?'Search clients…':'Search editors…'} value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search conversations"/></label>
   <div className="cp-chat-threads">{visible.map(t=>{const last=lastMessage(t),p=projects.find(p=>p.id===t.projectId);return <button type="button" key={t.id} className={`cp-chat-thread ${current?.id===t.id?'active':''}`} aria-pressed={current?.id===t.id} onClick={()=>{setPhoneView('messages');go('messages',t.id);}}><Avatar name={name(other(t))} online={online(other(t))}/><div><strong>{name(other(t))}</strong>{p&&<span className="cp-chat-thread-project">{p.title}</span>}<p>{last?(last.senderId===data.user?.id?'You: ':'')+last.text:'Start a conversation'}</p></div></button>})}{!visible.length&&<p className="cp-chat-list-empty">{query?'No matching conversations.':'No conversations yet.'}</p>}</div>
  </aside>
  <section className="cp-chat-main" aria-label="Messages">
   {!current?<div className="cp-chat-welcome"><MessageSquare size={38}/><h2>{preview?'Conversation preview':'Your conversations'}</h2><p>{preview?'Private conversations are hidden in workspace preview.':editor?'Select a client conversation to get started.':'Choose an editor and start a conversation about your next video.'}</p>{!editor&&!preview&&actual==='client'&&<Button variant="primary" onClick={start}>Start Conversation</Button>}</div>:<>
    <header className="cp-chat-header"><button type="button" className="phone-chat-back icon-btn ghost" aria-label="Back to chats" onClick={backToList}><ArrowLeft size={21}/></button><Avatar name={person} online={online(other(current))}/><div className="cp-chat-person"><strong>{person}</strong><p>{project?.title||(editor?'Client / Customer':'Video editor')} · <Presence online={online(other(current))}/></p></div>{project&&<Button className="sm" onClick={()=>go('project',project.id)}>Project Details</Button>}{!project&&!editor&&!preview&&<Button className="sm" onClick={()=>setModal({type:'request',thread:current})}>Create Request</Button>}<button type="button" className="cp-chat-info desktop-chat-info" aria-label="Toggle conversation details" aria-pressed={details} title="Conversation details" onClick={()=>setDetails(v=>!v)}><Info size={20}/></button><button type="button" className="phone-chat-info icon-btn ghost" aria-label="Open conversation details" onClick={()=>{setDetails(true);setPhoneView('details');}}><Info size={21}/></button></header>
    <div className="cp-chat-body" ref={body} role="log" aria-label="Conversation messages" aria-live="polite">
     {!messages.length&&<div className="cp-chat-welcome"><Avatar name={person} online={online(other(current))}/><h2>{person}</h2><p>{editor?'Start a conversation with your client.':'Say hello and discuss your editing ideas with '+person+'.'}</p>{!preview&&<span className="cp-chat-greeting">This is the beginning of your conversation.</span>}</div>}
     {messages.map(m=>{const mine=m.senderId===data.user?.id,reference=data.clips.find(c=>c.id===m.clipId);return <div className={`cp-chat-message ${mine?'mine':'theirs'}`} key={m.id}>{!mine&&<Avatar name={name(m.senderId)}/>}<div className="cp-chat-message-content"><div className="cp-chat-bubble">{reference&&<button type="button" className="reference-card" onClick={()=>setModal({type:'clip-preview',clip:reference})}><Cover clip={reference}/><div><strong>{reference.title}</strong><p className="tiny">Selected style reference</p></div></button>}{m.text&&<p>{m.text}</p>}{m.attachment&&<div className="attachment"><FileVideo size={18}/><ExternalLink url={m.attachment}>{m.attachmentType==='source'?'Raw footage':m.attachmentType==='reference'?'Style reference':'Attachment'}</ExternalLink></div>}</div><span className="cp-chat-time">{new Date(m.createdAt).toLocaleString('en-PH',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</span></div></div>})}
    </div>
    {!preview&&<form className="cp-chat-compose" onSubmit={send}><IconButton icon={Paperclip} label="Attach an external link" onClick={()=>setModal({type:'attachment',thread:current})}/><input aria-label="Write a message" value={text} onChange={e=>setText(e.target.value)} maxLength={4000} placeholder="Write a message…"/><Button type="submit" variant="primary" icon={Send} disabled={!text.trim()||busy}>Send</Button></form>}
   </>}
  </section>
  {details&&current&&<aside className="cp-chat-details" aria-label={editor?'Project information':'Editor information'}>
   <div className="phone-details-head"><button type="button" className="icon-btn ghost" aria-label="Back to messages" onClick={()=>setPhoneView('messages')}><ArrowLeft size={21}/></button><strong>{editor?'Project information':'Editor information'}</strong></div>{editor?<><Panel title="Client information"><div className="flex"><Avatar name={person} online={online(other(current))}/><div><strong>{person}</strong><p><Presence online={online(other(current))}/></p><p>Age: {chatProfile?.age??'Not shared'}</p></div></div></Panel>{clip&&<div className="cp-chat-reference"><Cover clip={clip}/><strong>{clip.title}</strong><p>Style reference</p></div>}{project?<><Panel title="Project Details" subtitle={project.title}><Tag status={project.status}/><p className="prewrap section">{project.description}</p><p className="tiny">Deadline: {dateFmt(project.deadline)}</p><div className="section"><ProjectActions project={project}/></div></Panel><AssetPanels project={project} compact/></>:<Panel title="Editing Inquiry"><p>Wait for the customer's formal request before accepting production work.</p></Panel>}</>:<><div className="cp-chat-editor-profile"><Avatar name={person} online={online(other(current))}/><h2>{person}</h2><p>Video editor</p><Presence online={online(other(current))}/><p>Gender: {genderLabel(chatProfile?.gender)}</p><span className="cp-chat-greeting">{portfolio.length} published {portfolio.length===1?'clip':'clips'}</span></div><Panel title="Editor Portfolio" subtitle="Published editing samples">{portfolio.length?<div className="cp-chat-portfolio">{portfolio.map(c=><button key={c.id} type="button" onClick={()=>setModal({type:'clip-preview',clip:c})}><Cover clip={c}/><strong>{c.title}</strong><p>{c.category} · {c.ratio==='portrait'?'9:16':'16:9'}</p></button>)}</div>:<Empty title="No published clips yet"/>}</Panel>{project&&<><Panel title="Your Project" subtitle={project.title}><Tag status={project.status}/><p className="prewrap section">{project.description}</p><p className="tiny">Deadline: {dateFmt(project.deadline)}</p><div className="section"><ProjectActions project={project}/></div></Panel><AssetPanels project={project} compact/></>}</>}
  </aside>}
 </div>;
}
