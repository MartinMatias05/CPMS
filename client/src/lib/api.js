export class ApiError extends Error { constructor(message,status){super(message);this.status=status;} }
export async function api(path,{method='GET',data,signal}={}){
 const mutation=!['GET','HEAD'].includes(method);
 const response=await fetch(`/api${path}`,{method,credentials:'same-origin',signal,headers:mutation?{'Content-Type':'application/json','X-CPMS-Request':'1'}:{},...(mutation?{body:JSON.stringify(data??{})}:{})});
 const result=await response.json().catch(()=>({error:'The API did not return JSON. Check the backend connection.'}));
 if(!response.ok)throw new ApiError(result.error||'Request failed.',response.status);
 return result;
}
export const post=(path,data)=>api(path,{method:'POST',data});
export const patch=(path,data)=>api(path,{method:'PATCH',data});
export const pathId=id=>encodeURIComponent(id);
export function safeUrl(value,{asset=false}={}){if(typeof value!=='string')return undefined;if(asset&&/^\/api\/portfolio-media\/[a-f0-9]{48}\.(mp4|webm|jpg|png|webp)$/.test(value))return value;if(asset&&/^\/assets\/[a-z0-9_-]+\.(jpg|png|webp|mp4|webm)$/i.test(value))return value;try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:undefined;}catch{return undefined;}}
export const playable=v=>!!safeUrl(v,{asset:true})&&/\.(mp4|webm|ogg)(?:[?#]|$)/i.test(v);

export async function uploadPortfolioMedia(file,kind,onProgress=()=>{}){const allowed=kind==='video'?['video/mp4','video/webm']:['image/jpeg','image/png','image/webp'];const limit=(kind==='video'?200:10)*1024*1024;if(!(file instanceof File)||!allowed.includes(file.type)||!file.size||file.size>limit)throw new Error(`Select a supported ${kind} file within the size limit.`);return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/portfolio-media');xhr.timeout=310000;xhr.setRequestHeader('Content-Type',file.type);xhr.setRequestHeader('X-CPMS-Request','1');xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100));};xhr.onload=()=>{let result={};try{result=JSON.parse(xhr.responseText);}catch{}if(xhr.status>=200&&xhr.status<300&&result.url)resolve(result.url);else reject(new ApiError(result.error||'Media upload failed.',xhr.status));};xhr.onerror=()=>reject(new Error('Upload connection failed.'));xhr.ontimeout=()=>reject(new Error('Upload timed out.'));xhr.onabort=()=>reject(new Error('Upload cancelled.'));xhr.send(file);});}
