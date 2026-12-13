export function translationChunks(text,limit=1800){
  const chunks=[];let rest=text.trim();
  while(rest.length>limit){
    let at=rest.lastIndexOf(' ',limit);if(at<1)at=limit;
    const c=rest.charCodeAt(at-1);if(c>=0xd800&&c<=0xdbff)at--;
    chunks.push(rest.slice(0,at).trim());rest=rest.slice(at).trim();
  }
  if(rest)chunks.push(rest);return chunks;
}
export async function translateRussian(text,fetcher=fetch){
  const translated=[];
  for(const chunk of translationChunks(text)){
    const url=new URL('https://translate.googleapis.com/translate_a/single');
    for(const [key,value] of Object.entries({client:'gtx',sl:'en',tl:'ru',dt:'t',q:chunk}))url.searchParams.set(key,value);
    const response=await fetcher(url,{signal:AbortSignal.timeout(6000)});
    if(!response.ok)throw Error('Translation HTTP '+response.status);
    const data=await response.json();
    if(!Array.isArray(data[0]))throw Error('Invalid translation');
    const value=data[0].map(row=>typeof row?.[0]==='string'?row[0]:'').join('').trim();
    if(!value)throw Error('Empty translation');translated.push(value);
  }
  const result=translated.join(' ');
  if(!/[а-яё]/i.test(result))throw Error('Russian translation missing');
  return result;
}

export function createRussianAnnotations(fetcher=fetch,storage=null,now=Date.now){
  const key='kinoclub:annotations:v1',pending=new Map();let cache={};
  try{const saved=JSON.parse(storage?.getItem(key)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))cache=saved;}catch{}
  return async film=>{
    if(film.overviewRu)return film.overviewRu;
    const source=String(film.overview||'').trim();
    if(!source||film.overviewIsExcerpt)throw Error('Полная аннотация ещё не загрузилась. Попробуйте позже.');
    const id=film.imdbId||film.id;
    const saved=cache[id];
    if(saved?.source===source&&saved.expires>now()&&typeof saved.text==='string'&&/[а-яё]/i.test(saved.text))return saved.text;
    const requestKey=id+'\n'+source;
    if(!pending.has(requestKey))pending.set(requestKey,translateRussian(source,fetcher).then(text=>{
      cache[id]={source,text,expires:now()+30*86400000,updatedAt:now()};
      cache=Object.fromEntries(Object.entries(cache).sort((a,b)=>b[1].updatedAt-a[1].updatedAt).slice(0,48));
      try{storage?.setItem(key,JSON.stringify(cache));}catch{/* Translation still works with storage disabled. */}
      return text;
    }).finally(()=>pending.delete(requestKey)));
    return pending.get(requestKey);
  };
}

let shared;
export function russianAnnotation(film){
  if(!shared){let storage;try{storage=localStorage;}catch{}shared=createRussianAnnotations(fetch,storage);}
  return shared(film);
}
