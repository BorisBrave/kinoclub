export const GENRES = { Action: 'Боевик', Adventure: 'Приключения', Animation: 'Анимация', Comedy: 'Комедия', Crime: 'Криминал', Drama: 'Драма', Family: 'Семейный', Fantasy: 'Фэнтези', History: 'История', Horror: 'Ужасы', Music: 'Музыка', Mystery: 'Детектив', Romance: 'Мелодрама', 'Science Fiction': 'Фантастика', 'Sci-Fi':'Фантастика', Thriller: 'Триллер', 'TV Movie': 'Телефильм', War: 'Военный', Western: 'Вестерн', Documentary: 'Документальный', Sport:'Спорт', Biography:'Биография', Musical:'Мюзикл', 'Film-Noir':'Нуар' };
export const titleOf = film => film.titleRu || film.title;
export const genresOf = film => (film.genres || []).map(x => GENRES[x] || x);
export const formatDate = value => value ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }).format(new Date(value.length === 10 ? value + 'T12:00:00+03:00' : value)) : '';
export const currentRound = club => club.rounds[club.rounds.length-1];
export const selectedIds = club => new Set(club.rounds.map(r => r.winnerId).filter(Boolean));
export const watchedIds = club => new Set(club.rounds.filter(r => r.watchedAt).map(r => r.winnerId).filter(Boolean));
export function filmStatus(id, club) {
  const rounds = club.rounds.filter(r => r.candidateIds.includes(id));
  if (rounds.some(r => r.winnerId === id && r.discussedAt)) return 'Обсуждён';
  if (rounds.some(r => r.winnerId === id && r.watchedAt)) return 'Просмотрен';
  if (rounds.some(r => r.winnerId === id)) return 'Выбран';
  if (rounds.length) return 'Кандидат';
  return 'Впереди';
}
export function daysBetweenSelections(previous, current) {
  if (!previous || !current) return null;
  const ordinal = value => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { year:'numeric', month:'2-digit', day:'2-digit', timeZone:'Europe/Moscow' }).formatToParts(new Date(value)).map(p=>[p.type,p.value]));
    return Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day))/86400000;
  };
  return Math.round(ordinal(current.createdAt)-ordinal(previous.createdAt));
}
export function selectionInterval(days) {
  if (days === null || days < 0) return '';
  if (days === 0) return 'В тот же день';
  const word = {one:'день',few:'дня',many:'дней',other:'дня'}[new Intl.PluralRules('ru').select(days)];
  return `Через ${days} ${word} после предыдущей подборки`;
}
export function filterFilms(films, { search = '', genre = '', decade = '', country = '', duration = '', hideWatched = false, sort = 'rank' }, club) {
  const q = search.toLocaleLowerCase('ru').trim();
  const watched = hideWatched ? watchedIds(club) : new Set();
  const durationMatches = f => !duration || (f.runtime != null && ({short:f.runtime<=90,medium:f.runtime>90&&f.runtime<=120,long:f.runtime>120&&f.runtime<=180,epic:f.runtime>180})[duration]);
  const result = films.filter(f => (!q || [f.title, f.titleRu, ...(f.directors || [])].filter(Boolean).join(' ').toLocaleLowerCase('ru').includes(q))
    && (!genre || f.genres.includes(genre)) && (!decade || Math.floor(f.year/10)*10 === Number(decade))
    && (!country || f.countries?.includes(country)) && durationMatches(f) && !watched.has(f.id));
  const sorters = { rank: (a,b) => a.rank-b.rank, title: (a,b) => titleOf(a).localeCompare(titleOf(b), 'ru'), year: (a,b) => (b.year || 0)-(a.year || 0), oldest: (a,b) => (a.year || Infinity)-(b.year || Infinity), runtime: (a,b) => (a.runtime || Infinity)-(b.runtime || Infinity), longest: (a,b) => (b.runtime || 0)-(a.runtime || 0), rating: (a,b) => (b.rating || 0)-(a.rating || 0) };
  sorters.votes=(a,b)=>(b.imdbVotes||0)-(a.imdbVotes||0);
  return result.sort(sorters[sort] || sorters.rank);
}
export function validateData(catalog, club) {
  if (!Array.isArray(catalog.films) || catalog.films.length !== 500) throw new Error('В каталоге должно быть 500 фильмов.');
  const ids = new Set(catalog.films.map(f => f.id));
  if (ids.size !== 500) throw new Error('В каталоге есть повторяющиеся фильмы.');
  if (!Array.isArray(club.rounds)) throw new Error('Не удалось прочитать историю клуба.');
  const winners = new Set();
  const rounds = new Set();
  for (const r of club.rounds) {
    if (!r.id || rounds.has(r.id)) throw new Error('Номер раунда повторяется.');
    rounds.add(r.id);
    if (r.candidateIds?.length !== 3 || new Set(r.candidateIds).size !== 3 || r.candidateIds.some(id => !ids.has(id) || winners.has(id))) throw new Error('Некорректная тройка фильмов.');
    if (r.winnerId && !r.candidateIds.includes(r.winnerId)) throw new Error('Победитель должен быть одним из кандидатов.');
    if (r.watchedAt && !r.winnerId) throw new Error('Для просмотра сначала выберите фильм.');
    if (r.discussedAt && !r.watchedAt) throw new Error('Для обсуждения сначала отметьте просмотр.');
    if (r.winnerId) winners.add(r.winnerId);
  }
}
