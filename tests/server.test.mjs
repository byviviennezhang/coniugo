import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {setTimeout as delay} from 'node:timers/promises';
import {defaultSettings} from '../src/data.mjs';
import {settingsForLevel} from '../src/levels.mjs';
test('private storage persists and deduplicates reviews, rejects cross-origin mutations',async()=>{
const dir=await mkdtemp(join(tmpdir(),'iv-verb-test-')),port=14322,url=`http://127.0.0.1:${port}`;
let child;const start=async()=>{child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),VERB_DATA_DIR:dir},stdio:'pipe'});let ready=false;for(let i=0;i<50;i++){try{if((await fetch(url+'/health')).ok){ready=true;break;}}catch{}await delay(100);}assert.equal(ready,true);};
const stop=async()=>{child.kill();await new Promise(r=>child.once('exit',r));};
try{await start();const event={id:'test-1',cardId:'essere:presente:0',again:false,at:'2026-10-01T12:00:00.000Z'};const post=(body,origin)=>fetch(url+'/api/sync',{method:'POST',headers:{'Content-Type':'application/json',...(origin?{Origin:origin}:{})},body:JSON.stringify(body)});
assert.equal((await post({events:[event]},'https://evil.example')).status,403);
assert.equal((await post({events:[{...event,cardId:'fake:presente:0'}]})).status,400);
assert.equal((await post({events:[event]})).status,200);const res=await (await post({events:[event]})).json();assert.equal(res.events.length,1);assert.equal(res.progress[event.cardId].reps,1);
const preferences={settings:{...defaultSettings,studyMode:'custom',newPerDay:3,newVerbsPerDay:30,priorityVerbs:['andare'],pausedVerbs:['bere']},at:'2026-10-01T12:01:00.000Z'};
assert.equal((await post({events:[],preferences})).status,200);
const {studyMode,level,customTenses,newPerDay,newVerbsPerDay,priorityVerbs,pausedVerbs,...legacy}=defaultSettings;
const updated=await (await post({events:[],preferences:{settings:{...legacy,size:20},at:'2026-10-01T12:02:00.000Z'}})).json();
assert.equal(updated.preferences.settings.studyMode,'custom');assert.equal(updated.preferences.settings.newPerDay,3);assert.equal(updated.preferences.settings.newVerbsPerDay,30);assert.deepEqual(updated.preferences.settings.priorityVerbs,['andare']);assert.deepEqual(updated.preferences.settings.pausedVerbs,['bere']);
assert.equal((await post({events:[],preferences:{...preferences,settings:{...defaultSettings,newPerDay:999}}})).status,400);
assert.equal((await post({events:[],preferences:{...preferences,settings:{...defaultSettings,newVerbsPerDay:31}}})).status,400);
assert.equal(updated.events.length,1);assert.deepEqual(updated.progress,res.progress);
const b1Settings=settingsForLevel(updated.preferences.settings,'b1');
const b1=await (await post({events:[{...event,id:'test-b1',cardId:'andare:trapassato:0'}],preferences:{settings:b1Settings,at:'2026-10-01T12:03:00.000Z'}})).json();
assert.equal(b1.preferences.settings.level,'b1');assert.equal(b1.preferences.settings.newVerbsPerDay,30);assert.ok(b1.preferences.settings.tenses.includes('anteriore'));assert.equal(b1.events.length,2);
const {level:oldLevel,customTenses:oldMix,...olderClient}=b1.preferences.settings;
const replay=await (await post({events:[],preferences:{settings:olderClient,at:'2026-10-01T12:04:00.000Z'}})).json();
assert.equal(replay.preferences.settings.level,'b1');
assert.equal((await post({events:[],preferences:{settings:{...b1Settings,level:'__proto__'},at:'2026-10-01T12:05:00.000Z'}})).status,400);
assert.equal((await post({events:[],preferences:{settings:{...b1Settings,customTenses:['fake']},at:'2026-10-01T12:05:00.000Z'}})).status,400);
await stop();await start();const restored=await (await fetch(url+'/api/sync')).json();assert.equal(restored.events.length,2);assert.equal(restored.progress[event.cardId].reps,1);
assert.equal((await fetch(url+'/package.json')).status,404);assert.equal((await fetch(url+'/private/verb.sqlite')).status,404);assert.equal((await fetch(url+'/')).status,200);
}finally{if(child?.exitCode===null)await stop();await rm(dir,{recursive:true,force:true});}
});


test('private deployment uses the existing Tailscale owner identity',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'iv-verb-owner-')),file=join(dir,'web.json'),port=14323,url=`http://127.0.0.1:${port}`;
 await writeFile(file,JSON.stringify({user:'owner@example.test'}));
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),VERB_DATA_DIR:dir,VERB_IDENTITY_FILE:file},stdio:'pipe'});
 try{let ready=false;for(let i=0;i<50;i++){try{if((await fetch(url+'/health')).ok){ready=true;break;}}catch{}await delay(100);}assert.equal(ready,true);
 assert.equal((await fetch(url+'/api/sync')).status,403);
 assert.equal((await fetch(url+'/api/sync',{headers:{'tailscale-user-login':'another@example.test'}})).status,403);
 const accepted=await fetch(url+'/api/sync',{headers:{'tailscale-user-login':'owner@example.test'}});assert.equal(accepted.status,200);assert.equal((await accepted.json()).events.length,0);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await rm(dir,{recursive:true,force:true});}
});
