const cors = { 'Access-Control-Allow-Origin': 'https://borisbrave.github.io', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Vary':'Origin' };
const allowed = new Set(['state','login','logout','vote','close','confirm','new-round','watched']);
const metadataCache=new Map<string,Record<string,unknown>>();
const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(x=>x.toString(16).padStart(2,'0')).join('');
Deno.serve(async (req: Request) => {
  const origin=req.headers.get('Origin');
  if(origin&&!['https://borisbrave.github.io','http://127.0.0.1:4174'].includes(origin)) return new Response(null,{status:403});
  const headers = { ...cors, 'Access-Control-Allow-Origin':origin||cors['Access-Control-Allow-Origin'], 'Content-Type': 'application/json' };
  if(req.method==='OPTIONS') return new Response(null,{headers});
  if(req.method!=='POST') return new Response(JSON.stringify({error:'Method not allowed'}),{status:405,headers});
  try {
    const text=await req.text();
    if(text.length>4096) return new Response(JSON.stringify({error:'Request too large'}),{status:413,headers});
    const input=JSON.parse(text);
    if(!allowed.has(input.action)) return new Response(JSON.stringify({error:'Неизвестное действие.'}),{status:400,headers});
    const token=input.action==='login' ? Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('') : (req.headers.get('Authorization')||'').replace(/^Bearer /,'');
    const payload={action:input.action,member:String(input.member||'').slice(0,40),pin:String(input.pin||'').slice(0,32),choice:input.choice,roundId:input.roundId,tokenHash:await digest(token)};
    // Server key is injected by Supabase, never accepted from a request or sent to a browser.
    const keys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');
    const key=keys.default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if(!key) throw Error('Server configuration missing');
    const dbHeaders:Record<string,string>={apikey:key,'Content-Type':'application/json'};
    if(!keys.default) dbHeaders.Authorization=`Bearer ${key}`;
    const response=await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/kinoclub_gateway`,{method:'POST',headers:dbHeaders,body:JSON.stringify({p:payload})});
    if(!response.ok) return new Response(JSON.stringify({error:'Не удалось сохранить действие. Попробуйте ещё раз.'}),{status:503,headers});
    const data=await response.json();
    // Fetch public Letterboxd descriptions/posters by IMDb ID, retaining IMDb's
    // own rating from the official dataset. Cache in worker memory only:
    // public read requests never write metadata back to the database.
    for(const film of data.films||[]) {
      const cached=metadataCache.get(film.id);
      if(cached&&Date.now()-Date.parse(String(cached.metadataAttemptedAt))<86400000){Object.assign(film,cached);continue;}
      if(!film.id.startsWith('imdb-')||film.poster||!/^tt\d+$/.test(film.imdbId)) continue;
      const extra:Record<string,unknown>={id:film.id,metadataAttemptedAt:new Date().toISOString()};
      try {
        const page=await fetch(`https://letterboxd.com/imdb/${film.imdbId}/`,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(7000)});
        if(page.ok&&page.url.startsWith('https://letterboxd.com/film/')) {
          const html=await page.text();
          const raw=html.match(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)?.[1];
          if(raw) {
            const movie=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));
            extra.poster=typeof movie.image==='string'?movie.image:movie.image?.url;
            extra.letterboxdUrl=page.url;
            const directors=Array.isArray(movie.director)?movie.director:[movie.director];
            extra.directors=directors.filter(Boolean).map(d=>d.name).filter(Boolean);
            const words=String(movie.description||'').trim().split(/\s+/).filter(Boolean);
            if(words.length) {extra.overview=words.slice(0,25).join(' ')+(words.length>25?'…':'');extra.overviewIsExcerpt=true;}
          }
        }
      }catch{/* Leave the title/IMDb facts and retry metadata the next day. */}
      if(metadataCache.size>1000)metadataCache.clear();
      metadataCache.set(film.id,extra);
      Object.assign(film,extra);
    }
    if(input.action==='login' && data.ok) data.token=token;
    return new Response(JSON.stringify(data),{status:data.error?400:200,headers});
  } catch {
    return new Response(JSON.stringify({error:'Не удалось выполнить запрос. Попробуйте ещё раз.'}),{status:400,headers});
  }
});
