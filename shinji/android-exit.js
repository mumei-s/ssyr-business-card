(() => {
 'use strict';
 // Android's native close request is preferable to inserting history entries.
 if(!/Android/i.test(navigator.userAgent)&&navigator.userAgentData?.platform!=='Android')return;
 const marker='__ssyrExit20261226';
 let watcher=null,dialog=null,leaving=false,fallback=!('CloseWatcher' in window)||typeof window.CloseWatcher!=='function';
 let armed=null,atBase=false,hint=null;
 const stateObject=()=>history.state&&typeof history.state==='object'?history.state:{};
 const hasPendingRoute=()=>!!location.hash||!!history.state?.chatInvite||!!history.state?.chatTransfer;
 const canGoBack=()=>typeof window.navigation?.canGoBack==='boolean'?window.navigation.canGoBack:history.length>1;
 function hasDraft(){
   return ['chat-body','message-body','new-chat-body'].some(id=>{const field=document.getElementById(id);return field&&field.getClientRects().length&&field.value.trim()})||
     ['chat-attachment-file','attachment-file'].some(id=>document.getElementById(id)?.files?.length);
 }
 function button(text,kind){const b=document.createElement('button');b.type='button';b.className=kind;b.textContent=text;return b}
 function showExitHint(){
   if(document.hidden)return;
   hint=document.createElement('p');hint.className='feedback ssyr-exit-hint';hint.setAttribute('role','status');
   hint.textContent='もう一度戻るボタンを押すと終了できます。';
   (document.querySelector('main')||document.body).prepend(hint);
 }
 function leave(){
   leaving=true;
   watcher?.destroy();watcher=null;
   const previous=atBase&&armed?armed.canBack:canGoBack();
   armed=null;atBase=false;
   if(previous){history.back();setTimeout(()=>{if(leaving&&!document.hidden&&!hint)showExitHint()},600)}
   else {try{window.close()}catch{}setTimeout(()=>{if(leaving&&!document.hidden&&!hint)showExitHint()},250)}
 }
 function showConfirm(){
   if(leaving||dialog?.open)return;
   if(document.querySelector('dialog[open]')){return;}
   const d=document.createElement('dialog');d.id='ssyr-exit-confirm';d.className='sent-edit-dialog exit-confirm-dialog';
   const title=document.createElement('h3');title.id='ssyr-exit-confirm-title';title.textContent='終了しますか？';d.setAttribute('aria-labelledby',title.id);
   const note=document.createElement('p');note.textContent=hasDraft()?'未送信の文章や添付は消える場合があります。':'ログイン状態や保存済みの会話はそのままです。';
   const actions=document.createElement('div');actions.className='sent-edit-actions';
   const cancel=button('キャンセル','button primary'),exit=button('終了','button subtle');
   actions.append(cancel,exit);d.append(title,note,actions);document.body.append(d);dialog=d;
   cancel.addEventListener('click',()=>d.close('cancel'));
   exit.addEventListener('click',()=>d.close('exit'));
   d.addEventListener('cancel',event=>{event.preventDefault();d.close('cancel')});
   d.addEventListener('close',()=>{const choice=d.returnValue;dialog=null;d.remove();if(choice==='exit')leave();else if(fallback){if(atBase&&armed){try{history.pushState({...stateObject(),[marker]:{...armed,kind:'top'}},'',location.href);atBase=false}catch{}}}else activateWatcher();},{once:true});
   try{d.showModal();cancel.focus()}catch{dialog=null;d.remove();if(window.confirm('終了しますか？'))leave();else if(!fallback)activateWatcher()}
 }
 function activateWatcher(){
   if(fallback||watcher||leaving||dialog?.open||document.hidden)return;
   try{
     const current=new CloseWatcher();watcher=current;
     current.addEventListener('close',()=>{if(watcher===current)watcher=null;showConfirm()},{once:true});
   }catch{fallback=true}
 }
 function armHistory(){
   if(!fallback||leaving||dialog?.open||hasPendingRoute()||document.querySelector('dialog[open]'))return;
   const saved=stateObject()[marker];
   if(saved?.kind==='top'&&saved.url===location.href){armed={id:saved.id,url:saved.url,canBack:saved.canBack};atBase=false;return}
   if(armed)return;
   const item={id:Math.random().toString(36).slice(2),url:location.href,canBack:canGoBack()};
   try{
     const state=stateObject();
     history.replaceState({...state,[marker]:{...item,kind:'base'}},'',location.href);
     history.pushState({...state,[marker]:{...item,kind:'top'}},'',location.href);
     armed=item;atBase=false;
   }catch{}
 }
 function onInteraction(event){
   if(!event.isTrusted||dialog?.open)return;
   if(leaving){leaving=false;hint?.remove();hint=null}
   if(fallback)armHistory();else activateWatcher();
 }
 document.addEventListener('click',onInteraction,true);
 document.addEventListener('keydown',onInteraction,true);
 window.addEventListener('popstate',event=>{
   if(!fallback||leaving||!armed)return;
   const state=event.state?.[marker];
   if(state?.kind==='base'&&state.id===armed.id&&location.href===armed.url){atBase=true;showConfirm()}
   else if(state?.kind==='top'&&state.id===armed.id)atBase=false;
 });
 window.addEventListener('pagehide',()=>{watcher?.destroy();watcher=null});
 window.addEventListener('pageshow',event=>{if(event.persisted){leaving=false;hint?.remove();hint=null}if(!fallback)activateWatcher()});
 if(fallback){const saved=stateObject()[marker];if(saved?.kind==='top'&&saved.url===location.href){armed={id:saved.id,url:saved.url,canBack:saved.canBack}}}else activateWatcher();
})();