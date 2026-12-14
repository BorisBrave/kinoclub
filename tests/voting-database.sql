-- Integration assertions run against the real schema inside a rollback.
begin;
do $$
declare
  original jsonb; fixture jsonb; r jsonb; answer jsonb; again jsonb;
  weights jsonb; before_weights jsonb; chosen text; film_a text; film_b text;
  member_ids text[]:=array['boris','ksyusha','dasha','sema','emil','ilya'];
  i integer;
begin
  if has_function_privilege('anon','public.kinoclub_gateway(jsonb)','execute') or
    has_function_privilege('authenticated','public.kinoclub_gateway(jsonb)','execute') then
    raise exception 'Browser roles must not call the server gateway';
  end if;
  if has_schema_privilege('anon','kinoclub_private','usage') then raise exception 'Private schema exposed'; end if;
  if has_function_privilege('anon','public.kinoclub_cache_annotation(text,text,jsonb)','execute') or
    has_function_privilege('authenticated','public.kinoclub_cache_annotation(text,text,jsonb)','execute') then
    raise exception 'Translation cache exposed to browser roles';
  end if;
  if public.kinoclub_cache_annotation('stale','persona','{}') then raise exception 'Stale translation accepted'; end if;
  select data into original from kinoclub_private.room where id for update;
  r:=original->'rounds'->0;
  film_a:=r->'candidateIds'->>0; film_b:=r->'candidateIds'->>1;
  r:=r-'closedAt'-'winnerId'-'confirmedAt'-'outcome'-'totals'-'tiedOptions'-'selectedAt'-'watchedAt';
  r:=r||jsonb_build_object('id','qa-round','votes','{}'::jsonb);
  insert into kinoclub_private.sessions(token_hash,member_id) select 'qa-'||u,u from unnest(member_ids) u;
  answer:=public.kinoclub_gateway('{"action":"vote","roundId":"qa-round","choice":"reroll"}');
  if answer->>'authRequired' <> 'true' then raise exception 'Unauthenticated vote accepted'; end if;

  update kinoclub_private.members set weight=2.5;
  select jsonb_object_agg(id,weight) into weights from kinoclub_private.members;
  r:=r||jsonb_build_object('weights',weights);
  fixture:=original||jsonb_build_object('rounds',jsonb_build_array(r));
  update kinoclub_private.room set data=fixture where id;
  answer:=public.kinoclub_gateway(jsonb_build_object('action','close','roundId','qa-round','tokenHash','qa-dasha'));
  if answer->>'error' is null then raise exception 'Non-admin closed voting'; end if;
  answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','stale','choice',film_a,'tokenHash','qa-boris'));
  if answer->>'error' is null then raise exception 'Stale ballot accepted'; end if;
  answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','qa-round','choice','invalid-film','tokenHash','qa-boris'));
  if answer->>'error' is null then raise exception 'Invalid film accepted'; end if;
  answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','qa-round','choice',film_a,'tokenHash','qa-boris'));
  answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','qa-round','choice',film_b,'tokenHash','qa-boris'));
  if (answer->>'voteCount')::int<>1 or answer->>'myVote'<>film_b then raise exception 'Vote changes counted twice'; end if;
  again:=public.kinoclub_gateway('{"action":"state"}');
  if (select count(*) from jsonb_array_elements(again->'members') u where (u->>'hasVoted')::boolean)<>1 then raise exception 'Participation status incorrect'; end if;
  if again->'club'->'rounds'->0->'votes'<>'{}'::jsonb or again->>'myVote' is not null then raise exception 'Unfinished choices leaked'; end if;
  if not exists(select 1 from jsonb_array_elements(again->'members') u where u->>'id'='boris' and u->>'hasVoted'='true') then raise exception 'Voter missing'; end if;

  update kinoclub_private.room set data=fixture where id;
  for i in 1..6 loop
    answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','qa-round','choice',case when i<=3 then film_a else film_b end,'tokenHash','qa-'||member_ids[i]));
  end loop;
  r:=answer->'club'->'rounds'->0;
  chosen:=r->>'winnerId';
  if chosen not in (film_a,film_b) or jsonb_array_length(r->'tiedOptions')<>2 then raise exception 'Weighted tie not settled'; end if;
  again:=public.kinoclub_gateway('{"action":"state","tokenHash":"qa-boris"}');
  if again->'club'->'rounds'->0->>'winnerId'<>chosen then raise exception 'Refresh changed the tie outcome'; end if;
  if exists(select 1 from kinoclub_private.members where weight<>2.5) then raise exception 'Weights changed before confirmation'; end if;
  answer:=public.kinoclub_gateway('{"action":"confirm","roundId":"qa-round","tokenHash":"qa-boris"}');
  if exists(select 1 from kinoclub_private.members m where weight<>case when r->'votes'->>m.id=chosen then 1 else 3 end) then raise exception 'Weight reset or increment incorrect'; end if;
  select jsonb_object_agg(id,weight) into before_weights from kinoclub_private.members;
  answer:=public.kinoclub_gateway('{"action":"confirm","roundId":"qa-round","tokenHash":"qa-boris"}');
  select jsonb_object_agg(id,weight) into weights from kinoclub_private.members;
  if weights<>before_weights then raise exception 'Confirmation not idempotent'; end if;
  answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','qa-round','choice',film_a,'tokenHash','qa-boris'));
  if answer->>'error' is null then raise exception 'Closed vote changed'; end if;
  answer:=public.kinoclub_gateway('{"action":"new-round","roundId":"qa-round","tokenHash":"qa-boris"}');
  if answer->>'error' is null then raise exception 'Unwatched winner replaced'; end if;
  again:=public.kinoclub_gateway('{"action":"state"}');
  if jsonb_array_length(again->'club'->'rounds')<>1 then raise exception 'Next films generated prematurely'; end if;
  answer:=public.kinoclub_gateway('{"action":"watched","roundId":"qa-round","tokenHash":"qa-boris"}');
  if jsonb_array_length(answer->'club'->'rounds')<>1 then raise exception 'Watching auto-generated next round'; end if;
  again:=public.kinoclub_gateway('{"action":"new-round","roundId":"qa-round","tokenHash":"qa-dasha"}');
  if again->>'error' is null then raise exception 'Non-admin generated next round'; end if;
  answer:=public.kinoclub_gateway('{"action":"new-round","roundId":"qa-round","tokenHash":"qa-boris"}');
  if jsonb_array_length(answer->'club'->'rounds')<>2 then raise exception 'Next round not created'; end if;
  if answer->'club'->'rounds'->1->'candidateIds' ? chosen then raise exception 'Winner returned to pool'; end if;

  -- 3 reroll, 2 film A, 1 film B: plurality wins, not an absolute majority.
  update kinoclub_private.members set weight=1;
  select jsonb_object_agg(id,weight) into weights from kinoclub_private.members;
  r:=fixture->'rounds'->0;
  r:=r||jsonb_build_object('weights',weights);
  update kinoclub_private.room set data=original||jsonb_build_object('rounds',jsonb_build_array(r)) where id;
  for i in 1..6 loop
    answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','qa-round','choice',case when i<=3 then 'reroll' when i<=5 then film_a else film_b end,'tokenHash','qa-'||member_ids[i]));
  end loop;
  if answer->'club'->'rounds'->0->>'outcome'<>'reroll' or jsonb_array_length(answer->'club'->'rounds')<>2 then raise exception 'Reroll plurality failed'; end if;
  if exists(select 1 from kinoclub_private.members where weight<>1) then raise exception 'Reroll changed weights'; end if;
  r:=answer->'club'->'rounds'->1;
  if (select count(distinct value) from jsonb_array_elements_text(r->'candidateIds'))<>3 then raise exception 'Duplicate candidates'; end if;
  if (select count(*) from kinoclub_private.films where source='letterboxd' and id in (r->'candidateIds'->>0,r->'candidateIds'->>1))<>2 then raise exception 'Not two Letterboxd films'; end if;
  if (select (data->>'imdbRating')::numeric from kinoclub_private.films where id=r->'candidateIds'->>2)<7.5 then raise exception 'IMDb rating too low'; end if;
  if exists(select 1 from kinoclub_private.films f join kinoclub_private.films lb on lb.source='letterboxd' and (lb.id=f.id or lb.data->>'imdbId'=f.data->>'imdbId') where f.id=r->'candidateIds'->>2) then raise exception 'IMDb film overlaps Letterboxd Top 500'; end if;


  -- Equal film/reroll leaders both participate in a recorded coin toss.
  update kinoclub_private.room set data=original||jsonb_build_object('rounds',jsonb_build_array(fixture->'rounds'->0||jsonb_build_object('weights',weights))) where id;
  for i in 1..6 loop
    answer:=public.kinoclub_gateway(jsonb_build_object('action','vote','roundId','qa-round','choice',case when i<=3 then 'reroll' else film_a end,'tokenHash','qa-'||member_ids[i]));
  end loop;
  r:=answer->'club'->'rounds'->0;
  if jsonb_array_length(r->'tiedOptions')<>2 or r->>'outcome' not in ('reroll',film_a) then raise exception 'Reroll coin toss failed'; end if;
end;
$$;
rollback;
