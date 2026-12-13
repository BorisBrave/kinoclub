export const DEFAULT_IMDB_RULES=Object.freeze({minRating:7.5,minVotes:10000,recentMinVotes:1000,recentYears:2,minRuntime:70,includeAnimation:true});
export function eligibleForImdb(film,rules=DEFAULT_IMDB_RULES,currentYear=new Date().getUTCFullYear()){
  const recent=Number(film.year)>=currentYear-rules.recentYears+1;
  return Number(film.year)<=currentYear&&Number(film.imdbRating)>=rules.minRating&&Number(film.imdbVotes)>=(recent?rules.recentMinVotes:rules.minVotes)
    &&Number(film.runtime)>=rules.minRuntime&&Array.isArray(film.genres)
    &&!film.genres.includes('Documentary')&&(rules.includeAnimation||!film.genres.includes('Animation'));
}
