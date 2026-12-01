export const FEATURED_INTERVAL_MS=15000;
export function newestPublished(clips){
 const time=c=>Date.parse(c.publishedAt||c.createdAt)||0;
 return [...clips].sort((a,b)=>time(b)-time(a)||String(a.id).localeCompare(String(b.id)));
}
export const newestKey=clips=>clips.length?JSON.stringify([clips[0].id,clips[0].publishedAt||clips[0].createdAt||'']):'';
export function currentFeatured(clips,cursor){
 return (cursor?.key===newestKey(clips)&&clips.find(c=>c.id===cursor.id))||clips[0];
}
export function nextFeatured(clips,currentId){
 if(!clips.length)return null;
 const index=clips.findIndex(c=>c.id===currentId);
 return {key:newestKey(clips),id:clips[(index+1)%clips.length].id};
}
