-- All club tables are private. Only the authenticated server gateway can call
-- this invoker function. Browser clients never receive the server key.
create schema if not exists kinoclub_private;
revoke all on schema kinoclub_private from public, anon, authenticated;
grant usage on schema kinoclub_private to service_role;
create table kinoclub_private.members (
  id text primary key, name text not null unique, pin_hash text not null,
  admin boolean not null default false,
  weight numeric(2,1) not null default 1 check(weight between 1 and 3),
  attempts integer not null default 0, attempt_since timestamptz not null default now()
);
create table kinoclub_private.sessions (
  token_hash text primary key, member_id text not null references kinoclub_private.members(id),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index on kinoclub_private.sessions(member_id);
create table kinoclub_private.room (
  id boolean primary key default true check(id), data jsonb not null
);
create table kinoclub_private.films (
  id text primary key, source text not null check(source in ('letterboxd','imdb')),
  data jsonb not null, eligible_imdb boolean not null default false
);
create index on kinoclub_private.films(id) where eligible_imdb;
alter table kinoclub_private.members enable row level security;
alter table kinoclub_private.sessions enable row level security;
alter table kinoclub_private.room enable row level security;
alter table kinoclub_private.films enable row level security;
revoke all on all tables in schema kinoclub_private from public, anon, authenticated;
grant all on all tables in schema kinoclub_private to service_role;

create or replace function public.kinoclub_gateway(p jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  a text := p->>'action'; m kinoclub_private.members%rowtype;
  s jsonb; r jsonb; votes jsonb; totals jsonb; leaders text[];
  choice text; winner text; rid text; idx integer; count_votes integer;
  participants integer; ids jsonb; snapshot jsonb; item record; result jsonb;
begin
  if a = 'login' then
    select * into m from kinoclub_private.members where id=p->>'member' for update;
    if not found then return jsonb_build_object('error','Неверное имя или PIN.'); end if;
    if m.attempt_since < now() - interval '15 minutes' then
      update kinoclub_private.members set attempts=0, attempt_since=now() where id=m.id;
      m.attempts:=0;
    end if;
    if m.attempts >= 8 then return jsonb_build_object('error','Слишком много попыток. Попробуйте через 15 минут.'); end if;
    if p->>'pin' is null or extensions.crypt(p->>'pin',m.pin_hash) <> m.pin_hash then
      update kinoclub_private.members set attempts=attempts+1 where id=m.id;
      return jsonb_build_object('error','Неверное имя или PIN.');
    end if;
    update kinoclub_private.members set attempts=0, attempt_since=now() where id=m.id;
    delete from kinoclub_private.sessions where expires_at < now();
    insert into kinoclub_private.sessions(token_hash, member_id) values(p->>'tokenHash',m.id);
    return jsonb_build_object('ok',true);
  end if;
  select u.* into m from kinoclub_private.members u join kinoclub_private.sessions t on t.member_id=u.id
    where t.token_hash=p->>'tokenHash' and t.expires_at>now();
  if a = 'logout' then
    delete from kinoclub_private.sessions where token_hash=p->>'tokenHash';
    return jsonb_build_object('ok',true);
  end if;
  if a not in ('state','vote','close','confirm','new-round','watched') then
    return jsonb_build_object('error','Неизвестное действие.');
  end if;
  if a <> 'state' and m.id is null then return jsonb_build_object('error','Войдите по имени и PIN.','authRequired',true); end if;
  if a in ('close','confirm','new-round','watched') and not m.admin then
    return jsonb_build_object('error','Это действие доступно организатору.');
  end if;
  -- One row lock serializes voting, closing, rerolls and weight settlement.
  select data into s from kinoclub_private.room where id for update;
  if s is null then return jsonb_build_object('error','Клуб ещё настраивается.'); end if;
  idx:=jsonb_array_length(s->'rounds')-1;
  r:=s->'rounds'->idx;
  rid:=r->>'id';
  if a in ('vote','close','confirm','new-round','watched') and p->>'roundId' is distinct from rid then
    return jsonb_build_object('error','Подборка уже изменилась. Обновите страницу.');
  end if;
  if a = 'vote' then
    if r->>'closedAt' is not null then return jsonb_build_object('error','Голосование уже завершено.'); end if;
    choice:=p->>'choice';
    if choice <> 'reroll' and not (r->'candidateIds' ? choice) then return jsonb_build_object('error','Выберите один из трёх фильмов или reroll.'); end if;
    if choice is null then return jsonb_build_object('error','Не выбран вариант.'); end if;
    votes:=coalesce(r->'votes','{}'::jsonb)||jsonb_build_object(m.id,choice);
    r:=r||jsonb_build_object('votes',votes);
  end if;
  votes:=coalesce(r->'votes','{}'::jsonb);
  select count(*) into count_votes from jsonb_each(votes);
  select count(*) into participants from kinoclub_private.members;
  if (a='vote' and count_votes=participants) or a='close' then
    if r->>'closedAt' is not null then return jsonb_build_object('error','Голосование уже завершено.'); end if;
    if count_votes=0 then return jsonb_build_object('error','Пока нет голосов.'); end if;
    select jsonb_object_agg(c,t) into totals from (
      select v.value as c, sum((r->'weights'->>v.key)::numeric) as t
      from jsonb_each_text(votes) v group by v.value
    ) q;
    select array_agg(key order by key) into leaders from jsonb_each_text(totals)
      where value::numeric=(select max(value::numeric) from jsonb_each_text(totals));
    -- Uniform tie break, stored once inside the transaction; refresh cannot rerun it.
    winner:=leaders[1+floor(random()*array_length(leaders,1))::integer];
    r:=r||jsonb_build_object('totals',totals,'tiedOptions',to_jsonb(leaders),'closedAt',now(),
      'outcome',winner,'winnerId',case when winner='reroll' then null else winner end);
  end if;
  if a='confirm' then
    if r->>'winnerId' is null then return jsonb_build_object('error','Сначала завершите голосование.'); end if;
    if r->>'confirmedAt' is null then
      update kinoclub_private.members u set weight=case when votes->>u.id=r->>'winnerId' then 1 else least(3,u.weight+0.5) end
        where votes ? u.id and votes->>u.id <> 'reroll';
      r:=r||jsonb_build_object('confirmedAt',now(),'selectedAt',now());
    end if;
  end if;
  if a='watched' then
    if r->>'confirmedAt' is null then return jsonb_build_object('error','Сначала подтвердите фильм для просмотра.'); end if;
    r:=r||jsonb_build_object('watchedAt',coalesce(r->'watchedAt','null'::jsonb));
    if r->>'watchedAt' is null then r:=r||jsonb_build_object('watchedAt',now()); end if;
  end if;
  s:=jsonb_set(s,array['rounds',idx::text],r);
  if a='new-round' or (a in ('vote','close') and r->>'outcome'='reroll') then
    if a='new-round' and r->>'confirmedAt' is null then return jsonb_build_object('error','Сначала подтвердите фильм для просмотра.'); end if;
    if a='new-round' and r->>'watchedAt' is null then return jsonb_build_object('error','Сначала отметьте просмотр выбранного фильма.'); end if;
    select jsonb_agg(id) into ids from (
      select f.id from kinoclub_private.films f where source='letterboxd'
      and not exists(select 1 from jsonb_array_elements(s->'rounds') prev where prev->>'winnerId'=f.id)
      and (a='new-round' or not (r->'candidateIds' ? f.id)) order by random() limit 2
    ) q;
    if jsonb_array_length(ids) is distinct from 2 then raise exception 'Недостаточно фильмов Letterboxd.'; end if;
    select f.id into choice from kinoclub_private.films f where eligible_imdb and f.source='imdb'
      and not exists(select 1 from kinoclub_private.films lb where lb.source='letterboxd'
        and (lb.id=f.id or lb.data->>'imdbId'=f.data->>'imdbId'))
      and not(ids ? f.id) and (a='new-round' or not(r->'candidateIds' ? f.id))
      and not exists(select 1 from jsonb_array_elements(s->'rounds') prev where prev->>'winnerId'=f.id)
      order by random() limit 1;
    if choice is null then raise exception 'Пул IMDb ещё не готов. Голос сохранён не будет, попробуйте позже.'; end if;
    ids:=ids||jsonb_build_array(choice);
    select jsonb_object_agg(id,weight) into snapshot from kinoclub_private.members;
    r:=jsonb_build_object('id',extensions.gen_random_uuid()::text,'createdAt',now(),'candidateIds',ids,'winnerId',null,
      'weights',snapshot,'votes','{}'::jsonb,'meetingDate','','rating',null,'notes','',
      'candidateSources',jsonb_build_array('letterboxd','letterboxd','imdb'));
    s:=s||jsonb_build_object('rounds',(s->'rounds')||jsonb_build_array(r));
  end if;
  if a<>'state' then update kinoclub_private.room set data=s where id; end if;
  -- Public state includes names/weights and finalized results, never PIN hashes or session hashes.
  select jsonb_agg(jsonb_build_object('id',id,'name',name,'weight',weight,
    'hasVoted',coalesce(r->'votes','{}'::jsonb) ? id) order by name) into result from kinoclub_private.members;
  select coalesce(jsonb_agg(jsonb_build_object('id',t->>'id','createdAt',t->'createdAt','candidateIds',t->'candidateIds',
    'candidateSources',t->'candidateSources','winnerId',t->'winnerId','closedAt',t->'closedAt','confirmedAt',t->'confirmedAt','selectedAt',t->'selectedAt',
    'watchedAt',t->'watchedAt','discussedAt',t->'discussedAt','meetingDate',t->'meetingDate','rating',t->'rating','notes',t->'notes',
    'outcome',t->'outcome','totals',t->'totals','tiedOptions',t->'tiedOptions',
    'weights',case when t->>'closedAt' is not null then t->'weights' else '{}'::jsonb end,
    'votes',case when t->>'closedAt' is not null then t->'votes' else '{}'::jsonb end)), '[]'::jsonb)
    into snapshot from jsonb_array_elements(s->'rounds') t;
  return jsonb_build_object('club',s||jsonb_build_object('rounds',snapshot),'members',result,
    'me',case when m.id is null then null else jsonb_build_object('id',m.id,'name',m.name,'admin',m.admin,'weight',(select weight from kinoclub_private.members where id=m.id)) end,
    'voteCount',(select count(*) from jsonb_each(coalesce(r->'votes','{}'::jsonb))),
    'myVote',r->'votes'->>m.id,'myWeight',r->'weights'->m.id,
    'films',(select coalesce(jsonb_agg(data),'[]'::jsonb) from kinoclub_private.films where id in
      (select jsonb_array_elements_text(v->'candidateIds') from jsonb_array_elements(s->'rounds') v)));
end;
$$;
revoke all on function public.kinoclub_gateway(jsonb) from public, anon, authenticated;
grant execute on function public.kinoclub_gateway(jsonb) to service_role;
