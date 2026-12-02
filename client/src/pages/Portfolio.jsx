import React,{useState,useRef} from 'react';
import {Plus,Film} from 'lucide-react';
import {useCPMS,dateFmt} from '../lib/context';
import {pathId,uploadPortfolioMedia} from '../lib/api';
import {Button,Panel,PageTitle,Empty,Cover,Field,Form,Modal,ExternalLink} from '../components/UI';
import './editor-workspace.css';
const label=c=>({pending:'Awaiting approval',approved:'Approved',rejected:'Rejected'})[c.reviewStatus]||c.status;

function MediaChoice({kind,label,enabled,progress,onSelectionChange}){
 const [mode,setMode]=useState(enabled?'file':'link');
 const video=kind==='video';
 return <div className="stack">
  <Field label={label}><select value={mode} onChange={e=>{setMode(e.target.value);onSelectionChange(kind);}}>
   {enabled&&<option value="file">Upload {video?'video':'cover'}</option>}
   <option value="link">Use HTTPS link</option>
  </select></Field>
  {mode==='file'?<>
   <Field key="file" label={video?'MP4 or WebM · max 200 MiB':'JPEG, PNG or WebP · max 20 MiB'} name={kind+'File'}
    type="file" accept={video?'video/mp4,video/webm':'image/jpeg,image/png,image/webp'}
    onChange={()=>onSelectionChange(kind)} required/>
   {progress!==undefined&&<div className="portfolio-upload-progress">
    <div className="flex between smalltext"><span>{label} upload</span><span>{progress}%</span></div>
    <progress aria-label={label+' upload progress'} value={progress} max={100}/>
   </div>}
  </>:<Field key="link" label={label+' HTTPS link'} name={kind} type="url" required placeholder="https://…"/>}
 </div>;
}

function PortfolioSubmission({uploadMode,onClose}){
 const {mutate}=useCPMS();
 const uploading=useRef(false),completed=useRef({});
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState({});
 const updateProgress=(kind,value)=>setProgress(previous=>({...previous,[kind]:value}));

 function resetSelection(kind){
  delete completed.current[kind];
  updateProgress(kind,undefined);
 }

 async function uploadFile(file,kind){
  const previous=completed.current[kind];
  if(previous){updateProgress(kind,100);return previous;}
  const url=await uploadPortfolioMedia(file,kind==='video'?'video':'image',value=>updateProgress(kind,value),uploadMode);
  completed.current[kind]=url;
  return url;
 }

 async function submit({videoFile,coverFile,video:videoLink,cover:coverLink,rights,...fields}){
  if(uploading.current)return;
  uploading.current=true;
  setBusy(true);
  setProgress({video:videoFile?0:undefined,cover:coverFile?0:undefined});
  try{
   const video=videoFile?await uploadFile(videoFile,'video'):videoLink;
   const cover=coverFile?await uploadFile(coverFile,'cover'):coverLink;
   const result=await mutate('/portfolio','POST',{...fields,video,cover,rights:rights==='on'},{close:false,message:'Portfolio submitted for review.'});
   if(result)onClose();
  }finally{
   uploading.current=false;
   setBusy(false);
  }
 }

 return <Modal title="Submit independent portfolio work" subtitle="Both Manager and Admin will receive a review notification."
  onClose={()=>{if(!uploading.current)onClose();}}>
  <Form submit={busy?'Submitting…':'Submit for approval'} onSubmit={submit} disabled={busy}>
   <fieldset className="stack portfolio-submission-fields" disabled={busy}>
    <Field label="Title" name="title" required maxLength={100}/>
    <Field label="Description" name="description" textarea maxLength={1000}/>
    <Field label="Category" name="category" required maxLength={60}/>
    <Field label="Format"><select name="ratio"><option value="landscape">Landscape 16:9</option><option value="portrait">Portrait 9:16</option></select></Field>
    <MediaChoice kind="video" label="Video" enabled={!!uploadMode} progress={progress.video} onSelectionChange={resetSelection}/>
    <MediaChoice kind="cover" label="Cover" enabled={!!uploadMode} progress={progress.cover} onSelectionChange={resetSelection}/>
    {uploadMode==='temporary'&&<p className="smalltext">Local uploads are temporary and reset when the backend restarts.</p>}
    <label className="flex"><input name="rights" type="checkbox" required/> I own or have permission to publicly showcase this work.</label>
   </fieldset>
   {busy&&<p role="status" className="smalltext">Keep this form open while CPMS uploads and submits your work.</p>}
  </Form>
 </Modal>;
}

export function Portfolio(){
 const {data,projects,preview,setModal,go}=useCPMS();
 const [adding,setAdding]=useState(false);
 const uploadMode=data.mediaUploadMode??(data.mediaUploads?'temporary':null);
 const clips=data.clips.filter(c=>preview||c.editorId===data.user.id);
 const finished=projects.filter(p=>p.status==='completed'&&(preview||p.editorId===data.user.id));
 return <div className="page editor-portfolio">
  <PageTitle title="My Portfolio" subtitle="Completed client work and your own creative projects.">
   {!preview&&<Button icon={Plus} variant="primary" onClick={()=>setAdding(true)}>Submit Own Work</Button>}
  </PageTitle>
  <Panel title="Creative work & published clips" subtitle="Independent submissions require Manager or Admin approval.">
   {clips.length?<div className="portfolio-grid">{clips.map(c=><article key={c.id} className="portfolio-item">
    <button type="button" className="portfolio-cover" onClick={()=>setModal({type:'clip-preview',clip:c})}><Cover clip={c}/></button>
    <div className="flex between wrap"><strong>{c.title}</strong><span className="pill">{label(c)}</span></div>
    <p className="tiny">{c.independent?'Independent work':'Showcase clip'} · {c.category} · {c.ratio==='portrait'?'9:16':'16:9'}</p>
    {c.reviewNote&&<p className="smalltext">Review: {c.reviewNote}</p>}
   </article>)}</div>:<Empty title="No portfolio clips yet"/>}
  </Panel>
  <div className="section"><Panel title="Completed client projects" subtitle="Private work stays private unless the customer authorizes publication.">
   {finished.length?finished.map(p=><div className="list-row" key={p.id}><Film size={20}/>
    <div className="maintext"><strong>{p.title}</strong><p>{p.publicationConsent?'Publication authorized':'Private completed work'} · {dateFmt(p.confirmedAt)}</p></div>
    <Button onClick={()=>go('project',p.id)}>View Project</Button>
   </div>):<Empty title="No completed client projects"/>}
  </Panel></div>
  {adding&&!preview&&<PortfolioSubmission uploadMode={uploadMode} onClose={()=>setAdding(false)}/>}
 </div>;
}

export function PortfolioReview(){const {data,preview,mutate,name,setModal}=useCPMS();const [rejecting,setRejecting]=useState(null);const pending=data.clips.filter(c=>c.independent&&c.reviewStatus==='pending');return <Panel title="Independent Portfolio Approvals" subtitle="Either Manager or Admin can review. Approval publishes the clip to the customer showcase.">{pending.length?pending.map(c=><div className="list-row wrap" key={c.id}><div className="maintext"><strong>{c.title}</strong><p>{name(c.editorId)} · {c.category}</p><ExternalLink url={c.video}>Review video</ExternalLink> · <ExternalLink url={c.cover}>Review cover</ExternalLink></div>{!preview&&<><Button onClick={()=>setRejecting(c)}>Reject</Button><Button variant="primary" onClick={()=>setModal({type:'confirm',title:'Approve and publish this portfolio clip?',text:'Confirm the work is appropriate and authorized for the customer showcase.',action:()=>mutate(`/portfolio/${pathId(c.id)}`,'PATCH',{action:'approve'},{message:'Portfolio approved and published.'})})}>Approve & Publish</Button></>}</div>):<Empty title="No pending portfolio approvals"/>}{rejecting&&<Modal title="Reject portfolio submission" onClose={()=>setRejecting(null)}><Form submit="Reject submission" onSubmit={async b=>{await mutate(`/portfolio/${pathId(rejecting.id)}`,'PATCH',{action:'reject',note:b.note},{close:false,message:'Portfolio rejected.'});setRejecting(null);}}><Field label="Reason" name="note" textarea required maxLength={1000}/></Form></Modal>}</Panel>}
