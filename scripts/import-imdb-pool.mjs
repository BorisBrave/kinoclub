import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { DEFAULT_IMDB_RULES, selectImdbPool, withCountryData } from './imdb-rules.mjs';

await mkdir('.cache', { recursive:true });
async function* rows(name) {
  const response=await fetch(`https://datasets.imdbws.com/${name}.tsv.gz`);
  if(!response.ok) throw Error(`IMDb dataset HTTP ${response.status}`);
  const lines=createInterface({input:Readable.fromWeb(response.body).pipe(createGunzip()),crlfDelay:Infinity});
  let first=true;
  for await(const line of lines) { if(first){first=false;continue;} yield line.split('\t'); }
}
const ratings=new Map();
for await(const [id,rating,count] of rows('title.ratings')) {
  if(Number(rating)>=7.5) ratings.set(id,{imdbRating:Number(rating),imdbVotes:Number(count)});
}
console.log(`Rated titles: ${ratings.size}`);
const catalog=JSON.parse(await readFile('site/public/data/catalog.json','utf8'));
const existing=new Map(catalog.films.filter(f=>f.imdbId).map(f=>[f.imdbId,f]));
const films=[];
for await(const [imdbId,type,title,original,adult,year,end,runtime,genres] of rows('title.basics')) {
  if(type!=='movie'||adult!=='0'||!ratings.has(imdbId)||year==='\\N'||Number(year)>new Date().getUTCFullYear()) continue;
  const known=existing.get(imdbId);
  films.push({...known,id:known?.id||`imdb-${imdbId}`,title:known?.title||title,year:Number(year),imdbId,
    ...ratings.get(imdbId),imdbSnapshotDate:new Date().toISOString().slice(0,10),
    ...(known?{}:{rank:null,rating:ratings.get(imdbId).imdbRating,ratingSource:'IMDb',
      runtime:runtime==='\\N'?null:Number(runtime),genres:genres==='\\N'?[]:genres.split(','),directors:[],countries:[],
      imdbUrl:`https://www.imdb.com/title/${imdbId}/`})});
}
await writeFile('.cache/imdb-pool.json',JSON.stringify(films));
const rules={...DEFAULT_IMDB_RULES,includeAnimation:!process.argv.includes('--exclude-animation')};
let countries={};try{countries=JSON.parse(await readFile('.cache/imdb-countries.json','utf8'));}catch{}
const eligible=selectImdbPool(films.map(f=>withCountryData(f,countries[f.imdbId])),catalog.films,rules);
await writeFile('.cache/imdb-eligible.json',JSON.stringify({rules,films:eligible}));
console.log(`Rated movies: ${films.length}; eligible fiction features: ${eligible.length}.`);
