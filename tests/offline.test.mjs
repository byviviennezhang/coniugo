import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=(await readFile(new URL('../public/sw.js',import.meta.url),'utf8')).replaceAll('__APP_VERSION__','test-release');
function worker({saved=new Map(),fetcher=async()=>{throw Error('offline')},old=undefined}={}){
 const handlers={},pending=[];let requests=0;
 const cache={match:async request=>saved.get(typeof request==='string'?request:request.url),put:async(request,response)=>saved.set(request.url,response),addAll:async()=>{}};
 const self={location:{origin:'https://coniugo.test'},addEventListener:(name,handler)=>handlers[name]=handler};
 vm.runInNewContext(source,{self,caches:{open:async()=>cache,match:async()=>old},URL,AbortController,setTimeout,clearTimeout,fetch:async(...args)=>{requests++;return fetcher(...args)}});
 return {pending,saved,get requests(){return requests},run(url,mode='cors'){
  let response;handlers.fetch({request:{url,mode,method:'GET'},waitUntil:p=>pending.push(p),respondWith:p=>response=p});return response;
 }};
}
test('downloaded versioned app opens from cache without waiting for an unavailable network',async()=>{
 const url='https://coniugo.test/app.js?v=test-release',saved=new Map([[url,new Response('ready')]]);
 const w=worker({saved,fetcher:()=>new Promise(()=>{})});
 assert.equal(await(await w.run(url)).text(),'ready');assert.equal(w.requests,0);
});
test('offline navigation falls back to the saved shell, while API and version checks bypass the worker',async()=>{
 const w=worker({saved:new Map([['./',new Response('saved shell')]])});
 assert.equal(await(await w.run('https://coniugo.test/','navigate')).text(),'saved shell');
 assert.equal(w.run('https://coniugo.test/api/sync'),undefined);assert.equal(w.run('https://coniugo.test/version.json'),undefined);
});
test('a different release is never substituted for a missing versioned asset, and writes retain worker lifetime',async()=>{
 const unavailable=worker({old:new Response('stale')});
 await assert.rejects(unavailable.run('https://coniugo.test/app.js?v=test-release'),/offline/);
 const available=worker({fetcher:async()=>new Response('fresh')});const url='https://coniugo.test/app.js?v=test-release';
 assert.equal(await(await available.run(url)).text(),'fresh');await Promise.all(available.pending);
 assert.equal(available.pending.length,1);assert.equal(await available.saved.get(url).text(),'fresh');
});
