import React,{useState,useEffect,useRef,useMemo} from 'react';
import {Play,Pause,Volume2,VolumeX,Bookmark,MessageSquare,Search,UserRound,Smartphone,Monitor,Film,RotateCw,FolderOpen,Check,X} from 'lucide-react';
import {useCPMS,dateFmt} from '../lib/context';
import {safeUrl,playable,post} from '../lib/api';
import {FEATURED_INTERVAL_MS,newestPublished,newestKey,currentFeatured,nextFeatured} from '../lib/featuredRotation.mjs';
import {useClipTint} from '../lib/useClipTint';
import './featured-position.css';
import './clip-save-overlay.css';
import {Button,IconButton,Segment,Avatar,PageTitle,Empty,Panel,ProjectTable,Presence} from '../components/UI';
const ratios=[['portrait','Portrait · 9:16'],['landscape','Landscape · 16:9']];
// Keep failed cover requests from displaying broken-image text over the hero.
function Cover({clip,className='',...props}){
 const url=safeUrl(clip?.cover,{asset:true});
 const [failedUrl,setFailedUrl]=useState(null);
 if(!url||failedUrl===url)return <div className={`cover-fallback ${className}`} role="img" aria-label={`${clip?.title||'Clip'} cover unavailable`}><Film size={28}/></div>;
 return <img {...props} className={className} src={url} alt={`${clip.title} cover`} loading={props.loading||'lazy'} onError={()=>setFailedUrl(url)}/>;
}
function CoverSave({clip}){
 const {data,actual,requireClient,mutate,busy}=useCPMS();
 const [destination,setDestination]=useState('');
 const [working,setWorking]=useState(false);
 const boards=actual==='client'?(data.collections||[]):[];
 const target=boards.find(b=>b.id===destination);
 const saved=data.saved.includes(clip.id);
 const already=saved&&(!target||target.clipIds.includes(clip.id));
 async function save(){
  if(working||busy||already||!requireClient({type:'save',clipId:clip.id}))return;
  setWorking(true);
  try{
   if(!saved){const result=await mutate('/saved','POST',{clipId:clip.id},{close:false,message:target?'':'Saved to My Saves.'});if(!result)return;}
   if(target){const collectionIds=boards.filter(b=>b.id===target.id||b.clipIds.includes(clip.id)).map(b=>b.id);await mutate('/collections','POST',{action:'organize',clipId:clip.id,collectionIds},{close:false,message:`Saved to ${target.name}.`});}
  }catch{}finally{setWorking(false);}
 }
 return <div className="cover-save-controls" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onDragStart={e=>e.stopPropagation()}><select aria-label={`Collection for ${clip.title}`} value={target?.id||''} onChange={e=>setDestination(e.target.value)} disabled={working||busy}><option value="">My Saves</option>{boards.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><button type="button" className="cover-save-button" disabled={working||busy||already} onClick={save} aria-label={`${already?'Saved': 'Save'} ${clip.title} ${target?'to '+target.name:'to My Saves'}`}><Bookmark size={15} fill={already?'currentColor':'none'}/><span>{working?'Saving…':already?'Saved':'Save'}</span></button></div>;
}
function FeaturedSave({clip,open,onOpenChange}){
 const {data,actual,preview,requireClient,mutate,busy}=useCPMS();
 const [destination,setDestination]=useState(''),[working,setWorking]=useState(false);
 const root=useRef(null),trigger=useRef(null),inFlight=useRef(false);
 const boards=data.collections||[],target=boards.find(b=>b.id===destination);
 const saved=data.saved.includes(clip.id),already=saved&&(!target||target.clipIds.includes(clip.id));
 useEffect(()=>{
  if(!open)return;
  const outside=e=>{if(!root.current?.contains(e.target)&&!inFlight.current)onOpenChange(false);};
  const escape=e=>{if(e.key==='Escape'&&!inFlight.current){e.stopPropagation();onOpenChange(false);trigger.current?.focus();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[open,onOpenChange]);
 async function save(){
  if(inFlight.current||busy||already||!requireClient({type:'save',clipId:clip.id}))return;
  inFlight.current=true;setWorking(true);
  try{
   if(!saved){const result=await mutate('/saved','POST',{clipId:clip.id},{close:false,message:target?'':'Saved to My Saves.'});if(!result)return;}
   if(target){const collectionIds=boards.filter(b=>b.id===target.id||b.clipIds.includes(clip.id)).map(b=>b.id);const result=await mutate('/collections','POST',{action:'organize',clipId:clip.id,collectionIds},{close:false,message:`Saved to ${target.name}.`});if(!result)return;}
   onOpenChange(false);trigger.current?.focus();
  }catch{}finally{inFlight.current=false;setWorking(false);}
 }
 if(actual!=='client'||preview)return null;
 return <div className="featured-save" ref={root}><button ref={trigger} type="button" className="icon-btn" aria-label={saved?'Saved clip — choose collection':'Save featured clip'} title={saved?'Saved clip — choose collection':'Save featured clip'} aria-expanded={open} aria-controls={open?'featured-save-panel':undefined} onClick={()=>{if(!working){setDestination('');onOpenChange(!open);}}}><Bookmark size={19} fill={saved?'currentColor':'none'}/></button>{open&&<div id="featured-save-panel" className="featured-save-panel" role="group" aria-label="Save featured clip"><div className="featured-save-heading"><strong>Save to collection</strong><button type="button" className="featured-save-close" aria-label="Close collection picker" disabled={working} onClick={()=>{onOpenChange(false);trigger.current?.focus();}}><X size={16}/></button></div><p className="featured-save-title">{clip.title}</p><div className="featured-save-folders">{[{id:'',name:'My Saves'},...boards].map(b=><button type="button" key={b.id||'all'} className="featured-save-folder" aria-pressed={(target?.id||'')===b.id} disabled={working||busy} onClick={()=>setDestination(b.id)}><FolderOpen size={17}/><span>{b.name}</span>{(b.id?b.clipIds.includes(clip.id):saved)&&<Check size={15}/>}</button>)}</div><button type="button" className="featured-save-submit" disabled={working||busy||already} onClick={save}>{working?'Saving…':already?'Saved':'Save'}</button></div>}</div>;
}
export function ClipCard({clip,selected=false,onSelect,masonry=false,saveOverlay=false}){const {name,data,actual,preview,requireClient,mutate}=useCPMS();const saved=data.saved.includes(clip.id);const showSave=saveOverlay&&!preview&&(!actual||actual==='client');return <article className={`clip-card ${showSave?'has-cover-save':''} ${selected?'selected':''} ${clip.ratio==='portrait'?'portrait-card':''}`}><button className="clip-select" type="button" onClick={()=>onSelect(clip)} aria-label={`Preview ${clip.title}`}><div className="media"><Cover clip={clip}/><span className="play-hint"><Play size={16}/></span></div><div><div className="clip-title">{clip.title}</div><div className="clip-meta">{name(clip.editorId)} · {clip.category}</div>{!masonry&&<div className="clip-meta">{dateFmt(clip.publishedAt||clip.createdAt)}</div>}</div></button>{showSave&&<CoverSave clip={clip}/>} {masonry&&!showSave&&!preview&&<button className={`icon-btn save-clip ${saved?'saved':''}`} aria-label={saved?'Unsave clip':'Save clip'} aria-pressed={saved} onClick={()=>{if(requireClient({type:'save',clipId:clip.id}))mutate('/saved','POST',{clipId:clip.id},{close:false,message:saved?'Removed from My Saves.':'Saved to My Saves.'}).catch(()=>{});}}><Bookmark size={18} fill={saved?'currentColor':'none'}/></button>}</article>}
// Touch and trackpad scrolling remain native; mouse drag is an additional input.
function useClipSwipe(axis='x'){
 const gesture=useRef(null), suppressClick=useRef(false);
 function stop(e){
  const g=gesture.current;
  if(!g||g.id!==e.pointerId)return;
  gesture.current=null;
  e.currentTarget.classList.remove('is-dragging');
 }
 return {
  onPointerDown(e){
   suppressClick.current=false;
   if(e.pointerType!=='mouse'||e.button!==0)return;
   gesture.current={id:e.pointerId,start:axis==='x'?e.clientX:e.clientY,offset:axis==='x'?e.currentTarget.scrollLeft:e.currentTarget.scrollTop,dragged:false};
  },
  onPointerMove(e){
   const g=gesture.current;if(!g||g.id!==e.pointerId)return;
   if(!(e.buttons&1)){stop(e);return;}
   const delta=(axis==='x'?e.clientX:e.clientY)-g.start;
   if(!g.dragged&&Math.abs(delta)<7)return;
   if(!g.dragged){g.dragged=true;suppressClick.current=true;e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.classList.add('is-dragging');}
   if(axis==='x')e.currentTarget.scrollLeft=g.offset-delta;else e.currentTarget.scrollTop=g.offset-delta;
  },
  onPointerUp:stop,onPointerCancel:stop,onLostPointerCapture:stop,
  onPointerLeave(e){if(!gesture.current?.dragged)stop(e);},
  onDragStart(e){e.preventDefault();},
  onClickCapture(e){if(suppressClick.current&&e.detail!==0){e.preventDefault();e.stopPropagation();suppressClick.current=false;}},
 };
}
function Carousel({title,clips,selected,onSelect,saveOverlay=true}){
 const swipe=useClipSwipe();
 return <section className="clip-category"><div className="strip-head flex between"><h2>{title}</h2></div><div className="carousel swipe-clips" {...swipe} tabIndex={0} role="region" aria-label={`${title}, scroll to browse clips`}>{clips.map(c=><ClipCard key={c.id} clip={c} selected={selected===c.id} onSelect={onSelect} saveOverlay={saveOverlay}/>)}</div></section>;
}
// Fit only the unused space. Avoid significant cropping or distortion on unusual formats.
function canvasFit(mediaWidth,mediaHeight,stageWidth,stageHeight){
 if(![mediaWidth,mediaHeight,stageWidth,stageHeight].every(n=>Number.isFinite(n)&&n>0))return {mode:'contain',width:100,height:100};
 const ratio=(mediaWidth/mediaHeight)/(stageWidth/stageHeight);
 const mismatch=Math.max(ratio,1/ratio);
 if(mismatch<=1.002)return {mode:'exact',width:100,height:100};
 if(mismatch<=1.12)return {mode:'cover',width:100,height:100};
 // Cap uniform zoom at 12% and additional one-axis stretch at 12%.
 if(mismatch<=1.12*1.12)return {mode:'adjusted',width:ratio>1?112:100,height:ratio<1?112:100};
 return {mode:'contain',width:100,height:100};
}
function applyCanvasFit(stage){
 if(!stage)return;
 const w=stage.clientWidth,h=stage.clientHeight;
 for(const media of stage.querySelectorAll('img.cover, video')){
  const fit=canvasFit(media.videoWidth||media.naturalWidth,media.videoHeight||media.naturalHeight,w,h);
  media.dataset.fit=fit.mode;
  media.style.setProperty('--fit-width',`${fit.width}%`);
  media.style.setProperty('--fit-height',`${fit.height}%`);
 }
}
export function Home(){
 const {publicClips,preview,name,setModal,requireClient,go,modal,actual}=useCPMS();
 const [ratio,setRatio]=useState('landscape'),[selected,setSelected]=useState(null),[muted,setMuted]=useState(true),[playing,setPlaying]=useState(false),[videoFailed,setVideoFailed]=useState(null);
 const video=useRef(null),ambient=useRef(null),stage=useRef(null);
 const portraitSwipe=useClipSwipe('y');
 const [cursor,setCursor]=useState(null),[hidden,setHidden]=useState(()=>document.hidden),[reducedMotion,setReducedMotion]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const viewed=useRef(new Set());
 const [savePicker,setSavePicker]=useState(null);
 const clips=newestPublished(publicClips.filter(c=>c.ratio===ratio));
 const manualClip=clips.find(c=>c.id===selected);
 const clip=manualClip||currentFeatured(clips,cursor);
 const rotationKey=newestKey(clips),rotationList=JSON.stringify(clips.map(c=>c.id));
 const rotating=!manualClip&&!reducedMotion;
 const portrait=ratio==='portrait',tint=useClipTint(clip),selectedId=clip?.id;
 const source=clip&&playable(clip.video)?safeUrl(clip.video,{asset:true}):null;
 const canPlay=!!source&&videoFailed!==source;
 const modalOpen=!!modal;
 const pickerOpen=actual==='client'&&!preview&&!!selectedId&&savePicker===selectedId;
 useEffect(()=>{setSavePicker(null);},[selectedId,actual,preview,ratio]);
 useEffect(()=>{
  const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
  const visibility=()=>setHidden(document.hidden),motion=()=>setReducedMotion(mq.matches);
  document.addEventListener('visibilitychange',visibility);mq.addEventListener('change',motion);
  return()=>{document.removeEventListener('visibilitychange',visibility);mq.removeEventListener('change',motion);};
 },[]);
 useEffect(()=>{
  if(!rotating||hidden||modalOpen||pickerOpen||clips.length<2)return;
  const timer=setTimeout(()=>{if(document.hidden)return;setCursor(nextFeatured(clips,selectedId));},FEATURED_INTERVAL_MS);
  return()=>clearTimeout(timer);
 },[rotating,hidden,modalOpen,pickerOpen,rotationKey,rotationList,selectedId,ratio]);
 useEffect(()=>{
  setPlaying(false);
  const v=video.current;
  if(!v||modalOpen||hidden||!canPlay)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const timer=setTimeout(()=>v.play().catch(()=>{}),2000);
  return()=>{clearTimeout(timer);v.pause();};
 },[selectedId,source,modalOpen,hidden,canPlay]);
 // Recalculate independently for the poster and video whenever their native size or canvas changes.
 useEffect(()=>{
  const el=stage.current;if(!el)return;
  const update=()=>applyCanvasFit(el);
  update();
  const observer=new ResizeObserver(update);observer.observe(el);
  el.addEventListener('load',update,true);el.addEventListener('loadedmetadata',update,true);el.addEventListener('resize',update,true);
  return()=>{observer.disconnect();el.removeEventListener('load',update,true);el.removeEventListener('loadedmetadata',update,true);el.removeEventListener('resize',update,true);};
 },[selectedId,source,canPlay,portrait]);
 // Ambient fallback only for large mismatches, or around the dedicated portrait stage.
 useEffect(()=>{
  const canvas=ambient.current,v=video.current;
  if(!canvas||!v||!playing||!canPlay)return;
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)return;
  let timer;
  function draw(){
   if(!portrait&&v.dataset.fit!=='contain'){delete canvas.dataset.ready;return;}
   if(v.readyState<2||!v.videoWidth||!v.videoHeight)return;
   const scale=Math.min(320/v.videoWidth,320/v.videoHeight,1);
   const w=Math.max(1,Math.round(v.videoWidth*scale)),h=Math.max(1,Math.round(v.videoHeight*scale));
   try{
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    ctx.drawImage(v,0,0,w,h);
    canvas.dataset.ready='true';
   }catch{delete canvas.dataset.ready;}
  }
  draw();timer=window.setInterval(draw,83);
  return()=>{window.clearInterval(timer);delete canvas.dataset.ready;};
 },[selectedId,source,playing,canPlay,portrait]);
 useEffect(()=>{if(!selectedId||preview||hidden||viewed.current.has(selectedId))return;viewed.current.add(selectedId);post('/view',{clipId:selectedId}).catch(()=>viewed.current.delete(selectedId));},[selectedId,preview,hidden]);
 function select(c){if(c.id===selectedId){setSelected(c.id);return;}setVideoFailed(null);setSelected(c.id);window.scrollTo({top:0,behavior:'smooth'});}
 function changeRatio(next){if(next===ratio)return;setVideoFailed(null);setRatio(next);setSelected(null);setCursor(null);}
 function request(){if(requireClient({type:'style',clip}))setModal({type:'style',clip});}
 function togglePlay(){if(!canPlay)return;setSelected(selectedId);if(playing){video.current?.pause();}else{video.current?.play().catch(()=>{});}}
 const ratioButtons=<div className="ratio-icons" role="group" aria-label="Content ratio">{[['portrait',Smartphone,'Portrait · 9:16'],['landscape',Monitor,'Landscape · 16:9']].map(([value,Icon,label])=><button key={value} type="button" className="icon-btn ratio-icon" aria-label={label} title={label} aria-pressed={ratio===value} onClick={()=>changeRatio(value)}><Icon size={19}/></button>)}</div>;
 const controls=<div className="preview-controls" role="group" aria-label="Preview controls">{clip&&<><button type="button" className="icon-btn" aria-label={manualClip?'Resume featured rotation':'Pause featured rotation'} title={manualClip?'Resume featured rotation':'Pause featured rotation'} aria-pressed={!!manualClip} disabled={reducedMotion} onClick={()=>{if(manualClip){setSelected(null);setCursor(null);}else setSelected(selectedId);}}><RotateCw size={19}/></button><IconButton icon={playing?Pause:Play} label={playing?'Pause preview':'Play preview'} disabled={!canPlay} onClick={togglePlay}/><button type="button" className="icon-btn" aria-label={muted?'Unmute preview':'Mute preview'} title={muted?'Unmute preview':'Mute preview'} aria-pressed={!muted} disabled={!canPlay} onClick={()=>{setSelected(selectedId);setMuted(v=>!v);}}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button>{actual==='client'&&!preview&&<FeaturedSave key={clip.id} clip={clip} open={pickerOpen} onOpenChange={open=>setSavePicker(open?clip.id:null)}/>}</>}{ratioButtons}</div>;
 return <section className="home" style={{'--clip-accent':tint}}>{!clip?<div className="page home-empty"><Empty title="No clips published in this format">Check back after a manager publishes an authorized clip.</Empty><Button onClick={()=>go('discover')}>Discover clips</Button>{controls}</div>:<>
  <div className={`hero ${portrait?'portrait':''}`}>
   <div className="hero-media"><div className="adaptive-tint" style={{backgroundColor:tint}}/>
    <div className="ambient-backdrop" key={`ambient-${clip.id}`} aria-hidden="true"><Cover clip={clip} loading="eager"/><canvas ref={ambient} className="ambient-frame" width={1} height={1}/></div>
    <div className={`${portrait?'portrait-stage':'landscape-stage'}${playing && canPlay?' is-playing':''}`} key={`stage-${clip.id}`} ref={stage}>
     <Cover clip={clip} className="cover" loading="eager"/>
     {canPlay&&<video ref={video} className={playing?'playing':''} muted={muted} playsInline loop preload="metadata" src={source} poster={safeUrl(clip.cover,{asset:true})} aria-label={`${clip.title} preview`} onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onError={()=>{setPlaying(false);setVideoFailed(source);}}/>}
    </div><div className="veil"/>
   </div>
   <div className="hero-content"><div className="flex wrap"><span className="pill">FEATURED EDIT</span><span className="pill">{portrait?'9:16':'16:9'}</span></div><h1>{clip.title}</h1><p className="description">{clip.description}</p><div className="hero-actions"><div className="editor-line"><Avatar name={name(clip.editorId)}/><div><strong>{name(clip.editorId)}</strong><div className="tiny muted">Video editor</div></div></div><Button icon={Play} variant="primary" onClick={()=>{video.current?.pause();setModal({type:'watch',clip});}}>Watch Clip</Button><Button icon={MessageSquare} disabled={!!preview} onClick={()=>{video.current?.pause();request();}}>Request This Style</Button></div></div>
   {portrait?<aside className="portrait-list swipe-clips" {...portraitSwipe} tabIndex={0} aria-label="Explore portrait clips, scroll to browse"><div className="flex between"><h2>Explore clips</h2><span className="tiny muted">{clips.length} edits</span></div>{clips.map(c=><ClipCard clip={c} key={c.id} selected={clip.id===c.id} onSelect={select}/>)}</aside>:<div className="hero-strip"><Carousel title="Explore featured clips" clips={clips} selected={clip.id} onSelect={select} saveOverlay={false}/></div>}
   {controls}
  </div>
  <div className="home-categories">{[...new Set(clips.map(c=>c.category))].map(category=><Carousel key={category} title={category} clips={clips.filter(c=>c.category===category)} selected={clip.id} onSelect={select}/>)}<div className="section flex between"><p>Find more editing styles in the cover-only Discover view.</p><Button onClick={()=>go('discover')}>Discover all clips</Button></div></div>
 </>}</section>;
}
export function Discover({saved=false}){const {publicClips,data,preview,name,setModal}=useCPMS();const [query,setQuery]=useState(''),[ratio,setRatio]=useState('all'),[category,setCategory]=useState('all'),[editor,setEditor]=useState('all');const source=newestPublished(saved?publicClips.filter(c=>!preview&&data.saved.includes(c.id)):publicClips);const clips=source.filter(c=>(ratio==='all'||c.ratio===ratio)&&(category==='all'||c.category===category)&&(editor==='all'||c.editorId===editor)&&`${c.title} ${c.category} ${name(c.editorId)}`.toLowerCase().includes(query.toLowerCase()));return <div className="page"><PageTitle title={saved?'Saved Clips':'Discover clips'} subtitle="Browse editing styles. Covers only — no autoplay."/><div className="toolbar discover-filters"><label className="searchbox"><Search size={18}/><input type="search" aria-label="Search clips" placeholder="Search clips, categories or editors…" value={query} onChange={e=>setQuery(e.target.value)}/></label><Segment label="Video ratio" value={ratio} onChange={setRatio} options={[[ 'all','All formats'],...ratios]}/><select className="input" aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All categories</option>{[...new Set(source.map(c=>c.category))].map(v=><option key={v}>{v}</option>)}</select><select className="input" aria-label="Editor" value={editor} onChange={e=>setEditor(e.target.value)}><option value="all">All editors</option>{[...new Set(source.map(c=>c.editorId))].map(v=><option key={v} value={v}>{name(v)}</option>)}</select></div>{clips.length?<div className="masonry">{clips.map(c=><ClipCard clip={c} masonry saveOverlay key={c.id} onSelect={clip=>setModal({type:'clip-preview',clip})}/>)}</div>:<Empty title="No matching clips">Try another format or search.</Empty>}</div>}
export function Editors(){const {data,publicClips,setModal,preview,requireClient}=useCPMS();const [search,setSearch]=useState('');return <div className="page"><PageTitle title="Explore editors" subtitle="Find an editor, browse their work or start a direct conversation."/><label className="searchbox"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search editors" aria-label="Search editors"/></label><div className="grid3 section">{data.editors.filter(e=>e.name.toLowerCase().includes(search.toLowerCase())).map(e=><Panel key={e.id} title={e.name} subtitle={data.user&&!preview?<Presence online={data.presence?.[e.id]===true}/>:"Video editor"} action={<Avatar name={e.name} online={data.user&&!preview?data.presence?.[e.id]===true:undefined}/>}><div className="grid2 profile-covers">{publicClips.filter(c=>c.editorId===e.id).slice(0,2).map(c=><ClipCard key={c.id} clip={c} saveOverlay onSelect={clip=>setModal({type:'clip-preview',clip})}/>)}</div><div className="flex wrap section"><Button icon={MessageSquare} disabled={!!preview} onClick={()=>{if(requireClient({type:'chat',editorId:e.id}))setModal({type:'chat-start',editorId:e.id});}}>Message Editor</Button></div></Panel>)}</div></div>}
export function CustomerProjects({kind='projects'}){const {projects,preview}=useCPMS();const filtered=kind==='requests'?projects.filter(p=>['requested','declined','pending'].includes(p.status)):kind==='reviews'?projects.filter(p=>['for_review','revision','client_approved','completed'].includes(p.status)):projects;const titles={projects:'My Projects',requests:'My Requests',reviews:'Reviews & Approvals'};return <div className="page"><PageTitle title={titles[kind]} subtitle={preview?'Customer preview does not display private customer records.':'Track the progress of your editing work.'}/><ProjectTable projects={filtered}/></div>}
