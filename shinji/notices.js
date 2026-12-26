(() => {
 'use strict';
 const N=window.SSYRNotice,{$,el,feedback}=N,L=window.SSYRChatLayout;
 let device=N.getDevice(),contact=null,worker=null,key=null,busy=false,initial=false,pending=null,inviteCode='',lastSignature='',quietBusy=false,revision=0,preparing=false;
 let localBinding='',subscriptionCheck=0,pendingRepair=null;
 let threadChoices=[];
 let messageCount=null,writing=false,giftReceipt=false,claimCleaning=false;
 // Existing dedicated QR links (share-2) open as gifts; the original common card does not.
 function isGiftInvite(){return !!inviteCode&&new URLSearchParams(location.search).get('v')==='share-2';}
 let noticeRoute=null,displayedNotice='',noticeAcknowledged=false,deferredNavigation=false;
 const drafts=new Map(), messageBodyKeys=new WeakMap();
 let chatAttachment=null,resumeChoices=[],transferCode='';
 const resumeKey='ssyr-shinji-recovery-v1';
 function recoveryList(){try{const a=JSON.parse(localStorage.getItem(resumeKey)||'[]');return Array.isArray(a)?a.filter(x=>N.validToken(x.device)&&N.validThreadId(x.id)&&Number.isFinite(x.time)):[]}catch{return []}}
 function saveRecovery(id,secret){if(!N.validThreadId(id)||!N.validToken(secret))throw Error('元の端末を確認してください。');const list=recoveryList().filter(x=>x.id!==id);localStorage.setItem(resumeKey,JSON.stringify([...list,{id,device:secret,time:Date.now()}].slice(-100)))}
 function forgetRecovery(id){try{localStorage.setItem(resumeKey,JSON.stringify(recoveryList().filter(x=>x.id!==id)))}catch{}}
 function renderRecovery(){
   const panel=$('resume-panel');if(!panel)return;const choices=recoveryList().filter(x=>x.device!==device&&!N.getThreads().some(t=>t.device===x.device));
   if(choices.map(x=>x.id).join()!==resumeChoices.map(x=>x.id).join()){
     resumeChoices=choices;$('resume-select').replaceChildren(...choices.map(x=>{const option=el('option','以前の会話 '+N.date(new Date(x.time).toISOString()));option.value=x.id;return option}));
   }
   panel.hidden=!choices.length||!!inviteCode||!!transferCode||!initial;$('resume-picker').hidden=choices.length<2;$('resume-chat').disabled=busy||!choices.length;
   const anchor=contact?$('messages'):$('claim-panel');
   if(contact){if(anchor.nextElementSibling!==panel)anchor.after(panel)}else if(anchor.previousElementSibling!==panel)anchor.before(panel);
 }
 function clearChatAttachment(){chatAttachment=null;if($('chat-attachment-file'))$('chat-attachment-file').value='';if($('chat-attachment-summary'))$('chat-attachment-summary').textContent='';if($('chat-attachment-clear'))$('chat-attachment-clear').hidden=true;$('chat-body').required=true}
 function chooseChatAttachment(){
   const f=$('chat-attachment-file').files?.[0];chatAttachment=null;pending=null;$('chat-attachment-summary').textContent='';$('chat-attachment-clear').hidden=true;$('chat-body').required=true;if(!f)return;
   if(!contact||!N.validToken(device)||!['image/jpeg','image/png','image/webp','video/mp4','application/pdf'].includes(f.type)||!f.size||f.size>5*1024*1024){clearChatAttachment();feedback('画像・MP4・PDF（5 MiBまで）を選択してください。',true);return}
   chatAttachment=f;$('chat-attachment-clear').hidden=false;$('chat-body').required=false;$('chat-attachment-summary').textContent=f.name+'（'+(f.size/1024/1024).toFixed(2)+' MiB）';writing=true;renderComposer();
 }
 const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const supported=N.pushSupported;
 let inspectedInvite='',inviteIsNew=false;
 function showInitialPushChoice(privateInvite){
   const invited=inviteCode||N.inviteFrom($('invite').value);
   const saved=N.getThreads();
   if(inspectedInvite!==invited){
     inspectedInvite=invited;inviteIsNew=!saved.length;
     if(invited&&saved.length){
       void N.deviceForInvite(invited,false).then(token=>{
         if(inspectedInvite===invited){inviteIsNew=!N.getThreads().some(t=>t.device===token);render()}
       }).catch(()=>{});
     }
   }
   $('claim-private-choice').hidden=privateInvite?!invited||!inviteIsNew:!!contact||!!saved.length;
   N.privateChoice($('claim-private-default'),$('claim-private-default-status'));
 }
 function defaultPermission(){
   return !$('claim-private-choice').hidden&&$('claim-private-default').checked&&!$('claim-private-default').disabled
     ? N.requestPushPermission():null;
 }
 function render(refreshGame=false){
   document.body.classList.toggle('linked-chat',!!contact&&!inviteCode&&!transferCode);
   $('claim-panel').hidden=(!inviteCode&&!transferCode&&!!contact)||!initial;
   $('settings-panel').hidden=!initial||!!inviteCode||!!transferCode;$('messages').hidden=!initial||!!inviteCode||!!transferCode;
   const gift=!transferCode&&isGiftInvite();
   $('gift-mark').hidden=!gift;
   $('claim-panel').classList.toggle('gift-entry',gift);
   $('claim-title').textContent=transferCode?'端末を引き継ぐ':gift?'プレゼントが届いています':inviteCode?'個別チャットへの招待':'SHINJIとの個別チャット';
   $('claim-info').textContent=transferCode?'この端末に以前の会話を移します。完了後は旧端末から開けなくなります。':gift?'SHINJIからのお届けものです。受け取った後は、感想やお礼を返信することもできます。':inviteCode?'「チャットを開く」を押すと、相手からのメッセージを読めます。':'連絡を受け取りたい方は、下のボタンを押してください。メッセージの送信やメールアドレスの入力は不要です。';
   $('entry-heading').textContent=transferCode?'機種変更':gift?'SHINJIからのお届けもの':giftReceipt?'プレゼントを受け取りました':"S's-YR チャット";
   $('entry-eyebrow').textContent=gift||giftReceipt?'A GIFT FROM SHINJI':'PRIVATE CORRESPONDENCE';
   $('entry-description').textContent=gift?'メールアドレスやアカウント登録は不要です。':giftReceipt?'感想やお礼は下から返信できます。':'メールアドレス不要のチャット';
   $('claim-notification-caption').textContent='個別チャットの新着通知を受け取る';
   document.title=gift||giftReceipt?"プレゼント | S's-YR":"チャット | S's-YR";
   const privateInvite=!!(transferCode||inviteCode||$('invite').value.trim());
   const gameRecipient=initial&&!busy&&!privateInvite&&!document.hidden&&N.validThreadId(contact?.id)&&N.validToken(device)?device:'';
   void window.SSYRChatGame?.setRecipient(gameRecipient,refreshGame===true);
   showInitialPushChoice(privateInvite);if(transferCode)$('claim-private-choice').hidden=true;
   $('visitor-name-label').hidden=privateInvite;$('visitor-name').required=!privateInvite;
   $('invite-options').hidden=!!inviteCode||!!transferCode;$('dismiss-invite').hidden=!inviteCode&&!transferCode;
   const saved=N.getThreads().map(t=>t.device);
   if(saved.join()!==threadChoices.join()){
     threadChoices=saved;
     $('thread-select').replaceChildren(...saved.map((_,i)=>{const option=el('option','チャット '+(i+1));option.value=String(i);return option}));
   }
   $('thread-picker').hidden=claimCleaning||!saved.length||(saved.length===1&&saved[0]===device);
   $('thread-select').value=String(saved.indexOf(device));$('thread-select').disabled=busy;
   const permission=supported?Notification.permission:'';
   const registered=!!contact?.enabled&&!!localBinding&&contact.pushBinding===localBinding&&permission==='granted';
   const needsRepair=!!contact?.enabled&&!registered;
   $('notice-state').textContent=registered?'通知 ON':needsRepair?'通知 要確認':'通知 OFF';
   $('notice-state').classList.toggle('on',registered);
   if(!busy)$('news').checked=!!contact?.muumeiNews;
   const guide=!supported?(ios?'Safariで名刺をホーム画面に追加し、そのアイコンから開いてください。':'端末通知に対応したブラウザで名刺を開いてください。'):
     permission==='denied'?'このサイトの通知がブロックされています。ブラウザのサイト設定で通知を許可してから、名刺に戻ってください。':
     preparing?'通知を準備しています…':!worker?'「通知をONにする」または「通知を再設定」を押して、この端末の登録を確認してください。':
     needsRepair?'保存された通知設定と、この端末の登録が一致していません。「通知を再設定」で登録し直せます。':'';
   $('device-guide').hidden=!guide;
   $('device-guide').textContent=guide;
   $('push-guide').textContent=registered?'このチャットの新着だけを端末に通知します。':!supported||permission==='denied'?'新着はこの名刺からも確認できます。':'このチャットの新着だけを端末に通知できます。';
   $('enable').disabled=busy||!supported||preparing||registered||permission==='denied';
   $('enable').textContent=contact?.enabled&&!registered?'再設定':'ONにする';
   $('enable').hidden=registered||!supported||permission==='denied';
   $('stop').hidden=!contact?.enabled;
   $('test').disabled=busy||!registered;
   $('stop').disabled=busy||!contact?.enabled;
   $('disconnect').hidden=!contact||!!noticeRoute;if($('transfer-start')){$('transfer-start').hidden=!contact||!!noticeRoute||!!transferCode;$('transfer-start').disabled=busy||!contact}
    $('disconnect').disabled=busy||!contact;
   $('refresh').disabled=busy;$('news').disabled=busy;
   $('chat-send').disabled=busy;$('claim-button').disabled=busy;
   if($('chat-attachment-panel')){$('chat-attachment-panel').hidden=!contact;$('chat-attachment-file').disabled=busy||!contact;$('chat-attachment-clear').disabled=busy;$('chat-attachment-trigger').setAttribute('aria-disabled',String(busy||!contact));}if($('ios-install-warning'))$('ios-install-warning').hidden=!ios;renderRecovery();
   for(const button of $('message-list').querySelectorAll('.message-delete,.sent-edit-button'))button.disabled=busy;
   $('claim-button').textContent=transferCode?'この端末に引き継ぐ':gift?'プレゼントを受け取る':inviteCode||$('invite').value.trim()?'チャットを開く':'SHINJIからの連絡を受け取る';
   renderComposer();
 }
 function renderComposer(){
   const acceptedEmpty=!!contact&&messageCount===0&&!displayedNotice;
   const optional=acceptedEmpty&&!writing&&!$('chat-body').value&&!chatAttachment;
   $('chat-accepted').hidden=!acceptedEmpty;
   $('message-list').hidden=!messageCount;
   $('chat-latest').hidden=!messageCount;
   $('chat-compose-open').hidden=!optional;
   $('chat-form').hidden=optional||(N.validToken(device)&&(!contact||messageCount===null));
 }
 function recipientEditButton(m,bound,thread){
   const button=el('button','編集','button sent-edit-button');button.type='button';
   button.addEventListener('click',()=>{
     const current=()=>device===bound&&contact?.id===thread;if(busy||!current())return;
     const dialog=document.createElement('dialog');dialog.className='sent-edit-dialog';
     const label=el('label','送信済みメッセージを編集');const input=document.createElement('textarea');input.className='sent-edit-input';input.rows=4;input.maxLength=2000;input.value=m.attachment_name&&m.body==='添付ファイル'?'':m.body;label.append(input);dialog.append(label);
     const actions=el('div',undefined,'sent-edit-actions'),cancel=el('button','キャンセル','button'),save=el('button','保存','button primary');cancel.type=save.type='button';actions.append(cancel,save);dialog.append(actions);
     document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});cancel.addEventListener('click',()=>dialog.close());
     save.addEventListener('click',()=>void run(async()=>{if(!current()||(!input.value.trim()&&!m.attachment_name))throw Error('本文・会話をご確認ください。');await N.call('chat-edit',{device:bound,id:m.id,body:input.value,expectedEditedAt:m.edited_at||null});dialog.close();await refresh();feedback('本文を編集しました。')}));
     dialog.showModal();input.focus();
   });return button;
 }
 function badge(count){const label=$('chat-unread');label.hidden=!count;label.textContent=count?'未読 '+count+'件':'';window.dispatchEvent(new Event('ssyr-chat-unread-changed'))}
 // Read receipts are sent only for messages whose end is actually visible.
 const readInFlight=new Set(),readConfirmed=new Set(),readRetryAfter=new Map();
 let readFrame=0;
 const readObserver='IntersectionObserver' in window?new IntersectionObserver(()=>queueVisibleReads(),{threshold:[0,0.9,1]}):null;
 function endIsVisible(node){
   const r=node.getBoundingClientRect(),list=$('message-list').getBoundingClientRect();
   const top=Math.max(r.top,list.top,0),bottom=Math.min(r.bottom,list.bottom,window.innerHeight);
   return r.height>0&&r.width>0&&bottom-top>=r.height*0.9&&r.right>0&&r.left<window.innerWidth;
 }
 function queueVisibleReads(){
   if(readFrame||document.visibilityState!=='visible')return;
   readFrame=requestAnimationFrame(()=>{readFrame=0;void acknowledgeVisibleReads()});
 }
 async function acknowledgeVisibleReads(){
   if(document.visibilityState!=='visible'||inviteCode||transferCode||noticeRoute||!contact||!N.validToken(device)||$('messages').hidden)return;
   const secret=device,root=$('message-list'),now=Date.now(),jobs=[];
   for(const node of root.querySelectorAll('[data-auto-read]')){
     const id=node.dataset.autoRead,stamp=secret+':'+id;
     if(!node.isConnected||node.dataset.readDevice!==secret||!endIsVisible(node)||readInFlight.has(stamp)||(readRetryAfter.get(stamp)||0)>now)continue;
     if(readConfirmed.has(stamp)){delete node.dataset.autoRead;readObserver?.unobserve(node);continue}
     if(jobs.length>=4)break;
     readInFlight.add(stamp);
     jobs.push((async()=>{try{
       const result=await N.call('read',{device:secret,id});
       if(result?.ok!==true)throw Error('read receipt not confirmed');
       readConfirmed.add(stamp);readRetryAfter.delete(stamp);
       if(device===secret){for(const current of root.querySelectorAll('[data-auto-read]'))if(current.dataset.readDevice===secret&&current.dataset.autoRead===id){delete current.dataset.autoRead;readObserver?.unobserve(current)}}
     }catch{readRetryAfter.set(stamp,Date.now()+15000)}finally{readInFlight.delete(stamp)}})());
   }
   if(jobs.length){await Promise.all(jobs);if(device===secret){badge(root.querySelectorAll('[data-auto-read]').length);queueVisibleReads()}}
 }
 // Scroll, focus and resize also cover older browsers without IntersectionObserver.
 $('message-list').addEventListener('scroll',queueVisibleReads,{passive:true});
 window.addEventListener('scroll',queueVisibleReads,{passive:true});
 window.addEventListener('resize',queueVisibleReads,{passive:true});
 window.addEventListener('focus',queueVisibleReads);
 document.addEventListener('visibilitychange',queueVisibleReads);
 $('chat-latest').addEventListener('click',()=>{L.latest($('message-list'));queueVisibleReads()});
 function renderMessages(messages){
   const signature=JSON.stringify(messages);
   if(signature===lastSignature){queueVisibleReads();return;}
   const root=$('message-list'),position=L.capture(root),thread=contact?.id||'',reset=root.dataset.thread!==thread;
   lastSignature=signature;messageCount=messages.length;renderComposer();
   readObserver?.disconnect();
   const old=reset?new Map():new Map([...root.children].map(node=>[node.dataset.messageId,node]));
   if(reset)root.replaceChildren();
   root.dataset.thread=thread;
   const kept=new Set();
   let cursor=root.firstElementChild;
   for(const m of [...messages].reverse()){
     const mine=m.direction==='inbound',id=String(m.id||''),key=JSON.stringify([m.direction,m.title,m.body,m.attachment_name,m.attachment_mime,m.attachment_bytes]);
     let article=id?old.get(id):null;
     if(!article||messageBodyKeys.get(article)!==key){
       article=el('article',undefined,'bubble '+(mine?'mine':'theirs'));
       article.dataset.messageId=id;messageBodyKeys.set(article,key);
       article.append(el('span',mine?'自分':'SHINJI','bubble-name'));
       if(m.title&&m.title!=='チャット')article.append(el('h3',m.title));
       const body=el('p',m.body,'message-body');
       // Retain the original private gift link rule; it is separate from this public sample.
       const gift=!mine&&typeof m.body==='string'&&m.body.match(/(?:^|\n)(https:\/\/mumei-s\.github\.io\/ssyr-business-card\/shinji\/gift-20261225\/#k=[a-f0-9]{64})$/);
       if(gift){
         body.textContent=m.body.slice(0,gift.index).trimEnd();
         const link=el('a','🎁 クリスマスカードを見る','button primary');
         link.href=gift[1];link.rel='noreferrer';link.referrerPolicy='no-referrer';
         body.append(document.createElement('br'),link);
       }else if(!mine)L.appendSample(body,m.body);
        const bound=device,boundThread=thread,current=()=>bound===device&&boundThread===contact?.id;
        const loadAttachment=()=>{if(!current())throw Error('チャットをご確認ください。');return N.call('attachment-get',{device:bound,id:m.id})};
        const attach=typeof N.attachmentView==='function'?N.attachmentView(m,loadAttachment,current,bound+':'+boundThread):typeof N.attachmentButton==='function'?N.attachmentButton(m,()=>void run(async()=>{await N.downloadAttachment(await loadAttachment(),m,current);feedback('添付を表示しました。')})):null;
       if(attach&&m.body==='添付ファイル')body.hidden=true;
       article.append(body);if(attach)article.append(attach);article.append(el('time',''));
       if(mine&&m.id){article.append(recipientEditButton(m,device,thread));article.append(N.messageDeleteButton(run,()=>N.call('chat-delete',{device,id:m.id}),refresh));}
     }
     const time=article.querySelector('time');
     const date=N.date(m.created_at)+(m.edited_at?' · 編集済み':'')+(mine&&m.read_at?' · 既読':'');
     if(time.textContent!==date)time.textContent=date;
     if(!mine&&!m.read_at&&m.id&&!readConfirmed.has(device+':'+m.id)){
       time.dataset.autoRead=m.id;time.dataset.readDevice=device;
     }else{delete time.dataset.autoRead;delete time.dataset.readDevice;}
     // Append/reorder only when necessary; existing playing videos remain mounted.
     if(article!==cursor)root.insertBefore(article,cursor);
     cursor=article.nextElementSibling;kept.add(article);
     if(time.dataset.autoRead)readObserver?.observe(time);
   }
   for(const node of [...root.children])if(!kept.has(node))node.remove();
   badge(root.querySelectorAll('[data-auto-read]').length);
   L.restore(root,position,{reset});
   queueVisibleReads();
 }
 async function refresh(accept=()=>true){
   if(!accept())return;
   if(!N.validToken(device)){contact=null;renderMessages([]);initial=true;render();return}
   try{const r=await N.call('status',{device});if(!accept())return;contact=r.contact;N.rememberThread(device,contact?.id);renderMessages(r.messages||[])}
   catch(e){if(!accept())return;if(e.status===401){forgetCurrentThread()}else throw e}
   initial=true;render(true);
   // The chat must not wait for the browser's PushManager to respond.
   void inspectSubscription();
 }
 function registrationName(){
   if(inviteCode||$('invite').value.trim())throw Error('個別リンクは「チャットを開く」で受け取ってください。');
   return contact?'':N.readVisitorName($('visitor-name'));
 }
 async function ensureContact(withNotificationChoice=false){
   const name=registrationName();
   if(contact)return '';
   const permission=withNotificationChoice?defaultPermission():null;
   const result=await N.startReceiving(name,$('news').checked,device);
   device=result.device;contact=result.contact;render();
   return N.finishChatPush(result,permission);
 }
 function clearInvite(){
   inviteCode='';$('invite').value='';
   if(history.state?.chatInvite||location.hash.startsWith('#invite='))history.replaceState(null,'',location.pathname+location.search);
 }
 function forgetCurrentThread(){
   N.forgetThread(device);drafts.delete(device);device='';contact=null;pending=null;giftReceipt=false;
   if(noticeRoute)returnToCard();
   writing=false;
   $('chat-body').value='';clearChatAttachment();lastSignature='';renderMessages([]);render();
 }
 function activateThread(next,summary){
   if(!summary)throw Error('会話を確認できません。もう一度お試しください。');
   if(noticeRoute&&summary.id!==noticeRoute.thread){
     clearNotice();
     history.replaceState(null,'',location.pathname+location.search);
   }
   const previous=N.getDevice();
   if(N.validToken(previous)&&previous!==next)N.rememberThread(previous);
   if(N.validToken(device)&&device!==next)N.rememberThread(device,contact?.id);
   N.rememberThread(next,summary.id);N.setDevice(next);
   if(device!==next){
     clearChatAttachment();giftReceipt=false;
     if(device&&$('chat-body').value)drafts.set(device,$('chat-body').value);
     else drafts.delete(device);
     $('chat-body').value=drafts.get(next)||'';pending=null;lastSignature='';
     messageCount=null;writing=false;
     $('message-list').replaceChildren();$('chat-unread').hidden=true;
   }
   device=next;contact=summary;clearInvite();render();void inspectSubscription();
 }
 async function openSaved(next,expectedThread){
   let r;
   try{r=await N.call('status',{device:next})}
   catch(e){if(e.status===401&&next!==device)N.forgetThread(next);throw e}
   if(expectedThread&&r.contact?.id!==expectedThread)return false;
   activateThread(next,r.contact);renderMessages(r.messages||[]);return true;
 }
 async function openNotification(id,fromNotice=false){
   const threads=N.getThreads(),known=threads.find(t=>t.id===id);
   if(known&&await openSaved(known.device,id))return true;
   for(const thread of threads.filter(t=>!t.id)){
     let r;
     try{r=await N.call('status',{device:thread.device})}
     catch(e){if(e.status===401)continue;throw e}
     N.rememberThread(thread.device,r.contact?.id);
     if(r.contact?.id===id){activateThread(thread.device,r.contact);renderMessages(r.messages||[]);return true}
   }
   if(fromNotice)return false;
   await refresh();throw Error('通知の会話をこのブラウザで確認できませんでした。');
 }
 function noticeState(text='',retry=false,back=false){
   displayedNotice='';noticeAcknowledged=false;
   $('chat-announcement').hidden=!noticeRoute;
   $('chat-announcement-message').hidden=true;
   $('chat-announcement-title').textContent='';$('chat-announcement-body').textContent='';
   $('chat-announcement-status').textContent=text;
   $('chat-announcement-retry').hidden=!retry;$('chat-announcement-back').hidden=!back;
   renderComposer();
 }
 function clearNotice(){noticeRoute=null;noticeState()}
 function markVisibleNotice(){
   if(!displayedNotice||noticeAcknowledged||document.hidden||!noticeRoute||
      contact?.id!==noticeRoute.thread||location.hash!==noticeRoute.hash)return;
   const box=$('chat-announcement-message').getBoundingClientRect();
   if(!box.height||box.bottom<=0||box.top>=innerHeight)return;
   noticeAcknowledged=true;
   window.dispatchEvent(new CustomEvent('ssyr-announcement-read',{detail:{id:displayedNotice}}));
 }
 function noticeUnavailable(){
   noticeState('このメッセージの掲載は終了しました。',false,true);
 }
 function returnToCard(){
   // A link for an unavailable thread must not silently switch to a different saved chat.
   clearNotice();
   location.replace(N.getThreads().length?'./?view=card':'./#announcement');
 }
 function revealNotice(){
   if(document.hidden||!displayedNotice||!noticeRoute||location.hash!==noticeRoute.hash)return;
   if(!noticeRoute.positioned){
     const article=$('chat-announcement-message'),box=article.getBoundingClientRect();
     noticeRoute.positioned=true;
     if(box.top<0||box.bottom>innerHeight)article.scrollIntoView({block:'start'});
   }
   markVisibleNotice();
 }
 async function openChatNotice(route){
   route.superseded=false;
   noticeState('メッセージを読み込んでいます…');
   const current=()=>noticeRoute===route&&location.hash===route.hash;
   try{
     const linked=await openNotification(route.thread,true);
     if(!current())return;
     if(!linked){returnToCard();return}
     const secret=device,result=await N.call('chat-announcement',{device:secret});
     if(!current()||device!==secret||contact?.id!==route.thread)return;
     const item=result?.announcement;
     if(item!==null&&(!N.validThreadId(item?.id)||typeof item.title!=='string'||typeof item.body!=='string'))throw Error();
     if(!item||item.id!==route.id||route.superseded){noticeUnavailable();return}
     displayedNotice=item.id;
     const heading=$('chat-announcement-title');
     heading.hidden=item.body.split(/\r\n?|\n/,1)[0].trim()===item.title.trim();
     heading.textContent=heading.hidden?'':item.title;
     $('chat-announcement-body').textContent=item.body;
     $('chat-announcement-status').textContent='';$('chat-announcement-message').hidden=false;
     renderComposer();revealNotice();
   }catch(error){
     if(!current())return;
     if(error.status===401){
       const key=N.getThreads().find(t=>t.id===route.thread)?.device;
       if(key)N.forgetThread(key);
       returnToCard();return;
     }
     noticeState('メッセージを読み込めませんでした。通信を確認して、もう一度お試しください。',true);
   }
 }
 $('chat-announcement-retry').addEventListener('click',()=>{if(noticeRoute)void run(()=>openChatNotice(noticeRoute))});
 if('IntersectionObserver' in window){
   new IntersectionObserver(markVisibleNotice).observe($('chat-announcement-message'));
 }else window.addEventListener('scroll',markVisibleNotice,{passive:true});
 document.addEventListener('visibilitychange',revealNotice);
 window.addEventListener('ssyr-announcement-current',event=>{
   if(noticeRoute&&event.detail?.id!==noticeRoute.id){
     noticeRoute.superseded=true;
     if(displayedNotice)noticeUnavailable();
   }
 });
 async function inspectSubscription(){
   const reg=worker;
   if(!reg)return;
   const check=++subscriptionCheck;
   try{
     const sub=await N.wait(reg.pushManager.getSubscription(),4000);
     const binding=N.compatiblePush(sub,key)?await N.pushBinding(sub):'';
     if(check!==subscriptionCheck||worker!==reg)return;
     localBinding=binding;render();
     // Repair only this previously enabled chat. The server compares the old
     // binding so a concurrent opt-out cannot be overwritten.
     const previous=contact?.pushBinding,secret=device;
     if(!contact?.enabled||!N.validToken(previous)||!binding||previous===binding||
        Notification.permission!=='granted'||pendingRepair===secret)return;
     pendingRepair=secret;
     try{
       const result=await N.call('subscribe',{device:secret,expectedPushBinding:previous,subscription:sub.toJSON()});
       if(device===secret&&contact?.pushBinding===previous&&result.contact?.id===contact.id){
         contact={...contact,enabled:result.contact.enabled,pushBinding:result.contact.pushBinding};render();
       }
     }catch{/* Keep the manual repair action available until status confirms a match. */}
     finally{if(pendingRepair===secret)pendingRepair=null}
   }catch{if(check===subscriptionCheck&&worker===reg){localBinding='';render()}}
 }
 async function prepare(){
   if(!supported||preparing)return;
   preparing=true;render();
   try{
     const ready=await N.preparePush();
     worker=ready.reg;key=ready.key;void inspectSubscription();
   }catch(e){worker=null;key=null;localBinding='';throw e}
   finally{preparing=false;render()}
 }
 async function run(task){
   if(busy)return;revision++;busy=true;render();feedback('通信中…');
   const slow=setTimeout(()=>feedback('通信に時間がかかっています。送信中の内容は履歴をご確認ください。'),12000);
   try{await task()}catch(e){feedback(e.message||'もう一度お試しください。',true)}
   finally{clearTimeout(slow);busy=false;render();if(deferredNavigation){deferredNavigation=false;processLocation()}}
 }
 function clearTransfer(){transferCode='';if(history.state?.chatTransfer||location.hash.startsWith('#transfer='))history.replaceState(null,'',location.pathname+location.search)}
 function pendingInvite(){
   const params=new URLSearchParams(location.hash.slice(1));const transfer=params.get('transfer');
   if(N.validToken(transfer)){transferCode=transfer;inviteCode='';giftReceipt=false;history.replaceState({chatTransfer:transfer},'',location.pathname+location.search);return}
   if(N.validToken(history.state?.chatTransfer)){transferCode=history.state.chatTransfer;return}
   const h=params.get('invite');
   if(N.validToken(h)){
     giftReceipt=false;inviteCode=h;history.replaceState({chatInvite:h},'',location.pathname+location.search);
   }else if(N.validToken(history.state?.chatInvite))inviteCode=history.state.chatInvite;
 }
 pendingInvite();
 $('invite').addEventListener('input',render);
 $('dismiss-invite').addEventListener('click',()=>void run(async()=>{clearTransfer();clearInvite();render();await refresh();feedback()}));
 $('claim-form').addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
   if(transferCode){
     const code=transferCode,next=await N.deviceForInvite(code);
     const result=await N.call('transfer-claim',{transfer:code,device:next});
     if(!N.validThreadId(result.contact?.id))throw Error('引き継ぎ先を確認できません。');
     clearTransfer();activateThread(next,result.contact);await refresh();feedback('この端末に引き継ぎました。通知は必要に応じてONにしてください。');return;
   }
   if(!inviteCode&&!$('invite').value.trim()){
     const note=await ensureContact(true);
     await refresh();feedback('受け取り設定が完了しました。'+note);return;
   }
   const invite=inviteCode||N.inviteFrom($('invite').value);
   if(!invite)throw Error('連絡リンクを確認してください。');
   const gift=isGiftInvite(),permission=defaultPermission();
   const next=await N.deviceForInvite(invite);
   const newlyLinked=!N.getThreads().some(t=>t.device===next);
   claimCleaning=true;render();
   try{
     const r=await N.call('claim',{invite,device:next,muumeiNews:false});
     activateThread(next,r.contact);
     giftReceipt=gift;render();
     // Display the new conversation first, then verify old device keys before exposing the selector.
     await refresh();
     await pruneSavedThreads(revision,true);
     const note=await N.finishChatPush({device:next,contact:r.contact,newlyLinked},permission);
     if(newlyLinked&&permission&&note.includes('ONにしました'))await refresh();
     feedback((gift?'プレゼントを受け取りました。':'招待を受け取りました。')+note);
   }finally{claimCleaning=false;render()}
 })});
 $('thread-select').addEventListener('change',()=>{const next=threadChoices[$('thread-select').selectedIndex];if(next&&next!==device)void run(async()=>{await openSaved(next);feedback()})});
 $('chat-compose-open').addEventListener('click',()=>{writing=true;renderComposer();$('chat-body').focus()});
 $('chat-attachment-file')?.addEventListener('change',chooseChatAttachment);
 $('chat-attachment-clear')?.addEventListener('click',()=>{clearChatAttachment();pending=null});
 $('chat-form').addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
   const body=$('chat-body').value.trim(),file=chatAttachment;if(!body&&!file)throw Error('メッセージを入力してください。');
   await ensureContact();if(file!==chatAttachment)throw Error('添付の送信先を確認してください。');
   if(!pending||pending.body!==body||pending.file!==file)pending={body,file,requestId:N.requestId()};
   const fields={device,body,requestId:pending.requestId};
   if(file&&typeof N.uploadChatAttachment!=='function')throw Error('添付機能の更新が必要です。画面を再読み込みしてください。');
   const r=file?await N.uploadChatAttachment(file,fields,device):await N.call('chat-send',fields);
   if(!r?.message)throw Error('送信結果を確認できません。再送してください。');
   pending=null;$('chat-body').value='';clearChatAttachment();
   const push=r.message.push_status;
   const result=push==='disabled'?'相手の通知はOFFまたは未登録です。':N.pushLabels[push]||'通知結果未確定';
   feedback('メッセージを送信しました。 '+result,push==='failed'||push==='expired'||push==='unknown');
   try{await refresh()}catch{feedback('メッセージを保存しました。 '+result+'。履歴は更新ボタンで確認してください。',true)}
 })});
 $('enable').addEventListener('click',()=>{
   if(busy||!supported||preparing)return;
   try{registrationName()}catch(e){feedback(e.message,true);return}
   const permission=N.requestPushPermission(true);
   void run(async()=>{
     if(await permission!=='granted')throw Error('ブラウザの通知設定から許可してください。');
     if(!worker||!key)await prepare();
     await ensureContact();
     subscriptionCheck++;
     contact=await N.saveChatPush(device,contact.id);
     localBinding=contact.pushBinding;
     feedback('この会話の通知をONにしました。');
   });
 });
 $('test').addEventListener('click',()=>void run(async()=>{const r=await N.call('test',{device});feedback(r.status==='accepted'?'テスト通知を送信しました。端末に表示されるかご確認ください。':N.pushLabels[r.status]||'通知の送信結果を確認できませんでした。',r.status!=='accepted');await refresh()}));
 $('stop').addEventListener('click',()=>void run(async()=>{await N.stopChatPush(device);await refresh();feedback('この会話の通知をOFFにしました。')}));
 $('transfer-start')?.addEventListener('click',()=>{if(!contact||busy||!confirm('新しい端末へ引き継ぐための一度限りのリンクを発行しますか？'))return;const bound=device,tid=contact.id;void run(async()=>{const result=await N.call('transfer-start',{device:bound});if(device!==bound||contact?.id!==tid)throw Error('この会話をご確認ください。');await N.showTransferHandoff(result);feedback('引き継ぎ用QRを発行しました。')})});
 $('disconnect').addEventListener('click',()=>{
    if(!contact||busy||noticeRoute||!confirm('このチャットの連携を解除しますか？ 同じ端末なら再連携できます。'))return;
    void run(async()=>{
      const old=device;saveRecovery(contact.id,old);
      await N.call('disconnect',{device:old});
      forgetCurrentThread();
      for(const saved of N.getThreads()){
        try{if(await openSaved(saved.device))break}catch(e){if(e.status!==401)break}
      }
      feedback('このチャットの端末連携を解除しました。');
    })
  });
 $('resume-chat')?.addEventListener('click',()=>void run(async()=>{
   const record=resumeChoices.find(x=>x.id===$('resume-select').value)||resumeChoices[0];if(!record)throw Error('以前の会話が見つかりません。');
   const result=await N.call('resume-chat',{contactId:record.id,device:record.device});if(result.contact?.id!==record.id)throw Error('再連携先を確認できません。');
   activateThread(record.device,result.contact);forgetRecovery(record.id);await refresh();feedback('以前のチャットに再連携しました。通知は必要に応じてONにしてください。');
 }));
 $('news').addEventListener('change',()=>{const selected=$('news').checked;void run(async()=>{await ensureContact();const r=await N.call('preferences',{device,muumeiNews:selected});contact=r.contact;feedback('設定を保存しました。')})});
 $('refresh').addEventListener('click',()=>void run(async()=>{await refresh();feedback('更新しました。');if(supported&&(!worker||!key))void prepare().catch(()=>{})}));
 async function quietRefresh(){
   if(busy||quietBusy||!contact||document.visibilityState!=='visible')return;
   quietBusy=true;const stamp=revision,secret=device;
   const accept=()=>stamp===revision&&!busy&&device===secret&&document.visibilityState==='visible';
   try{await refresh(accept)}catch{}finally{quietBusy=false;if(!busy)render()}
 }
 window.addEventListener('focus',quietRefresh);
 document.addEventListener('visibilitychange',()=>{
   if(document.visibilityState==='visible')void quietRefresh();
   else void window.SSYRChatGame?.setRecipient('');
 });
 navigator.serviceWorker?.addEventListener?.('message',e=>{if(e.data?.type==='ssyr-chat-update')void quietRefresh()});
 setInterval(quietRefresh,30000);
 $('recover-page').addEventListener('click',()=>{if((busy||$('chat-body').value.trim()||chatAttachment)&&!confirm('画面を再読み込みします。未送信の入力は消えることがあります。送信中だった場合は履歴をご確認ください。'))return;location.reload()});
 // Render immediately, even while the first read or notification preparation is pending.
 initial=true;render();
 function handleNotification(){
   const params=new URLSearchParams(location.hash.slice(1)),id=params.get('thread');
   if(params.has('announcement')){
     if(!N.validThreadId(id)||!N.validThreadId(params.get('announcement'))){returnToCard();return true}
     const route={thread:id,id:params.get('announcement'),hash:location.hash};
     noticeRoute=route;
     void run(async()=>{await openChatNotice(route);feedback()});return true;
   }
   if(!N.validThreadId(id))return false;
   void run(async()=>{await openNotification(id);history.replaceState(null,'',location.pathname+location.search);feedback()});return true;
 }
 function processLocation(){
   clearNotice();
   if(busy){deferredNavigation=true;return}
   if(!handleNotification()){pendingInvite();render()}
 }
 window.addEventListener('hashchange',processLocation);
 window.addEventListener('pagehide',()=>{clearNotice();void window.SSYRChatGame?.setRecipient('')});
 window.addEventListener('pageshow',event=>{if(event.persisted)processLocation()});
 async function pruneSavedThreads(stamp,duringClaim=false){
   const allowed=()=>!inviteCode&&!noticeRoute&&stamp===revision&&(duringClaim||!busy);
   if(!allowed())return;
   // The administrator may have removed an older chat. Only a confirmed 401
   // invalidates its key; never remove a conversation for transient network errors.
   for(const saved of N.getThreads().filter(t=>t.device!==device)){
     if(!allowed())return;
     try{
       const result=await N.call('status',{device:saved.device});
       if(!allowed())return;
       if(!contact&&result?.contact){activateThread(saved.device,result.contact);renderMessages(result.messages||[])}
     }catch(e){
       if(e.status===401&&allowed()&&saved.device!==device)N.forgetThread(saved.device);
     }
   }
   if(allowed())render();
 }
 if(!handleNotification()&&N.validToken(device)){
   const stamp=revision,secret=device;
   void refresh(()=>stamp===revision&&!busy&&device===secret).then(()=>pruneSavedThreads(stamp)).catch(e=>{if(stamp===revision&&!busy)feedback(e.message,true)});
 }else renderMessages([]);
 void prepare().catch(()=>{});

})();
