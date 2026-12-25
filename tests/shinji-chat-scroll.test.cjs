'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
let pageDelta=0,scrollCalls=0;
function elem(tag){return {tagName:tag,children:[],dataset:{},append(...xs){this.children.push(...xs)},setAttribute(k,v){this[k]=v},scrollIntoView(){scrollCalls++}}}
const ctx={window:{innerHeight:800,scrollBy({top}){pageDelta+=top}},document:{createElement:elem,currentScript:{src:'https://mumei-s.github.io/ssyr-business-card/shinji/chat-layout.js'}},getComputedStyle:r=>({overflowY:r.overflowY}),URL};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('shinji/chat-layout.js','utf8'),ctx);const L=ctx.window.SSYRChatLayout;
const anchor={...elem('article'),dataset:{messageId:'one'},getBoundingClientRect(){return {top:this.top,bottom:this.top+70}},top:100};
const root={children:[anchor],firstElementChild:anchor,lastElementChild:anchor,querySelector(){return anchor},overflowY:'visible',scrollTop:0,scrollHeight:1000,clientHeight:1000,getBoundingClientRect(){return {top:50,bottom:1000}}};
let state=L.capture(root);anchor.top=180;L.restore(root,state);assert.equal(pageDelta,80);L.latest(root);assert.equal(scrollCalls,1);
root.overflowY='auto';root.scrollTop=600;root.clientHeight=400;state=L.capture(root);root.scrollHeight=1200;L.restore(root,state);assert.equal(root.scrollTop,1200);
const body=elem('p'),url='https://mumei-s.github.io/ssyr-business-card/shinji/field-film.mp4';
assert.equal(L.appendSample(body,'Sample\n'+url),true);assert.equal(body.children[0].tagName,'video');assert.equal(body.children[0].preload,'none');assert.equal(body.children[0].playsInline,true);assert.equal(body.children[0].src,url);
assert.equal(L.appendSample(elem('p'),'https://evil.example/field-film.mp4'),false);assert.equal(L.appendSample(elem('p'),url+'?x=1'),false);
const card=fs.readFileSync('shinji/index.html','utf8');assert.match(card,/COMING SOON/);assert.doesNotMatch(card,/href="[^"]*muumei-public\//);
for(const file of ['shinji/notices.html','shinji/owner.html','shinji/owner/index.html']){const html=fs.readFileSync(file,'utf8');assert.ok(html.indexOf('chat-layout.js')<html.indexOf(file.includes('notices')?'notices.js':'owner.js'));assert.match(html,/chat-latest/)}
const js=fs.readFileSync('shinji/notices.js','utf8');assert.match(js,/article!==cursor/);assert.match(js,/L.restore\(root,position/);assert.match(js,/gift-20261225/);
console.log('PASS: mobile anchor, desktop latest, video allowlist, coming-soon no links, script order, existing gift rendering');
