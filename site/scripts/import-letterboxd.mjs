import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const cache = path.join(root, '../.cache/letterboxd');
const target = path.join(root, 'public/data/catalog.json');
const source = 'https://letterboxd.com/official/list/letterboxds-top-500-films/';
await mkdir(cache, { recursive: true });
await mkdir(path.dirname(target), { recursive: true });
const decode = s => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
async function get(url, name) {
  const file = path.join(cache, name + '.html');
  try { return await readFile(file, 'utf8'); } catch {}
  const response = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Kinoclub/1.0 (personal film club; one-time catalog snapshot)' } });
  if (!response.ok) throw new Error(`${response.status} ${url}; import stopped, previous catalog preserved`);
  const text = await response.text();
  if (!text.includes('<html')) throw new Error(`Not HTML: ${url}`);
  await writeFile(file, text);
  return text;
}
const first = await get(source, 'list-1');
const snapshotLabel = first.match(/As of ([A-Za-z]+ \d+, \d{4})/)?.[1];
if (!snapshotLabel) throw new Error('Cannot identify list version');
const snapshotDate = new Date(snapshotLabel + ' 12:00:00 UTC').toISOString().slice(0,10);
const entries = [];
for (let page = 1; page <= 5; page++) {
  const html = page === 1 ? first : await get(`${source}page/${page}/`, `list-${page}`);
  for (const match of html.matchAll(/<div\b[^>]*data-item-slug="([^"]+)"[^>]*>/g)) {
    const tag = match[0];
    const display = decode(tag.match(/data-item-name="([^"]+)"/)?.[1] || '');
    const rank = Number(tag.match(/data-list-index="(\d+)"/)?.[1]) + 1;
    const year = Number(display.match(/\((\d{4})\)$/)?.[1]) || null;
    entries.push({ id: match[1], rank, title: display.replace(/ \(\d{4}\)$/, ''), year });
  }
}
if (entries.length !== 500 || new Set(entries.map(f => f.id)).size !== 500 || new Set(entries.map(f => f.rank)).size !== 500) throw new Error(`Expected exactly 500 unique movies/ranks; received ${entries.length}`);
const films = new Array(500);
let index = 0;
async function worker() {
  while (index < entries.length) {
    const i = index++;
    const film = entries[i];
    const url = `https://letterboxd.com/film/${film.id}/`;
    const html = await get(url, film.id);
    const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    if (!raw) throw new Error(`No structured movie data: ${film.id}`);
    const data = JSON.parse(raw.replace(/\/\*[\s\S]*?\*\//g, '').trim());
    if (data['@type'] !== 'Movie' || !data.image || !Array.isArray(data.director)) throw new Error(`Incomplete movie: ${film.id}`);
    const d = data.duration?.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
    const words = decode(data.description || '').trim().split(/\s+/);
    films[i] = { ...film, title: decode(data.name || film.title), letterboxdUrl: url, poster: data.image,
      directors: data.director.map(x => decode(x.name)), genres: data.genre || [],
      countries: (data.countryOfOrigin || []).map(x => x.name), runtime: d ? Number(d[1] || 0) * 60 + Number(d[2] || 0) : null,
      overview: words.slice(0,25).join(' ') + (words.length > 25 ? '…' : ''), overviewIsExcerpt: words.length > 25, overviewLanguage: 'en',
      rating: Number(data.aggregateRating?.ratingValue) || null, ratingSource: 'Letterboxd',
      tmdbId: Number(html.match(/themoviedb\.org\/movie\/(\d+)/)?.[1]) || null,
      imdbId: html.match(/imdb\.com\/title\/(tt\d+)/)?.[1] || null, awards: [] };
    if ((i + 1) % 25 === 0) console.log(`Movie metadata: ${i + 1}/500`);
    await new Promise(resolve => setTimeout(resolve, 150));
  }
}
await Promise.all([worker(), worker()]);
const result = { source, snapshotDate, importedAt: new Date().toISOString(), films: films.sort((a,b) => a.rank-b.rank) };
await writeFile(target + '.tmp', JSON.stringify(result, null, 2) + '\n');
const { rename } = await import('node:fs/promises');
await rename(target + '.tmp', target);
console.log(`Saved ${films.length} films. Snapshot ${snapshotDate}.`);
