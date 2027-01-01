(() => {
 'use strict';
 const N=window.SSYRNotice,{$,el,feedback}=N,L=window.SSYRChatLayout;
 const ROOT=new URL('./',document.currentScript.src);
 // A home-screen shortcut may retain older HTML while GitHub serves a newer JS.
 // Repair only the composer controls in-place; never clear login/session data.
 function ensureAttachmentComposer(){
   const form=$('send-form'),message=$('message-body'),send=form?.querySelector('button[type=submit]');
   if(!form||!message||!send)return;
   let panel=$('attachment-panel');
   if(!panel){panel=el('div');panel.id='attachment-panel';form.insertBefore(panel,send)}
   let input=$('attachment-file');
   if(!input){input=document.createElement('input');input.id='attachment-file';input.type='file';panel.append(input)}
   input.classList.add('sr-only');input.accept='image/jpeg,image/png,image/webp,video/mp4,application/pdf';input.setAttribute('aria-label','添付ファイルを選択（MP4は30 MiB、画像とPDFは5 MiBまで）');
   let trigger=$('attachment-trigger');
   if(!trigger){trigger=panel.querySelector('label[for="attachment-file"]')||el('label');trigger.id='attachment-trigger';trigger.htmlFor='attachment-file';trigger.className='button';trigger.textContent='📎 添付'}
   let clear=$('attachment-clear');
   if(!clear){clear=el('button','解除','button subtle');clear.id='attachment-clear';clear.type='button'}
   trigger.title='MP4は30 MiB、画像とPDFは5 MiBまで';
   clear.hidden=!input.files?.length;
   let summary=$('attachment-summary');
   if(!summary){summary=el('p');summary.id='attachment-summary';summary.setAttribute('aria-live','polite')}
   // Preserve the existing input/form, including any message text.
   panel.append(input,trigger,clear);form.insertBefore(message,panel);form.insertBefore(panel,send);form.append(summary);
   const css=document.querySelector('link[rel="stylesheet"][href*="notices.css"]');
   if(css&&!css.href.includes('device-transfer-qr-20261226'))css.href=new URL('notices.css?v=device-transfer-qr-20261226',ROOT).href;
 }
 // Password display must work regardless of the optional attachment UI.
 function syncLoginPassword(){const box=$('show-login-password'),field=$('login-password');if(box&&field)field.type=box.checked?'text':'password'}
 $('show-login-password')?.addEventListener('change',syncLoginPassword);
 window.addEventListener('pageshow',syncLoginPassword);
 syncLoginPassword();
 ensureAttachmentComposer();
 let attachmentHelpersPromise=null;
 function attachmentHelpers(){
   const current=window.SSYRNotice;
   if(typeof current?.ownerFileLimit==='function'&&typeof current?.uploadAttachment==='function'&&typeof current?.downloadAttachment==='function'&&current.downloadAttachment.constructor.name==='AsyncFunction'&&typeof current?.showTransferHandoff==='function'&&typeof current?.attachmentView==='function')return Promise.resolve(current);
   if(!attachmentHelpersPromise)attachmentHelpersPromise=new Promise((resolve,reject)=>{
     const script=document.createElement('script');script.src=new URL('notice-common.js?v=owner-mp4-30-20270102',ROOT).href;
     script.onload=()=>typeof window.SSYRNotice?.ownerFileLimit==='function'&&typeof window.SSYRNotice?.uploadAttachment==='function'?resolve(window.SSYRNotice):reject(Error('添付の更新に失敗しました。画面を再読み込みしてください。'));
     script.onerror=()=>reject(Error('添付の更新に失敗しました。画面を再読み込みしてください。'));
     document.head.append(script);
   }).catch(e=>{attachmentHelpersPromise=null;throw e});
   return attachmentHelpersPromise;
 }
 function ownerAttachmentButton(m,onClick){
   if(typeof N.attachmentButton==='function')return N.attachmentButton(m,onClick);
   if(typeof m.attachment_name!=='string'||!m.attachment_name||!Number.isSafeInteger(m.attachment_bytes)||m.attachment_bytes<=0)return null;
   const button=el('button','📎 '+m.attachment_name+'（'+(m.attachment_bytes/1024/1024).toFixed(2)+' MiB）','button primary');
   button.type='button';button.addEventListener('click',onClick);return button;
 }
 let access='',setupCode='',contacts=[],selectedId='',historyPage=0,busy=false,pending=null,ready=false,mode='chats',promoting=false,editing=false,ownerEnabled=false,ownerWorker=null,ownerKey=null,ownerSub=null,historySignature='';
 const isIOS=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const canPush=window.isSecureContext&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window&&(!isIOS||matchMedia('(display-mode: standalone)').matches||navigator.standalone===true);
 const isSaved=c=>!!c&&c.entry_type!=='visitor'&&!!(c.email||c.phone);
 const sessionKey='ssyr-owner-session-v1',rememberKey='ssyr-owner-remember-v1';
 const validSession=v=>typeof v==='string'&&/^ssyr1_[a-f0-9]{64}$/.test(v);
 let remembered=false,quietBusy=false,revision=0,pushPreparing=false;
 const drafts=new Map();
 let displayedContact='',newChatRequest=null;
 const inviteCacheKey='ssyr-owner-invite-copies-v1';
 let inviteCopies=new Map(),displayedInvite=null;
 try{inviteCopies=new Map(JSON.parse(sessionStorage.getItem(inviteCacheKey)||'[]'))}catch{}
 function saveInviteCopies(){
   try{
     if(inviteCopies.size)sessionStorage.setItem(inviteCacheKey,JSON.stringify([...inviteCopies]));
     else sessionStorage.removeItem(inviteCacheKey);
   }catch{}
 }
 function currentInvite(c){
   const copy=inviteCopies.get(c.id);
   if(!copy)return null;
   if(!N.validToken(copy.token)||c.linked_at||c.revoked_at||copy.until<=Date.now()||
       ('invite_expires_at' in c&&Date.parse(c.invite_expires_at)!==copy.until)){
     inviteCopies.delete(c.id);saveInviteCopies();return null;
   }
   return copy;
 }
 const startRetryKey='ssyr-owner-start-retry-v1';
 function clearStartRequest(){
   newChatRequest=null;
   try{sessionStorage.removeItem(startRetryKey)}catch{}
 }
 async function getStartRequest(name,body){
   if(newChatRequest?.name===name&&newChatRequest.body===body)return newChatRequest;
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([name,body])));
   const fingerprint=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
   let saved;try{saved=JSON.parse(sessionStorage.getItem(startRetryKey))}catch{}
   if(saved?.fingerprint!==fingerprint||!N.validThreadId(saved.requestId)||!N.validToken(saved.invite)){
     saved={fingerprint,requestId:N.requestId(),invite:N.random()};
     try{sessionStorage.setItem(startRetryKey,JSON.stringify(saved))}catch{}
   }
   return newChatRequest={name,body,requestId:saved.requestId,invite:saved.invite};
 }
 function loadSession(){
   try{const v=localStorage.getItem(rememberKey);if(validSession(v)){remembered=true;return v}}catch{}
   try{return sessionStorage.getItem(sessionKey)||''}catch{return ''}
 }
 function saveSession(v,keep=false){
   let persisted=false;
   try{if(v&&keep){localStorage.setItem(rememberKey,v);persisted=true}else localStorage.removeItem(rememberKey)}catch{}
   try{if(v)sessionStorage.setItem(sessionKey,v);else sessionStorage.removeItem(sessionKey)}catch{}
   remembered=persisted;
   const hint=$('owner-session-status');
   if(hint)hint.textContent=persisted?'この端末でログイン保持中（最長30日）':'';
 }
 function showReconnect(on){$('owner-reconnect').hidden=!on}
 function setOwnerBadge(n){try{if(n&&navigator.setAppBadge)void navigator.setAppBadge(n).catch(()=>{});else if(!n&&navigator.clearAppBadge)void navigator.clearAppBadge().catch(()=>{})}catch{}}
 const ownerCall=(action,fields={})=>N.call(action,fields,access);
 let attachmentFile=null;
 function clearAttachment(){attachmentFile=null;const input=$('attachment-file'),summary=$('attachment-summary'),clear=$('attachment-clear'),body=$('message-body');if(input)input.value='';if(summary)summary.textContent='';if(clear)clear.hidden=true;if(body)body.required=true}
 function chooseAttachment(){
   const f=$('attachment-file').files?.[0];attachmentFile=null;pending=null;$('attachment-summary').textContent='';$('attachment-clear').hidden=true;$('message-body').required=true;
   if(!f)return;
   const c=selected();
   if(!c||business(c)||!c.linked_at||c.revoked_at||!['image/jpeg','image/png','image/webp','video/mp4','application/pdf'].includes(f.type)||f.size<12||f.size>(N.ownerFileLimit?.(f)??(f.type==='video/mp4'&&/\.mp4$/i.test(f.name)?30:5)*1024*1024)){clearAttachment();feedback('MP4は30 MiB、PNG・JPEG・WebP・PDFは5 MiBまでです。',true);return}
   attachmentFile=f;$('attachment-clear').hidden=false;$('message-body').required=false;
   $('attachment-summary').textContent='送信先：'+c.display_name+'｜'+f.name+'（'+(f.size/1024/1024).toFixed(2)+' MiB）';
 }
 $('attachment-file')?.addEventListener('change',chooseAttachment);
 $('attachment-clear')?.addEventListener('click',()=>{clearAttachment();pending=null});
 const business=c=>c?.card_edition==='business';
 const editionLabel=c=>business(c)?"S's-YR（事業用）":'SHINJI（個人用）';
 const editionFilter=$('edition-filter');
 const matchesEdition=c=>!editionFilter.value||business(c)===(editionFilter.value==='business');
 const wantsMuumei=c=>!business(c)&&c.linked_at&&!c.revoked_at&&c.muumei_news&&c.push_enabled_at;
 const status=c=>c.revoked_at?'解除済み':!c.linked_at?(c.legacy_qr?'未受取・最初のQR':c.owner_started?'受け取り待ち':'未接続'):business(c)?'相談受付済み':'受け取り済み';
 const pushStatus=c=>c.push_enabled_at?'相手の通知 ON':'相手の通知 OFF';
 const hasAcceptance=c=>!!c.acceptance_at&&!c.acceptance_seen_at&&!c.revoked_at&&!c.chat_hidden_at;
 const canHide=c=>!!c?.revoked_at&&!c.chat_hidden_at;
 const selected=()=>contacts.find(c=>c.id===selectedId);
 let requestedContact='';
 function clearAuthInputs(){for(const id of ['login-password','setup-password','setup-confirm','setup-code'])$(id).value='';setupCode=''}
 function hideConsole(){resetGamePermission();resetAnnouncement();requestedContact='';$('owner-acceptance-list').replaceChildren();$('owner-acceptances').hidden=true;access='';saveSession('');showReconnect(false);contacts=[];selectedId='';displayedContact='';drafts.clear();inviteCopies.clear();saveInviteCopies();closeInvite();pending=null;clearStartRequest();setNewChatForm(false);$('new-chat-form').reset();ready=false;mode='chats';editing=false;promoting=false;historySignature='';ownerEnabled=false;$('owner-console').hidden=true;$('login-panel').hidden=false;$('setup-panel').hidden=true;clearAuthInputs();$('invite-panel').hidden=true;$('invite-link').value='';$('contact-form').reset();$('send-form').reset();clearAttachment();$('contacts').replaceChildren();$('history').replaceChildren();$('selected-panel').hidden=true;$('edit-panel').hidden=true}
 async function run(fn){
   if(busy)return;
   revision++;busy=true;feedback('通信中…');
   // Keep navigation/recovery reachable; only the foreground action is locked.
   const buttons=Array.from(document.querySelectorAll('button')).filter(b=>!['owner-install-button','recover-page'].includes(b.id));
   for(const b of buttons)b.disabled=true;
   editionFilter.disabled=true;if($('attachment-file'))$('attachment-file').disabled=true;
   const slow=setTimeout(()=>feedback('通信に時間がかかっています。画面を再読み込みする前に、送信済みの履歴をご確認ください。'),12000);
   try{await fn()}catch(e){if(access&&(e.status===401||e.status===403)){hideConsole();feedback('再ログインしてください。',true)}else feedback(e.message||'もう一度お試しください。',true)}
   finally{clearTimeout(slow);busy=false;for(const b of buttons)b.disabled=false;updateControls();openRequestedContact()}
 }
 function updateControls(){
   updateGameControls();
   updateAnnouncementControls();
   const c=selected(),registered=ownerEnabled&&!!ownerSub&&canPush&&Notification.permission==='granted';
   editionFilter.disabled=busy;
   const attachmentPanel=$('attachment-panel'),attachmentInput=$('attachment-file'),attachmentClear=$('attachment-clear'),attachmentTrigger=$('attachment-trigger');
   if(attachmentPanel&&attachmentInput&&attachmentClear&&attachmentTrigger){attachmentPanel.hidden=!c||business(c)||!c.linked_at||!!c.revoked_at;attachmentInput.disabled=busy||!c||business(c)||!c.linked_at||!!c.revoked_at;attachmentClear.disabled=busy;attachmentTrigger.setAttribute('aria-disabled',String(attachmentInput.disabled));}
   $('muumei-send').disabled=busy||!ready||!contacts.some(wantsMuumei);
   $('reissue').hidden=business(c)||!!c?.legacy_qr;if($('owner-transfer-start')){$('owner-transfer-start').hidden=!c||business(c)||(!c.linked_at&&!c.revoked_at);$('owner-transfer-start').disabled=busy||!c||business(c);}
   $('reissue').disabled=busy||!c||business(c)||!!c.legacy_qr||!!c.linked_at&&!c.revoked_at;
   $('revoke').disabled=busy||!c||!!c.revoked_at;
   $('history-prev').disabled=busy||historyPage===0;
   $('history-next').disabled=busy||$('history').dataset.more!=='true';
   $('owner-push-state').textContent=registered?'ON':'OFF';$('owner-push-state').classList.toggle('on',registered);
   $('owner-push-on').disabled=busy||!access||!canPush||pushPreparing||registered;
   $('owner-push-off').disabled=busy||!access||!ownerEnabled;
   $('owner-push-test').disabled=busy||!registered;
   $('owner-push-guide').textContent=pushPreparing?'通知を準備しています…':registered?'招待の受け取りと新着メッセージを、この端末にも通知します。':canPush?'招待の受け取りはこの管理画面に表示されます。端末でも受け取るには「管理者通知をON」を押してください。':'招待の受け取りはこの管理画面に表示されます。端末通知を使う場合は管理者アプリをホーム画面に追加して開いてください。';
 }
 const gamePanel=$('owner-game-panel'),gameChoice=$('owner-game-contact'),gameStatus=$('owner-game-status');
 let gamePermission=null,gameReading=false,gameReadId=0;
 const linkedForGame=c=>c&&!business(c)&&N.validThreadId(c.id)&&c.linked_at&&!c.revoked_at;
 function gameLabel(id){
   const c=contacts.find(row=>row.id===id);
   if(!c)return '会話 '+id.slice(-8);
   return c.display_name+' · '+(c.revoked_at?'解除済み':c.linked_at?'受け取り '+N.date(c.linked_at):'未受取・ゲーム予約済み')+' · '+id.slice(-8);
 }
 function updateGameControls(){
   const locked=busy||gameReading||!access;
   $('owner-game-reload').disabled=locked;
   gameChoice.disabled=locked||!gamePermission||gameChoice.options.length<2;
   const current=gamePermission?.contactId;
   $('owner-game-allow').disabled=gameChoice.disabled||!gameChoice.value||gameChoice.value===current;
   $('owner-game-remove').hidden=!current;
   $('owner-game-remove').disabled=locked||!current;
 }
 function renderGameOptions(){
   const saved=gameChoice.value;
   const eligible=contacts.filter(linkedForGame);
   gameChoice.replaceChildren(new Option(eligible.length?'会話を選んでください':'受け取り済みの会話はありません',''),
     ...eligible.map(c=>new Option(gameLabel(c.id),c.id)));
   gameChoice.value=eligible.some(c=>c.id===saved)?saved:'';
   const current=gamePermission?.contactId;
   $('owner-game-current').textContent=!gamePermission?'':current?'現在の許可先：'+gameLabel(current):'現在、ゲームを許可している会話はありません。';
   updateGameControls();
 }
 function resetGamePermission(){
   gameReadId++;gameReading=false;gamePermission=null;gamePanel.open=false;
   gameChoice.replaceChildren(new Option('会話を選んでください',''));
   $('owner-game-current').textContent='';gameStatus.textContent='';updateGameControls();
 }
 function setGamePermission(data){
   if(!N.validThreadId(data?.revision)||(data.contactId!==null&&!N.validThreadId(data.contactId)))
     throw Error('ゲームの許可先を確認できませんでした。');
   gamePermission=data;renderGameOptions();
 }
 async function loadGamePermission(){
   if(!access||gameReading)return false;
   const session=access,request=++gameReadId;
   gameReading=true;updateGameControls();gameStatus.textContent='許可先を確認しています…';
   try{
     const data=await ownerCall('owner-game-access');
     if(session!==access||request!==gameReadId)return false;
     setGamePermission(data);gameStatus.textContent='';return true;
   }catch(error){
     if(session!==access||request!==gameReadId)return false;
     gamePermission=null;renderGameOptions();
     if(error.status===401||error.status===403){hideConsole();feedback('再ログインしてください。',true)}
     else gameStatus.textContent=error.message||'許可先を確認できません。「設定を更新」を押してください。';
     return false;
   }finally{if(request===gameReadId){gameReading=false;updateGameControls()}}
 }
 function chooseGameRecipient(contactId){
   if(!access||busy||gameReading||!gamePermission)return;
   if(contactId!==null&&!contacts.some(c=>c.id===contactId&&linkedForGame(c)))return;
   const {contactId:previous,revision:expectedRevision}=gamePermission;
   if(previous===contactId)return;
   let prompt=contactId?'「'+gameLabel(contactId)+'」にゲームを許可しますか？':'「'+gameLabel(previous)+'」のゲームの許可を解除しますか？';
   if(previous&&contactId)prompt+='\n現在の許可先「'+gameLabel(previous)+'」はプレイできなくなります。';
   if(!confirm(prompt))return;
   void run(async()=>{
     try{
       setGamePermission(await ownerCall('owner-set-game-access',{contactId,expectedRevision}));
       gameChoice.value='';gameStatus.textContent=contactId?'ゲームを許可しました。':'ゲームの許可を解除しました。';
     }catch(error){
       if(error.status===401||error.status===403)throw error;
       gameChoice.value='';
       if(await loadGamePermission())gameStatus.textContent=error.status===409?
         '別の画面で許可先が変わりました。現在の許可先を確認してください。':
         (error.message||'変更結果を確認できませんでした。')+' 現在の許可先を確認してください。';
     }
     feedback();
   });
 }
 gamePanel.addEventListener('toggle',()=>{if(gamePanel.open)void loadGamePermission()});
 gameChoice.addEventListener('change',updateGameControls);
 $('owner-game-reload').addEventListener('click',()=>void loadGamePermission());
 $('owner-game-allow').addEventListener('click',()=>chooseGameRecipient(gameChoice.value));
 $('owner-game-remove').addEventListener('click',()=>chooseGameRecipient(null));
 // This panel publishes explicitly to the shared card. Its state is independent of the selected chat.
 const announcementPanel=$('owner-announcement-panel'),announcementForm=$('owner-announcement-form');
 const announcementTitle=$('owner-announcement-title'),announcementBody=$('owner-announcement-body');
 const announcementStatus=$('owner-announcement-status');
 let publication=null,announcementAttempt=null,announcementReading=false,announcementReadId=0;
 const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'grapheme'}):null;
 function updateAnnouncementPreview(){
   const title=announcementTitle.value.trim(),body=announcementBody.value.trim();
   $('owner-announcement-preview').hidden=!title&&!body;
   $('owner-announcement-preview-title').textContent=title;
   const lines=body.split(/\r\n?|\n/).map(line=>line.trim()).filter(Boolean);
   if(lines[0]===title)lines.shift();
   const first=lines[0]||'';
   if(!graphemes&&first){
     $('owner-announcement-preview-body').textContent='このブラウザでは本文のプレビューを表示できません。';
     return;
   }
   const units=first?[...graphemes.segment(first)].map(part=>part.segment):[];
   const count=lines.length>1?5:Math.min(5,Math.max(0,units.length-1));
   $('owner-announcement-preview-body').textContent=body?units.slice(0,count).join('')+'……':'';
 }
 function resetAnnouncement(){
   announcementReadId++;announcementReading=false;publication=null;announcementAttempt=null;
   announcementPanel.open=false;announcementForm.reset();
   updateAnnouncementPreview();
   $('owner-announcement-current').replaceChildren();$('owner-announcement-delivery').textContent='';
   announcementStatus.textContent='';
 }
 function announcementChanged(){
   return announcementTitle.value.trim()!==(publication?.announcement?.title||'')||
     announcementBody.value.trim()!==(publication?.announcement?.body||'');
 }
 function updateAnnouncementControls(){
   const locked=busy||!access||announcementReading;
   $('owner-announcement-reload').disabled=locked;
   announcementTitle.disabled=announcementBody.disabled=locked||!publication;
   $('owner-announcement-publish').disabled=locked||!publication||!announcementChanged()||
     !announcementTitle.value.trim()||!announcementBody.value.trim();
   $('owner-announcement-withdraw').hidden=!publication?.announcement;
   $('owner-announcement-withdraw').disabled=locked;
 }
 function setPublication(result,keepDraft){
   if(!N.validThreadId(result.revision)||result.announcement!==null&&
      (result.announcement?.id!==result.revision||typeof result.announcement.title!=='string'||typeof result.announcement.body!=='string')){
     throw Error('掲載状況を確認できませんでした。');
   }
   publication=result;
   const item=result.announcement,view=$('owner-announcement-current');
   if(item)view.replaceChildren(el('strong',item.title),el('p',item.body,'message-body'));
   else view.replaceChildren(el('p','掲載中のメッセージはありません。'));
   if(!keepDraft){
     const draft=result.suggestedDraft;
     const initial=draft&&typeof draft.title==='string'&&typeof draft.body==='string'?draft:item;
     announcementTitle.value=initial?.title||'';announcementBody.value=initial?.body||'';
     updateAnnouncementPreview();
   }
   const delivery=result.delivery,counts=[];
   for(const [key,label] of [['accepted','通知サービス受付'],['pending','送信待ち'],['failed','送信失敗'],['expired','登録期限切れ']]){
     if(Number.isInteger(delivery?.[key])&&delivery[key]>0)counts.push(label+' '+delivery[key]+'件');
   }
   $('owner-announcement-delivery').textContent=!item?'':delivery?
     (counts.join(' · ')||'このメッセージの通知送信は0件です。'):'通知の送信状況を確認できません。';
 }
 async function loadAnnouncement(keepDraft=false){
   if(!access||announcementReading)return false;
   const session=access,id=++announcementReadId,base=publication?.revision;
   const preserve=keepDraft||!!publication&&announcementChanged();
   announcementReading=true;updateAnnouncementControls();
   announcementStatus.textContent='掲載状況を読み込んでいます…';
   try{
     const result=await ownerCall('owner-announcement');
     if(session!==access||id!==announcementReadId)return false;
     setPublication(result,preserve);
     announcementStatus.textContent=preserve&&base!==result.revision?
       '掲載内容が更新されています。入力中の文章は残っています。現在の掲載内容を確認してください。':'';
     return true;
   }catch(error){
     if(session!==access||id!==announcementReadId)return false;
     if(error.status===401||error.status===403){hideConsole();feedback('再ログインしてください。',true)}
     else announcementStatus.textContent=error.message||'掲載状況を読み込めませんでした。';
     return false;
   }finally{
     if(id===announcementReadId){announcementReading=false;updateAnnouncementControls()}
   }
 }
 async function changeAnnouncement(withdraw){
   if(!publication||announcementReading)return;
   const fields={expectedRevision:publication.revision};
   const action=withdraw?'owner-withdraw-announcement':'owner-publish-announcement';
   if(!withdraw){fields.title=announcementTitle.value.trim();fields.body=announcementBody.value.trim()}
   const signature=JSON.stringify([action,fields]);
   if(announcementAttempt?.signature!==signature)announcementAttempt={signature,requestId:N.requestId()};
   updateAnnouncementControls();
   announcementStatus.textContent=withdraw?'掲載を取り下げています…':'掲載と通知を受け付けています…';
   try{
     const result=await ownerCall(action,{...fields,requestId:announcementAttempt.requestId});
     setPublication(result,withdraw&&announcementChanged());announcementAttempt=null;
     announcementStatus.textContent=withdraw?'掲載を取り下げました。':'名刺のトップに掲載しました。';
     feedback();
   }catch(error){
     if(error.status===409){
       announcementAttempt=null;
       if(await loadAnnouncement(true))announcementStatus.textContent='別の画面で掲載内容が変わりました。現在の掲載内容を確認して、もう一度操作してください。入力中の文章は残っています。';
       feedback();return;
     }
     announcementStatus.textContent=error.message||'掲載状況を確認して、もう一度お試しください。';
     throw error;
   }
 }
 announcementPanel.addEventListener('toggle',()=>{if(announcementPanel.open&&!busy)void loadAnnouncement()});
 announcementForm.addEventListener('input',()=>{updateAnnouncementPreview();updateAnnouncementControls()});
 $('owner-announcement-reload').addEventListener('click',()=>void loadAnnouncement());
 announcementForm.addEventListener('submit',event=>{
   event.preventDefault();
   if(!$('owner-announcement-publish').disabled)void run(()=>changeAnnouncement(false));
 });
 $('owner-announcement-withdraw').addEventListener('click',()=>{
   if(publication?.announcement&&confirm('「'+publication.announcement.title+'」の掲載を取り下げますか？')){
     void run(()=>changeAnnouncement(true));
   }
 });
 function renderAcceptances(){
   const events=contacts.filter(hasAcceptance).sort((a,b)=>Date.parse(b.acceptance_at)-Date.parse(a.acceptance_at));
   const box=$('owner-acceptances'),list=$('owner-acceptance-list');
   box.hidden=events.length===0;
   const rows=events.map(c=>{
     const row=el('button',undefined,'contact-row');row.type='button';row.dataset.contactId=c.id;
     const copy=el('span',undefined,'contact-row-text');
     const event=business(c)?' さんが相談チャットを開設しました':' さんが招待を受け取りました';
     copy.append(el('strong',c.display_name+event),el('small',editionLabel(c)+' · '+N.date(c.acceptance_at)));
     row.append(copy,el('span','→'));
     row.addEventListener('click',()=>void run(()=>openContact(c.id,'chats')));
     return row;
   });
   list.replaceChildren(...rows);
 }
 async function openContact(id,view){
   const contact=contacts.find(c=>c.id===id);
   if(!contact||view==='chats'&&contact.chat_hidden_at){feedback('この会話は一覧にありません。',true);return}
   if(!matchesEdition(contact))editionFilter.value=business(contact)?'business':'shinji';
   mode=view;selectedId=id;historyPage=0;historySignature='';editing=view==='contacts';promoting=false;
   showContact();renderContacts();
   await history();
   $('selected-panel').scrollIntoView({block:'start',behavior:'auto'});
   if(hasAcceptance(contact)){
     await ownerCall('owner-ack-acceptance',{contactId:id,acceptanceAt:contact.acceptance_at});
     await reload(true);
   }
   feedback();
 }
 function openRequestedContact(){
   if(!access||busy||!requestedContact)return;
   const id=requestedContact;requestedContact='';
   void run(async()=>{await reload(true);$('search').value='';await openContact(id,'chats')});
 }
 function hideRevoked(c){
   if(busy||!canHide(c))return;
   const question='「'+c.display_name+'」（解除 '+N.date(c.revoked_at)+'）をチャット一覧から消しますか？'+(isSaved(c)?' 電話帳の連絡先は残ります。':'');
   if(!confirm(question))return;
   void run(async()=>{
     await ownerCall('owner-hide-revoked',{contactId:c.id,revokedAt:c.revoked_at});
     if(selectedId===c.id){selectedId='';historyPage=0;editing=false;promoting=false}
     await reload();
     drafts.delete(c.id);
     feedback('解除済みのチャットを一覧から消しました。');
   });
 }
 function removeChat(c){
   if(!c||busy)return;
   if(canHide(c)){hideRevoked(c);return}
   if(business(c)||c.chat_hidden_at)return;
   if(!confirm('「'+c.display_name+'」のチャットを削除しますか？\n相手の接続・未受取QRも無効になります。電話帳と会話記録は保持します。'))return;
   void run(async()=>{
     const id=c.id;
     await ownerCall('owner-revoke',{contactId:id});
     await reload();
     const current=contacts.find(row=>row.id===id);
     if(!current||!canHide(current))throw Error('解除状態を確認できません。更新してから再確認してください。');
     await ownerCall('owner-hide-revoked',{contactId:id,revokedAt:current.revoked_at});
     drafts.delete(id);
     if(selectedId===id){selectedId='';historyPage=0;editing=false;promoting=false;closeInvite()}
     await reload();
     feedback('このチャットを一覧から削除しました。');
   });
 }
 function renderContacts(){
   const q=$('search').value.toLowerCase().trim(),list=$('contacts');
   const listScroll=list.scrollTop;
   list.replaceChildren();
   const matches=contacts.filter(matchesEdition).filter(c=>mode==='contacts'?isSaved(c):!c.chat_hidden_at&&(c.owner_started||!!c.linked_at||!!c.chat_updated_at||!!c.unread||!!c.revoked_at)).filter(c=>[c.display_name,c.email,c.phone,c.memo].some(v=>String(v||'').toLowerCase().includes(q)));
   $('contact-count').textContent='('+matches.length+'件)';
   $('tab-chats').setAttribute('aria-pressed',String(mode==='chats'));$('tab-contacts').setAttribute('aria-pressed',String(mode==='contacts'));
   const viewingBusiness=editionFilter.value==='business'||business(selected());
   if(viewingBusiness)setNewChatForm(false);
   for(const id of ['owner-game-panel','owner-announcement-panel','muumei-panel'])$(id).hidden=viewingBusiness;
   $('new-contact').hidden=mode!=='contacts'||editionFilter.value==='business';
   $('new-chat').hidden=mode!=='chats'||viewingBusiness;$('chat-list-guide').hidden=mode!=='chats';
   const unread=contacts.filter(c=>!c.chat_hidden_at&&!c.revoked_at).reduce((n,c)=>n+(Number(c.unread)||0),0);
   $('unread-count').textContent=unread?' '+unread:'';
   if(location.pathname.endsWith('/owner/')||location.pathname.endsWith('/owner/index.html'))setOwnerBadge(unread+contacts.filter(hasAcceptance).length);
   const groups=new Map();
   if(mode==='chats'&&!editionFilter.value){
     const businessContact=matches.find(business),personalContact=matches.find(c=>!business(c));
     if(businessContact&&personalContact){
       for(const first of [businessContact,personalContact]){
         const section=el('section',undefined,'chat-edition-group'),heading=el('h3',editionLabel(first));
         heading.id=business(first)?'business-chats-heading':'personal-chats-heading';
         section.setAttribute('aria-labelledby',heading.id);section.append(heading);list.append(section);
         groups.set(business(first),section);
       }
     }
   }
   for(const c of matches){
     const container=groups.get(business(c))||list;
     const row=el('button',undefined,'contact-row'+(selectedId===c.id?' selected':''));
     row.type='button';const txt=el('span',undefined,'contact-row-text');
     const detail=isSaved(c)?(c.email||c.phone):'';
     const linkState=c.revoked_at?'解除 '+N.date(c.revoked_at):c.linked_at?(business(c)?'受付 ':'受け取り ')+N.date(c.linked_at)+' · '+pushStatus(c):'';
     txt.append(el('strong',c.display_name),el('small',[editionLabel(c),detail,linkState].filter(Boolean).join(' · ')));
     const unreadHere=!c.revoked_at&&!c.chat_hidden_at&&c.unread;
     const badge=el('span',unreadHere?'未読 '+c.unread:status(c),'state'+(unreadHere||c.linked_at&&!c.revoked_at?' on':''));
     row.append(txt,badge);
     row.addEventListener('click',()=>void run(()=>openContact(c.id,mode)));
     if(mode==='chats'&&canHide(c)){
       const group=el('div',undefined,'revoked-chat-row'),remove=el('button','一覧から消す','hide-revoked');
       remove.type='button';remove.dataset.contactId=c.id;remove.addEventListener('click',()=>hideRevoked(c));
       group.append(row,remove);container.append(group);
     }else if(mode==='chats'&&!business(c)&&!c.chat_hidden_at){
       const group=el('div',undefined,'active-chat-row'),remove=el('button','削除','remove-chat');
       remove.type='button';remove.dataset.contactId=c.id;remove.setAttribute('aria-label',c.display_name+'のチャットを削除');
       remove.addEventListener('click',()=>removeChat(c));
       group.append(row,remove);container.append(group);
     }else container.append(row);
   }
   if(!list.childElementCount)list.append(el('p',mode==='chats'?'新しいチャットはありません。':'電話帳に連絡先を追加できます。','muted'));
   list.scrollTop=listScroll;
 }
 function showContact(fill=true){
   const c=selected();$('selected-panel').hidden=!c;$('edit-panel').hidden=!editing;
   if(displayedContact!==selectedId){
     clearAttachment();pending=null;closeInvite();
     const body=$('message-body'),thread=$('history');
     if(displayedContact&&body.value)drafts.set(displayedContact,body.value);
     else drafts.delete(displayedContact);
     displayedContact=selectedId;body.value=drafts.get(selectedId)||'';
     historySignature='';thread.replaceChildren();thread.dataset.more='false';
   }
   syncInvite(c);
   $('edit-title').textContent=promoting?'電話帳に追加':c?'連絡先を編集':'連絡先を追加';
   if(fill){$('contact-name').value=c?.display_name||'';$('contact-email').value=c?.email||'';$('contact-phone').value=c?.phone||'';$('contact-memo').value=c?.memo||''}
   if(c){
     $('selected-edition').textContent=editionLabel(c);
     $('selected-name').textContent=c.display_name;$('selected-state').textContent=status(c)+(c.linked_at&&!c.revoked_at?' · '+pushStatus(c):'');$('send-panel').hidden=!c.linked_at||!!c.revoked_at;
     $('hide-selected').hidden=mode!=='chats'||(business(c)&&!canHide(c))||!!c.chat_hidden_at;
      $('hide-selected').textContent=canHide(c)?'解除済みのチャットを一覧から消す':'このチャットを削除';
     $('promote-contact').hidden=isSaved(c);
     const email=String(c.email||''),phone=String(c.phone||'');
     $('mail-contact').hidden=!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
     $('mail-contact').href=$('mail-contact').hidden?'mailto:':'mailto:'+encodeURIComponent(email).replace(/%40/g,'@');
     $('call-contact').hidden=!/^[+0-9()\s-]{5,50}$/.test(phone);
     $('call-contact').href=$('call-contact').hidden?'tel:':'tel:'+phone.replace(/[()\s-]/g,'');
   }else $('send-panel').hidden=true;
   updateControls();
 }
 async function reload(preserve=false,accept=()=>true){
   const r=await ownerCall('owner-list');
   if(!accept())return false;
   const next=r.contacts||[],changed=JSON.stringify(next)!==JSON.stringify(contacts);
   contacts=next;ownerEnabled=r.ownerPushEnabled===true;
   for(const c of contacts)currentInvite(c);
   if(!selected()||mode==='chats'&&selected().chat_hidden_at)selectedId='';
   if(!preserve||changed){renderContacts();renderAcceptances();if(gamePanel.open)renderGameOptions()}
   if(!preserve)showContact(true);else if(changed)showContact(false);else{syncInvite(selected());updateControls()}
   return true;
 }
 function closeInvite(){
   displayedInvite=null;$('invite-panel').hidden=true;$('invite-link').value='';
   $('invite-qr').width=1;$('invite-qr').hidden=true;
   $('show-invite').setAttribute('aria-expanded','false');$('show-invite').textContent='専用QRを表示';
 }
 function syncInvite(contact){
   const canInvite=contact&&!business(contact)&&!contact.legacy_qr&&!contact.linked_at&&!contact.revoked_at;
   $('invite-handoff').hidden=!canInvite;
   if(displayedInvite&&(!canInvite||displayedInvite!==currentInvite(contact)))closeInvite();
 }
 function showInvite(contact,value){
   if(!contact||business(contact)||contact.id!==selectedId||!N.validToken(value))throw Error('専用リンクの発行結果を確認してください。');
   const until=Date.parse(contact.invite_expires_at)||Date.now()+7*86400000;
   const copy={token:value,until};
   inviteCopies.set(contact.id,copy);saveInviteCopies();displayedInvite=copy;
   const link=new URL('notices.html',ROOT);link.searchParams.set('v','share-2');link.hash='invite='+value;
   $('invite-link').value=link.href;$('invite-handoff').hidden=false;$('invite-panel').hidden=false;
   $('show-invite').setAttribute('aria-expanded','true');$('show-invite').textContent='専用QRを閉じる';
   const canvas=$('invite-qr');
   try{window.SSYRInviteQR.draw(canvas,link.href);canvas.hidden=false;$('invite-qr-unavailable').hidden=true}
   catch{canvas.hidden=true;$('invite-qr-unavailable').hidden=false}
   $('invite-handoff').scrollIntoView({block:'start'});
 }
 async function issueInvite(){
   const contact=selected();
   if(!contact||business(contact)||contact.legacy_qr||contact.linked_at&&!contact.revoked_at)return;
   if(Date.parse(contact.invite_expires_at)>Date.now()&&
      !confirm('新しい専用QRとリンクを発行しますか？ 以前のQRとリンクは使えなくなります。'))return;
   const result=await ownerCall('owner-invite',{contactId:contact.id});
   if(result.contact?.id!==contact.id||!N.validToken(result.invite))throw Error('専用リンクの発行結果を確認してください。');
   Object.assign(contact,result.contact);showContact(false);renderContacts();
   showInvite(contact,result.invite);feedback('専用QRとリンクを発行しました。');
 }
 function draftTransfer(message){
   const group=el('div'),choose=el('button','登録した相手への下書きに使う','reuse-message');
   choose.type='button';group.append(choose);
   choose.addEventListener('click',()=>{
     group.replaceChildren(choose);
     const recipients=contacts.filter(c=>business(c)===business(selected())&&c.id!==selectedId&&c.linked_at&&!c.revoked_at);
     if(!recipients.length){
       group.append(el('p','相手が名刺で「SHINJIからの連絡を受け取る」を押すと、ここで選べます。'));
       return;
     }
     const label=el('label','下書きを開く相手'),picker=el('select',undefined,'draft-target');
     const placeholder=el('option','相手を選んでください');placeholder.value='';picker.append(placeholder);
     for(const c of recipients){
       const option=el('option',c.display_name+'（登録 '+N.date(c.linked_at)+'）');option.value=c.id;picker.append(option);
     }
     label.append(picker);
     const open=el('button','下書きを開く','open-message-draft');open.type='button';
     group.append(label,open);picker.focus();
     open.addEventListener('click',()=>{
       const to=contacts.find(c=>c.id===picker.value&&c.linked_at&&!c.revoked_at);
       if(!to){feedback('下書きを開く相手を選んでください。',true);return}
       if(drafts.get(to.id)&&drafts.get(to.id)!==message&&!confirm('この相手への入力途中の下書きを置き換えますか？'))return;
       void run(async()=>{
         drafts.set(to.id,message);selectedId=to.id;mode='chats';historyPage=0;editing=false;promoting=false;
         $('search').value='';showContact();renderContacts();
         await history();$('message-body').focus();feedback('宛先と内容を確認し、「チャット送信」を押してください。');
       });
     });
   });
   return group;
 }
 $('owner-chat-latest').addEventListener('click',()=>L.latest($('history')));

 function sentEditButton(m,id,gift){
   const button=el('button','編集','button');button.type='button';
   button.classList.add('sent-edit-button');
   button.addEventListener('click',()=>{
     if(busy||selectedId!==id)return;
     const c=selected();if(!c||business(c)||!c.linked_at||c.revoked_at)return;
     const dialog=document.createElement('dialog');
     dialog.className='sent-edit-dialog';
     const label=el('label','送信済みメッセージを編集');
     const input=document.createElement('textarea');input.rows=5;input.maxLength=2000-(gift?gift[1].length+1:0);
     input.className='sent-edit-input';
     input.value=gift?m.body.slice(0,gift.index).trimEnd():m.attachment_name&&m.body==='添付ファイル'?'':m.body;
     label.append(input);dialog.append(label,el('p',gift?'プレゼントは変更されません。':m.attachment_name?'添付ファイルは変更されません。':'通知は再送しません。','muted'));
     const controls=el('div',undefined,'sent-edit-actions');
     const cancel=el('button','キャンセル','button'),save=el('button','保存','button primary');
     cancel.type=save.type='button';controls.append(cancel,save);dialog.append(controls);
     document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
     cancel.addEventListener('click',()=>dialog.close());
     save.addEventListener('click',()=>void run(async()=>{
       if(selectedId!==id||access!==session)throw Error('編集先を開き直してください。');
       if(!input.value.trim()&&!gift&&!m.attachment_name)throw Error('本文を入力してください。');
       await ownerCall('owner-edit-message',{contactId:id,id:m.id,body:input.value,expectedEditedAt:m.edited_at||null});
       dialog.close();await history();feedback('本文を編集しました。');
     }));
     const session=access;dialog.showModal();input.focus();
   });return button;
 }

 async function history(accept=()=>true,markRead=true){
   if(!selectedId)return;
   const id=selectedId,page=historyPage,r=await ownerCall('owner-history',{contactId:id,page});
   if(!accept()||selectedId!==id||historyPage!==page)return;
   const waiting=selected()?.owner_started&&!selected().linked_at&&!selected().revoked_at;
   const root=$('history'),rows=r.messages||[],sig=JSON.stringify([id,historyPage,waiting,rows]);
   root.dataset.more=String(rows.length===50);
   if(sig!==historySignature){
     const position=L.capture(root),pageKey=id+':'+page,reset=root.dataset.pageKey!==pageKey;
     const previous=reset?new Map():new Map([...root.children].map(node=>[node.dataset.messageId,node]));
     root.dataset.pageKey=pageKey;
     historySignature=sig;root.replaceChildren();
     for(const m of [...rows].reverse()){
       const mine=m.direction!=='inbound',card=el('article',undefined,'bubble '+(mine?'mine':'theirs'));
       card.dataset.messageId=String(m.id||'');
       card.append(el('span',mine?'自分':selected()?.display_name||'相手','bubble-name'));
       if(m.title&&m.title!=='チャット')card.append(el('h3',m.title));
       const body=el('p',m.body,'message-body');
       const gift=mine&&typeof m.body==='string'&&m.body.match(/(?:^|\n)(https:\/\/mumei-s\.github\.io\/ssyr-business-card\/shinji\/gift-20261225\/#k=[a-f0-9]{64})$/);
       if(gift){
         body.textContent=m.body.slice(0,gift.index).trimEnd();
         const link=el('a','🎁 クリスマスカードを見る','button primary');
         link.href=gift[1];link.rel='noreferrer';link.referrerPolicy='no-referrer';
         body.append(document.createElement('br'),link);
       }
        const session=access,current=()=>selectedId===id&&access===session;
        const loadAttachment=()=>{if(!current())throw Error('送信先をご確認ください。');return ownerCall('owner-attachment-get',{contactId:id,id:m.id})};
        const attachmentKey=JSON.stringify([m.attachment_name,m.attachment_mime,m.attachment_bytes]),prior=previous.get(card.dataset.messageId);
        card.dataset.attachmentKey=attachmentKey;
        const attach=prior?.dataset.attachmentKey===attachmentKey&&prior.querySelector('.attachment-inline')|| (typeof N.attachmentView==='function'?N.attachmentView(m,loadAttachment,current,id+':'+session):ownerAttachmentButton(m,()=>void run(async()=>{const helper=await attachmentHelpers();await helper.downloadAttachment(await loadAttachment(),m,current);feedback('添付を表示しました。')})));
       if(attach&&m.body==='添付ファイル')body.hidden=true;
       card.append(body);if(attach)card.append(attach);card.append(el('time',N.date(m.created_at)+(m.edited_at?' · 編集済み':'')+(mine?(m.read_at?' · 既読':waiting?' · 受取待ち':' · 未読'):'')));
       if(mine)card.append(el('small',waiting?'保存済み · 相手の受け取り待ち':m.push_status==='disabled'?'保存済み · 相手の通知 OFF':N.pushLabels[m.push_status]||'通知結果確認中'));
       if(waiting&&mine&&m.body)card.append(draftTransfer(m.body));
       if(mine&&m.id&&selected()?.linked_at&&!selected()?.revoked_at&&!business(selected()))card.append(sentEditButton(m,id,gift));
       if(mine&&m.id)card.append(N.messageDeleteButton(run,
         ()=>ownerCall('owner-delete-message',{contactId:id,id:m.id}),
         async()=>{
           if(historyPage>0&&!root.querySelector('.bubble'))historyPage--;
           await history();
         }));
       root.append(card);
     }
     if(!rows.length)root.append(el('p','会話はまだありません。','muted'));
     L.restore(root,position,{reset,oldPage:historyPage!==0});
   }
   if(markRead&&mode==='chats'&&historyPage===0){
     const ids=rows.filter(m=>m.direction==='inbound'&&!m.read_at).map(m=>m.id);
     if(ids.length){await ownerCall('owner-read',{contactId:id,ids});const c=selected();if(c)c.unread=Math.max(0,(c.unread||0)-ids.length);renderContacts()}
   }
   updateControls();
 }
 async function prepareOwnerPush(){
   if(!canPush||pushPreparing)return;
   pushPreparing=true;updateControls();
   try{
     const [v,reg]=await N.wait(Promise.all([N.config(),navigator.serviceWorker.register(new URL('owner/sw.js',ROOT).href,{scope:new URL('owner/',ROOT).href,updateViaCache:'none'})]),9000,'通知の準備を再試行してください。');
     if(!v.ok||typeof v.vapidPublicKey!=='string')throw Error();
     const k=N.decode(v.vapidPublicKey);if(k.length!==65||k[0]!==4)throw Error();
     // Use the registration returned for OWNER, never the visitor's ready worker.
     const expected=new URL('owner/',ROOT).href;if(reg.scope!==expected)throw Error();
     for(let i=0;i<20&&!reg.active;i++)await new Promise(r=>setTimeout(r,250));
     if(!reg.active)throw Error();
     ownerWorker=reg;ownerKey=k;ownerSub=await N.wait(reg.pushManager.getSubscription(),5000);
   }catch{ownerWorker=null;ownerKey=null}
   finally{pushPreparing=false;updateControls()}
 }
 $('owner-push-on').addEventListener('click',()=>{
   if(busy||!access||!canPush)return;
   const permission=N.wait(Notification.requestPermission(),15000,'通知の許可画面が応答しません。ブラウザーの通知設定をご確認ください。');
   void run(async()=>{
     if(await permission!=='granted')throw Error('通知を許可してください。');
     if(!ownerWorker||!ownerKey)await prepareOwnerPush();
     if(!ownerWorker||!ownerKey)throw Error('通知を準備できませんでした。もう一度お試しください。');
     let sub=await N.wait(ownerWorker.pushManager.getSubscription()),created=false;
     if(sub&&sub.options?.applicationServerKey){const b=new Uint8Array(sub.options.applicationServerKey);if(b.length!==ownerKey.length||!b.every((v,i)=>v===ownerKey[i])){await N.wait(sub.unsubscribe());sub=null}}
     if(!sub){sub=await N.wait(ownerWorker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:ownerKey}),10000);created=true}
     try{const result=await ownerCall('owner-push-on',{subscription:sub.toJSON()});ownerEnabled=result.enabled;ownerSub=sub;feedback('管理者通知をONにしました。')}
     catch(e){if(created)await N.wait(sub.unsubscribe()).catch(()=>{});throw e}
   });
 });
 $('owner-push-off').addEventListener('click',()=>void run(async()=>{await ownerCall('owner-push-off');ownerEnabled=false;if(ownerSub)await N.wait(ownerSub.unsubscribe()).catch(()=>{});ownerSub=null;feedback('管理者通知をOFFにしました。')}));
 $('owner-push-test').addEventListener('click',()=>void run(async()=>{const r=await ownerCall('owner-push-test');feedback(r.status==='accepted'?'管理者テスト通知を送信しました。':N.pushLabels[r.status]||'送信結果未確定',r.status!=='accepted');if(r.status==='expired'){ownerEnabled=false;ownerSub=null}}));
 function changeMode(next){
   if(busy)return;revision++;mode=next;selectedId='';editing=false;promoting=false;historyPage=0;historySignature='';$('invite-panel').hidden=true;setNewChatForm(false);showContact();renderContacts();feedback();
 }
 function setNewChatForm(open){
   $('new-chat-form').hidden=!open;
   $('new-chat').setAttribute('aria-expanded',String(open));
   if(open)$('new-chat-name').focus();
 }
 $('new-chat').addEventListener('click',()=>setNewChatForm($('new-chat-form').hidden));
 $('cancel-new-chat').addEventListener('click',()=>setNewChatForm(false));
 $('new-chat-form').addEventListener('submit',event=>{
   event.preventDefault();
   void run(async()=>{
     const name=$('new-chat-name').value.trim(),body=$('new-chat-body').value.trim();
     if(!body)throw Error('最初のメッセージを入力してください。');
     const request=await getStartRequest(name,body);
     const result=await ownerCall('owner-start-chat',request);
     if(!result?.contact?.id||(result.invite!==null&&result.invite!==request.invite))throw Error('作成結果を確認できません。同じ内容でもう一度お試しください。');
     clearStartRequest();
     $('new-chat-form').reset();setNewChatForm(false);
     contacts=[result.contact,...contacts.filter(c=>c.id!==result.contact.id)];
     selectedId=result.contact.id;historyPage=0;editing=false;promoting=false;
     $('search').value='';$('invite-panel').hidden=true;
     showContact();renderContacts();
     if(result.invite)showInvite(result.contact,result.invite);
     feedback(result.invite?'専用QRとリンクを用意しました。':'作成済みのチャットを開きました。');
     await history();
   });
 });
 $('owner-back-list')?.addEventListener('click',()=>{
   if(busy)return;
   if(!editing){revision++;selectedId='';historyPage=0;historySignature='';promoting=false;showContact();renderContacts();feedback()}
   $('owner-directory')?.scrollIntoView({block:'start',behavior:'auto'});
 });
 $('tab-chats').addEventListener('click',()=>changeMode('chats'));
 $('tab-contacts').addEventListener('click',()=>changeMode('contacts'));
 $('promote-contact').addEventListener('click',()=>{if(busy||!selected())return;revision++;editing=true;promoting=true;showContact();$('edit-panel').scrollIntoView({block:'start'});$('contact-name').focus()});
 async function launchState(){
   // The card repository hosts this page on the same origin as MUUMEI.
   try{const r=await fetch('/muumei-public/muumei-config.json',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000)});const c=await r.json();ready=r.ok&&c.ready===true&&String(c.appUrl).replace(/\/+$/,'')==='https://mumei-s.github.io/muumei-public'}catch{ready=false}
   $('muumei-state').textContent=ready?'正式公開を確認しました。':'正式公開前';updateControls();
 }
 function showSetup(code=''){
   setupCode=/^[A-F0-9]{20}$/.test(code)?code:'';
   $('setup-code-label').hidden=!!setupCode;
   $('setup-code').required=!setupCode;
   $('setup-code').value=setupCode;
   $('setup-panel').hidden=false;$('login-panel').hidden=true;
 }
 function checkPassword(password,minimum=12){
   const length=new TextEncoder().encode(password).length;
   if(length<minimum||length>72)throw Error('パスワードは'+minimum+'文字以上、72バイト以内で入力してください。');
 }
 async function finishLogin(token,keep=false){
   if(!validSession(token))throw Error('ログインできませんでした。');
   access=token;
   try{await reload()}catch(e){access='';if(e.status===401||e.status===403){saveSession('');showReconnect(false)}else{saveSession(token,keep);showReconnect(true)}throw e}
   $('login-panel').hidden=true;$('setup-panel').hidden=true;$('owner-console').hidden=false;
   saveSession(access,keep);showReconnect(false);clearAuthInputs();feedback('ログインしました。');void launchState();void prepareOwnerPush();
 }
 $('show-setup').addEventListener('click',()=>{feedback();showSetup()});
 $('back-to-login').addEventListener('click',()=>{clearAuthInputs();$('setup-panel').hidden=true;$('login-panel').hidden=false;feedback()});

 $('show-setup-password').addEventListener('change',e=>{for(const id of ['setup-password','setup-confirm'])$(id).type=e.target.checked?'text':'password'});
 $('login-form').addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
   const password=$('login-password').value;
   checkPassword(password,9);
   const r=await N.call('card-owner-login',{password,remember:$('remember-owner').checked});
   $('login-password').value='';
   await finishLogin(r.accessToken,r.remember===true);
 })});
 $('setup-form').addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
   const code=setupCode||$('setup-code').value.trim().toUpperCase();
   const password=$('setup-password').value;
   checkPassword(password);
   if(password!==$('setup-confirm').value)throw Error('確認用パスワードが一致していません。');
   if(!/^[A-F0-9]{20}$/.test(code))throw Error('初回設定コードをご確認ください。');
   const r=await N.call('card-owner-setup',{code,password,remember:$('remember-setup').checked});
   clearAuthInputs();
   $('setup-panel').hidden=true;$('login-panel').hidden=false;
   try{await finishLogin(r.accessToken,r.remember===true)}catch{feedback('パスワードを設定しました。新しい専用パスワードでログインしてください。',true)}
 })});
 function handleSetupFragment(){
   const fragment=new URLSearchParams(location.hash.slice(1));
   if(N.validThreadId(fragment.get('contact'))){
     requestedContact=fragment.get('contact');
     window.history.replaceState(null,'',location.pathname+location.search);
     openRequestedContact();
   }else if(fragment.has('setup')){
     const code=(fragment.get('setup')||'').toUpperCase();
     window.history.replaceState(null,'',location.pathname+location.search);
     if(!access&&!busy)showSetup(code);
   }else if(fragment.has('access_token')||fragment.has('refresh_token')||fragment.has('error')||fragment.has('error_code')){
     window.history.replaceState(null,'',location.pathname+location.search);
     if(!access)feedback('電話帳専用パスワードでログインしてください。');
   }
 }
 handleSetupFragment();
 window.addEventListener('hashchange',handleSetupFragment);
 $('logout').addEventListener('click',()=>void run(async()=>{
   const old=access;
   try{await N.call('card-owner-logout',{},old);hideConsole();feedback('ログアウトしました。')}
   catch(e){hideConsole();feedback('この画面からログアウトしました。通信状態をご確認ください。',true)}
 }));
 $('search').addEventListener('input',renderContacts);
 editionFilter.addEventListener('change',()=>{
   if(selected()&&!matchesEdition(selected())){
     selectedId='';historyPage=0;editing=false;promoting=false;showContact();
   }
   setNewChatForm(false);renderContacts();
 });
 $('reload').addEventListener('click',()=>void run(async()=>{await reload();if(selectedId)await history();if(canPush&&(!ownerWorker||!ownerKey))await prepareOwnerPush();await launchState();feedback('更新しました。')}));
 $('new-contact').addEventListener('click',()=>{if(busy)return;revision++;mode='contacts';selectedId='';pending=null;historyPage=0;editing=true;promoting=false;$('invite-panel').hidden=true;showContact();renderContacts();$('edit-panel').scrollIntoView({block:'start'});$('contact-name').focus()});
 $('contact-form').addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
   const fields={name:$('contact-name').value,email:$('contact-email').value,phone:$('contact-phone').value,memo:$('contact-memo').value};
   if(!fields.email.trim()&&!fields.phone.trim())throw Error('メールまたは電話番号を入力してください。');
   const r=await ownerCall(promoting?'owner-promote':selectedId?'owner-edit':'owner-create',{...fields,contactId:selectedId});
   selectedId=r.contact.id;historyPage=0;editing=false;promoting=false;mode='contacts';await reload();if(selected()?.linked_at)await history();feedback('電話帳に保存しました。');
 })});
 $('show-invite').addEventListener('click',()=>{
   if(displayedInvite){closeInvite();return}
   const contact=selected();if(!contact)return;
   const copy=currentInvite(contact);
   if(copy)showInvite(contact,copy.token);else void run(issueInvite);
 });
 $('reissue').addEventListener('click',()=>void run(issueInvite));
 $('hide-selected').addEventListener('click',()=>removeChat(selected()));
 $('owner-transfer-start')?.addEventListener('click',()=>{const c=selected();if(!c||business(c)||busy||!confirm('相手本人の機種変更であることを確認しましたか？ 旧端末は解除されます。引き継ぎリンクは本人にだけ渡してください。'))return;const id=c.id;void run(async()=>{const result=await ownerCall('owner-transfer-start',{contactId:id});closeInvite();await reload();const helper=await attachmentHelpers();await helper.showTransferHandoff(result,true);feedback('本人専用の機種変更用QRを発行しました。')})});
 $('revoke').addEventListener('click',()=>{if(!selectedId||!confirm('この相手の端末登録を解除しますか？'))return;void run(async()=>{await ownerCall('owner-revoke',{contactId:selectedId});closeInvite();await reload();feedback('登録を解除しました。')})});
 function activeShareUrl(){
   const c=selected();
   if(!c||!displayedInvite||currentInvite(c)!==displayedInvite){
     closeInvite();feedback('リンクの有効期限または受け取り状況を確認してください。',true);return '';
   }
   return $('invite-link').value;
 }
 async function copyInvite(){
   const url=activeShareUrl();if(!url)return;
   try{await N.wait(navigator.clipboard.writeText(url));feedback('専用リンクをコピーしました。')}
   catch{$('invite-link').focus();$('invite-link').select();feedback('リンクを選択しました。長押ししてコピーしてください。')}
 }
 $('copy-invite').addEventListener('click',()=>void run(copyInvite));
 $('share-invite').addEventListener('click',()=>{
   const url=activeShareUrl();if(!url)return;
   if(!navigator.share){void run(copyInvite);return}
   void navigator.share({title:'SHINJIとの個別チャット',url}).catch(e=>{
     if(e.name!=='AbortError'){ $('invite-link').focus();$('invite-link').select();feedback('共有できませんでした。「リンクをコピー」を使えます。',true)}
   });
 });
 $('send-form').addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
   if(!selectedId)return;
   const title='チャット',body=$('message-body').value.trim(),file=attachmentFile,c=selected(),contactId=selectedId;
   if(!body&&!file)throw Error('メッセージを入力してください。');
   if(file&&(!c||business(c)||!c.linked_at||c.revoked_at))throw Error('登録済みのSHINJI個別チャットを選んでください。');
   const signature=JSON.stringify([contactId,title,body,file&&[file.name,file.size,file.type,file.lastModified]]);
   if(!pending||pending.signature!==signature)pending={signature,requestId:N.requestId()};
   const fields={contactId,title,body,requestId:pending.requestId};
   if(file&&file.size>5*1024*1024)feedback('動画を送信中です。完了するまでこの画面を開いておいてください。');
   const r=file?await (await attachmentHelpers()).uploadAttachment(file,fields,access):await ownerCall('owner-send',fields);
   if(!r?.message)throw Error('送信結果を確認できません。再送してください。');
   pending=null;$('send-form').reset();clearAttachment();historyPage=0;
   const push=r.message.push_status,result=push==='disabled'?'相手の通知はOFFまたは未登録です。':N.pushLabels[push]||'通知結果未確定';
   feedback('メッセージを送信しました。 '+result,push==='failed'||push==='expired'||push==='unknown');
   try{await history()}catch{feedback('メッセージを保存しました。 '+result+'。履歴は更新ボタンで確認してください。',true)}
 })});
 $('history-prev').addEventListener('click',()=>void run(async()=>{historyPage=Math.max(0,historyPage-1);await history()}));
 $('history-next').addEventListener('click',()=>void run(async()=>{historyPage++;await history()}));
 async function quietRefresh(){
   // Polling must never acquire the foreground lock, ignore a tap, or replace a
   // newer view. A user action invalidates all previously started read results.
   if(busy||quietBusy||!access||editing||document.visibilityState!=='visible')return;
   quietBusy=true;
   const stamp=revision,token=access,accept=()=>stamp===revision&&!busy&&access===token&&!editing&&document.visibilityState==='visible';
   try{if(await reload(true,accept)&&accept()&&selectedId)await history(accept,false)}
   catch(e){if(accept()&&(e.status===401||e.status===403)){hideConsole();feedback('再ログインしてください。',true)}}
   finally{quietBusy=false;if(!busy)updateControls()}
 }
 window.addEventListener('focus',quietRefresh);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void quietRefresh()});
 if('serviceWorker'in navigator&&navigator.serviceWorker.addEventListener)navigator.serviceWorker.addEventListener('message',e=>{
   if(e.data?.type==='ssyr-owner-open'&&N.validThreadId(e.data.contactId)){
     requestedContact=e.data.contactId;openRequestedContact();
   }else if(e.data?.type==='ssyr-owner-update')void quietRefresh();
 });
 setInterval(quietRefresh,30000);
 function resumeSession(){
   const saved=loadSession();
   if(validSession(saved)&&$('setup-panel').hidden&&!access&&!busy){void run(async()=>{await finishLogin(saved,remembered)})}
 }
 $('owner-reconnect').addEventListener('click',resumeSession);
 window.addEventListener('online',resumeSession);
 resumeSession();
 $('muumei-send').addEventListener('click',()=>{
   const targets=contacts.filter(wantsMuumei);
   if(!ready||!targets.length||!confirm(targets.length+'件の希望者へMUUMEIの正式公開案内を送りますか？'))return;
   void run(async()=>{
     let accepted=0,other=0,duplicates=0;
     for(const c of targets){try{
       // A contact's ID is a deterministic, dedicated request ID for the one-time launch.
       const r=await ownerCall('owner-send',{contactId:c.id,requestId:c.id,purpose:'muumei',title:'MUUMEI 正式公開のお知らせ',body:'会員制プライベートSNS MUUMEIが正式公開されました。名刺のMUUMEI紹介から、招待・会員登録へお進みください。'});
       if(r.duplicate)duplicates++;else if(r.message.push_status==='accepted')accepted++;else other++;
     }catch{other++}}
     feedback('通知サービス受付 '+accepted+'件 ／ 送信済み '+duplicates+'件 ／ その他 '+other+'件');if(selectedId)await history();
   });
 });
 $('recover-page').addEventListener('click',()=>{if((busy||publication&&announcementChanged()||$('message-body').value.trim()||$('contact-form').querySelector('input')?.value)&&!confirm('画面を再読み込みします。未送信の入力は消えることがあります。送信中だった場合は履歴をご確認ください。'))return;location.reload()});
 const appLink=$('owner-app-link');
 if(appLink)appLink.href=new URL('owner/?v=flow-fix-1',ROOT).href;
})();
