'use strict';
// Run with node --test tests/shinji-attachment-limits.test.cjs (Node 20+).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const root = join(__dirname,'..','shinji');
const source = readFileSync(join(root,'notice-common.js'),'utf8');
const MiB = 1024 * 1024;
function load(edition) {
  const window = {}, calls = [];
  const document = {currentScript:{src:'https://example.org/shinji/notice-common.js',dataset:{edition}}};
  const fetch = async (path,options) => {
    calls.push(options);
    return {ok:true,json:async()=>({ok:true})};
  };
  class FormData {
    append(name,value) { this[name] = value; }
  }
  runInNewContext(source,{window,document,navigator:{userAgent:"test"},fetch,FormData,URL,AbortController,setTimeout,clearTimeout});
  return {api:window.SSYRNotice,calls};
}
const movie = size => ({name:'movie.mp4',type:'video/mp4',size});
test('only outgoing SHINJI MP4 supports 30 MiB',async()=>{
  const {api,calls} = load('shinji');
  const send = file => api.uploadAttachment(file,{},'owner-test');
  await send(movie(30*MiB));
  assert.equal(calls[0].body.file.size,30*MiB);
  await assert.rejects(send(movie(30*MiB+1)),/30 MiB/);
  await assert.rejects(send({...movie(6*MiB),name:'wrong.pdf'}),/30 MiB/);
  for (const type of ['image/png','image/jpeg','image/webp','application/pdf']) {
    assert.equal(api.ownerFileLimit({name:'file.mp4',type}),5*MiB);
    await assert.rejects(send({name:'file',type,size:5*MiB+1}),/5 MiB/);
  }
  await api.uploadChatAttachment(movie(5*MiB),{},'a'.repeat(64));
  await assert.rejects(api.uploadChatAttachment(movie(5*MiB+1),{},'a'.repeat(64)),/5 MiB/);
  await assert.rejects(load('business').api.uploadAttachment(movie(6*MiB),{},'owner-test'));
  assert.equal(calls.length,2);
});
test('rejects out-of-range incoming media before any download',()=>{
  const {api,calls} = load('shinji');
  const inbound = {direction:'inbound',attachment_mime:'video/mp4',attachment_name:'movie.mp4',attachment_bytes:5*MiB+1};
  assert.equal(api.attachmentView(inbound),null);
  assert.equal(api.attachmentView({...inbound,direction:'outbound',attachment_bytes:30*MiB+1}),null);
  assert.equal(api.attachmentView({...inbound,direction:'outbound',attachment_mime:'image/jpeg'}),null);
  assert.equal(calls.length,0);
});
