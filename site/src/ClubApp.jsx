import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ArrowRight, ArrowCounterClockwise, X, MagnifyingGlass, Check, FilmSlate, List, SquaresFour, Copy, CalendarBlank } from '@phosphor-icons/react';
import { titleOf, genresOf, GENRES, formatDate, currentRound, watchedIds, filmStatus, filterFilms, validateData, daysBetweenSelections, selectionInterval } from './club.mjs';
import './club.css';
import '@fontsource-variable/manrope';
import { ClubProvider, useClub, Voting } from './voting.jsx';
import { russianAnnotation } from './annotations.mjs';

const asset = name => `${import.meta.env.BASE_URL}assets/${name}`;
const safeTelegram = value => /^https:\/\/t\.me\/[\w/]+(?:\?[^\s]*)?$/.test(value || '') ? value : null;
function readReveal(id) { try { return JSON.parse(localStorage.getItem(`kinoclub:reveal:${id}`) || '[]').filter(x => [0,1,2].includes(x)); } catch { return []; } }
function Poster({ film, ...props }) {
  const [failed, setFailed] = useState(false);
  return failed || !film.poster ? <div className="poster-fallback" role="img" aria-label={`Постер недоступен: ${titleOf(film)}`}><FilmSlate size={44}/><span>{titleOf(film)}</span></div> : <img src={film.poster} alt={`Постер «${titleOf(film)}»`} onError={() => setFailed(true)} {...props}/>;
}
function MovieDialog({ film, club, onClose }) {
  const active=currentRound(club)?.candidateIds.includes(film.id);
  const [overviewRu,setOverviewRu]=useState(film.overviewRu||''),[translationError,setTranslationError]=useState(''),[translationAttempt,setTranslationAttempt]=useState(0);
  useEffect(()=>{
    if(!active||film.overviewRu){setOverviewRu(film.overviewRu||'');return;}
    let mounted=true;setTranslationError('');setOverviewRu('');
    russianAnnotation(film).then(text=>{if(mounted)setOverviewRu(text);}).catch(()=>{if(mounted)setTranslationError('Не удалось загрузить русский перевод.');});
    return()=>{mounted=false;};
  },[active,film.id,film.overview,film.overviewRu,film.overviewIsExcerpt,translationAttempt]);
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current; dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  const status = filmStatus(film.id, club);
  return <dialog ref={ref} className="movie-dialog" aria-labelledby="movie-title" onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <button className="icon-button modal-close" aria-label="Закрыть сведения о фильме" onClick={onClose}><X size={24}/></button>
    <div className="movie-content"><div className="detail-poster"><Poster film={film}/>{film.letterboxdUrl&&<a className="text-link source-link" href={film.letterboxdUrl} target="_blank" rel="noreferrer">На Letterboxd <ArrowUpRight size={18}/></a>}{film.imdbId&&<a className="text-link source-link" href={`https://www.imdb.com/title/${film.imdbId}/`} target="_blank" rel="noreferrer">На IMDb <ArrowUpRight size={18}/></a>}</div>
      <div className="detail-body"><p className="eyebrow">{film.rank?`TOP 500 · № ${film.rank}`:'СЛУЧАЙНЫЙ ФИЛЬМ IMDb'}{status !== 'Впереди' ? ` · ${status}` : ''}</p>
        <h2 id="movie-title">{titleOf(film)}</h2>{film.titleRu && <p className="muted original-title">{film.title}</p>}
        <p className="detail-subtitle">{[film.year, film.runtime ? `${film.runtime} мин` : null, ...(film.countries || [])].filter(Boolean).join(' · ')}</p>
        <div className="detail-genres">{genresOf(film).map(g => <span key={g}>{g}</span>)}</div>
        <dl><div><dt>Режиссёр</dt><dd>{film.directors?.join(', ') || 'Нет данных'}</dd></div>{film.rating && <div><dt>Оценка {film.ratingSource||'Letterboxd'}</dt><dd className="rating">{film.rating.toFixed(2)} <span>/ {film.ratingSource==='IMDb'?10:5}</span></dd></div>}{film.imdbRating&&film.ratingSource!=='IMDb'&&<div><dt>Оценка IMDb</dt><dd>{film.imdbRating} / 10</dd></div>}</dl>
        <h3>О чём фильм</h3><p className="overview" lang={overviewRu?'ru':active&&!translationError?'ru':'en'} aria-live="polite">{overviewRu || (active&&!translationError?'Загружаем русскую аннотацию…':film.overview||'Аннотация пока недоступна.')}</p>
        {active&&translationError&&<p className="small muted">Русский перевод временно недоступен. Пока показан оригинал.</p>}{active&&translationError&&<button className="text-link" onClick={()=>setTranslationAttempt(n=>n+1)}>Повторить перевод</button>}
        {active&&overviewRu&&!film.overviewRu&&<p className="small muted">Автоматический перевод аннотации.</p>}
        {!active&&!overviewRu&&film.overview&&<p className="small muted">{film.overviewIsExcerpt?'Фрагмент аннотации Letterboxd на английском. Полный текст — по ссылке на фильм.':'Аннотация Letterboxd на английском.'}</p>}
        {film.awards?.length > 0 && <><h3>Награды</h3><ul className="awards">{film.awards.map((a,i) => <li key={i}>{a.url ? <a href={a.url} target="_blank" rel="noreferrer">{a.text}</a> : a.text}</li>)}</ul></>}
        <p className="small muted snapshot-note">Сведения и оценка — снимок каталога, не обновляются при открытии страницы.</p>
      </div></div></dialog>;
}
function RevealCard({ film, index, source, open, onReveal, onDetails, winner }) {
  const colors = ['green','orange','blue'];
  const backRef = useRef(null); const frontRef = useRef(null);
  useEffect(() => { if (open && document.activeElement === backRef.current) frontRef.current?.focus({preventScroll:true}); }, [open]);
  return <div className="candidate-slot"><p className={`candidate-source source-${source}`}>{source==='imdb'?<>IMDb <strong>★ {Number(film.imdbRating??film.rating).toLocaleString('ru')} / 10</strong></>:<>Letterboxd <strong>№ {film.rank} из 500</strong></>}</p><article className={`reveal-card color-${colors[index]} ${open ? 'is-open' : ''}`}><div className="flip-inner">
    <button ref={backRef} className="card-back" onClick={onReveal} aria-label={`Открыть карточку ${index+1}`} tabIndex={open ? -1 : 0} aria-hidden={open}>
      <img src={asset(`card-${colors[index]}-v2.webp`)} alt=""/><span className="card-number">0{index+1}</span><span className="card-hint">Нажмите, чтобы открыть <ArrowUpRight size={18}/></span>
    </button><div className="card-front" inert={!open ? true : undefined} aria-hidden={!open}>
      <button ref={frontRef} className="poster-button" onClick={onDetails} aria-label={`О фильме «${titleOf(film)}»`}><Poster film={film}/>{winner && <span className="winner-badge"><Check weight="bold"/> Смотрим</span>}</button>
      <div className="film-caption"><h2>{titleOf(film)}</h2><p>{[film.year, film.directors?.join(', '), film.runtime ? `${film.runtime} мин` : null].filter(Boolean).join(' · ')}</p><p>{genresOf(film).slice(0,3).join(' · ')}</p><button className="text-link" onClick={onDetails}>О фильме <ArrowUpRight size={18}/></button></div>
    </div></div></article></div>;
}
function RoundView({ catalog, club, onDetails, onCatalog }) {
  const round = currentRound(club);
  const [revealed, setRevealed] = useState(() => round ? readReveal(round.id) : []);
  const [copied, setCopied] = useState(false); const [copyError,setCopyError] = useState(false);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  function reveal(index) { setRevealed(prev => [...new Set([...prev,index])]); }
  useEffect(() => { if (round) { try { localStorage.setItem(`kinoclub:reveal:${round.id}`, JSON.stringify(revealed)); } catch {} } }, [round?.id, revealed]);
  if (!round) return <section className="empty-state"><FilmSlate size={48}/><h1>Первый вечер впереди</h1><p>Подборка появится, когда организатор начнёт первый раунд.</p><button className="primary-button" onClick={onCatalog}>Посмотреть каталог</button></section>;
  const films = round.candidateIds.map(id => catalog.films.find(f => f.id === id));
  const allOpen = revealed.length === 3; const poll = safeTelegram(round.pollUrl) || safeTelegram(club.telegramUrl);
  function revealAll() { timers.current.forEach(clearTimeout); [0,1,2].forEach(i => { timers.current.push(setTimeout(() => reveal(i), i*240)); }); }
  function replay() { timers.current.forEach(clearTimeout); setRevealed([]); }
  const ballot = `${club.name} · Подборка от ${formatDate(round.createdAt)}\n\n` + films.map((f,i) => `${i+1}. ${titleOf(f)} (${f.year})\n${f.letterboxdUrl}`).join('\n\n');
  async function copy() { try { await navigator.clipboard.writeText(ballot); setCopied(true); setCopyError(false); timers.current.push(setTimeout(() => setCopied(false), 2500)); } catch { setCopyError(true); } }
  if(round.winnerId){
    const winner=films.find(f=>f.id===round.winnerId);
    return <><section className="selected-film" aria-label="Выбранный фильм"><button className="selected-poster" onClick={()=>onDetails(winner)} aria-label={`О фильме «${titleOf(winner)}»`}><Poster film={winner}/></button><div className="selected-copy"><p className="eyebrow">{round.watchedAt?'ПОСМОТРЕЛИ ВМЕСТЕ':'НАШ СЛЕДУЮЩИЙ ПРОСМОТР'}</p><h1>{titleOf(winner)}</h1><p className="muted">{[winner.year,winner.directors?.join(', '),winner.runtime?`${winner.runtime} мин`:null].filter(Boolean).join(' · ')}</p><p className="selected-description">{round.watchedAt?'Фильм отмечен как просмотренный. Следующую подборку откроет Борис.':'Выбор сделан. Этот фильм остаётся здесь до просмотра; следующая подборка пока не создаётся.'}</p><button className="text-link" onClick={()=>onDetails(winner)}>О фильме <ArrowUpRight size={18}/></button></div></section><Voting round={round} films={films}/></>;
  }
  return <><section className="round-heading"><div><p className="eyebrow">Подборка от {formatDate(round.createdAt)}</p><h1>Что смотрим дальше?</h1></div><p className="intro">Откройте три карточки.<br/>{' '}Выберите один фильм вместе.</p></section>
    {round.meetingDate && <p className="meeting-date"><CalendarBlank size={18}/> Встреча — {formatDate(round.meetingDate)}</p>}
    <section className="reveal-grid" aria-label="Три фильма текущего раунда">{films.map((film,i) => <RevealCard key={film.id} film={film} index={i} source={round.candidateSources?.[i]||(i<2?'letterboxd':'imdb')} open={revealed.includes(i)} onReveal={() => reveal(i)} onDetails={() => onDetails(film)} winner={round.winnerId === film.id}/>)}</section>
    <section className="reveal-actions" aria-live="polite">{!allOpen ? <><button className="primary-button" onClick={revealAll}>Открыть все карточки</button><p className="muted">У всех участников одна и та же тройка.</p></> : <>
      {round.winnerId ? <p className="chosen-summary"><Check weight="bold" size={22}/> {round.watchedAt ? 'Посмотрели' : round.confirmedAt ? 'Смотрим' : 'Итог голосования'}: {titleOf(films.find(f => f.id === round.winnerId))}</p> : <p className="muted">Два фильма из Letterboxd Top 500 · один из IMDb ≥ 7,5</p>}
      <div className="after-reveal"><button className="subtle-button" onClick={replay}><ArrowCounterClockwise size={17}/>Повторить раскрытие</button>{poll && <button className="subtle-button" onClick={copy}><Copy size={17}/>{copied ? 'Скопировано' : 'Скопировать тройку'}</button>}</div>
      {copyError && <label className="copy-fallback">Не удалось скопировать автоматически. Выделите текст:<textarea readOnly value={ballot} onFocus={e=>e.target.select()}/></label>}
    </>}</section>{allOpen&&<Voting round={round} films={films}/>}</>;
}
function Catalog({ catalog, club, onDetails, imdb=false }) {
  const initialFilters = { search:'',genre:'',decade:'',country:'',duration:'',hideWatched:false,sort:imdb?'rating':'rank' };
  const [filters, setFilters] = useState(initialFilters); const [view, setView] = useState(imdb?'list':'grid'); const [limit, setLimit] = useState(60);
  const films = filterFilms(catalog.films.filter(f=>imdb?!f.rank:f.rank), filters, club);
  const genres = [...new Set(catalog.films.flatMap(f => f.genres))].sort((a,b) => (GENRES[a] || a).localeCompare(GENRES[b] || b, 'ru'));
  const decades = [...new Set(catalog.films.map(f=>Math.floor(f.year/10)*10))].sort((a,b)=>b-a);
  const countries = [...new Set(catalog.films.flatMap(f=>f.countries || []))].sort((a,b)=>a.localeCompare(b));
  const activeFilters = Boolean(filters.search || filters.genre || filters.decade || filters.country || filters.duration || filters.hideWatched || filters.sort !== initialFilters.sort);
  const update = (key,value) => { setFilters(f => ({...f,[key]:value})); setLimit(60); };
  return <section className="catalog"><div className="section-heading"><p className="eyebrow">ВАША КИНОБИБЛИОТЕКА</p><h1>{imdb?'Открытия с IMDb':'Пятьсот поводов собраться'}</h1><p className="muted">{imdb?`IMDb ≥ 7,5 · ${catalog.films.length.toLocaleString('ru')} фильмов вне Letterboxd Top 500`:'Letterboxd Top 500'} · версия от {formatDate(catalog.snapshotDate)}</p>{imdb&&<p className="muted imdb-pool-note">Игровые фильмы и анимация от 70 минут, без документального кино. От {Number(catalog.rules?.minVotes||50000).toLocaleString('ru')} оценок; для новинок текущего и предыдущего года — от {Number(catalog.rules?.recentMinVotes||10000).toLocaleString('ru')}. Только фильмы с подтверждённой страной производства. Индийские фильмы, включая совместные производства с участием Индии, исключены.</p>}</div>
    <div className="catalog-tools"><label className="search-box"><MagnifyingGlass size={21}/><input aria-label="Поиск по названию или режиссёру" placeholder="Фильм или режиссёр" value={filters.search} onChange={e => update('search',e.target.value)}/></label>
      <select aria-label="Жанр" value={filters.genre} onChange={e => update('genre',e.target.value)}><option value="">Все жанры</option>{genres.map(g => <option key={g} value={g}>{GENRES[g] || g}</option>)}</select>
      <select aria-label="Годы выхода" value={filters.decade} onChange={e=>update('decade',e.target.value)}><option value="">Все годы</option>{decades.map(d=><option key={d} value={d}>{d}–{d+9}</option>)}</select>
      {countries.length>0&&<select aria-label="Страна" value={filters.country} onChange={e=>update('country',e.target.value)}><option value="">Все страны</option>{countries.map(c=><option key={c}>{c}</option>)}</select>}
      <select aria-label="Длительность" value={filters.duration} onChange={e=>update('duration',e.target.value)}><option value="">Любая длительность</option><option value="short">До 90 минут</option><option value="medium">91–120 минут</option><option value="long">121–180 минут</option><option value="epic">Больше 3 часов</option></select>
      <select aria-label="Сортировка" value={filters.sort} onChange={e => update('sort',e.target.value)}>{!imdb&&<option value="rank">По месту в топе</option>}<option value="title">По названию</option><option value="year">Сначала новые</option><option value="oldest">Сначала старые</option><option value="runtime">Сначала короткие</option><option value="longest">Сначала длинные</option><option value="rating">{imdb?'По оценке IMDb':'По оценке Letterboxd'}</option>{imdb&&<option value="votes">По числу оценок</option>}</select>
      <div className="view-toggle"><button className="icon-button" aria-label="Сетка постеров" aria-pressed={view==='grid'} onClick={() => setView('grid')}><SquaresFour size={22}/></button><button className="icon-button" aria-label="Список фильмов" aria-pressed={view==='list'} onClick={() => setView('list')}><List size={23}/></button></div></div>
    <div className="catalog-options"><p className="result-count muted" aria-live="polite">Найдено: {films.length}</p><label className="watched-toggle"><input type="checkbox" checked={filters.hideWatched} onChange={e=>update('hideWatched',e.target.checked)}/>Скрыть просмотренные</label>{activeFilters && <button className="subtle-button reset-filters" onClick={()=>{setFilters(initialFilters);setLimit(60);}}>Сбросить фильтры</button>}</div>{films.length ? <><div className={view === 'grid' ? 'catalog-grid' : 'catalog-list'}>{films.slice(0,limit).map(film => {
      const status = filmStatus(film.id,club); const done = ['Просмотрен','Обсуждён'].includes(status);
      const badge = done ? 'Просмотрен' : status === 'Выбран' ? 'Выбор клуба' : status === 'Кандидат' ? (currentRound(club)?.candidateIds.includes(film.id) ? 'В текущей подборке' : 'Был в подборке') : '';
      return <button className={`catalog-film ${done ? 'is-watched' : ''}`} key={film.id} onClick={() => onDetails(film)}><div className="catalog-poster"><Poster film={film} loading="lazy"/><span className={`rank-badge ${imdb?'imdb-rating-badge':''}`}>{imdb?`★ ${Number(film.imdbRating).toLocaleString('ru')} / 10`:film.rank}</span>{done && <span className="watched-badge" aria-label={status}><Check weight="bold" size={20}/></span>}</div><div className="catalog-caption"><h2>{titleOf(film)}</h2><p>{film.year}{film.runtime ? ` · ${film.runtime} мин` : ''}</p>{view==='list' && <p>{[film.directors?.join(', '),genresOf(film).join(', ')].filter(Boolean).join(' · ')}</p>}{imdb&&<p className="imdb-votes">★ {Number(film.imdbRating).toLocaleString('ru')} / 10 · {Number(film.imdbVotes).toLocaleString('ru')} оценок</p>}{badge && <span className={`film-status ${done ? 'done' : ''}`}>{badge}</span>}</div></button>;
    })}</div>{limit < films.length && <div className="load-more"><button className="outline-button" onClick={() => setLimit(n => n+60)}>Показать ещё {Math.min(60,films.length-limit)}</button></div>}</> : <div className="empty-state compact"><MagnifyingGlass size={36}/><h2>Ничего не нашлось</h2><p>Попробуйте другое название или снимите фильтры.</p><button className="text-link" onClick={() => {setFilters(initialFilters);setLimit(60);}}>Очистить поиск и фильтры</button></div>}</section>;
}
function ImdbCatalog({club,liveFilms,onDetails}) {
  const [data,setData]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{const controller=new AbortController();setError('');fetch(`${import.meta.env.BASE_URL}data/imdb.json`,{signal:controller.signal,cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Не удалось загрузить каталог IMDb.');return r.json();}).then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>controller.abort();},[retry]);
  if(error)return <section className="empty-state" role="alert"><h1>{error}</h1><button className="outline-button" onClick={()=>setRetry(n=>n+1)}>Попробовать ещё раз</button></section>;
  if(!data)return <section className="empty-state" role="status">Загружаем фильмы IMDb…</section>;
  const catalog={...data,films:data.films.map(f=>({...f,...liveFilms.find(extra=>extra.id===f.id)}))};
  return <Catalog key="imdb" imdb catalog={catalog} club={club} onDetails={onDetails}/>;
}
function History({ catalog, club, onDetails, onRound }) {
  const {state}=useClub();
  const optionTitle=id=>id==='reroll'?'Reroll':titleOf(catalog.films.find(f=>f.id===id)||{title:id});
  const rounds = [...club.rounds].reverse();
  return <section className="history"><div className="section-heading"><p className="eyebrow">НАШ ОБЩИЙ КИНОДНЕВНИК</p><h1>История клуба</h1><p className="muted">Все подборки, выбранные фильмы и то, что осталось после титров.</p></div>
    {!rounds.length ? <div className="empty-state"><FilmSlate size={44}/><h2>Всё ещё впереди</h2><p>Здесь появится первая подборка клуба.</p></div> : rounds.map((round,index) => <article className="history-round" key={round.id}>
      <div className="history-heading"><h2>Подборка от {formatDate(round.createdAt)}</h2>{round.meetingDate && <span className="muted">Встреча {formatDate(round.meetingDate)}</span>}<span className="round-status">{round.outcome==='reroll'?'Reroll':round.discussedAt ? 'Обсудили' : round.watchedAt ? 'Посмотрели' : round.confirmedAt ? 'Фильм подтверждён' : round.winnerId ? 'Итог голосования' : 'Выбираем'}</span></div>
      {rounds[index+1] && <p className="selection-interval muted">{selectionInterval(daysBetweenSelections(rounds[index+1],round))}</p>}
      {!round.closedAt && !round.winnerId && readReveal(round.id).length !== 3 ? <div className="history-unrevealed"><p>Три кандидата уже ждут на главной.</p><button className="text-link" onClick={onRound}>Открыть текущую подборку <ArrowRight size={18}/></button></div> : <div className="history-candidates">{round.candidateIds.map(id => { const f=catalog.films.find(f=>f.id===id); return <button className={`history-film ${round.winnerId===id ? 'is-winner' : ''}`} key={id} onClick={() => onDetails(f)}><div className="history-poster"><Poster film={f} loading="lazy"/></div><div><p className="eyebrow">{round.winnerId===id ? 'ВЫБОР КЛУБА' : round.closedAt ? 'БЫЛ В ПОДБОРКЕ' : 'КАНДИДАТ'}</p><h3>{titleOf(f)}</h3><p className="muted">{f.year}{f.runtime?` · ${f.runtime} мин`:''}</p>{round.winnerId===id && <span className="film-status done"><Check size={16}/> {round.discussedAt ? 'Обсуждён' : round.watchedAt ? 'Просмотрен' : 'Смотрим'}</span>}</div></button>; })}</div>}
      {round.closedAt&&<details className="history-ballot"><summary>Голоса и результат</summary>{round.tiedOptions?.length>1&&<p>Ничья между {round.tiedOptions.map(optionTitle).join(' / ')}. Победитель выбран случайно.</p>}{Object.entries(round.votes||{}).map(([id,choice])=><p key={id}>{state?.members.find(m=>m.id===id)?.name||id} · {Number(round.weights?.[id]||1).toLocaleString('ru')}: {optionTitle(choice)}</p>)}{Object.entries(round.totals||{}).map(([id,total])=><p key={id}><strong>{optionTitle(id)}: {Number(total).toLocaleString('ru')}</strong></p>)}</details>}
      {round.winnerId && <div className="history-outcome">{round.selectedAt && <p>Выбрали {formatDate(round.selectedAt)}</p>}{round.watchedAt && <p>Посмотрели {formatDate(round.watchedAt)}</p>}{round.discussedAt && <p>Обсудили {formatDate(round.discussedAt)}{round.rating !== null ? ` · Оценка клуба ${round.rating} / 10` : ''}</p>}{round.notes && <p className="club-notes">{round.notes}</p>}{!round.watchedAt && <p className="muted">Фильм выбран и исключён из следующих подборок. Просмотр ещё впереди.</p>}</div>}
    </article>)}</section>;
}
export function App() { return <ClubProvider><ClubScreen/></ClubProvider>; }
function ClubScreen() {
  const live=useClub();
  const [data,setData] = useState(null); const [error,setError] = useState('');
  const route = () => ['catalog','imdb','history'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'round';
  const [page,setPage] = useState(route); const [film,setFilm] = useState(null); const [reload,setReload] = useState(0);
  useEffect(() => { const handler=()=>{setPage(route());setFilm(null); window.scrollTo({top:0});}; window.addEventListener('hashchange',handler); return ()=>window.removeEventListener('hashchange',handler); }, []);
  useEffect(() => { const controller = new AbortController(); setError('');
    Promise.all(['catalog','club','overrides'].map(name => fetch(`${import.meta.env.BASE_URL}data/${name}.json`, {signal:controller.signal,cache:'no-cache'}).then(r => {if(!r.ok) throw new Error('Не удалось загрузить каталог.'); return r.json();})))
      .then(([catalog,club,overrides]) => { catalog.films=catalog.films.map(f=>({...f,...overrides[f.id],id:f.id,rank:f.rank}));validateData(catalog,club);setData({catalog,club}); })
      .catch(e=>{if(e.name!=='AbortError')setError(e.message);});return ()=>controller.abort(); },[reload]);
  const go = target => { location.hash=target; }; const club=live.state?.club??data?.club;
  const catalog=data?{...data.catalog,films:[...data.catalog.films.map(f=>({...f,...live.state?.films?.find(extra=>extra.id===f.id)})),...(live.state?.films||[]).filter(f=>!data.catalog.films.some(base=>base.id===f.id))]}:null;
  const watched=club&&catalog?catalog.films.filter(f=>f.rank&&watchedIds(club).has(f.id)).length:0;
  const displayError=error||(!live.state?live.error:'');
  return <><header className="site-header"><div className="header-inner"><a className="brand" href="#round" aria-label="Киноклуб — выбор фильма"><img src={asset('club-mark.png')} alt=""/><span>{club?.name || 'Киноклуб'}</span></a><nav aria-label="Основная навигация">{[['round','Выбор'],['catalog','Каталог 500'],['imdb','IMDb'],['history','История']].map(([key,label])=><a href={`#${key}`} key={key} aria-current={page===key ? 'page' : undefined}>{label}</a>)}</nav><time className="today" dateTime={new Date().toISOString()}>{formatDate(new Date().toISOString())}</time></div></header>
    <main id="main-content" className={`main-content page-${page}`}>{displayError ? <div className="empty-state" role="alert"><h1>Не удалось открыть киноклуб</h1><p>{displayError}</p><button className="primary-button" onClick={()=>setReload(n=>n+1)}>Попробовать ещё раз</button></div> : !data||!live.state ? <div className="empty-state" role="status"><FilmSlate size={44}/><p>Готовим кинозал…</p></div> : page==='round' ? <RoundView key={currentRound(club)?.id || 'empty'} catalog={catalog} club={club} onDetails={setFilm} onCatalog={()=>go('catalog')}/> : page==='imdb' ? <ImdbCatalog club={club} liveFilms={live.state?.films||[]} onDetails={setFilm}/> : page==='catalog' ? <Catalog key="letterboxd" catalog={catalog} club={club} onDetails={setFilm}/> : <History catalog={catalog} club={club} onDetails={setFilm} onRound={()=>go('round')}/>}</main>
    {data && <><aside className="progress-strip" aria-label="Прогресс клуба"><div className="progress-inner"><strong>Наш путь по Top 500</strong><progress value={watched} max="500" aria-label="Просмотрено фильмов"/><span>{watched} / 500</span><a className="text-link" href="#catalog">Перейти в каталог <ArrowRight size={19}/></a></div></aside><footer className="site-footer"><p>Кино, ради которого стоит собраться.</p><p><a href={catalog.source} target="_blank" rel="noreferrer">Список и сведения — Letterboxd</a><span> · </span><span>Данные фильмов — TMDB через Letterboxd</span></p></footer></>}
    {film && <MovieDialog key={film.id} film={{...film,...catalog.films.find(f=>f.id===film.id)}} club={club} onClose={()=>setFilm(null)}/>}
  </>;
}
