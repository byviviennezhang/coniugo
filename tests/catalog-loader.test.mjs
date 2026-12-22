import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadDictionary} from '../src/catalog-loader.mjs';

test('cached dictionary survives app updates, with a verified network fallback',async t=>{
  const records = [{id:'venire', forms:['verrà']}];
  const text = JSON.stringify(records);
  const hash = createHash('sha256').update(text).digest('hex');
  const entries = new Map();
  const fetchBefore = globalThis.fetch, cachesBefore = globalThis.caches;
  t.after(()=>{globalThis.fetch=fetchBefore;globalThis.caches=cachesBefore;});
  let old = 'JSON.parse(`'+text.replace('à','\\xE0')+'`)';
  globalThis.caches = {
    open: async()=>({match:key=>entries.get(key)?.clone(),put:(k,v)=>entries.set(k,v),delete:k=>entries.delete(k)}),
    match: async key=>key.endsWith('1.6.2') ? new Response(old) : undefined,
  };
  let requests = 0;
  globalThis.fetch=async()=>{requests++;return new Response(text);};
  assert.deepEqual(await loadDictionary(hash),records);
  old = 'JSON.parse(`[]`)';
  assert.deepEqual(await loadDictionary(hash),records);
  assert.equal(requests,0);
  entries.clear();
  assert.deepEqual(await loadDictionary(hash),records);
  assert.equal(requests,1);
  entries.clear();
  globalThis.fetch=async()=>new Response('[]');
  await assert.rejects(loadDictionary(hash),/Incomplete/);
  assert.equal(entries.size,0);
});
