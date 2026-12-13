-- A real database query without exposing participants, PINs, votes or weights.
begin;
create or replace function public.kinoclub_healthcheck()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select true; $$;

revoke all on function public.kinoclub_healthcheck() from public;
grant execute on function public.kinoclub_healthcheck() to anon, authenticated;
commit;
