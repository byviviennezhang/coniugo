import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {build} from 'esbuild';
import catalog from '../src/catalog.mjs';
import {catalogAsJSON} from '../scripts/catalog-json.mjs';

test('the browser data parser preserves the entire catalog exactly without a giant compiled object literal',async()=>{
 const result=await build({entryPoints:['src/catalog.mjs'],bundle:true,format:'cjs',minify:true,write:false,plugins:[catalogAsJSON()]});
 const code=result.outputFiles[0].text;assert.ok(code.includes('JSON.parse('));
 const sandbox={module:{exports:{}}};vm.runInNewContext(code,sandbox);
 assert.equal(JSON.stringify(sandbox.module.exports.default),JSON.stringify(catalog));
});
