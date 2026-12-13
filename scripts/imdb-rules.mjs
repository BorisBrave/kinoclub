export const DEFAULT_IMDB_RULES=Object.freeze({minRating:7.5,minVotes:50000,recentMinVotes:10000,recentYears:2,minRuntime:70,includeAnimation:true,requireKnownCountry:true,indiaLimit:10});
export function eligibleForImdb(film,rules=DEFAULT_IMDB_RULES,currentYear=new Date().getUTCFullYear()){
  const recent=Number(film.year)>=currentYear-rules.recentYears+1;
  return Number(film.year)<=currentYear&&Number(film.imdbRating)>=rules.minRating&&Number(film.imdbVotes)>=(recent?rules.recentMinVotes:rules.minVotes)
    &&Number(film.runtime)>=rules.minRuntime&&Array.isArray(film.genres)
    &&!film.genres.includes('Documentary')&&(rules.includeAnimation||!film.genres.includes('Animation'))
    &&(!rules.requireKnownCountry||(film.countryVerified===true&&Array.isArray(film.countries)&&film.countries.length>0));
}

export function withCountryData(film,country){
  return {...film,...(country?{countries:country.countries,countryCodes:country.countryCodes,countryEntities:country.countryEntities,countryVerified:country.countries.length>0,countrySource:'Wikidata',countryCheckedAt:country.checkedAt,wikidata:country.wikidata}:{} )};
}

export const isIndian=film=>film.countryCodes?.includes('IN')||film.countryEntities?.includes('http://www.wikidata.org/entity/Q668')||film.countries?.includes('India');
export function selectImdbPool(films,letterboxd,rules=DEFAULT_IMDB_RULES,currentYear=new Date().getUTCFullYear()){
  const knownIds=new Set(letterboxd.map(f=>f.id)),knownImdb=new Set(letterboxd.map(f=>f.imdbId).filter(Boolean));
  const seen=new Set();
  const eligible=films.filter(f=>{
    if(!/^tt\d+$/.test(f.imdbId)||seen.has(f.imdbId)||knownIds.has(f.id)||knownImdb.has(f.imdbId)||!eligibleForImdb(f,rules,currentYear))return false;
    seen.add(f.imdbId);return true;
  });
  const india=eligible.filter(isIndian).sort((a,b)=>b.imdbRating-a.imdbRating||b.imdbVotes-a.imdbVotes||a.imdbId.localeCompare(b.imdbId)).slice(0,rules.indiaLimit);
  return [...eligible.filter(f=>!isIndian(f)),...india];
}
