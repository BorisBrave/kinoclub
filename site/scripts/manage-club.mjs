import { randomInt } from 'node:crypto';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { validateData, selectedIds } from '../src/club.mjs';

export function drawCandidates(films, excluded, pick = randomInt) {
  const pool = films.filter(f => !excluded.has(f.id)).map(f => f.id);
  if (pool.length < 3) throw new Error('Осталось меньше трёх доступных фильмов.');
  const result = [];
  for (let i=0; i<3; i++) result.push(pool.splice(pick(pool.length), 1)[0]);
  return result;
}
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
export function mutateClub(club, catalog, command, input = {}) {
  const next = structuredClone(club);
  validateData(catalog, next);
  const round = command === 'new-round' ? next.rounds.at(-1) : next.rounds.find(r => r.id === input.roundId);
  const date = input.date || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
  if (!isDate(date)) throw new Error('Дата должна быть в формате ГГГГ-ММ-ДД.');
  if (command === 'new-round') {
    if (round && !round.winnerId) throw new Error('Сначала зафиксируйте победителя текущего раунда.');
    next.rounds.push({ id: String(next.rounds.length + 1).padStart(2, '0'), createdAt: new Date().toISOString(), candidateIds: drawCandidates(catalog.films, selectedIds(next)), winnerId: null, meetingDate: input.meetingDate || '', pollUrl: '', watchedAt: null, discussedAt: null, rating: null, notes: '' });
  } else {
    if (!round) throw new Error('Укажите существующий номер раунда: это защищает историю от случайной перезаписи.');
    if (command === 'choose') {
      if (round.winnerId) throw new Error('Победитель уже зафиксирован.');
      if (!round.candidateIds.includes(input.filmId)) throw new Error('Фильм должен быть одним из трёх кандидатов.');
      round.winnerId = input.filmId;
      round.selectedAt = date;
    } else if (command === 'watched') {
      if (!round.winnerId || round.watchedAt) throw new Error('Сначала выберите фильм; повторный просмотр не перезаписывает историю.');
      round.watchedAt = date;
    } else if (command === 'discussed') {
      if (!round.watchedAt || round.discussedAt) throw new Error('Сначала отметьте просмотр; обсуждение уже могло быть сохранено.');
      const rating = input.rating ? Number(input.rating) : null;
      if (rating !== null && (!Number.isFinite(rating) || rating < 0 || rating > 10)) throw new Error('Оценка клуба: число от 0 до 10.');
      round.discussedAt = date; round.notes = input.notes || ''; round.rating = rating;
    } else if (command === 'settings') {
      if (input.meetingDate !== undefined) round.meetingDate = input.meetingDate;
      if (input.pollUrl !== undefined) {
        if (input.pollUrl && !/^https:\/\/t\.me\/[\w/]+(?:\?[^\s]*)?$/.test(input.pollUrl)) throw new Error('Нужна ссылка на опрос https://t.me/...');
        round.pollUrl = input.pollUrl;
      }
    } else throw new Error(`Неизвестная команда ${command}`);
  }
  if (next.rounds.some(r => r.meetingDate && !isDate(r.meetingDate))) throw new Error('Некорректная дата встречи.');
  validateData(catalog, next);
  return next;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = new URL('../public/data/club.json', import.meta.url);
  const club = JSON.parse(await readFile(file, 'utf8'));
  const catalog = JSON.parse(await readFile(new URL('../public/data/catalog.json', import.meta.url), 'utf8'));
  const input = { roundId: process.env.ROUND_ID, filmId: process.env.FILM_ID, date: process.env.EVENT_DATE || undefined, meetingDate: process.env.MEETING_DATE || undefined, pollUrl: process.env.POLL_URL || undefined, notes: process.env.CLUB_NOTES, rating: process.env.CLUB_RATING };
  const next = mutateClub(club, catalog, process.argv[2], input);
  await writeFile(new URL(file + '.tmp'), JSON.stringify(next, null, 2) + '\n');
  await rename(new URL(file + '.tmp'), file);
  console.log(`Сохранено. Раунд ${next.rounds.at(-1).id}: ${next.rounds.at(-1).candidateIds.join(', ')}`);
}
