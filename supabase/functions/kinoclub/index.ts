import { createAnnotationEnricher } from './annotations.mjs';
import { createSharedTranslator } from './translations.mjs';
const cors = { 'Access-Control-Allow-Origin': 'https://borisbrave.github.io', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Vary':'Origin' };
const allowed = new Set(['state','login','logout','vote','close','confirm','new-round','watched']);
const enrichAnnotation=createAnnotationEnricher();
const translateShared=createSharedTranslator();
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
    // Only server-fetched annotations from the active triple may be cached.
    // Phones receive shared Russian text rather than translating on every visit.
    const rounds=data.club?.rounds||[];
    const activeIds=new Set(rounds[rounds.length-1]?.candidateIds||[]);
    await Promise.all((data.films||[]).filter(film=>activeIds.has(film.id)).map(film=>enrichAnnotation(film)));
    await Promise.all((data.films||[]).filter(film=>activeIds.has(film.id)&&!film.overviewRu).map(async film=>{
      const ru=await translateShared(film);
      if(!ru)return;
      film.overviewRu=ru;
      await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/kinoclub_cache_annotation`,{method:'POST',headers:dbHeaders,
        body:JSON.stringify({p_round_id:rounds[rounds.length-1].id,p_film_id:film.id,p_annotation:{overview:film.overview,overviewRu:ru}}),signal:AbortSignal.timeout(3000)}).catch(()=>{});
    }));
    if(input.action==='login' && data.ok) data.token=token;
    return new Response(JSON.stringify(data),{status:data.error?400:200,headers});
  } catch {
    return new Response(JSON.stringify({error:'Не удалось выполнить запрос. Попробуйте ещё раз.'}),{status:400,headers});
  }
});
