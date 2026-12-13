import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {eligibleForImdb,DEFAULT_IMDB_RULES} from './imdb-rules.mjs';

const pool=JSON.parse(await readFile('.cache/imdb-pool.json','utf8'));
const catalog={films:pool.filter(f=>eligibleForImdb(f,{...DEFAULT_IMDB_RULES,requireKnownCountry:false}))};
const path='.cache/imdb-countries.json';
let cache={};try{cache=JSON.parse(await readFile(path,'utf8'));}catch{}
const pending=catalog.films.map(f=>f.imdbId).filter(id=>!cache[id]);
const batches=[];for(let i=0;i<pending.length;i+=100)batches.push(pending.slice(i,i+100));
await mkdir('.cache',{recursive:true});
let cursor=0;
async function worker(){
  while(cursor<batches.length){
    const index=cursor++,ids=batches[index];
    const query=`SELECT ?imdb ?film ?country ?countryLabel ?code WHERE {
      VALUES ?imdb { ${ids.map(id=>JSON.stringify(id)).join(' ')} }
      ?film wdt:P345 ?imdb .
      OPTIONAL { ?film wdt:P495 ?country . OPTIONAL { ?country wdt:P297 ?code . } }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
    }`;
    let response;
    for(let attempt=0;attempt<3;attempt++){
      try{
        const url=new URL('https://query.wikidata.org/sparql');url.searchParams.set('query',query);url.searchParams.set('format','json');
        response=await fetch(url,{headers:{Accept:'application/sparql-results+json','User-Agent':'KinoclubCountryAudit/1.0 (https://github.com/BorisBrave/kinoclub)'},signal:AbortSignal.timeout(60000)});
        if(response.ok)break;
        throw Error(`Wikidata HTTP ${response.status}`);
      }catch(e){if(attempt===2)throw e;await new Promise(r=>setTimeout(r,3000*(attempt+1)));}
    }
    const data=await response.json();
    for(const id of ids)cache[id]={countries:[],countryCodes:[],countryEntities:[],wikidata:[],checkedAt:new Date().toISOString()};
    for(const row of data.results.bindings){
      const entry=cache[row.imdb.value];
      if(row.film&&!entry.wikidata.includes(row.film.value))entry.wikidata.push(row.film.value);
      for(const [field,key] of [['countryLabel','countries'],['country','countryEntities'],['code','countryCodes']]){
        if(row[field]&&!entry[key].includes(row[field].value))entry[key].push(row[field].value);
      }
    }
    await writeFile(path,JSON.stringify(cache));
    console.log(`Countries ${index+1}/${batches.length}: ${ids.filter(id=>cache[id].countries.length).length}/${ids.length} found.`);
    await new Promise(r=>setTimeout(r,750));
  }
}
await worker();
console.log(`Checked ${Object.keys(cache).length} IMDb titles.`);
