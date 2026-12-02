import {useEffect,useState} from 'react';
import {safeUrl} from './api';
// Canvas sampling happens only in the browser. Cross-origin covers must permit CORS.
// If they do not, the manager-selected tint is retained; the original video is never recolored.
export function useClipTint(clip){
 const fallback=/^#[0-9a-f]{6}$/i.test(clip?.accent||'')?clip.accent:'#222222';
 const cover=safeUrl(clip?.cover,{asset:true});const [sample,setSample]=useState(null);
 useEffect(()=>{if(!cover)return;let alive=true;const image=new window.Image();image.crossOrigin='anonymous';image.onload=()=>{if(!alive)return;try{const canvas=document.createElement('canvas');canvas.width=32;canvas.height=18;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,32,18);const pixels=ctx.getImageData(0,0,32,18).data;const colors=new Map();for(let i=0;i<pixels.length;i+=4){const [r,g,b,a]=pixels.slice(i,i+4);const brightness=(r+g+b)/3;const chroma=Math.max(r,g,b)-Math.min(r,g,b);if(a<200||brightness<18||brightness>230||chroma<12)continue;const k=[r,g,b].map(c=>Math.floor(c/32)).join(',');const existing=colors.get(k)||{weight:0,r:0,g:0,b:0};const w=1+chroma/110;existing.weight+=w;existing.r+=r*w;existing.g+=g*w;existing.b+=b*w;colors.set(k,existing);}const best=[...colors.values()].sort((a,b)=>b.weight-a.weight)[0];if(best&&alive){const rgb=[best.r,best.g,best.b].map(v=>Math.round(Math.max(9,Math.min(92,v/best.weight*.48))).toString(16).padStart(2,'0'));setSample({cover,color:'#'+rgb.join('')});}}catch{/* Canvas may be unavailable or the image may restrict cross-origin pixels. */}};image.onerror=()=>{};image.src=cover;return()=>{alive=false;image.onload=null;image.onerror=null;};},[cover]);
return sample && sample.cover === cover ? sample.color : fallback;
}
