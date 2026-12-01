import {useEffect} from 'react';

const scrollingClass='cpms-scrolling';
const idleDelay=700;

export function useIdleScrollbars(){
 useEffect(()=>{
  const timers=new Map();

  function onScroll(event){
   const element=event.target===document?document.scrollingElement:event.target;
   if(!(element instanceof Element))return;

   element.classList.add(scrollingClass);
   window.clearTimeout(timers.get(element));
   timers.set(element,window.setTimeout(()=>{
    element.classList.remove(scrollingClass);
    timers.delete(element);
   },idleDelay));
  }

  document.addEventListener('scroll',onScroll,{capture:true,passive:true});
  return ()=>{
   document.removeEventListener('scroll',onScroll,true);
   for(const [element,timer] of timers){
    window.clearTimeout(timer);
    element.classList.remove(scrollingClass);
   }
  };
 },[]);
}
