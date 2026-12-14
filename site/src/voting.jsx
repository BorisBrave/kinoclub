import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { titleOf } from './club.mjs';

const endpoint='https://mvpcsfcljvmqjjpcxpyp.supabase.co/functions/v1/kinoclub';
const Context=createContext(null);
function savedToken(){try{return localStorage.getItem('kinoclub:session')||'';}catch{return '';}}
export function ClubProvider({children}) {
  const [token,setToken]=useState(savedToken);
  const [state,setState]=useState(null), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const running=useRef(false), reading=useRef(false), latest=useRef(0);
  async function request(action,values={},session=token) {
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session}`}:{})},body:JSON.stringify({action,...values}),signal:AbortSignal.timeout(20000)});
    const data=await response.json();
    if(!response.ok||data.error) throw Error(data.error||'База временно недоступна.');
    return data;
  }
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{if(running.current||reading.current)return;reading.current=true;const seq=++latest.current;try{const data=await request('state');if(active&&seq===latest.current){setState(data);setError('');}}catch{if(active&&seq===latest.current)setError('Нет связи с базой. Голосование временно недоступно.');}finally{reading.current=false;}};
    refresh();const timer=setInterval(()=>{if(!document.hidden)refresh();},10000);
    const onFocus=()=>refresh();window.addEventListener('focus',onFocus);
    return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',onFocus);};
  },[token]);
  async function act(action,values={}) {
    if(running.current)return;
    running.current=true;latest.current++;
    setBusy(true);setError('');
    try{
      const data=await request(action,values);
      if(action==='login'){
        try{localStorage.setItem('kinoclub:session',data.token);}catch{}
        setToken(data.token);setState(await request('state',{},data.token));
      }else if(action==='logout'){
        try{localStorage.removeItem('kinoclub:session');}catch{}
        setToken('');setState(await request('state',{},''));
      }else setState(data);
      return true;
    }catch(e){setError(e.message==='Failed to fetch'?'Нет связи с базой. Попробуйте ещё раз.':e.message);return false;}
    finally{running.current=false;setBusy(false);}
  }
  return <Context.Provider value={{state,error,busy,act}}>{children}</Context.Provider>;
}
export const useClub=()=>useContext(Context);
export function Voting({round,films}) {
  const {state,error,busy,act}=useClub();
  const [member,setMember]=useState('boris'),[pin,setPin]=useState('');
  const [pending,setPending]=useState('');
  const me=state?.me;
  const closed=!!round.closedAt;
  const choiceName=id=>id==='reroll'?'Заменить подборку':titleOf(films.find(f=>f.id===id)||{title:id});
  async function login(e){e.preventDefault();if(await act('login',{member,pin}))setPin('');}
  async function admin(action){if(await act(action,{roundId:round.id}))setPending('');}
  return <section className="voting-panel" aria-labelledby="vote-title">
    <div className="vote-heading"><div><p className="eyebrow">РЕШАЕМ ВМЕСТЕ</p><h2 id="vote-title">{closed?'Итоги голосования':'Ваш выбор'}</h2></div>{me&&<div className="member-session"><strong>{me.name} · вес {Number(state.myWeight??me.weight).toLocaleString('ru')}</strong><button className="subtle-button" disabled={busy} onClick={()=>act('logout')}>Выйти</button></div>}</div>
    {!state?<p role="status">Подключаемся к клубу…</p>:!me?<form className="login-form" onSubmit={login}><label>Ваше имя<select value={member} onChange={e=>setMember(e.target.value)}>{state.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label><label>Личный PIN<input type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} placeholder="6 цифр"/></label><button className="outline-button" disabled={busy}>{busy?'Входим…':'Войти'}</button><p className="muted small">Вход запомнится на этом устройстве. PIN нужен только вам.</p></form>:null}
    {!closed?<><div className="ballot-options">{[...films.map((f,i)=>({id:f.id,title:titleOf(f),source:i<2?`Letterboxd · № ${f.rank}`:`IMDb · ${f.imdbRating??f.rating} / 10`})),{id:'reroll',title:'Заменить все три фильма',source:'Reroll · новая случайная подборка'}].map(option=><button key={option.id} className={`ballot-option ${state?.myVote===option.id?'selected':''}`} disabled={!me||busy||!!error} aria-pressed={state?.myVote===option.id} onClick={()=>act('vote',{roundId:round.id,choice:option.id})}><span>{option.title}</span><small>{state?.myVote===option.id?'Ваш голос принят':option.source}</small></button>)}</div><p className="muted small" aria-live="polite">Проголосовали {state?.voteCount??0} из {state?.members.length??6}. До завершения выбор можно изменить. После последнего голоса результат определится автоматически.</p></>:<><p className="vote-outcome">{round.outcome==='reroll'?'Подборку заменили':`Выбор клуба: ${choiceName(round.winnerId)}`}</p>{round.tiedOptions?.length>1&&<p className="muted small">Была ничья: {round.tiedOptions.map(choiceName).join(' / ')}. Победитель выбран случайно и зафиксирован.</p>}<div className="result-options">{[...films.map(f=>f.id),'reroll'].map(id=>{
      const voters=(state?.members||[]).filter(m=>round.votes?.[m.id]===id);
      return <article key={id} className={`result-option ${round.outcome===id?'result-winner':''}`}><div className="result-title"><h3>{choiceName(id)}</h3><strong>{Number(round.totals?.[id]||0).toLocaleString('ru')} <small>вес</small></strong></div>{round.outcome===id&&<p className="result-label">Выбор клуба</p>}<div className="voter-chips">{voters.length?voters.map(m=><span key={m.id}>{m.name}<small> ×{Number(round.weights?.[m.id]||1).toLocaleString('ru')}</small></span>):<span className="no-voters">Без голосов</span>}</div></article>;
    })}</div>{round.confirmedAt?<p className="muted small">Фильм подтверждён для просмотра. Веса обновлены.</p>:<p className="muted small">Ожидаем подтверждения организатора. Веса пока сохраняются.</p>}</>}
    {state&&!closed&&<section className="participation" aria-label="Участники голосования"><h3>Кто уже проголосовал</h3><ul>{state.members.map(m=><li key={m.id} className={m.hasVoted?'has-voted':''}><span>{m.name}</span><strong>{m.hasVoted?'✓ Проголосовал':'Ожидаем голос'}</strong></li>)}</ul>{!closed&&<p className="muted small">Выбор каждого скрыт до завершения голосования.</p>}</section>}
    {me?.admin&&<div className="organizer-controls"><p className="eyebrow">ОРГАНИЗАТОР</p>{!closed&&<button className="outline-button" disabled={busy||!state.voteCount} onClick={()=>setPending('close')}>Завершить голосование</button>}{closed&&round.winnerId&&!round.confirmedAt&&<button className="outline-button" disabled={busy} onClick={()=>setPending('confirm')}>Подтвердить фильм и обновить веса</button>}{round.confirmedAt&&!round.watchedAt&&<button className="outline-button" disabled={busy} onClick={()=>setPending('watched')}>Отметить просмотр</button>}{round.watchedAt?<button className="primary-button next-selection" disabled={busy} onClick={()=>setPending('new-round')}>Открыть следующую подборку</button>:round.confirmedAt&&<p className="muted small next-selection-note">Следующая подборка откроется только по твоей кнопке после просмотра. Сейчас новые фильмы не выбираются.</p>}{pending&&<div className="admin-confirm"><p>{({close:'Завершить голосование с уже принятыми голосами?',confirm:'Подтверждаешь этот фильм для просмотра? Веса изменятся один раз.',watched:'Вы уже посмотрели этот фильм?', 'new-round':'Создать новую подборку и открыть голосование?'})[pending]}</p><button className="outline-button" disabled={busy} onClick={()=>admin(pending)}>Подтвердить</button><button className="subtle-button" onClick={()=>setPending('')}>Отмена</button></div>}</div>}
    <div className="vote-weight-list">{state?.members.map(m=><span key={m.id}>{m.name}: {Number(m.weight).toLocaleString('ru')}</span>)}</div><details className="voting-rules"><summary>Как считаются голоса и веса</summary><p>Побеждает один из четырёх вариантов с наибольшей суммой весов. При ничьей сайт случайно выбирает среди лидеров. Reroll заменяет всю тройку и сохраняет веса. После подтверждения фильма у его сторонников вес становится 1; у голосовавших за другие фильмы увеличивается на 0,5, до 3. Голос за reroll и пропуск голосования не меняют вес.</p><p>Третий фильм: IMDb от 7,5, не короче 70 минут, без документального кино. Анимация включена. Обычно требуется от {Number(state?.club.imdbRules?.minVotes||50000).toLocaleString('ru')} оценок; для новинок {state?.club.imdbRules?.recentFromYear}–{(state?.club.imdbRules?.recentFromYear||2025)+1} годов — от {Number(state?.club.imdbRules?.recentMinVotes||10000).toLocaleString('ru')}. Страна производства подтверждена. Индийские фильмы, включая совместные производства с участием Индии, исключены. В пуле {state?.club.imdbRules?.count?.toLocaleString('ru')} фильмов.</p></details>
    {error&&<p className="vote-error" role="alert">{error}</p>}
  </section>;
}
