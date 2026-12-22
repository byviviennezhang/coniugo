import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {gzipSync,gunzipSync} from 'node:zlib';
import {setTimeout as delay} from 'node:timers/promises';

test('static gzip delivery preserves bytes, owner access, fallback and HEAD semantics',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'coniugo-static-')),web=join(dir,'web'),port=14325;
 await mkdir(web);const source=Buffer.from('export const example = "è andata / andato";\n'.repeat(100));
 await writeFile(join(web,'app.js'),source);await writeFile(join(web,'app.js.gz'),gzipSync(source));
 await writeFile(join(web,'fallback.css'),'body { color: blue }');
 const ownerFile=join(dir,'owner.json');await writeFile(ownerFile,JSON.stringify({user:'owner@example.test'}));
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),VERB_DATA_DIR:dir,VERB_WEB_DIR:web,VERB_IDENTITY_FILE:ownerFile},stdio:'pipe'});
 const request=(path,encoding='gzip',method='GET',owner='owner@example.test')=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port,path,method,headers:{'accept-encoding':encoding,'tailscale-user-login':owner}},res=>{
   const parts=[];res.on('data',part=>parts.push(part));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts)}));
  });req.on('error',reject);req.end();
 });
 try{
  let ready=false;for(let i=0;i<50;i++){try{if((await request('/health')).status===200){ready=true;break;}}catch{}await delay(100);}assert.ok(ready);
  const compressed=await request('/app.js');assert.equal(compressed.status,200);assert.equal(compressed.headers['content-encoding'],'gzip');
  assert.equal(compressed.headers.vary,'Accept-Encoding');assert.match(compressed.headers['content-type'],/^text\/javascript/);
  assert.deepEqual(gunzipSync(compressed.body),source);assert.ok(compressed.body.length<source.length/5);
  assert.equal(Number(compressed.headers['content-length']),compressed.body.length);
  for(const encoding of ['identity','gzip;q=0','br, gzip;q=0.000']){const plain=await request('/app.js',encoding);assert.equal(plain.headers['content-encoding'],undefined);assert.deepEqual(plain.body,source);}
  assert.equal((await request('/app.js','gzip;q=0.5')).headers['content-encoding'],'gzip');
  const fallback=await request('/fallback.css');assert.equal(fallback.status,200);assert.equal(fallback.headers['content-encoding'],undefined);
  const head=await request('/app.js','gzip','HEAD');assert.equal(head.headers['content-encoding'],'gzip');assert.equal(head.body.length,0);
  assert.equal(head.headers['content-length'],compressed.headers['content-length']);
  assert.equal((await request('/app.js','gzip','GET','intruder@example.test')).status,403);
  assert.equal((await request('/%2e%2e%2fowner.json')).status,403);
 }finally{const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited;await rm(dir,{recursive:true,force:true});}
});
