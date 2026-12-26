(() => {
 'use strict';
 const select=document.getElementById('chat-theme-select');
 if(!select)return;
 const key=document.querySelector('.owner-sheet')?'ssyr-shinji-owner-theme-v1':'ssyr-shinji-recipient-theme-v1';
 const colors={gold:'#10161a',silver:'#15191e',ocean:'#102432',forest:'#14251f',midnight:'#17172d',pink:'#fff0f5',darkpink:'#100e12',light:'#eef3f7'};
 const apply=value=>{
   const chosen=Object.prototype.hasOwnProperty.call(colors,value)?value:'gold';
   document.documentElement.dataset.chatTheme=chosen;
   select.value=chosen;
   document.querySelector('meta[name="theme-color"]')?.setAttribute('content',colors[chosen]);
 };
 let saved='gold';try{saved=localStorage.getItem(key)||'gold'}catch{}
 apply(saved);
 select.addEventListener('change',()=>{apply(select.value);try{localStorage.setItem(key,select.value)}catch{}});
 window.addEventListener('storage',event=>{if(event.key===key)apply(event.newValue||'gold')});
})();