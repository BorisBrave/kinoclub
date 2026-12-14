-- Only the trusted Edge Function may persist a translation. No public action
-- accepts film metadata. A stale request cannot change a different selection.
create or replace function public.kinoclub_cache_annotation(p_round_id text, p_film_id text, p_annotation jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare s jsonb; r jsonb;
begin
  select data into s from kinoclub_private.room where id for update;
  r:=s->'rounds'->(jsonb_array_length(s->'rounds')-1);
  if r->>'id' is distinct from p_round_id or not(r->'candidateIds' ? p_film_id) then return false; end if;
  if length(coalesce(p_annotation->>'overviewRu','')) not between 10 and 12000
    or coalesce(p_annotation->>'overviewRu','') !~ '[А-Яа-яЁё]'
    or length(coalesce(p_annotation->>'overview','')) not between 10 and 12000 then return false; end if;
  update kinoclub_private.films set data=data||jsonb_build_object(
    'overview',p_annotation->>'overview','overviewRu',p_annotation->>'overviewRu',
    'overviewIsExcerpt',false,'overviewLanguage','ru','overviewTranslation','machine')
    where id=p_film_id and coalesce(data->>'overviewRu','')='';
  return found;
end;
$$;
revoke all on function public.kinoclub_cache_annotation(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.kinoclub_cache_annotation(text,text,jsonb) to service_role;
