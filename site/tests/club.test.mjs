import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { drawCandidates, mutateClub } from '../scripts/manage-club.mjs';
import { validateData, filmStatus, selectedIds, filterFilms, daysBetweenSelections, selectionInterval } from '../src/club.mjs';
const catalog = JSON.parse(await readFile(new URL('../public/data/catalog.json', import.meta.url), 'utf8'));
const published = JSON.parse(await readFile(new URL('../public/data/club.json', import.meta.url), 'utf8'));
const fresh = () => ({name:'Test',telegramUrl:'',rounds:[]});
test('real catalog contains exactly 500 ranked films and usable public metadata',()=>{
  validateData(catalog,published);
  assert.match(catalog.snapshotDate,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Set(catalog.films.map(f=>f.rank)).size,500);
  assert.ok(catalog.films.every(f=>f.rank>=1 && f.rank<=500 && f.poster.startsWith('https://') && f.directors.length && f.genres.length && f.year && f.runtime));
});
test('draw never duplicates candidates or includes winners; all remaining choices stay in pool',()=>{
  const films = Array.from({length:6},(_,i)=>({id:String(i)}));
  assert.deepEqual(drawCandidates(films,new Set(['0','1']),()=>0),['2','3','4']);
  assert.deepEqual(drawCandidates(films,new Set(['0','1']),n=>n-1),['5','4','3']);
  assert.throws(()=>drawCandidates(films,new Set(['0','1','2','3'])),/меньше трёх/);
});
test('whole round lifecycle keeps history; losing candidates retain eligibility',()=>{
  let club=mutateClub(fresh(),catalog,'new-round');
  const first=structuredClone(club.rounds[0]);
  const winner=first.candidateIds[0], loser=first.candidateIds[1];
  const input={roundId:'01',date:'2026-12-13'};
  assert.throws(()=>mutateClub(club,catalog,'new-round'),/победителя/);
  assert.throws(()=>mutateClub(club,catalog,'choose',{...input,filmId:'unknown'}),/кандидатов/);
  assert.throws(()=>mutateClub(club,catalog,'choose',{...input,roundId:'99',filmId:winner}),/номер раунда/);
  club=mutateClub(club,catalog,'choose',{...input,filmId:winner});
  assert.equal(filmStatus(winner,club),'Выбран');
  assert.ok(selectedIds(club).has(winner)); assert.ok(!selectedIds(club).has(loser));
  assert.throws(()=>mutateClub(club,catalog,'choose',{...input,filmId:loser}),/зафиксирован/);
  assert.throws(()=>mutateClub(club,catalog,'discussed',input),/просмотр/);
  club=mutateClub(club,catalog,'watched',input);
  assert.equal(filmStatus(winner,club),'Просмотрен');
  club=mutateClub(club,catalog,'discussed',{...input,rating:'8.5',notes:'Обсудили финал.'});
  assert.equal(filmStatus(winner,club),'Обсуждён');
  club=mutateClub(club,catalog,'new-round');
  assert.equal(club.rounds.length,2); assert.equal(club.rounds[0].notes,'Обсудили финал.');
  assert.ok(!club.rounds[1].candidateIds.includes(winner));
  const eligible=catalog.films.filter(f=>!selectedIds(club).has(f.id));
  assert.ok(eligible.some(f=>f.id===loser));
  assert.deepEqual(club.rounds[0].candidateIds,first.candidateIds);
});
test('invalid dates, poll URLs and club ratings are rejected',()=>{
  let club=mutateClub(fresh(),catalog,'new-round');
  const input={roundId:'01'};
  assert.throws(()=>mutateClub(club,catalog,'settings',{...input,meetingDate:'2026-02-31'}),/дата/);
  assert.throws(()=>mutateClub(club,catalog,'settings',{...input,pollUrl:'javascript:alert(1)'}),/ссылка/);
  club=mutateClub(club,catalog,'choose',{...input,filmId:club.rounds[0].candidateIds[0]});
  club=mutateClub(club,catalog,'watched',input);
  assert.throws(()=>mutateClub(club,catalog,'discussed',{...input,rating:'11'}),/Оценка/);
});
test('a previous round can be marked watched after a new round starts',()=>{
  let club=mutateClub(fresh(),catalog,'new-round');
  const winner=club.rounds[0].candidateIds[0];
  club=mutateClub(club,catalog,'choose',{roundId:'01',filmId:winner});
  club=mutateClub(club,catalog,'new-round');
  club=mutateClub(club,catalog,'watched',{roundId:'01'});
  assert.ok(club.rounds[0].watchedAt);
  assert.equal(club.rounds[1].watchedAt,null);
});
test('catalog searches original titles and directors; filters and sorting compose',()=>{
  assert.ok(filterFilms(catalog.films,{search:'Kurosawa'},published).length>0);
  const results=filterFilms(catalog.films,{genre:'Drama',sort:'runtime'},published);
  assert.ok(results.length>0 && results.every(f=>f.genres.includes('Drama')));
  assert.ok(results.every((f,i)=>i===0||results[i-1].runtime<=f.runtime));
});
test('decade, country, duration and watched checkbox compose without excluding losing candidates',()=>{
  const films=[
    {id:'a',title:'A',year:1999,runtime:90,genres:['Drama'],countries:['Japan'],rank:1},
    {id:'b',title:'B',year:1995,runtime:91,genres:['Drama'],countries:['Japan'],rank:2},
    {id:'c',title:'C',year:2001,runtime:120,genres:['Drama'],countries:['Japan'],rank:3},
    {id:'d',title:'D',year:1997,runtime:180,genres:['Drama'],countries:['USA'],rank:4},
    {id:'e',title:'E',year:1998,runtime:181,genres:['Drama'],countries:['Japan'],rank:5},
  ];
  const club={rounds:[{candidateIds:['a','b','c'],winnerId:'a',watchedAt:'2026-12-13'}]};
  assert.deepEqual(filterFilms(films,{decade:'1990',country:'Japan',duration:'medium',hideWatched:true},club).map(f=>f.id),['b']);
  assert.deepEqual(filterFilms(films,{duration:'short'},club).map(f=>f.id),['a']);
  assert.deepEqual(filterFilms(films,{duration:'long'},club).map(f=>f.id),['d']);
  assert.deepEqual(filterFilms(films,{duration:'epic'},club).map(f=>f.id),['e']);
  assert.deepEqual(filterFilms(films,{hideWatched:true,sort:'longest'},club).map(f=>f.id),['e','d','c','b']);
  assert.deepEqual(filterFilms(films,{sort:'oldest'},club).map(f=>f.id),['b','d','e','a','c']);
});
test('selection intervals use Moscow calendar days, including midnight boundaries',()=>{
  const first={createdAt:'2026-12-13T21:30:00Z'};
  const next={createdAt:'2026-12-28T00:01:00+03:00'};
  assert.equal(daysBetweenSelections(first,next),14);
  assert.equal(daysBetweenSelections(first,{createdAt:'2026-12-14T20:59:00Z'}),0);
  assert.equal(selectionInterval(14),'Через 14 дней после предыдущей подборки');
  assert.equal(selectionInterval(21),'Через 21 день после предыдущей подборки');
  assert.equal(selectionInterval(3),'Через 3 дня после предыдущей подборки');
  assert.equal(selectionInterval(0),'В тот же день');
});

test('IMDb catalog is disjoint from Letterboxd and keeps agreed feature-film thresholds',async()=>{
  const imdb=JSON.parse(await readFile(new URL('../public/data/imdb.json', import.meta.url),'utf8'));
  const knownIds=new Set(catalog.films.map(f=>f.id));
  const knownImdb=new Set(catalog.films.map(f=>f.imdbId).filter(Boolean));
  const year=Number(imdb.snapshotDate.slice(0,4));
  assert.equal(imdb.films.length,800);
  assert.equal(imdb.films.filter(f=>f.countries.includes('India')).length,10);
  assert.equal(new Set(imdb.films.map(f=>f.imdbId)).size,imdb.films.length);
  for(const f of imdb.films){
    assert.ok(!knownIds.has(f.id)&&!knownImdb.has(f.imdbId));
    assert.ok(f.imdbRating>=7.5&&f.runtime>=70&&!f.genres.includes('Documentary'));
    assert.ok(f.countryVerified&&f.countries.length);
    assert.ok(f.imdbVotes>=(f.year>=year-1?10000:50000));
  }
  const sorted=filterFilms(imdb.films,{search:'Moonrise',sort:'votes'},fresh());
  assert.ok(sorted.some(f=>f.imdbId==='tt1748122'));
});
