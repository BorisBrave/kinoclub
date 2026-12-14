import test from 'node:test';
import assert from 'node:assert/strict';
import {readAnnotation,createAnnotationEnricher} from '../supabase/functions/kinoclub/annotations.mjs';
import {translationChunks,translateRussian,createRussianAnnotations} from '../site/src/annotations.mjs';

const text=Array.from({length:80},(_,i)=>`word${i}`).join(' ')+'.';
const page=`<script type="application/ld+json">/* <![CDATA[ */${JSON.stringify({'@type':'Movie',description:text,director:[{name:'Director'}],image:'https://example.com/poster.jpg'})}/* ]]> */</script>`;
const translated='Полная русская аннотация: история героев, их выбор и обстоятельства встречи.';
test('reads the complete annotation beyond 25 words and decodes entities',()=>{
  assert.equal(readAnnotation(page).overview,text);
  assert.equal(readAnnotation(page).overviewIsExcerpt,false);
  assert.equal(readAnnotation('<script type="application/ld+json">{"description":"A &amp; B &#39;story&#39;"}</script>').overview,"A & B 'story'");
});
test('translation chunks retain the entire input, including a long last sentence',()=>{
  const chunks=translationChunks(text,50);
  assert.equal(chunks.join(' '),text);
  assert.ok(chunks.every(x=>x.length<=50));
});
test('translation sends only public annotation text and joins all result segments',async()=>{
  const result=await translateRussian('A story.',async(url,options)=>{
    assert.equal(url.hostname,'translate.googleapis.com');
    assert.equal(url.searchParams.get('q'),'A story.');assert.equal(url.searchParams.get('tl'),'ru');
    assert.equal(options.headers,undefined);
    return {ok:true,json:async()=>[[['История ','A '],['героев.','story.']]]};
  });
  assert.equal(result,'История героев.');
});
test('deduplicates metadata requests and caches complete source annotations',async()=>{
  let calls=0;
  const enrich=createAnnotationEnricher(async()=>{calls++;return {ok:true,url:'https://letterboxd.com/film/example/',text:async()=>page};});
  const film={id:'example',imdbId:'tt123'};const a={...film},b={...film};
  await Promise.all([enrich(a),enrich(b)]);await enrich({...film});
  assert.equal(calls,1);assert.equal(a.overview,text);assert.equal(a.overviewFullAvailable,true);assert.equal(a.overviewIsExcerpt,false);
});
test('retries source failures without changing movie facts',async()=>{
  let now=0,calls=0,broken=true;
  const enrich=createAnnotationEnricher(async()=>{calls++;if(broken)return {ok:false};return {ok:true,url:'https://letterboxd.com/film/example/',text:async()=>page};},()=>now);
  const first={id:'example',imdbId:'tt123',imdbRating:7.8};await enrich(first);
  assert.equal(first.overviewFullAvailable,false);assert.equal(first.imdbRating,7.8);
  await enrich({id:'example',imdbId:'tt123'});assert.equal(calls,1);
  now=61000;broken=false;const next={id:'example',imdbId:'tt123'};await enrich(next);
  assert.equal(calls,2);assert.equal(next.overview,text);
});
test('browser translation is shared across dialogs and survives reopening the site',async()=>{
  let calls=0,saved='';
  const storage={getItem:()=>saved,setItem:(_,value)=>{saved=value;}};
  const fetcher=async()=>{calls++;return {ok:true,json:async()=>[[[translated,text]]]};};
  const get=createRussianAnnotations(fetcher,storage,()=>100);
  const film={id:'example',overview:text,overviewIsExcerpt:false};
  const values=await Promise.all([get(film),get(film)]);assert.deepEqual(values,[translated,translated]);assert.equal(calls,1);
  assert.equal(await createRussianAnnotations(fetcher,storage,()=>200)(film),translated);assert.equal(calls,1);
  await get({...film,overview:text+' Next.'});assert.equal(calls,2);
});
test('failed translations can be retried and truncated source text is rejected',async()=>{
  let broken=true;
  const get=createRussianAnnotations(async()=>{if(broken)return {ok:false,status:429};return {ok:true,json:async()=>[[[translated,text]]]};});
  const film={id:'example',overview:text,overviewIsExcerpt:false};
  await assert.rejects(get(film));broken=false;assert.equal(await get(film),translated);
  await assert.rejects(get({...film,overviewIsExcerpt:true}));
});
test('does not fetch untrusted URLs or replace an existing Russian annotation',async()=>{
  let calls=0;const enrich=createAnnotationEnricher(async()=>{calls++;throw Error();});
  await enrich({id:'unknown',letterboxdUrl:'https://example.com/film/test/'});
  const film={id:'already-translated',overviewRu:'Готовая русская аннотация.'};await enrich(film);
  assert.equal(calls,0);assert.equal(film.overviewRu,'Готовая русская аннотация.');
});

test('an existing Russian annotation does not prevent missing posters from loading',async()=>{
  const enrich=createAnnotationEnricher(async()=>({ok:true,url:'https://letterboxd.com/film/example/',text:async()=>page}));
  const film={id:'example',imdbId:'tt123',overviewRu:'Русская аннотация.'};await enrich(film);
  assert.equal(film.overviewRu,'Русская аннотация.');assert.equal(film.poster,'https://example.com/poster.jpg');
});
import { createSharedTranslator } from '../supabase/functions/kinoclub/translations.mjs';

test('shared server translation retries provider errors and keeps existing Russian text',async()=>{
  let time=0,calls=0,broken=true;
  const translate=createSharedTranslator(async()=>{calls++;return broken?{ok:false}:{ok:true,json:async()=>[[['Русская полная аннотация.']]]};},()=>time);
  const film={id:'active',overview:'A complete English synopsis.',overviewIsExcerpt:false};
  assert.equal(await translate(film),'');assert.equal(calls,2);
  assert.equal(await translate(film),'');assert.equal(calls,2);
  time=61000;broken=false;
  assert.deepEqual(await Promise.all([translate(film),translate(film)]),['Русская полная аннотация.','Русская полная аннотация.']);assert.equal(calls,3);
  assert.equal(await translate({...film,overviewRu:'Готовый перевод.'}),'Готовый перевод.');assert.equal(calls,3);
  assert.equal(await translate({...film,overviewIsExcerpt:true}),'');
});
