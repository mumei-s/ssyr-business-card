(() => {
 'use strict';
 const button=document.getElementById('share-card'),status=document.getElementById('share-card-status');
 if(!button||!status)return;
 const card=new URL('./',document.currentScript.src);card.search='';card.hash='';
 const payload={title:"S's-YR ｜ SHINJIの仕事名刺",url:card.href};
 button.addEventListener('click',async()=>{
   status.hidden=true;
   if(typeof navigator.share==='function'){
     try{await navigator.share(payload);return}catch(e){if(e.name==='AbortError')return;status.textContent='共有画面を開けません。';status.hidden=false;return}
   }
   try{await navigator.clipboard.writeText(payload.url);status.textContent='公開名刺のURLをコピーしました。'}catch{status.textContent=payload.url}
   status.hidden=false;
 });
})();