import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preserveAssets, entryAssets } from '../scripts/preserve-live-assets.mjs';

test('cached HTML from preceding deployments can still load its old bundle',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'kinoclub-cache-'));
  try{
    await mkdir(join(dir,'assets'));
    await writeFile(join(dir,'index.html'),'<script src="./assets/new.js"></script>');
    await writeFile(join(dir,'assets/new.js'),'new');
    const responses=new Map([
      ['/kinoclub/','<script src="./assets/old.js"></script><link href="./assets/old.css">'],
      ['/kinoclub/assets/retained-builds.json',JSON.stringify({builds:[['old.js','old.css'],['older.js','../../escape.js']]})],
      ['/kinoclub/assets/old.js','old JavaScript'],['/kinoclub/assets/old.css','old CSS'],['/kinoclub/assets/older.js','older JavaScript'],
    ]);
    await preserveAssets(dir,async url=>{assert.equal(url.origin,'https://borisbrave.github.io');return new Response(responses.get(url.pathname)||'',{status:responses.has(url.pathname)?200:404});});
    assert.equal(await readFile(join(dir,'assets/old.js'),'utf8'),'old JavaScript');
    assert.equal(await readFile(join(dir,'assets/older.js'),'utf8'),'older JavaScript');
    assert.deepEqual(JSON.parse(await readFile(join(dir,'assets/retained-builds.json'),'utf8')).builds,[['new.js'],['old.js','old.css'],['older.js']]);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('a failed previous deployment does not prevent publishing the current build',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'kinoclub-cache-'));
  try{
    await mkdir(join(dir,'assets'));await writeFile(join(dir,'index.html'),'<script src="./assets/current.js"></script>');
    await preserveAssets(dir,async()=>{throw Error('Network unavailable');});
    assert.deepEqual(JSON.parse(await readFile(join(dir,'assets/retained-builds.json'),'utf8')).builds,[['current.js']]);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('asset extraction accepts local generated bundles only',()=>{
  assert.deepEqual(entryAssets('<script src="./assets/app.js"></script><link href="./assets/../../escape.css"><script src="https://elsewhere.test/script.js"></script>'),['app.js']);
});
