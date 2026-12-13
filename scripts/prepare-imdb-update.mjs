import {readFile,writeFile} from 'node:fs/promises';
import {eligibleForImdb,isIndian} from './imdb-rules.mjs';

const {films,rules,snapshotDate}=JSON.parse(await readFile('site/public/data/imdb.json','utf8'));
const year=Number(snapshotDate.slice(0,4));
if(!films.length||!films.every(f=>eligibleForImdb(f,rules,year))||films.filter(isIndian).length>rules.indiaLimit)throw Error('Invalid public IMDb pool');
const literal=value=>`'${JSON.stringify(value).replaceAll("'","''")}'::jsonb`;
const settings={...rules,count:films.length,recentFromYear:year-rules.recentYears+1,indiaIds:films.filter(isIndian).map(f=>f.id),snapshotDate};
await writeFile('.cache/imdb-update.sql',`begin;
select id from kinoclub_private.room where id for update;
update kinoclub_private.films set eligible_imdb=false where eligible_imdb;
with incoming as (select value as film from jsonb_array_elements(${literal(films)}))
update kinoclub_private.films f set data=f.data||i.film,eligible_imdb=true
from incoming i where f.id=i.film->>'id' and f.source='imdb';
do $$ begin
  if (select count(*) from kinoclub_private.films where eligible_imdb)<>${films.length} then raise exception 'IMDb import incomplete'; end if;
  if exists(select 1 from kinoclub_private.films f join kinoclub_private.films lb on lb.source='letterboxd' and (lb.id=f.id or lb.data->>'imdbId'=f.data->>'imdbId') where f.eligible_imdb) then raise exception 'IMDb overlaps Letterboxd'; end if;
end $$;
update kinoclub_private.room set data=jsonb_set(data,'{imdbRules}',${literal(settings)}) where id;
commit;
`);
console.log(`Prepared update for ${films.length} films; current rounds and votes are preserved.`);
