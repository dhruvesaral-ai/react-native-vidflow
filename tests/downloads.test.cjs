const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

function load(name, modules={}) {
  const output={};
  const code=ts.transpile(fs.readFileSync(require.resolve('../src/'+name+'.ts'),'utf8'),{
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020
  });
  new Function('exports','require',code)(output,key=>modules[key]);
  return output;
}
const source=load('source');
const security=load('security');

function bridge(os='android',respond=()=>null) {
  const calls=[];
  const api=load('downloads',{
    'react':{},'react-native':{Platform:{OS:os}},'./source':source,'./security':security,
    './NativeVidFlowDownloads':{default:{async execute(command,payload) {
      const data=JSON.parse(payload);
      calls.push([command,data]);
      return JSON.stringify(respond(command,data));
    }}}
  });
  return {download:api.VidFlowDownload,calls};
}
const videoId='lesson_23';
const url='https://example.org/course.mpd?signature=test';
test('offline source sends no remote URL or license token',()=>{
  const data=JSON.parse(source.configuration({type:'offline',videoId,uri:url,drm:{token:'secret'}},'android'));
  assert.deepEqual(data,{type:'offline',videoId});
});
test('invalid IDs never reach native code',async()=>{
  const {download,calls}=bridge();
  for(const id of ['../secret','a/b','','x'.repeat(129),null]){
    await assert.rejects(download.remove(id));
    assert.throws(()=>source.configuration({type:'offline',videoId:id},'ios'));
  }
  assert.equal(calls.length,0);
});
test('detects DASH and forwards explicit quality',async()=>{
  const {download,calls}=bridge();
  await download.start({videoId,url,quality:720});
  assert.deepEqual(calls,[['start',{videoId,uri:url,quality:720,type:'dash'}]]);
});
test('rejects invalid quality, platform and concurrency',async()=>{
  const {download,calls}=bridge('ios');
  await assert.rejects(download.start({videoId,url}));
  await assert.rejects(download.start({videoId,url,type:'mp4',quality:720}));
  await assert.rejects(download.configure({concurrency:7}));
  await assert.rejects(download.configure({concurrency:0}));
  assert.deepEqual(calls,[]);
});
test('pause resume retry and cancellation address a single item',async()=>{
  const {download,calls}=bridge();
  for(const method of ['pause','resume','retry','cancel'])await download[method](videoId);
  assert.deepEqual(calls.map(c=>c[0]),['pause','resume','retry','cancel']);
  assert.ok(calls.every(c=>c[1].videoId===videoId));
});
test('iOS retry accepts refreshed source only for the same ID',async()=>{
  const {download,calls}=bridge('ios');
  await assert.rejects(download.retry(videoId,{videoId:'different',url}));
  await download.retry(videoId,{videoId,url,type:'hls'});
  assert.equal(calls[0][0],'start');
});
test('cleanup leaves clear, unknown, pending and valid licenses alone',async()=>{
  const {download,calls}=bridge('android',(cmd,payload)=>{
    if(cmd==='list')return ['clear','unknown','pending','valid','expired'].map(id=>({
      videoId:id,protected:id!=='clear',status:id==='pending'?'queued':'completed',bytes:10,totalBytes:10
    }));
    if(cmd==='remaining')return {unknown:null,valid:90,expired:0}[payload.videoId];
    return null;
  });
  await download.removeExpired();
  assert.deepEqual(calls.filter(c=>c[0]==='remove'),[['remove',{videoId:'expired'}]]);
});
test('concurrent readers share a single snapshot',async()=>{
  const {download,calls}=bridge('android',()=>[{videoId,status:'downloading',bytes:1,totalBytes:0}]);
  const [a,b]=await Promise.all([download.getAll(),download.getAll()]);
  assert.deepEqual(a,b);
  assert.equal(a[0].estimatedTime,null);
  assert.equal(calls.length,1);
});
test('renewal requires DRM and uses fresh credentials',async()=>{
  const {download,calls}=bridge();
  await assert.rejects(download.renewLicense({videoId,url}));
  await download.renewLicense({videoId,url,drm:{type:'widevine',token:'new',licenseUrl:'https://example.org/key'}});
  assert.equal(calls[0][0],'renew');
  assert.equal(calls[0][1].token,'new');
});
