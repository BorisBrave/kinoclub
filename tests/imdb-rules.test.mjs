import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_IMDB_RULES, eligibleForImdb, selectImdbPool, isIndian } from '../scripts/imdb-rules.mjs';
const film={year:2000,imdbRating:7.5,imdbVotes:50000,runtime:70,genres:['Drama'],countries:['France'],countryVerified:true};
test('inclusive IMDb thresholds accept a qualifying feature film',()=>assert.equal(eligibleForImdb(film),true));
test('excludes documentaries even when they have other fiction genres',()=>assert.equal(eligibleForImdb({...film,genres:['Drama','Documentary']}),false));
test('rejects unknown or below-threshold ratings, vote counts and lengths',()=>{
  for(const change of [{imdbRating:7.4},{imdbRating:null},{imdbVotes:49999},{imdbVotes:undefined},{runtime:69},{runtime:null},{genres:null}])assert.equal(eligibleForImdb({...film,...change}),false);
});
test('animation is an explicit pool rule and does not change documentary exclusion',()=>{
  assert.equal(eligibleForImdb({...film,genres:['Animation']}),true);
  assert.equal(eligibleForImdb({...film,genres:['Animation']},{...DEFAULT_IMDB_RULES,includeAnimation:false}),false);
  assert.equal(eligibleForImdb({...film,genres:['Animation','Documentary']},{...DEFAULT_IMDB_RULES,includeAnimation:true}),false);
});
test('preserves new releases using a lower vote threshold for two calendar years',()=>{
  for(const year of [2025,2026])assert.equal(eligibleForImdb({...film,year,imdbVotes:10000},DEFAULT_IMDB_RULES,2026),true);
  assert.equal(eligibleForImdb({...film,year:2025,imdbVotes:9999},DEFAULT_IMDB_RULES,2026),false);
  assert.equal(eligibleForImdb({...film,year:2024,imdbVotes:9999},DEFAULT_IMDB_RULES,2026),false);
  assert.equal(eligibleForImdb({...film,year:2027},DEFAULT_IMDB_RULES,2026),false);
});

test('requires a verified production country',()=>{
  assert.equal(eligibleForImdb({...film,countryVerified:false}),false);
  assert.equal(eligibleForImdb({...film,countries:[]}),false);
});
test('keeps only ten highest-rated Indian films after thresholds and Letterboxd exclusion',()=>{
  const indian=Array.from({length:13},(_,i)=>({...film,id:'i'+i,imdbId:'tt'+(100+i),countries:['India'],countryCodes:['IN'],imdbRating:8+i/100,imdbVotes:50000+i}));
  const foreign={...film,id:'foreign',imdbId:'tt999',countries:['France','Germany']};
  const duplicate={...foreign,id:'another-id'};
  const unknown={...film,id:'unknown',imdbId:'tt998',countryVerified:false};
  const selected=selectImdbPool([...indian,foreign,duplicate,unknown],[indian[12]],DEFAULT_IMDB_RULES,2026);
  assert.equal(selected.length,11);
  assert.equal(selected.filter(isIndian).length,10);
  assert.ok(!selected.some(f=>['i12','i0','i1','unknown','another-id'].includes(f.id)));
  const tied=selectImdbPool([{...indian[0],imdbRating:9,imdbVotes:60000},{...indian[1],imdbRating:9,imdbVotes:70000}],[],{...DEFAULT_IMDB_RULES,indiaLimit:1},2026);
  assert.equal(tied[0].id,'i1');
});
