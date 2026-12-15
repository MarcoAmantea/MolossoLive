-- Arena Rossonera. Only the public chat alias is displayed. The authenticated
-- caller never supplies their identity, score, goalkeeper position or pack.
create table private.arena_shots (
  player uuid references private.chat_members(alias_id) on delete cascade,
  day date not null, shot int check(shot between 1 and 5),
  outcome text not null check(outcome in ('goal','save','out')),
  keeper smallint not null, primary key(player,day,shot)
);
create index arena_week on private.arena_shots(day,player);
create table private.arena_picks (
  player uuid references private.chat_members(alias_id) on delete cascade,
  match_id text references public.matches on delete cascade,
  home int not null check(home between 0 and 20), away int not null check(away between 0 and 20),
  primary key(player,match_id)
);
create index arena_match on private.arena_picks(match_id);
create table private.arena_packs (
  player uuid references private.chat_members(alias_id) on delete cascade,
  day date, cards int[] not null, primary key(player,day)
);
create table private.arena_cards (
  player uuid references private.chat_members(alias_id) on delete cascade,
  card int check(card between 1 and 24), copies int not null check(copies>=1), primary key(player,card)
);
create table private.arena_offers (
  player uuid primary key references private.chat_members(alias_id) on delete cascade,
  id uuid not null default gen_random_uuid() unique, give int not null check(give between 1 and 24),
  want int not null check(want between 1 and 24 and want<>give), made timestamptz not null default now()
);
create table private.arena_duels (
  day date not null, sender uuid not null references private.chat_members(alias_id) on delete cascade,
  rival uuid not null references private.chat_members(alias_id) on delete cascade check(sender<>rival),
  accepted boolean not null default false, primary key(sender,rival,day)
);
create index arena_rival on private.arena_duels(rival,day);
create unique index arena_pair on private.arena_duels(day,least(sender,rival),greatest(sender,rival));
create index arena_nick on public.chat_messages(author_id,created_at desc);
do $$
declare t text;
begin
  foreach t in array array['arena_shots','arena_picks','arena_packs','arena_cards','arena_offers','arena_duels'] loop
    execute format('alter table private.%I enable row level security',t);
    execute format('revoke all on private.%I from public,anon,authenticated',t);
  end loop;
end $$;

create function private.arena_name(p uuid) returns text language sql stable set search_path='' as $$
  select coalesce((select m.nickname from public.chat_messages m where m.author_id=p
    and not exists(select from public.chat_hidden h where h.message_id=m.id)
    order by m.created_at desc limit 1),'Molosso '||upper(left(p::text,5)))
$$;
create view private.arena_points with (security_invoker=true) as
 select p.*,m.kickoff,m.status,m.home as host,m.away as guest,m.home_score,m.away_score,
    extract(year from (m.kickoff at time zone 'Europe/Rome')-interval '6 months')::int as season,
    case when m.status<>'finished' then null
      when p.home=m.home_score and p.away=m.away_score then 5
      when sign(p.home-p.away)=sign(m.home_score-m.away_score) then 2 else 0 end as points
 from private.arena_picks p join public.matches m on p.match_id=m.id;
revoke all on private.arena_points from public,anon,authenticated;

create function private.arena_badge(p uuid,d date) returns text language sql stable set search_path='' as $$
  select case
    when (select count(*) from private.arena_cards where player=p)=24 then 'Album completo'
    when (select count(*) from private.arena_shots where day=d and player=p and outcome='goal')=5 then 'Cecchino 5/5'
    when exists(select from private.arena_points where player=p and points=5
      and season=extract(year from d-interval '6 months')) then 'Oracolo'
    when exists(select from private.arena_points where player=p and points=2
      and season=extract(year from d-interval '6 months')) then 'Intenditore'
  end
$$;
alter table public.chat_messages add column arena_badge text;
create function private.arena_chat_medal() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  new.arena_badge:=private.arena_badge(new.author_id,(now() at time zone 'Europe/Rome')::date);
  return new;
end $$;
create trigger arena_medal before insert on public.chat_messages for each row execute function private.arena_chat_medal();

create function private.arena(p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me uuid; today date; season_year int; target uuid; game public.matches%rowtype;
  n int; x int; y int; dive int; result text; batch int[]; offer private.arena_offers%rowtype;
  a int; b int;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  me:=private.chat_identity();
  if p_action in ('trade','offer','cancel','pack') then
    -- Serialize only collection changes, and use offer UUIDs to reject stale accepts.
    perform pg_advisory_xact_lock(1910,58);
  elsif p_action in ('challenge','accept') then
    perform pg_advisory_xact_lock(1910,59);
  elsif p_action='shoot' then
    perform pg_advisory_xact_lock(1910,hashtext(me::text));
  end if;
  today:=(clock_timestamp() at time zone 'Europe/Rome')::date;
  season_year:=extract(year from today-interval '6 months')::int;
  if p_action in ('pack','shoot','challenge','accept') and p_args->>'day' is distinct from today::text then
    raise exception 'arena_day';
  end if;
  case p_action
  when 'state' then null;
  when 'shoot' then
    select count(*)+1 into n from private.arena_shots where player=me and day=today;
    x:=(p_args->>'x')::int; y:=(p_args->>'y')::int;
    if n>5 or n is distinct from (p_args->>'shot')::int then raise exception 'arena_shot'; end if;
    if x is null or y is null or abs(x)>150 or y not between -30 and 145 then raise check_violation; end if;
    -- Ground to crossbar = 0..100. Five reach zones. Safer low central shots are easier to stop.
    dive:=(floor(random()*5)::int-2)*40;
    result:=case when abs(x)>98 or y not between 0 and 97 then 'out'
      when abs(x-dive)<=case when y>78 then 20 when y<18 then 27 else 36 end then 'save'
      else 'goal' end;
    insert into private.arena_shots values(me,today,n,result,dive);
    return jsonb_build_object('outcome',result,'keeper',dive);
  when 'pick' then
    select * into game from public.matches where id=p_args->>'match' for share;
    if not found or game.status<>'scheduled' or game.kickoff<=clock_timestamp()
      or exists(select from public.matches m where m.status='scheduled' and m.kickoff>clock_timestamp() and m.kickoff<game.kickoff)
      then raise exception 'arena_locked'; end if;
    insert into private.arena_picks values(me,game.id,(p_args->>'home')::int,(p_args->>'away')::int)
      on conflict(player,match_id) do update set home=excluded.home,away=excluded.away;
  when 'pack' then
    if exists(select from private.arena_packs where player=me and day=today) then raise exception 'arena_pack'; end if;
    -- Two different base cards and one rare (75%) or legendary (25%).
    select array_agg(k) into batch from (select k from generate_series(1,12) k order by random() limit 2) s;
    batch:=array_append(batch,case when random()<0.25 then 21+floor(random()*4)::int else 13+floor(random()*8)::int end);
    insert into private.arena_packs values(me,today,batch);
    insert into private.arena_cards as t select me,k,1 from unnest(batch) k
      on conflict(player,card) do update set copies=t.copies+1;
  when 'offer' then
    a:=(p_args->>'give')::int; b:=(p_args->>'want')::int;
    if not exists(select from private.arena_cards where player=me and card=a and copies>=2)
      or exists(select from private.arena_cards where player=me and card=b) then raise exception 'arena_duplicate';end if;
    insert into private.arena_offers values(me,gen_random_uuid(),a,b,now())
      on conflict(player) do update set give=excluded.give,want=excluded.want,id=excluded.id,made=excluded.made;
  when 'cancel' then
    delete from private.arena_offers where player=me and id=(p_args->>'id')::uuid;
  when 'trade' then
    select * into offer from private.arena_offers where id=(p_args->>'id')::uuid for update;
    if not found or offer.player=me or exists(select from private.arena_cards where player=me and card=offer.give)
      then raise exception 'arena_trade';end if;
    update private.arena_cards set copies=copies-1 where copies>=2 and
      ((player=me and card=offer.want) or (player=offer.player and card=offer.give));
    get diagnostics n=row_count;
    if n<>2 then raise exception 'arena_duplicate'; end if;
    insert into private.arena_cards values(me,offer.give,1),(offer.player,offer.want,1);
    delete from private.arena_offers where player=offer.player;
  when 'challenge' then
    target:=(p_args->>'target')::uuid;
    if target=me or not exists(select from private.chat_members where alias_id=target)
      or (select count(*) from private.arena_duels where sender=me and day=today)>=5 then raise exception 'arena_challenge';end if;
    insert into private.arena_duels values(today,me,target,false) on conflict do nothing;
    if not found then raise exception 'arena_pair'; end if;
  when 'accept' then
    update private.arena_duels set accepted=true where rival=me and sender=(p_args->>'target')::uuid and day=today;
    if not found then raise exception 'arena_day'; end if;
  else raise exception 'arena_action';
  end case;
  if p_action in ('pack','trade') then
    delete from private.arena_offers o where o.player=me and
      (exists(select from private.arena_cards c where c.player=me and c.card=o.want)
       or not exists(select from private.arena_cards c where c.player=me and c.card=o.give and c.copies>1));
  end if;
  select * into game from public.matches where status='scheduled' and kickoff>clock_timestamp() order by kickoff limit 1;
  return jsonb_build_object(
    'me',me,'name',private.arena_name(me),'day',today,'season',season_year,'badge',private.arena_badge(me,today),
    'shots',coalesce((select jsonb_agg(jsonb_build_object('outcome',outcome,'keeper',keeper) order by shot)
      from private.arena_shots where player=me and day=today),'[]'),
    'weekly',coalesce((select jsonb_agg(to_jsonb(z) order by pos) from (
      select * from (select player,private.arena_name(player) as name,count(*) filter(where outcome='goal') as score,
        rank() over(order by count(*) filter(where outcome='goal') desc) as pos from private.arena_shots
        where day between date_trunc('week',today)::date and today group by player) ranks where pos<=20 or player=me
      order by pos,player=me desc limit 101) z),'[]'),
    'match',case when game.id is null then null else jsonb_build_object('id',game.id,'home',game.home,'away',game.away,'kickoff',game.kickoff) end,
    'pick',(select jsonb_build_array(home,away) from private.arena_picks where player=me and match_id=game.id),
    'past',coalesce((select jsonb_agg(to_jsonb(h) order by kickoff desc) from (select host,guest,home,away,home_score,away_score,points,kickoff from private.arena_points
      where player=me and match_id is distinct from game.id order by kickoff desc limit 8) h),'[]'),
    'seasonal',coalesce((select jsonb_agg(to_jsonb(z) order by pos) from (
      select * from (select player,private.arena_name(player) as name,sum(points) as score,rank() over(order by sum(points) desc) as pos
        from private.arena_points where season=season_year and points is not null group by player) ranks where pos<=20 or player=me
      order by pos,player=me desc limit 101) z),'[]'),
    'pack',(select cards from private.arena_packs where player=me and day=today),
    'cards',coalesce((select jsonb_object_agg(card,copies) from private.arena_cards where player=me),'{}'),
    'offers',coalesce((select jsonb_agg(to_jsonb(z)) from (select o.*,private.arena_name(player) as name
      from private.arena_offers o where player=me or
      (exists(select from private.arena_cards c where c.player=me and c.card=o.want and copies>1)
      and not exists(select from private.arena_cards c where c.player=me and c.card=o.give))
      order by player=me desc,made desc limit 30) z),'[]'),
    'duels',coalesce((select jsonb_agg(jsonb_build_object('player',peer,'name',private.arena_name(peer),'incoming',rival=me,'accepted',accepted,
       'played',(select count(*) from private.arena_shots where player=peer and day=today),
       'goals',(select count(*) from private.arena_shots where player=peer and day=today and outcome='goal')))
       from (select *,case when sender=me then rival else sender end as peer from private.arena_duels
         where (rival=me or sender=me) and day=today) d),'[]')
  );
end $$;
create function public.arena(p_action text,p_args jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
  select private.arena(p_action,p_args)
$$;
revoke all on function private.arena_name(uuid),private.arena_badge(uuid,date),private.arena_chat_medal(),private.arena(text,jsonb),public.arena(text,jsonb)
  from public,anon,authenticated;
grant execute on function private.arena(text,jsonb),public.arena(text,jsonb) to authenticated;
