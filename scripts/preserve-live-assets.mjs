import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const live='https://borisbrave.github.io/kinoclub/';
const valid=name=>typeof name==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*\.(js|css|woff2)$/.test(name);
export function entryAssets(html){
  return [...html.matchAll(/(?:src|href)=["']\.\/assets\/([^"']+)["']/g)].map(m=>m[1]).filter(valid);
}
export async function preserveAssets(output='site/dist/client',request=fetch){
  const assets=join(output,'assets');
  await mkdir(assets,{recursive:true});
  const current=entryAssets(await readFile(join(output,'index.html'),'utf8'));
  const fetchLive=path=>request(new URL(path,live),{signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});
  let older=[];
  try{
    const page=await fetchLive('');
    if(page.ok)older.push(entryAssets(await page.text()));
    const manifest=await fetchLive('assets/retained-builds.json');
    if(manifest.ok){const value=await manifest.json();if(Array.isArray(value.builds))older.push(...value.builds.filter(Array.isArray));}
  }catch{console.log('Previous deployment could not be reached; current build remains usable.');}
  const signatures=new Set([current.slice().sort().join('|')]);
  const kept=[current];
  for(const candidate of older){
    const files=[...new Set(candidate.filter(valid))];
    const signature=files.slice().sort().join('|');
    if(!files.length||signatures.has(signature))continue;
    signatures.add(signature);
    let complete=true;
    await Promise.all(files.map(async name=>{
      try{
        try{await access(join(assets,name));return;}catch{/* Fetch missing previous asset. */}
        const response=await fetchLive(`assets/${name}`);
        if(!response.ok)throw Error('Previous asset unavailable');
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(bytes.length>4_000_000)throw Error('Unexpected asset size');
        await writeFile(join(assets,name),bytes);
      }catch{complete=false;}
    }));
    if(complete)kept.push(files);
    if(kept.length===4)break;
  }
  await writeFile(join(assets,'retained-builds.json'),JSON.stringify({builds:kept}));
  console.log(`Kept ${kept.length-1} previous builds for cached browser pages.`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await preserveAssets();
