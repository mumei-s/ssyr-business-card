/* Shared scroll behavior for the SHINJI recipient and owner chat. */
(() => {
 'use strict';
 const innerScroll=root=>/^(auto|scroll)$/.test(getComputedStyle(root).overflowY);
 const capture=root=>{
   const r=root.getBoundingClientRect(), inner=innerScroll(root);
   const top=Math.max(0,r.top),bottom=Math.min(window.innerHeight,r.bottom);
   const anchor=[...root.children].find(n=>n.dataset.messageId&&n.getBoundingClientRect().bottom>top&&n.getBoundingClientRect().top<bottom);
   return {inner,scrollTop:root.scrollTop,atEnd:inner&&root.scrollHeight-root.clientHeight-root.scrollTop<=72,
     initial:!root.querySelector('.bubble'),anchor:anchor?.dataset.messageId,anchorTop:anchor?.getBoundingClientRect().top};
 };
 function restore(root,s,{reset=false,oldPage=false}={}){
   if(root.hidden)return;
   const inner=innerScroll(root);
   if(reset||s.initial){if(inner)root.scrollTop=oldPage?0:root.scrollHeight;return;}
   if(inner&&s.inner&&s.atEnd&&!oldPage){root.scrollTop=root.scrollHeight;return;}
   const anchor=[...root.children].find(n=>s.anchor&&n.dataset.messageId===s.anchor);
   if(anchor&&Number.isFinite(s.anchorTop)){
     const delta=anchor.getBoundingClientRect().top-s.anchorTop;
     if(Math.abs(delta)>1){if(inner)root.scrollTop+=delta;else window.scrollBy({top:delta,behavior:'instant'});}
   }else if(inner&&s.inner)root.scrollTop=s.scrollTop;
 }
 function latest(root){
   if(root.hidden||!root.lastElementChild)return;
   if(innerScroll(root)){root.scrollTop=root.scrollHeight;root.scrollIntoView({block:'nearest',behavior:'instant'});}
   else root.lastElementChild.scrollIntoView({block:'end',behavior:'instant'});
 }
 // Inline only this already-public, same-origin test clip. Private gift routes are handled separately.
 const mediaBase=new URL('./',document.currentScript.src);
 const sample='https://mumei-s.github.io/ssyr-business-card/shinji/field-film.mp4';
 function appendSample(body,content){
   if(typeof content!=='string'||!(content===sample||content.endsWith('\n'+sample)))return false;
   body.textContent=content.slice(0,content.length-sample.length).trimEnd();
   const video=document.createElement('video');
   video.className='chat-inline-video';video.controls=true;video.playsInline=true;video.preload='none';
   video.poster=new URL('field-poster.webp',mediaBase).href;
   video.src=new URL('field-film.mp4',mediaBase).href;video.setAttribute('aria-label','確認用の事業紹介動画');
   body.append(video);
   return true;
 }
 window.SSYRChatLayout={capture,restore,latest,appendSample};
})();
