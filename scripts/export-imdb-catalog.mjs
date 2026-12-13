import {readFile,writeFile} from 'node:fs/promises';
import {selectImdbPool,withCountryData,DEFAULT_IMDB_RULES} from './imdb-rules.mjs';

const pool=JSON.parse(await readFile('.cache/imdb-pool.json','utf8'));
const catalog=JSON.parse(await readFile('site/public/data/catalog.json','utf8'));
const countries=JSON.parse(await readFile('.cache/imdb-countries.json','utf8'));
const enriched=pool.map(f=>withCountryData(f,countries[f.imdbId]));
const snapshotDate=pool[0]?.imdbSnapshotDate;
const films=selectImdbPool(enriched,catalog.films,DEFAULT_IMDB_RULES,Number(snapshotDate.slice(0,4)));
await writeFile('site/public/data/imdb.json',JSON.stringify({
  source:'https://datasets.imdbws.com/',countrySource:'https://www.wikidata.org/wiki/Property:P495',snapshotDate,
  rules:DEFAULT_IMDB_RULES,films
}));
console.log(`Exported ${films.length} IMDb films outside Letterboxd Top 500.`);
