import {readFile,writeFile} from 'node:fs/promises';
import {eligibleForImdb,DEFAULT_IMDB_RULES} from './imdb-rules.mjs';

const pool=JSON.parse(await readFile('.cache/imdb-pool.json','utf8'));
const catalog=JSON.parse(await readFile('site/public/data/catalog.json','utf8'));
const ids=new Set(catalog.films.map(f=>f.id));
const imdbIds=new Set(catalog.films.map(f=>f.imdbId).filter(Boolean));
const films=pool.filter(f=>eligibleForImdb(f,DEFAULT_IMDB_RULES)&&!ids.has(f.id)&&!imdbIds.has(f.imdbId));
await writeFile('site/public/data/imdb.json',JSON.stringify({
  source:'https://datasets.imdbws.com/',snapshotDate:films[0]?.imdbSnapshotDate,
  rules:DEFAULT_IMDB_RULES,films
}));
console.log(`Exported ${films.length} IMDb films outside Letterboxd Top 500.`);
