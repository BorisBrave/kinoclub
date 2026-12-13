function plainText(value){
  return String(value||'').replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|nbsp|lt|gt|hellip|mdash|ndash);/gi,(_,code)=>{
    const named={amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>',hellip:'…',mdash:'—',ndash:'–'};
    if(code.startsWith('#')){const n=parseInt(code.slice(code[1]?.toLowerCase()==='x'?2:1),code[1]?.toLowerCase()==='x'?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}
    return named[code.toLowerCase()]||'';
  }).replace(/<[^>]*>/g,'').trim();
}
export function readAnnotation(html){
  const raw=html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if(!raw)throw Error('Movie metadata missing');
  const json=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));
  const movie=json['@graph']?.find(x=>x['@type']==='Movie')||json;
  const directors=Array.isArray(movie.director)?movie.director:[movie.director];
  const result={overview:plainText(movie.description),overviewIsExcerpt:false};
  const poster=typeof movie.image==='string'?movie.image:movie.image?.url;
  if(poster?.startsWith('https://'))result.poster=poster;
  const names=directors.filter(Boolean).map(d=>d.name).filter(Boolean);
  if(names.length)result.directors=names;
  return result;
}
export function createAnnotationEnricher(fetcher=fetch,now=Date.now){
  const cache=new Map(),pending=new Map();
  async function load(film){
    const extra={overviewFullAvailable:false};
    try{
      let url;
      if(/^tt\d+$/.test(film.imdbId))url=`https://letterboxd.com/imdb/${film.imdbId}/`;
      else if(/^https:\/\/letterboxd\.com\/film\/[a-z\d-]+\/$/.test(film.letterboxdUrl))url=film.letterboxdUrl;
      if(!url)throw Error('No movie reference');
      const page=await fetcher(url,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(6500)});
      if(!page.ok||!/^https:\/\/letterboxd\.com\/film\/[a-z\d-]+\//.test(page.url))throw Error('Movie page unavailable');
      Object.assign(extra,readAnnotation(await page.text()),{letterboxdUrl:page.url});
      if(!extra.overview)throw Error('Empty annotation');
      extra.overviewLanguage='en';extra.overviewFullAvailable=true;
    }catch(error){extra.overviewLoadError=String(error?.message||'Translation unavailable').slice(0,120);}
    if(cache.size>=96)cache.delete(cache.keys().next().value);
    cache.set(film.id,{extra,expires:now()+(extra.overviewFullAvailable?86400000:60000)});
    return extra;
  }
  return async film=>{
    if(film.overviewRu&&film.poster&&film.directors?.length)return;
    let entry=cache.get(film.id)?.expires>now()?cache.get(film.id).extra:null;
    if(!entry){
      if(!pending.has(film.id))pending.set(film.id,load(film).finally(()=>pending.delete(film.id)));
      entry=await pending.get(film.id);
    }
    Object.assign(film,entry);
  };
}
