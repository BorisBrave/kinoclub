// Translations are shared by all devices and persisted by a server-only RPC.
// Transient provider failures are retried after a minute, never cached as text.
export function createSharedTranslator(fetcher=fetch,now=Date.now){
  const pending=new Map(),failed=new Map();
  return async film=>{
    if(film.overviewRu)return film.overviewRu;
    if(!film.overview||film.overviewIsExcerpt||failed.get(film.id)>now())return '';
    const key=film.id+'\n'+film.overview;
    if(!pending.has(key))pending.set(key,(async()=>{
      try{
        const parts=film.overview.match(/[\s\S]{1,1600}(?:\s|$)|[\s\S]{1,1600}/g)||[];
        const translated=await Promise.all(parts.map(async q=>{
          const url=new URL('https://translate.googleapis.com/translate_a/single');
          for(const [k,v] of Object.entries({client:'gtx',sl:'en',tl:'ru',dt:'t',q}))url.searchParams.set(k,v);
          let response;
          for(const host of ['translate.googleapis.com','translate.google.com']){
            url.hostname=host;
            try{response=await fetcher(url,{signal:AbortSignal.timeout(3000)});if(response.ok)break;}catch{/* Try the alternate endpoint. */}
          }
          if(!response?.ok)throw Error('Translation unavailable');
          const value=await response.json();
          const text=value?.[0]?.map(row=>typeof row?.[0]==='string'?row[0]:'').join('').trim();
          if(!text||!/[а-яё]/i.test(text))throw Error('Invalid translation');
          return text;
        }));
        return translated.join(' ');
      }catch{failed.set(film.id,now()+60000);return '';}
    })().finally(()=>pending.delete(key)));
    return pending.get(key);
  };
}
