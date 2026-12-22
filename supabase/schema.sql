-- Fresh objects only. A collision stops the migration rather than replacing existing data.
create schema if not exists private;
revoke create on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

create table public.matches (
  id text primary key check (id ~ '^[a-z0-9-]{3,80}$'),
  kickoff timestamptz not null,
  competition text not null,
  home text not null, away text not null,
  status text not null check (status in ('scheduled','live','finished')),
  home_score int check (home_score between 0 and 99),
  away_score int check (away_score between 0 and 99),
  observed_at timestamptz not null,
  check ((home = 'Nocerina') <> (away = 'Nocerina')),
  check (case when status = 'scheduled' then home_score is null and away_score is null
              else home_score is not null and away_score is not null end)
);
create index matches_by_time on public.matches(kickoff desc);
create table public.standings (
  season int not null, team text not null,
  position int not null check(position > 0),
  played int not null check(played >= 0),
  points int not null, difference int not null,
  primary key (season,team),
  unique (season,position) deferrable initially deferred
);
create table public.players (
  id uuid primary key default gen_random_uuid(),
  season int not null, name text not null, role text not null,
  active boolean not null default true,
  unique (season,name)
);
create table public.fan_ratings (
  user_id uuid default auth.uid() not null references auth.users(id) on delete cascade,
  match_id text not null references public.matches(id),
  player_id uuid not null references public.players(id),
  rating smallint not null check(rating between 1 and 10),
  primary key(user_id,match_id,player_id)
);
create index votes_by_game on public.fan_ratings(match_id,player_id);
create index votes_by_player on public.fan_ratings(player_id);
create table public.news_videos (
  url text primary key check(url ~ '^https://(www\.)?(youtube\.com/watch\?v=|nocerinalive\.it/|forzanocerina\.it/)'),
  title text not null check(length(title) between 2 and 500),
  kind text not null check(kind in ('articolo','highlights','intervista','conferenza')),
  source text not null, published_at timestamptz not null
);
create index media_by_date on public.news_videos(published_at desc);
create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  token text not null unique check(token ~ '^Expo(nent)?PushToken\[[a-zA-Z0-9_-]{10,255}\]$'),
  platform text not null check(platform in ('ios','android')),
  enabled boolean not null default true,
  updated_at timestamptz default now() not null
);
create table private.deliveries (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id),
  token_id uuid not null references public.push_tokens(id) on delete cascade,
  goal int not null, score text not null,
  state text not null default 'pending' check(state in ('pending','sending','accepted','failed','unknown')),
  attempts int not null default 0,
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  ticket text,
  unique (match_id,goal,token_id)
);
create index deliveries_ready on private.deliveries(available_at) where state='pending';
create index deliveries_token on private.deliveries(token_id);
alter table private.deliveries enable row level security;
revoke all on private.deliveries from public,anon,authenticated;
grant select,insert,update on private.deliveries to service_role;
do $$
declare t text;
begin
  foreach t in array array['matches','standings','players','news_videos','fan_ratings','push_tokens'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,insert,update on public.%I to service_role',t);
    if t not in ('fan_ratings','push_tokens') then
      execute format('grant select on public.%I to anon,authenticated',t);
      execute format('create policy public_read on public.%I for select to anon,authenticated using (true)',t);
    end if;
  end loop;
end $$;

grant select,insert,update(rating) on public.fan_ratings to authenticated;
create policy own_votes on public.fan_ratings for select to authenticated using (user_id=(select auth.uid()));
create policy cast_vote on public.fan_ratings for insert to authenticated with check (
  user_id=(select auth.uid()) and exists (
    select 1 from public.matches m join public.players p on p.season=extract(year from (m.kickoff - interval '6 months'))
    where m.id=match_id and m.status='finished' and p.id=player_id and p.active
  )
);
create policy revise_vote on public.fan_ratings for update to authenticated
  using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

-- The mobile role never has SELECT on tokens, including via RETURNING.
create function private.register_device(p_token text, p_platform text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  insert into public.push_tokens(owner_id,token,platform) values(uid,p_token,p_platform)
  on conflict(owner_id) do update set token=excluded.token,platform=excluded.platform,enabled=true,updated_at=now();
end $$;
create function public.register_device(p_token text,p_platform text)
returns void language sql security invoker set search_path='' as $$
  select private.register_device(p_token,p_platform)
$$;
revoke all on function private.register_device(text,text),public.register_device(text,text) from public,anon,authenticated;
grant execute on function private.register_device(text,text),public.register_device(text,text) to authenticated;

-- Trigger runs in the same transaction as the score update. Initial imports never alert.
create function private.goal_changed() returns trigger language plpgsql set search_path='' as $$
declare prev int; curr int;
begin
  if new.status='scheduled' or old.status='finished'
    or new.kickoff not between now()-interval '4 hours' and now()+interval '5 minutes'
    or new.observed_at < now()-interval '10 minutes' then return new; end if;
  prev:=coalesce(case when old.home='Nocerina' then old.home_score else old.away_score end,0);
  curr:=case when new.home='Nocerina' then new.home_score else new.away_score end;
  if curr>prev then
    insert into private.deliveries(match_id,token_id,goal,score)
      select new.id,t.id,g,new.home||' '||new.home_score||'–'||new.away_score||' '||new.away
      from public.push_tokens t cross join generate_series(prev+1,curr) g where t.enabled
      on conflict do nothing;
  end if;
  return new;
end $$;
create trigger nocerina_goals after update of home_score,away_score on public.matches
for each row execute function private.goal_changed();

create function public.sync_sport(p_matches jsonb,p_table jsonb) returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1910,1);
  insert into public.matches as m
    select * from jsonb_populate_recordset(null::public.matches,p_matches)
    on conflict(id) do update set kickoff=excluded.kickoff, home=excluded.home, away=excluded.away,
      status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,observed_at=excluded.observed_at
    where excluded.observed_at>m.observed_at and
      (m.status='scheduled' or excluded.status='finished' or (m.status='live' and excluded.status='live'))
      and (m.kickoff,m.home,m.away,m.home_score,m.away_score,m.status) is distinct from
      (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score,excluded.status);
  if jsonb_array_length(p_table)>0 then
    insert into public.standings as s select * from jsonb_populate_recordset(null::public.standings,p_table)
      on conflict(season,team) do update set position=excluded.position,played=excluded.played,
        points=excluded.points,difference=excluded.difference
      where (s.position,s.played,s.points,s.difference) is distinct from
        (excluded.position,excluded.played,excluded.points,excluded.difference);
  end if;
end $$;
create function public.sync_content(p_media jsonb,p_players jsonb) returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1910,2);
  insert into public.news_videos select * from jsonb_populate_recordset(null::public.news_videos,p_media)
    on conflict(url) do nothing;
  if jsonb_array_length(p_players)>=11 then
    update public.players set active=false where active and season=(p_players->0->>'season')::int
      and name not in (select item->>'name' from jsonb_array_elements(p_players) item);
    insert into public.players(season,name,role)
      select season,name,role from jsonb_to_recordset(p_players) as x(season int,name text,role text)
      on conflict(season,name) do update set role=excluded.role,active=true;
  end if;
end $$;

-- Commit claim before HTTP. Never automatically replay an ambiguous delivery.
create function public.claim_push() returns table(id uuid, token text, match_id text, score text,goal int)
language sql set search_path='' as $$
  with batch as (
    select d.id,t.token from private.deliveries d join public.push_tokens t on t.id=d.token_id
    where d.state='pending' and t.enabled and d.available_at<=now() and d.created_at>now()-interval '15 minutes'
    order by d.available_at,d.goal limit 100 for update of d skip locked
  )
  update private.deliveries d set state='sending',attempts=attempts+1 from batch b
    where d.id=b.id returning d.id,b.token,d.match_id,d.score,d.goal
$$;
create function public.finish_push(p_results jsonb) returns void language plpgsql set search_path='' as $$
begin
  with done as (
    update private.deliveries d set
      state=case when x.result='retry' then case when attempts<4 then 'pending' else 'failed' end
                 when x.result='invalid' then 'failed' else x.result end,
      available_at=now()+interval '1 minute'*attempts, ticket=x.ticket
    from jsonb_to_recordset(p_results) as x(id uuid,result text,ticket text)
    where d.id=x.id and d.state='sending'
    returning d.token_id,x.result,d.created_at
  )
  update public.push_tokens t set enabled=false from done
    where done.result='invalid' and t.id=done.token_id and t.updated_at<=done.created_at;
end $$;
revoke all on function private.goal_changed(),public.sync_sport(jsonb,jsonb),public.sync_content(jsonb,jsonb),
  public.claim_push(),public.finish_push(jsonb) from public,anon,authenticated;
grant execute on function public.sync_sport(jsonb,jsonb),public.sync_content(jsonb,jsonb),
  public.claim_push(),public.finish_push(jsonb) to service_role;

-- Matchday: expand the existing rows without resetting the database.
alter table public.standings
  add column won integer check (won between 0 and played),
  add column drawn integer check (drawn between 0 and played),
  add column lost integer check (lost between 0 and played);

create or replace function public.sync_sport(p_matches jsonb,p_table jsonb) returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1910,1);
  insert into public.matches as m
    select * from jsonb_populate_recordset(null::public.matches,p_matches)
    on conflict(id) do update set kickoff=excluded.kickoff, home=excluded.home, away=excluded.away,
      status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,observed_at=excluded.observed_at
    where excluded.observed_at>m.observed_at and
      (m.status='scheduled' or excluded.status='finished' or (m.status='live' and excluded.status='live'))
      and (m.kickoff,m.home,m.away,m.home_score,m.away_score,m.status) is distinct from
      (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score,excluded.status);
  if jsonb_array_length(p_table)>0 then
    insert into public.standings as s select * from jsonb_populate_recordset(null::public.standings,p_table)
      on conflict(season,team) do update set position=excluded.position,played=excluded.played,
        points=excluded.points,difference=excluded.difference,
        won=excluded.won, drawn=excluded.drawn, lost=excluded.lost
      where (s.position,s.played,s.points,s.difference,s.won,s.drawn,s.lost) is distinct from
        (excluded.position,excluded.played,excluded.points,excluded.difference,excluded.won,excluded.drawn,excluded.lost);
  end if;
end $$;

alter table public.news_videos
  add column is_live boolean default false,
  add column live_checked_at timestamptz;
-- Widen the original kind constraint in one ALTER. Existing media remain valid.
alter table public.news_videos
  drop constraint news_videos_kind_check,
  add constraint news_videos_kind_matchday check (kind in ('articolo','highlights','intervista','conferenza','diretta'));
create index active_streams on public.news_videos(live_checked_at desc) where is_live;

create function public.sync_stream(p_stream jsonb, p_checked timestamptz)
returns void language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1910,3);
  if p_checked is null or p_checked > now()+interval '1 minute' or
     p_checked < now()-interval '6 minutes' or
     exists(select from public.news_videos where live_checked_at>p_checked) then return; end if;
  update public.news_videos set is_live=false, live_checked_at=p_checked
    where is_live and url is distinct from p_stream->>'url';
  if p_stream is not null then
    insert into public.news_videos(url,title,kind,source,published_at,is_live,live_checked_at)
      values(p_stream->>'url',p_stream->>'title','diretta','YouTube · Nocerina Live',
        coalesce((p_stream->>'published_at')::timestamptz,p_checked),true,p_checked)
      on conflict(url) do update set title=excluded.title, is_live=true, live_checked_at=p_checked;
  end if;
end $$;
revoke all on function public.sync_stream(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.sync_stream(jsonb,timestamptz) to service_role;

-- A user mute survives token refresh and automatic registration on the next launch.
alter table public.push_tokens add column muted boolean not null default false;
create or replace function private.register_device(p_token text, p_platform text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  insert into public.push_tokens as t(owner_id,token,platform) values(uid,p_token,p_platform)
    on conflict(owner_id) do update set token=excluded.token,platform=excluded.platform,
      enabled=not t.muted,updated_at=now();
end $$;

create function private.goal_alerts(p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  if p_enabled is not null then
    update public.push_tokens set enabled=p_enabled, muted=not p_enabled, updated_at=now()
      where owner_id=uid;
  end if;
  return (select enabled from public.push_tokens where owner_id=uid);
end $$;
create function public.goal_alerts(p_enabled boolean default null)
returns boolean language sql security invoker set search_path='' as $$
  select private.goal_alerts(p_enabled)
$$;
revoke all on function private.goal_alerts(boolean),public.goal_alerts(boolean) from public, anon, authenticated;
grant execute on function private.goal_alerts(boolean),public.goal_alerts(boolean) to authenticated;

do $$
declare relation text;
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach relation in array array['matches','standings','news_videos'] loop
      if not exists(select from pg_publication_tables where pubname='supabase_realtime'
          and schemaname='public' and tablename=relation) then
        execute format('alter publication supabase_realtime add table public.%I',relation);
      end if;
    end loop;
  end if;
end $$;

-- Keep historical scores intact. Enforce half points on all new or edited votes.
alter table public.fan_ratings alter column rating type numeric using rating::numeric;
alter table public.fan_ratings add constraint fan_rating_half_points
  check (rating between 4 and 10 and rating * 2 = trunc(rating * 2)) not valid;

alter policy revise_vote on public.fan_ratings with check (
  user_id=(select auth.uid()) and exists (
    select 1 from public.matches m join public.players p on p.season=extract(year from (m.kickoff - interval '6 months'))
    where m.id=match_id and m.status='finished' and p.id=player_id and p.active
  )
);

-- Public totals, never the individual ballots, are published over Realtime.
create table public.rating_totals (
  match_id text not null references public.matches(id),
  player_id uuid not null references public.players(id),
  vote_count bigint not null check (vote_count >= 0),
  rating_sum numeric not null check (rating_sum >= 0),
  primary key (match_id, player_id)
);
create index rating_totals_by_player on public.rating_totals(player_id);
alter table public.rating_totals enable row level security;
revoke all on public.rating_totals from public, anon, authenticated;
grant select on public.rating_totals to anon, authenticated, service_role;
create policy read_rating_totals on public.rating_totals for select to anon, authenticated using (true);

insert into public.rating_totals(match_id,player_id,vote_count,rating_sum)
  select match_id,player_id,count(*),sum(rating) from public.fan_ratings group by match_id,player_id;

create function private.sync_rating_totals() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and (old.match_id,old.player_id)=(new.match_id,new.player_id) then
    update public.rating_totals set rating_sum=rating_sum+new.rating-old.rating
      where match_id=new.match_id and player_id=new.player_id;
    return null;
  end if;
  if tg_op in ('UPDATE','DELETE') then
    update public.rating_totals set vote_count=vote_count-1,rating_sum=rating_sum-old.rating
      where match_id=old.match_id and player_id=old.player_id;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    insert into public.rating_totals as t(match_id,player_id,vote_count,rating_sum)
      values(new.match_id,new.player_id,1,new.rating)
      on conflict(match_id,player_id) do update
        set vote_count=t.vote_count+1,rating_sum=t.rating_sum+excluded.rating_sum;
  end if;
  return null;
end $$;
revoke execute on function private.sync_rating_totals() from public, anon, authenticated;
create trigger sync_rating_totals after insert or update or delete on public.fan_ratings
  for each row execute function private.sync_rating_totals();

-- One transaction, with identity, eligibility and score range enforced by RLS and checks.
create function public.submit_ratings(p_match_id text,p_ratings jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or jsonb_typeof(p_ratings) is distinct from 'object' or p_ratings='{}' then
    raise exception 'Invalid ballot' using errcode='22023';
  end if;
  if exists(select from jsonb_each(p_ratings) where jsonb_typeof(value)<>'number') then
    raise exception 'Invalid score' using errcode='22023';
  end if;
  insert into public.fan_ratings as f(user_id,match_id,player_id,rating)
    select auth.uid(),p_match_id,key::uuid,value::numeric from jsonb_each(p_ratings) order by key::uuid
    on conflict(user_id,match_id,player_id) do update set rating=excluded.rating
      where f.rating is distinct from excluded.rating;
end $$;
revoke execute on function public.submit_ratings(text,jsonb) from public,anon;
grant execute on function public.submit_ratings(text,jsonb) to authenticated;

do $$
declare relation text;
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach relation in array array['players','rating_totals'] loop
      if not exists(select from pg_publication_tables where pubname='supabase_realtime'
          and schemaname='public' and tablename=relation) then
        execute format('alter publication supabase_realtime add table public.%I',relation);
      end if;
    end loop;
  end if;
end $$;

-- Auth identifiers, report authors and rate limits stay outside the Data API.
create table private.chat_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alias_id uuid not null unique default gen_random_uuid(),
  last_sent timestamptz
);
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null,
  nickname text not null check (char_length(nickname) between 2 and 24 and nickname !~ '[[:cntrl:]]' and nickname ~ '[^[:space:]]'),
  badge text not null check (badge in ('Curva Sud','Distinti','Tribuna','Fuori Sede')),
  message text not null check (char_length(message) between 1 and 500 and message ~ '[^[:space:]]'),
  created_at timestamptz not null default clock_timestamp()
);
create index chat_recent on public.chat_messages(created_at desc,id desc);

create table private.chat_reports (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  reporter uuid not null references auth.users(id) on delete cascade,
  primary key (message_id,reporter)
);
create index chat_reporter on private.chat_reports(reporter);

-- Visible tombstones notify clients even when RLS no longer permits reading the message.
create table public.chat_hidden (
  message_id uuid primary key references public.chat_messages(id) on delete cascade
);
alter table private.chat_members enable row level security;
alter table private.chat_reports enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_hidden enable row level security;
revoke all on private.chat_members,private.chat_reports,public.chat_messages,public.chat_hidden from public,anon,authenticated;
grant select on public.chat_messages,public.chat_hidden to authenticated;
create policy read_chat_hidden on public.chat_hidden for select to authenticated using (true);
create policy visible_chat on public.chat_messages for select to authenticated
  using (not exists(select 1 from public.chat_hidden h where h.message_id=chat_messages.id));

create function private.chat_identity() returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); token uuid;
begin
  if uid is null then raise insufficient_privilege; end if;
  insert into private.chat_members(user_id) values(uid) on conflict do nothing;
  select alias_id into strict token from private.chat_members where user_id=uid;
  return token;
end $$;

create function private.chat_send(p_nickname text,p_badge text,p_message text)
returns public.chat_messages language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); token uuid; posted public.chat_messages;
begin
  if uid is null then raise insufficient_privilege; end if;
  -- The row lock serializes submissions across devices and simultaneous requests.
  token:=private.chat_identity();
  update private.chat_members set last_sent=clock_timestamp()
    where user_id=uid and (last_sent is null or last_sent <= clock_timestamp()-interval '3 seconds');
  if not found then raise exception 'chat_rate_limit' using errcode='P0001'; end if;
  insert into public.chat_messages(author_id,nickname,badge,message)
    values(token,btrim(p_nickname),p_badge,btrim(p_message)) returning * into posted;
  return posted;
end $$;

create function private.chat_report(p_id uuid) returns text
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); author uuid;
begin
  if uid is null then raise insufficient_privilege; end if;
  select author_id into strict author from public.chat_messages where id=p_id for update;
  if exists(select from private.chat_members where user_id=uid and alias_id=author) then
    raise insufficient_privilege;
  end if;
  if exists(select from public.chat_hidden where message_id=p_id) then return 'hidden'; end if;
  insert into private.chat_reports(message_id,reporter) values(p_id,uid) on conflict do nothing;
  if not found then return 'duplicate'; end if;
  if (select count(*) from private.chat_reports where message_id=p_id)>=3 then
    insert into public.chat_hidden(message_id) values(p_id) on conflict do nothing;
    return 'hidden';
  end if;
  return 'reported';
end $$;

create function public.chat_identity() returns uuid language sql security invoker set search_path=''
  as $$ select private.chat_identity() $$;
create function public.chat_send(p_nickname text,p_badge text,p_message text) returns public.chat_messages
  language sql security invoker set search_path='' as $$ select private.chat_send(p_nickname,p_badge,p_message) $$;
create function public.chat_report(p_id uuid) returns text language sql security invoker set search_path=''
  as $$ select private.chat_report(p_id) $$;
revoke all on function private.chat_identity(),private.chat_send(text,text,text),private.chat_report(uuid),
  public.chat_identity(),public.chat_send(text,text,text),public.chat_report(uuid) from public,anon,authenticated;
grant execute on function private.chat_identity(),private.chat_send(text,text,text),private.chat_report(uuid),
  public.chat_identity(),public.chat_send(text,text,text),public.chat_report(uuid) to authenticated;

do $$
declare relation text;
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach relation in array array['chat_messages','chat_hidden'] loop
      if not exists(select from pg_publication_tables where pubname='supabase_realtime'
          and schemaname='public' and tablename=relation) then
        execute format('alter publication supabase_realtime add table public.%I',relation);
      end if;
    end loop;
  end if;
end $$;

-- Preserve existing keys and the claim_push() contract. In this private queue,
-- +n denotes Nocerina's nth goal, -n the opponents' nth goal. No score backfill.
create or replace function private.goal_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status='scheduled' or old.status='finished'
    or new.kickoff not between now()-interval '4 hours' and now()+interval '5 minutes'
    or new.observed_at < now()-interval '10 minutes' then return new; end if;

  insert into private.deliveries(match_id,token_id,goal,score)
    select new.id,t.id,case when team.name='Nocerina' then g.n else -g.n end,
           new.home||' '||new.home_score||'–'||new.away_score||' '||new.away
    from (values (new.home,old.home_score,new.home_score),
                 (new.away,old.away_score,new.away_score)) team(name,previous,current_score)
    cross join lateral generate_series(coalesce(team.previous,0)+1,team.current_score) g(n)
    cross join public.push_tokens t
    where t.enabled and not t.muted
    on conflict (match_id,goal,token_id) do nothing;
  return new;
end $$;

revoke all on function private.goal_changed() from public,anon,authenticated;

-- Keep timing and match facts on the existing Realtime row. Never write scores here.
alter table public.matches
  add column live_since timestamptz,
  add column commentary jsonb check (commentary is null or
    (jsonb_typeof(commentary)='object' and jsonb_typeof(commentary->'events')='array'
    and jsonb_array_length(commentary->'events')<=100));

create function private.match_clock() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status='live' and (tg_op='INSERT' or old.status='scheduled') then
    new.live_since:=new.observed_at;
  elsif new.status='scheduled' then
    new.live_since:=null;
    new.commentary:=null;
  end if;
  return new;
end $$;
revoke all on function private.match_clock() from public,anon,authenticated;
create trigger match_clock before insert or update of status on public.matches
  for each row execute function private.match_clock();

create function public.sync_commentary(p_id text, p_kickoff timestamptz, p_report jsonb)
returns void language sql security invoker set search_path='' as $$
  update public.matches m set commentary=p_report
    where m.id=p_id and m.kickoff=p_kickoff and m.status in ('live','finished')
      and m.status=p_report->>'status'
      and m.home_score=(p_report->>'home')::int and m.away_score=(p_report->>'away')::int
      and (p_report->>'checked')::timestamptz between now()-interval '10 minutes' and now()+interval '1 minute'
      and (m.commentary is null or (m.commentary->>'checked')::timestamptz < (p_report->>'checked')::timestamptz)
      and (m.commentary - 'checked') is distinct from (p_report - 'checked');
$$;
revoke all on function public.sync_commentary(text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.sync_commentary(text,timestamptz,jsonb) to service_role;

-- Keep goal consent for installed clients. The other five topics require opt-in.
alter table public.push_tokens add column topics text[] not null default '{}'
  check(topics <@ array['yellow','red','start','end','chat']);
create or replace function private.register_device(p_token text,p_platform text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  insert into public.push_tokens as t(owner_id,token,platform) values(uid,p_token,p_platform)
    on conflict(owner_id) do update set token=excluded.token,platform=excluded.platform,
      enabled=not t.muted or cardinality(t.topics)>0,updated_at=now();
end $$;
create or replace function private.goal_alerts(p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  if p_enabled is not null then
    update public.push_tokens set enabled=p_enabled or cardinality(topics)>0,
      muted=not p_enabled,updated_at=now() where owner_id=uid;
  end if;
  return (select enabled and not muted from public.push_tokens where owner_id=uid);
end $$;

create function private.notification_topics(p_topics text[]) returns text[]
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  if p_topics is not null then
    if cardinality(p_topics)>6 or not (p_topics <@ array['goal','yellow','red','start','end','chat'])
      then raise check_violation; end if;
    update public.push_tokens set muted=not ('goal'=any(p_topics)),
      topics=array_remove(p_topics,'goal'),enabled=cardinality(p_topics)>0,updated_at=now()
      where owner_id=uid;
  end if;
  return (select case when muted then topics else array_prepend('goal',topics) end
    from public.push_tokens where owner_id=uid);
end $$;
create function public.notification_topics(p_topics text[] default null) returns text[]
language sql security invoker set search_path='' as $$select private.notification_topics(p_topics)$$;
revoke all on function private.notification_topics(text[]),public.notification_topics(text[]) from public,anon,authenticated;
grant execute on function private.notification_topics(text[]),public.notification_topics(text[]) to authenticated;

create or replace function public.claim_push() returns table(id uuid, token text, match_id text, score text,goal int)
language sql security invoker set search_path='' as $$
  with batch as (
    select d.id,t.token from private.deliveries d join public.push_tokens t on t.id=d.token_id
    where d.state='pending' and t.enabled and not t.muted and d.available_at<=now() and d.created_at>now()-interval '15 minutes'
    order by d.available_at,d.goal limit 100 for update of d skip locked
  )
  update private.deliveries d set state='sending',attempts=attempts+1 from batch b
    where d.id=b.id returning d.id,b.token,d.match_id,d.score,d.goal
$$;

-- No copy of chat text or token in the queue. Resolve both at claim time.
create table private.alert_queue(
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null references public.push_tokens on delete cascade,
  kind text not null check(kind in ('start','end','yellow','red','chat')),
  match_id text references public.matches on delete cascade,
  message_id uuid references public.chat_messages on delete cascade,
  event_key text not null, detail text,
  state text not null default 'pending',
  created_at timestamptz not null default now(), ready_at timestamptz not null default now(),
  attempts int not null default 0,
  unique(token_id,kind,event_key)
);
alter table private.alert_queue enable row level security;
revoke all on private.alert_queue from public,anon,authenticated;
grant select,insert,update,delete on private.alert_queue to service_role;
grant select on public.chat_messages,public.chat_hidden to service_role;
create index alerts_ready on private.alert_queue(ready_at) where state='pending';
create index alerts_chat on private.alert_queue(message_id) where message_id is not null;
create index alerts_match on private.alert_queue(match_id) where match_id is not null;
create index alerts_expiry on private.alert_queue(created_at);

create function private.match_alerts() returns trigger
language plpgsql security invoker set search_path='' as $$
declare topic text; item jsonb; team text;
begin
  if old.status='finished' or new.kickoff not between now()-interval '4 hours' and now()+interval '15 minutes' then return new; end if;
  if new.status<>old.status and new.status in ('live','finished') and new.observed_at>now()-interval '10 minutes' then
    topic:=case new.status when 'live' then 'start' else 'end' end;
    insert into private.alert_queue(token_id,kind,match_id,event_key,detail)
      select t.id,topic,new.id,new.id,new.home||case when topic='start' then ' – ' else ' '||new.home_score||'–'||new.away_score||' ' end||new.away
      from public.push_tokens t where t.enabled and topic=any(t.topics) on conflict do nothing;
  end if;
  if new.status='live' and new.commentary is distinct from old.commentary then
    for item in select value from jsonb_array_elements(new.commentary->'events') where value->>'kind' in ('yellow','red') loop
      topic:=item->>'kind';
      if nullif(item->>'player','') is null or exists(select from jsonb_array_elements(old.commentary->'events') e
        where e->>'kind'=topic and lower(e->>'player')=lower(item->>'player') and coalesce(e->>'side','')=coalesce(item->>'side','')) then continue; end if;
      team:=case item->>'side' when 'home' then new.home when 'away' then new.away end;
      insert into private.alert_queue(token_id,kind,match_id,event_key,detail)
        select t.id,topic,new.id,new.id||':'||coalesce(team,'')||':'||lower(item->>'player'),
          coalesce((item->>'minute')||case when coalesce(item->>'added','0')='0' then '' else '+'||(item->>'added') end||'′ · ','')
          ||(item->>'player')||' · '||coalesce(team,new.home||' – '||new.away)
        from public.push_tokens t where t.enabled and topic=any(t.topics) on conflict do nothing;
    end loop;
  end if;
  return new;
end $$;
create trigger match_alerts after update of status,commentary on public.matches
for each row execute function private.match_alerts();

-- This runs inside the existing, rate-limited chat_send transaction.
create function private.chat_alerts() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  insert into private.alert_queue(token_id,kind,message_id,event_key)
    select t.id,'chat',new.id,new.id::text from public.push_tokens t
    where t.enabled and 'chat'=any(t.topics) and not exists(
      select from private.chat_members m where m.user_id=t.owner_id and m.alias_id=new.author_id);
  if found then
    begin
      perform net.http_post(
        url:=(select decrypted_secret from vault.decrypted_secrets where name='molosso_url')||'/functions/v1/sync-match-and-notify',
        headers:=jsonb_build_object('Content-Type','application/json','x-molosso-job','alerts',
          'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='molosso_cron')),
        body:='{}'::jsonb,timeout_milliseconds:=30000);
    exception when others then
      -- A transient dispatch failure must not block chat. The sport job also drains this queue.
      raise warning 'Deferred chat dispatch';
    end;
  end if;
  return new;
end $$;
create trigger chat_alerts after insert on public.chat_messages for each row execute function private.chat_alerts();

create function public.claim_alerts() returns table(id uuid,token text,kind text,match_id text,message_id uuid,nickname text,detail text)
language plpgsql security invoker set search_path='' as $$
begin
  delete from private.alert_queue q where q.created_at<now()-interval '1 day';
  return query with batch as (
    select q.id,t.token,m.nickname,m.message from private.alert_queue q
      join public.push_tokens t on t.id=q.token_id
      left join public.chat_messages m on m.id=q.message_id
    where q.state='pending' and q.ready_at<=now() and t.enabled and q.kind=any(t.topics)
      and q.created_at>now()-interval '10 minutes'
      and (q.kind<>'chat' or (m.id is not null and not exists(select from public.chat_hidden h where h.message_id=m.id)))
    order by q.ready_at limit 100 for update of q skip locked
  )
  update private.alert_queue q set state='sending',attempts=attempts+1 from batch b
    where q.id=b.id returning q.id,b.token,q.kind,q.match_id,q.message_id,b.nickname,coalesce(b.message,q.detail);
end $$;
create function public.finish_alerts(p_results jsonb) returns void language sql security invoker set search_path='' as $$
  with done as (
    update private.alert_queue q set
      state=case when x.result='retry' and attempts<4 then 'pending' else x.result end,
      ready_at=now()+interval '1 minute'*attempts
    from jsonb_to_recordset(p_results) as x(id uuid,result text)
    where q.id=x.id and q.state='sending' returning q.token_id,x.result,q.created_at
  )
  update public.push_tokens t set enabled=false from done
    where done.result='invalid' and t.id=done.token_id and t.updated_at<=done.created_at
$$;
revoke all on function private.chat_alerts(),private.match_alerts(),public.claim_alerts(),public.finish_alerts(jsonb)
  from public,anon,authenticated;
grant execute on function public.claim_alerts(),public.finish_alerts(jsonb) to service_role;

-- Private originals, reviewed in the Supabase dashboard. The app cannot approve files.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('cori','cori',false,12582912,array['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg']);
create type public.stato_coro as enum ('in_attesa','approvato','rifiutato');
create table public.cori(
  titolo text not null check(length(titolo) between 2 and 70 and titolo !~ '[[:cntrl:]]'),
  contesto text not null default '' check(length(contesto)<=80 and contesto !~ '[[:cntrl:]]'),
  stato public.stato_coro not null default 'in_attesa',
  file text primary key check(file ~ '^[0-9a-f-]{36}\.(mp3|m4a|aac|wav|ogg)$'),
  creato timestamptz not null default now(),
  owner_id uuid references auth.users on delete set null
);
create index cori_owner on public.cori(owner_id,creato);
alter table public.cori enable row level security;
revoke all on public.cori from public,anon,authenticated;
grant select(titolo,contesto,file,creato,stato) on public.cori to authenticated;
grant select,update,delete on public.cori to service_role;
create policy cori_approvati on public.cori for select to authenticated using (stato='approvato');

create function private.reserve_chant(p_title text,p_context text,p_extension text)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); path text:=gen_random_uuid()::text||'.'||p_extension;
begin
  if uid is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(1910,12);
  if (select count(*) from public.cori where owner_id=uid and creato>now()-interval '24 hours')>=3
    or (select count(*) from public.cori where stato='in_attesa' and creato>now()-interval '24 hours')>=40
    then raise exception 'chant_limit'; end if;
  insert into public.cori(titolo,contesto,file,owner_id) values(btrim(p_title),btrim(p_context),path,uid);
  return path;
end $$;
create function public.reserve_chant(p_title text,p_context text,p_extension text)
returns text language sql security invoker set search_path='' as $$
  select private.reserve_chant(p_title,p_context,p_extension)
$$;
create function private.can_upload_chant(path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.cori where owner_id=auth.uid() and file=path and stato='in_attesa'
    and creato>now()-interval '15 minutes')
$$;
revoke all on function private.reserve_chant(text,text,text),public.reserve_chant(text,text,text),private.can_upload_chant(text)
  from public,anon,authenticated;
grant execute on function private.reserve_chant(text,text,text),public.reserve_chant(text,text,text),private.can_upload_chant(text)
  to authenticated;
create policy cori_proponi on storage.objects for insert to authenticated
  with check(bucket_id='cori' and private.can_upload_chant(name));
create policy cori_ascolta on storage.objects for select to authenticated
  using(bucket_id='cori' and exists(select from public.cori c where c.file=name and c.stato='approvato'));

create function private.check_chant() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.stato='approvato' and not exists(select from storage.objects where bucket_id='cori' and name=new.file)
    then raise exception 'File audio mancante'; end if;
  return new;
end $$;
revoke all on function private.check_chant() from public,anon,authenticated;
create trigger check_chant before update of stato,file on public.cori for each row execute function private.check_chant();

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

-- Keep the existing service-only RPC signature for the original live feed.
-- ForzaNocerina sends a separate envelope, including when its broadcast ends.
create or replace function public.sync_stream(p_stream jsonb, p_checked timestamptz)
returns void language plpgsql set search_path='' as $$
declare
  forza boolean := coalesce(p_stream->>'station'='forza',false);
  station_name text := case when forza then 'YouTube · ForzaNocerina' else 'YouTube · Nocerina Live' end;
  video jsonb := case when forza then nullif(p_stream->'video','null'::jsonb) else p_stream end;
begin
  perform pg_advisory_xact_lock(1910,3);
  if p_checked is null or p_checked > now()+interval '1 minute' or
     p_checked < now()-interval '6 minutes' or
     exists(select from public.news_videos where source=station_name and live_checked_at>p_checked) then return; end if;
  update public.news_videos set is_live=false, live_checked_at=p_checked
    where source=station_name and is_live and url is distinct from video->>'url';
  if video is not null then
    if video->>'url' is null or video->>'url' !~ '^https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}$'
      then raise exception 'invalid radio URL'; end if;
    insert into public.news_videos(url,title,kind,source,published_at,is_live,live_checked_at)
      values(video->>'url',video->>'title','diretta',station_name,
        coalesce((video->>'published_at')::timestamptz,p_checked),true,p_checked)
      on conflict(url) do update set title=excluded.title, is_live=true, live_checked_at=p_checked
      where news_videos.source=station_name;
  end if;
end $$;
revoke all on function public.sync_stream(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.sync_stream(jsonb,timestamptz) to service_role;

-- Accept talk shows, full matches and other uploads without labelling them as highlights.
alter table public.news_videos
  drop constraint news_videos_kind_matchday,
  add constraint news_videos_kind_matchday check
    (kind in ('articolo','highlights','intervista','conferenza','diretta','video'));

-- Fan identities use the public Bar alias, never expose the authentication id.
create table private.tessere(
 player uuid primary key references private.chat_members(alias_id) on delete cascade,
 number bigint generated always as identity unique, joined date not null default (now() at time zone 'Europe/Rome')::date,
 nickname text check(char_length(nickname) between 2 and 24 and nickname !~ '[[:cntrl:]]'),
 badge text check(badge in ('Curva Sud','Distinti','Tribuna','Fuori Sede')),
 avatar text check(avatar in ('🐶','⚽','🔥','🏆','🔴','⚫') or (length(avatar) between 16 and 30000 and avatar ~ '^/9j/[a-zA-Z0-9+/]+=*$')),
 city text check(city ~ '^[0-9]{1,12}$'), muted_until timestamptz);
create index fan_cities on private.tessere(city) where city is not null;
create table private.ignored(
 player uuid references private.tessere on delete cascade, other uuid references private.chat_members(alias_id) on delete cascade,
 primary key(player,other),check(player<>other));
create table private.applause(
 message_id uuid references public.chat_messages on delete cascade, player uuid references private.tessere on delete cascade,
 emoji text not null check(emoji in ('🔴','⚫','🐶','🔥','😂','👏','😡')), primary key(message_id,player));
create index applause_player on private.applause(player);
create index ignored_other on private.ignored(other);
alter table public.chat_messages add column reply_id uuid references public.chat_messages on delete set null,
 add column reactions jsonb not null default '{}';
create index bar_replies on public.chat_messages(reply_id) where reply_id is not null;
create table private.daily(
 player uuid references private.tessere on delete cascade, day date, task text check(task in ('memory','guess','today','quiz','bonus')),
 cards int[], primary key(player,day,task));
create table private.mvp(
 match_id text references public.matches on delete cascade, player uuid references private.tessere on delete cascade,
 choice uuid not null references public.players on delete cascade, primary key(match_id,player));
create index mvp_player on private.mvp(player);
create index mvp_choice on private.mvp(choice);
do $$ declare t text;begin
 foreach t in array array['tessere','ignored','applause','daily','mvp'] loop
 execute format('alter table private.%I enable row level security',t);
 execute format('revoke all on private.%I from public, anon, authenticated',t);
 end loop;
end $$;

create function private.allow_bar_alert() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='chat' and exists(
 select from public.push_tokens t join private.chat_members m on m.user_id=t.owner_id
 join private.tessere f on f.player=m.alias_id join public.chat_messages c on c.id=new.message_id
 where t.id=new.token_id and (f.muted_until>now() or exists(select from private.ignored i where i.player=f.player and i.other=c.author_id)))
 then return null; end if;
 return new;
end $$;
create trigger check_bar_alert before insert on private.alert_queue for each row execute function private.allow_bar_alert();

create function private.bar_parent() returns trigger language plpgsql set search_path='' as $$
begin
 new.reply_id:=nullif(current_setting('app.reply_id',true),'')::uuid;
 return new;
end $$;
create trigger bar_parent before insert on public.chat_messages for each row execute function private.bar_parent();

create or replace function private.arena_name(p uuid) returns text language sql stable set search_path='' as $$
 select coalesce((select nickname from private.tessere where player=p),
 (select m.nickname from public.chat_messages m where m.author_id=p and not exists(select from public.chat_hidden h where h.message_id=m.id)
 order by m.created_at desc limit 1),'Molosso '||upper(left(p::text,5)))
$$;
create function private.fan_xp(p uuid) returns int language sql stable set search_path='' as $$
 select (coalesce((select sum(case task when 'bonus' then 0 when 'quiz' then 40 else 15 end) from private.daily where player=p),0)
 + (select count(*)*3 from private.arena_shots where player=p)
 + (select count(*)*20 from private.arena_picks where player=p)
 + (select count(*)*10 from private.arena_cards where player=p)
 + (select count(distinct match_id)*25 from public.fan_ratings where user_id=(select user_id from private.chat_members where alias_id=p)))::int
$$;

create function private.supporter(p_action text,p_args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=private.chat_identity(); d date:=(now() at time zone 'Europe/Rome')::date;
 target uuid; mid uuid; parent public.chat_messages; posted public.chat_messages;
 tasklist text[]; batch int[]; hours int; game text:=p_args->>'game';
begin
 insert into private.tessere(player) values(me) on conflict do nothing;
 case p_action
 when 'save' then
   if nullif(btrim(p_args->>'nickname'),'') is null or p_args->>'badge' is null then raise exception 'profile';end if;
   update private.tessere set nickname=btrim(p_args->>'nickname'),badge=p_args->>'badge',
    avatar=case when p_args?'avatar' then p_args->>'avatar' else avatar end,
    city=case when p_args?'city' then p_args->>'city' else city end where player=me;
 when 'map' then
   return coalesce((select jsonb_object_agg(city,n) from (select city,count(*) n from private.tessere where city is not null group by city) z),'{}');
 when 'mute','block','unblock' then
   if p_action='mute' then
     hours:=(p_args->>'hours')::int;
     if hours is null or hours not in (0,1,8,-1) then raise exception 'hours';end if;
     update private.tessere set muted_until=case when hours=-1 then '9999-12-31'::timestamptz when hours>0 then now()+make_interval(hours=>hours) end where player=me;
   else
     target:=(p_args->>'other')::uuid;
     if p_action='block' then insert into private.ignored values(me,target) on conflict do nothing;
     else delete from private.ignored where player=me and other=target;end if;
   end if;
   delete from private.alert_queue q using public.push_tokens t,public.chat_messages c
    where q.token_id=t.id and t.owner_id=auth.uid() and q.kind='chat' and q.state='pending' and c.id=q.message_id
    and ((p_action='mute' and hours<>0) or (p_action='block' and c.author_id=target));
 when 'reply','react' then
   mid:=(p_args->>'id')::uuid;
   select * into parent from public.chat_messages m where m.id=mid
   and not exists(select from public.chat_hidden where message_id=mid)
   and not exists(select from private.ignored where player=me and other=m.author_id) for update;
   if not found then raise exception 'missing';end if;
   if p_action='reply' then
     perform set_config('app.reply_id',mid::text,true);
     posted:=private.chat_send(p_args->>'nickname',p_args->>'badge',p_args->>'message');
     perform set_config('app.reply_id','',true);
     return to_jsonb(posted);
   end if;
   delete from private.applause where player=me and message_id=mid and emoji=p_args->>'emoji';
   if not found then
    insert into private.applause values(mid,me,p_args->>'emoji') on conflict(message_id,player) do update set emoji=excluded.emoji;
   end if;
   update public.chat_messages set reactions=coalesce((select jsonb_object_agg(emoji,n) from
    (select emoji,count(*) n from private.applause where message_id=mid group by emoji) z),'{}') where id=mid returning * into posted;
   return to_jsonb(posted);
 when 'roster' then
   return coalesce((select jsonb_object_agg(f.player,jsonb_build_object('avatar',f.avatar,'xp',private.fan_xp(f.player)))
     from private.tessere f where f.player in (select author_id from public.chat_messages m
     where not exists(select from public.chat_hidden where message_id=m.id) order by created_at desc limit 100) and (not (p_args?'ids') or (p_args->'ids')?f.player::text)),'{}');
 when 'vote','poll' then
   if p_action='vote' then
     if not exists(select from public.matches m join public.players p on p.active and p.id=(p_args->>'choice')::uuid
       where m.id=game and m.status='live' and p.season=extract(year from (m.kickoff at time zone 'UTC')-interval '6 months')) then raise exception 'poll_closed';end if;
     insert into private.mvp values(game,me,(p_args->>'choice')::uuid) on conflict(match_id,player) do update set choice=excluded.choice;
   end if;
   return jsonb_build_object('mine',(select choice from private.mvp where player=me and match_id=game),
    'votes',coalesce((select jsonb_object_agg(choice,n) from (select choice,count(*) n from private.mvp where match_id=game group by choice) z),'{}'));
 when 'complete' then
   if p_args->>'day' is distinct from d::text or p_args->>'task'='bonus' then raise exception 'invalid_mission';end if;
   insert into private.daily values(me,d,p_args->>'task',null) on conflict do nothing;
 when 'state','bonus' then null;
 else raise exception 'action';
 end case;
 tasklist:=array(select task from private.daily where player=me and day=d and task<>'bonus');
 if exists(select from private.arena_packs where player=me and day=d) then tasklist:=array_append(tasklist,'pack'); end if;
 if (select count(*) from private.arena_shots where player=me and day=d)=5 then tasklist:=array_append(tasklist,'shots');end if;
 if p_action='bonus' then
   if cardinality(tasklist)<3 or p_args->>'day' is distinct from d::text then raise exception 'invalid_mission';end if;
   perform pg_advisory_xact_lock(1910,58);
   batch:=array(select k from generate_series(1,24) k order by random() limit 3);
   insert into private.daily values(me,d,'bonus',batch) on conflict do nothing;
   if found then
     insert into private.arena_cards as t select me,k,1 from unnest(batch) k on conflict(player,card) do update set copies=t.copies+1;
     delete from private.arena_offers where player=me and want=any(batch);
   end if;
 end if;
 return (select to_jsonb(f) from private.tessere f where player=me)||jsonb_build_object(
   'day',d,'tasks',tasklist,'xp',private.fan_xp(me),'bonus',(select cards from private.daily where player=me and day=d and task='bonus'),
   'ignored',coalesce((select jsonb_object_agg(other,private.arena_name(other)) from private.ignored where player=me),'{}'));
end $$;

create function public.supporter(p_action text,p_args jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select private.supporter(p_action,p_args)
$$;
revoke all on function private.fan_xp(uuid),private.allow_bar_alert(),private.bar_parent(),private.supporter(text,jsonb),public.supporter(text,jsonb) from public,anon,authenticated;
grant execute on function private.supporter(text,jsonb),public.supporter(text,jsonb) to authenticated;

-- One app owner. Provisioned separately by the database administrator after Google verification.
-- No client may assign roles. Never return an auth user id, identity id or email to the Bar.
create table private.bar_owner (
  singleton boolean primary key default true check(singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  google_identity uuid not null,
  confirmation uuid,
  cutoff timestamptz
);
alter table private.bar_owner enable row level security;
revoke all on private.bar_owner from public, anon, authenticated;

create function private.bar_admin(p_action text, p_confirmation uuid, p_phrase text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  owner_id uuid;
  owner_alias uuid;
  allowed boolean;
  ticket uuid;
  until_time timestamptz;
  n bigint;
begin
  if uid is null then raise insufficient_privilege; end if;
  select o.user_id,m.alias_id into owner_id,owner_alias
    from private.bar_owner o
    join auth.users u on u.id=o.user_id
    join auth.identities i on i.user_id=u.id and i.id=o.google_identity
    left join private.chat_members m on m.user_id=u.id
   where o.singleton and i.provider='google' and i.identity_data->>'email_verified'='true'
     and lower(i.identity_data->>'email')=lower(u.email)
     and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous is false;
  allowed:=coalesce(uid=owner_id and (auth.jwt()->>'is_anonymous')='false',false);
  if p_action='status' then
    return jsonb_build_object('owner',owner_alias,'can_manage',allowed);
  end if;
  if not allowed then raise insufficient_privilege; end if;
  if p_action='preview' then
    update private.bar_owner set confirmation=gen_random_uuid(),cutoff=clock_timestamp()
      where user_id=uid returning confirmation,cutoff into strict ticket,until_time;
    select count(*) into n from public.chat_messages where created_at<=until_time;
    return jsonb_build_object('count',n,'ticket',ticket);
  end if;
  if p_action is distinct from 'clear' or p_phrase is distinct from 'SVUOTA' then
    raise exception 'bar_confirmation_required';
  end if;
  -- A second preview invalidates the first one. Consume the ticket atomically.
  select cutoff into until_time from private.bar_owner
    where user_id=uid and confirmation=p_confirmation
      and cutoff>clock_timestamp()-interval '5 minutes' for update;
  if not found then raise exception 'bar_confirmation_expired'; end if;
  update private.bar_owner set confirmation=null,cutoff=null where user_id=uid;
  -- Keep messages sent while the owner was confirming. Existing FKs remove only
  -- dependent reactions, reports, tombstones and queued alerts for these posts.
  delete from public.chat_messages where created_at<=until_time;
  get diagnostics n = row_count;
  return jsonb_build_object('deleted',n,'cutoff',until_time);
end $$;

create function public.bar_admin(p_action text,p_confirmation uuid default null,p_phrase text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select private.bar_admin(p_action,p_confirmation,p_phrase)
$$;
revoke all on function private.bar_admin(text,uuid,text),public.bar_admin(text,uuid,text) from public,anon,authenticated;
grant execute on function private.bar_admin(text,uuid,text),public.bar_admin(text,uuid,text) to authenticated;

-- A phone keeps its Expo token when a guest restores a Google profile.
-- The old guest delivery record is retired in the same transaction. Its
-- pending deliveries cannot follow the token to another account.
create or replace function private.register_device(p_token text,p_platform text)
returns void language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  was_muted boolean;
begin
  if uid is null then raise insufficient_privilege; end if;
  if p_platform is null or p_platform not in ('ios','android') or p_token is null
     or p_token !~ '^Expo(nent)?PushToken\[[a-zA-Z0-9_-]{10,255}\]$' then
    raise check_violation;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_token, 1910));
  if exists (select from public.push_tokens where token=p_token and owner_id<>uid) then
    -- Limit handover to the same token/platform, from a guest to a verified
    -- Google account. Never displace another linked profile or reveal its id.
    delete from public.push_tokens t using auth.users guest
      where t.token=p_token and t.platform=p_platform and t.owner_id<>uid
        and guest.id=t.owner_id and guest.is_anonymous is true
        and (auth.jwt()->>'is_anonymous')='false'
        and exists (
          select from auth.users u join auth.identities i on i.user_id=u.id
          where u.id=uid and u.is_anonymous is false and u.deleted_at is null
            and u.email_confirmed_at is not null and i.provider='google'
            and i.identity_data->>'email_verified'='true'
            and lower(i.identity_data->>'email')=lower(u.email)
        )
      returning t.muted into was_muted;
    if not found then
      raise exception 'device_already_linked' using errcode='P0001';
    end if;
  end if;
  -- Keep the destination account's preferences. On first registration,
  -- respect a goal opt-out and require fresh consent for chat previews.
  insert into public.push_tokens as t(owner_id,token,platform,muted,enabled)
    values(uid,p_token,p_platform,coalesce(was_muted,false),not coalesce(was_muted,false))
    on conflict(owner_id) do update set token=excluded.token,platform=excluded.platform,
      enabled=not t.muted or cardinality(t.topics)>0,updated_at=now();
end $$;
revoke all on function private.register_device(text,text) from public,anon;
grant execute on function private.register_device(text,text) to authenticated;

-- Only the match aggregate is public. One cooldown record per account and game.
create table public.curva_heat (
 match_id text primary key references public.matches(id) on delete cascade,
 energy numeric not null check(energy between 0 and 100),
 cheers bigint not null check(cheers>0),
 updated_at timestamptz not null
);
create table private.curva_cooldowns (
 match_id text references public.matches(id) on delete cascade,
 supporter uuid references auth.users(id) on delete cascade,
 last_tap timestamptz not null,
 primary key(match_id,supporter)
);
alter table public.curva_heat enable row level security;
alter table private.curva_cooldowns enable row level security;
revoke all on public.curva_heat,private.curva_cooldowns from public,anon,authenticated;
grant select on public.curva_heat to anon,authenticated;
create policy read_temperature on public.curva_heat for select to anon,authenticated using (true);
alter publication supabase_realtime add table public.curva_heat;

create function private.cheer(p_match text) returns public.curva_heat
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 stamp timestamptz;
 result public.curva_heat;
begin
 if uid is null then raise insufficient_privilege; end if;
 perform 1 from public.matches where id=p_match and status='live' for share;
 if not found then raise exception 'not_live'; end if;
 stamp:=clock_timestamp();
 insert into private.curva_cooldowns as c values(p_match,uid,stamp)
 on conflict(match_id,supporter) do update set last_tap=excluded.last_tap
 where c.last_tap<=excluded.last_tap-interval '3 seconds';
 if not found then raise exception 'wait_cheer'; end if;
 insert into public.curva_heat as h values(p_match,6,1,stamp)
 on conflict(match_id) do update set
   energy=least(100,6+greatest(0,h.energy-greatest(0,extract(epoch from excluded.updated_at-h.updated_at)))),
   updated_at=greatest(h.updated_at,excluded.updated_at),cheers=h.cheers+1
 returning * into result;
 return result;
end $$;
create function public.cheer(p_match text) returns jsonb
language sql security invoker set search_path='' as $$select to_jsonb(private.cheer(p_match))$$;
revoke all on function private.cheer(text),public.cheer(text) from public,anon,authenticated;
grant execute on function private.cheer(text),public.cheer(text) to authenticated;

-- Owner-only moderation. The UUID is a single message, never a cutoff or a bulk ticket.
create function private.delete_bar_message(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or
     (private.bar_admin('status',null,null)->>'can_manage') is distinct from 'true'
  then raise insufficient_privilege; end if;
  if p_id is null then raise exception 'bar_message_required'; end if;
  delete from public.chat_messages where id=p_id;
  return found;
end $$;

create function public.delete_bar_message(p_id uuid)
returns boolean language sql security invoker set search_path='' as $$
  select private.delete_bar_message(p_id)
$$;
revoke all on function private.delete_bar_message(uuid),public.delete_bar_message(uuid) from public,anon,authenticated;
grant execute on function private.delete_bar_message(uuid),public.delete_bar_message(uuid) to authenticated;

-- Match-specific controls. Public read-only metadata contains no credentials.
alter table public.matches add column desk jsonb;
alter table public.push_tokens drop constraint push_tokens_topics_check,
  add constraint push_tokens_topics_check check(topics <@ array['yellow','red','start','end','chat','bulletin']);
alter table private.alert_queue drop constraint alert_queue_kind_check,
  add constraint alert_queue_kind_check check(kind in ('start','end','yellow','red','chat','bulletin'));

create or replace function private.notification_topics(p_topics text[]) returns text[]
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  if p_topics is not null then
    if cardinality(p_topics)>7 or not (p_topics <@ array['goal','yellow','red','start','end','chat','bulletin'])
      then raise check_violation; end if;
    update public.push_tokens set muted=not ('goal'=any(p_topics)),
      topics=array_remove(p_topics,'goal'),enabled=cardinality(p_topics)>0,updated_at=now()
      where owner_id=uid;
  end if;
  return (select case when muted then topics else array_prepend('goal',topics) end
    from public.push_tokens where owner_id=uid);
end $$;

-- The feed remains in charge of all controls except those explicitly pinned.
-- Owner writes always replace the revision. Existing workers never write desk.
create function private.guard_live_desk() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.desk is null or new.desk is distinct from old.desk then return new; end if;
  if old.desk ? 'score' then
    new.home_score:=old.home_score;
    new.away_score:=old.away_score;
  end if;
  if old.desk ? 'events' and new.commentary is distinct from old.commentary then
    new.desk:=jsonb_set(old.desk,'{backup}',coalesce(new.commentary->'events','[]'::jsonb));
    new.commentary:=jsonb_set(new.commentary,'{events}',coalesce(old.commentary->'events','[]'::jsonb));
  end if;
  if new.status='finished' then new.desk:=new.desk-'clock'-'NocerinaLive'-'ForzaNocerina'; end if;
  return new;
end $$;
revoke all on function private.guard_live_desk() from public,anon,authenticated;
create trigger guard_live_desk before update on public.matches for each row execute function private.guard_live_desk();

create table private.desk_notices(
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches on delete cascade,
  created_at timestamptz not null default now(), digest text not null
);
alter table private.desk_notices enable row level security;
revoke all on private.desk_notices from public,anon,authenticated;

create function private.live_desk(p_id text, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  m public.matches%rowtype;
  d jsonb; rev text:=gen_random_uuid()::text;
  section text:=p_data->>'section'; side text:=p_data->>'side'; kind text:=p_data->>'kind';
  phase text:=p_data->>'phase'; secs int; extra int;
  player text:=btrim(p_data->>'player'); outgoing text:=btrim(p_data->>'out');
  station text:=p_data->>'station'; video text:=p_data->>'video';
  msg text:=btrim(p_data->>'message'); notice uuid; recipients int:=0;
  events jsonb; item jsonb; idx int; mins int;
  h int; a int; was text; old_events jsonb;
begin
  if auth.uid() is null or (private.bar_admin('status',null,null)->>'can_manage') is distinct from 'true'
    then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(1910,1);
  select * into strict m from public.matches where id=p_id for update;
  d:=coalesce(m.desk,'{}'::jsonb);
  if p_action='read' then
    select count(*) into recipients from public.push_tokens where enabled and 'bulletin'=any(topics);
    return jsonb_build_object('game',to_jsonb(m),'recipients',recipients);
  end if;
  if p_data->>'rev' is distinct from coalesce(d->>'rev','') or
     p_data->>'status' is distinct from m.status or
     p_data->>'home_score' is distinct from m.home_score::text or
     p_data->>'away_score' is distinct from m.away_score::text
    then raise exception 'desk_stale'; end if;
  was:=m.status;
  h:=m.home_score; a:=m.away_score;
  old_events:=coalesce(m.commentary->'events','[]'::jsonb);
  events:=old_events;
  if p_action='auto' then
    if section is null or section not in ('clock','score','events','NocerinaLive','ForzaNocerina','all') then raise check_violation; end if;
    if section in ('all','events') and d ? 'events' then
      events:=coalesce(d->'backup','[]'::jsonb);
      d:=d-'backup';
    end if;
    d:=case when section='all' then '{}'::jsonb else d-section end;
  elsif p_action='clock' then
    if phase is null or phase not in ('first','break','second','end') or m.status='finished' then raise check_violation; end if;
    secs:=(p_data->>'seconds')::int;
    extra:=(p_data->>'added')::int;
    if secs is null or secs not between 0 and 7200 or extra not between 1 and 20 or
      (phase='first' and secs>3900) or (phase='second' and secs<2700) then raise check_violation; end if;
    if m.status='scheduled' and (phase<>'first' or m.kickoff not between now()-interval '4 hours' and now()+interval '15 minutes')
      then raise exception 'desk_kickoff'; end if;
    if phase='end' then
      if p_data->>'confirm' is distinct from 'FINE' then raise check_violation; end if;
      m.status:='finished';
      d:=(d-'clock'-'NocerinaLive'-'ForzaNocerina')||'{"score":true}'::jsonb;
    else
      if exists(select from public.matches where status='live' and id<>m.id) then raise exception 'desk_other_live'; end if;
      m.status:='live'; h:=coalesce(h,0);a:=coalesce(a,0);
      d:=d||jsonb_build_object('clock',jsonb_strip_nulls(jsonb_build_object('phase',phase,'seconds',secs,'at',now(),'added',extra)));
    end if;
  elsif p_action='score' then
    h:=(p_data->>'home')::int; a:=(p_data->>'away')::int;
    if m.status='scheduled' or h is null or a is null or h not between 0 and 99 or a not between 0 and 99 then raise check_violation; end if;
    if (h<m.home_score or a<m.away_score) and p_data->'events' is distinct from old_events then
      raise exception 'desk_stale';
    end if;
    d:=d||'{"score":true}'::jsonb;
  elsif p_action in ('event','remove') then
    if m.status='scheduled' or p_data->'events' is distinct from old_events then raise exception 'desk_stale'; end if;
    idx:=(p_data->>'index')::int;
    if idx is not null then
      if idx<0 or idx>=jsonb_array_length(events) then raise check_violation; end if;
      events:=events-idx;
    elsif p_action='remove' then raise check_violation; end if;
    if p_action='event' then
      mins:=(p_data->>'minute')::int; extra:=coalesce((p_data->>'added')::int,0);
      if kind is null or kind not in ('goal','yellow','red','sub') or side is null or side not in ('home','away')
        or mins is null or mins not between 1 and 120 or extra not between 0 and 20
        or player is null or length(player) not between 1 and 55 or player ~ '[[:cntrl:]]'
        or (kind='sub' and (outgoing is null or length(outgoing) not between 1 and 55 or outgoing ~ '[[:cntrl:]]' or outgoing=player))
        then raise check_violation; end if;
      item:=jsonb_strip_nulls(jsonb_build_object('kind',kind,'side',side,'minute',mins,'added',extra,
        'player',player,'out',case when kind='sub' then outgoing end,'source','regia'));
      if exists(select from jsonb_array_elements(events) e where e->>'kind'=kind and e->>'side'=side and lower(e->>'player')=lower(player)
        and e->>'minute'=mins::text and coalesce(e->>'added','0')=extra::text) then raise exception 'desk_duplicate'; end if;
      if kind='goal' and idx is null and p_data->>'increment'='true' then
        if (side='home' and h>=99) or (side='away' and a>=99) then raise check_violation; end if;
        if side='home' then h:=h+1; else a:=a+1; end if;
        d:=d||'{"score":true}'::jsonb;
      end if;
      select jsonb_agg(e order by (e->>'minute')::int desc nulls last,coalesce((e->>'added')::int,0) desc,ord)
        into events from jsonb_array_elements(events||jsonb_build_array(item)) with ordinality as x(e,ord);
    end if;
    if not d ? 'events' then d:=d||jsonb_build_object('events',true,'backup',old_events); end if;
  elsif p_action='radio' then
    if station is null or station not in ('NocerinaLive','ForzaNocerina') or m.status='finished' or video is null or
      (video<>'off' and video !~ '^[a-zA-Z0-9_-]{11}$') then raise check_violation; end if;
    if video<>'off' and video in (d->>(case station when 'NocerinaLive' then 'ForzaNocerina' else 'NocerinaLive' end)) then raise exception 'desk_duplicate'; end if;
    d:=d||jsonb_build_object(station,video);
  elsif p_action='bulletin' then
    if msg is null or length(msg) not between 3 and 180 or msg ~ '[[:cntrl:]]' or p_data->>'confirm' is distinct from 'INVIA'
      then raise check_violation; end if;
    if exists(select from private.desk_notices where created_at>now()-interval '30 seconds'
      or (digest=md5(lower(msg)) and created_at>now()-interval '10 minutes')) then raise exception 'desk_duplicate'; end if;
    delete from private.desk_notices where created_at<now()-interval '1 day';
    insert into private.desk_notices(match_id,digest) values(m.id,md5(lower(msg))) returning id into notice;
    insert into private.alert_queue(token_id,kind,match_id,event_key,detail)
      select t.id,'bulletin',m.id,notice::text,msg from public.push_tokens t where t.enabled and 'bulletin'=any(t.topics);
    get diagnostics recipients = row_count;
    if recipients=0 then raise exception 'desk_empty'; end if;
  else raise check_violation; end if;
  if p_action='event' and kind='goal' and (
      (select count(*) from jsonb_array_elements(events) e where e->>'kind'='goal')>h+a or
      (select count(*) from jsonb_array_elements(events) e where e->>'kind'='goal' and e->>'side'=side)>case side when 'home' then h else a end)
    then raise exception 'desk_score'; end if;
  if (p_action='score' or (p_action='auto' and section in ('all','events') and events is distinct from old_events)) and m.status<>'scheduled' then
    -- Discard only the excess goals on the side being corrected, newest first.
    with ranked as (select e,ord,row_number() over(partition by e->>'kind',e->>'side' order by ord desc) as n
      from jsonb_array_elements(events) with ordinality as x(e,ord))
    select coalesce(jsonb_agg(e order by ord),'[]'::jsonb) into events from ranked where e->>'kind'<>'goal'
      or n<=case e->>'side' when 'home' then h when 'away' then a else h+a end;
  end if;
  if p_action in ('score','event','remove') or events is distinct from old_events then
    m.commentary:=coalesce(m.commentary,'{}'::jsonb)||jsonb_build_object('status',m.status,'home',h,'away',a,'checked',now(),'events',events);
  end if;
  if p_action<>'bulletin' then
    update public.matches set status=m.status, home_score=h,away_score=a,commentary=m.commentary,
      observed_at=now(),desk=d||jsonb_build_object('rev',rev)
      where id=m.id returning * into m;
  end if;
  if p_action='bulletin' or (m.status='live' and p_action in ('score','event','clock')) or was<>m.status then
    begin
      perform net.http_post(
        url:=(select decrypted_secret from vault.decrypted_secrets where name='molosso_url')||'/functions/v1/sync-match-and-notify',
        headers:=jsonb_build_object('Content-Type','application/json','x-molosso-job','desk',
          'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='molosso_cron')),
        body:=jsonb_build_object('match',m.id),timeout_milliseconds:=45000);
    exception when others then raise warning 'Deferred match dispatch'; end;
  end if;
  return jsonb_build_object('game',to_jsonb(m),'queued',recipients);
end $$;

create function public.live_desk(p_id text,p_action text,p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select private.live_desk(p_id,p_action,p_data)
$$;
revoke all on function private.live_desk(text,text,jsonb), public.live_desk(text,text,jsonb) from public,anon,authenticated;
grant execute on function private.live_desk(text,text,jsonb), public.live_desk(text,text,jsonb) to authenticated;

-- Compare the raw calendar with the current owner revision under the existing
-- sport lock. A scoreless commentary update or a replay of an old poll cannot
-- release the pins. Retain the published timeline until the feed supplies it.
create or replace function public.sync_sport(p_matches jsonb,p_table jsonb) returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1910,1);
  insert into public.matches as m
    select * from jsonb_populate_recordset(null::public.matches,p_matches)
    on conflict(id) do update set kickoff=excluded.kickoff, home=excluded.home, away=excluded.away,
      status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,observed_at=excluded.observed_at,
      desk=case when m.desk ? 'score' and
        (m.kickoff,m.home,m.away,m.home_score,m.away_score) =
        (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score)
      then (case when excluded.status='finished' then m.desk-'clock'-'NocerinaLive'-'ForzaNocerina'
                 else m.desk end - 'score' - 'events' - 'backup')
           || jsonb_build_object('rev',gen_random_uuid(),'aligned_from',m.desk->>'rev')
      else m.desk end
    where excluded.observed_at>m.observed_at and
      (m.status='scheduled' or excluded.status='finished' or (m.status='live' and excluded.status='live'))
      and (m.desk ? 'score' or (m.kickoff,m.home,m.away,m.home_score,m.away_score,m.status) is distinct from
      (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score,excluded.status));
  if jsonb_array_length(p_table)>0 then
    insert into public.standings as s select * from jsonb_populate_recordset(null::public.standings,p_table)
      on conflict(season,team) do update set position=excluded.position,played=excluded.played,
        points=excluded.points,difference=excluded.difference,
        won=excluded.won, drawn=excluded.drawn, lost=excluded.lost
      where (s.position,s.played,s.points,s.difference,s.won,s.drawn,s.lost) is distinct from
        (excluded.position,excluded.played,excluded.points,excluded.difference,excluded.won,excluded.drawn,excluded.lost);
  end if;
end $$;

-- Bar del Molosso. Auth IDs stay private. Older clients still get readable messages.
alter table public.chat_messages add column bar_kind text;
create index bar_author_time on public.chat_messages(author_id,created_at desc);
create table private.bar_settings(
 singleton boolean primary key default true check(singleton),
 pinned uuid references public.chat_messages on delete set null,
 until_at timestamptz, game text references public.matches on delete set null,
 announcement boolean not null default false, slow boolean not null default false
);
insert into private.bar_settings default values;
create index bar_pin_message on private.bar_settings(pinned);
create index bar_pin_game on private.bar_settings(game);
create table private.bar_cards(
 player uuid primary key references private.chat_members(alias_id) on delete cascade,
 bio text check(length(bio)<=100), favourite text check(length(favourite)<=40),
 memory text check(length(memory)<=60), since_year int check(since_year>=1910),
 city_visible boolean not null default false, stats_visible boolean not null default false,
 cover int not null default 0 check(cover between 0 and 2)
);
create table private.bar_bans(
 player uuid primary key references private.chat_members(alias_id) on delete cascade,
 until_at timestamptz not null
);
create table private.bar_polls(
 id uuid primary key default gen_random_uuid(), question text not null check(length(question) between 4 and 120),
 choices text[] not null check(cardinality(choices) between 2 and 4),
 ends timestamptz not null, game text references public.matches on delete cascade,
 answer integer, active boolean default true not null
);
create index bar_game on private.bar_polls(game);
create unique index bar_current on private.bar_polls(active) where active;
create table private.bar_ballots(
 poll uuid references private.bar_polls on delete cascade,
 player uuid references private.chat_members(alias_id) on delete cascade,
 choice int not null, primary key(poll,player)
);
create index bar_ballot_player on private.bar_ballots(player);
create table private.bar_audio(
 message_id uuid primary key references public.chat_messages on delete cascade,
 data bytea not null check(octet_length(data) between 256 and 180000),
 expires timestamptz not null default now()+interval '48 hours'
);
create table private.bar_visits(
 player uuid references private.chat_members(alias_id) on delete cascade, day date,
 primary key(player,day)
);
create table private.bar_winners(
 monday date primary key, player uuid references private.chat_members(alias_id) on delete set null
);
create index bar_winner on private.bar_winners(player);
do $$ declare t text;begin
 foreach t in array array['bar_settings','bar_cards','bar_bans','bar_polls','bar_ballots','bar_audio','bar_visits','bar_winners'] loop
 execute format('alter table private.%I enable row level security',t);
 execute format('revoke all on private.%I from public, anon, authenticated',t);
 end loop;
end $$;

-- Only an invalidation counter is replicated. Each client reads its own filtered board.
create table public.bar_revision(singleton boolean primary key default true check(singleton), rev bigint not null default 0);
insert into public.bar_revision default values;
alter table public.bar_revision enable row level security;
revoke all on public.bar_revision from public,anon,authenticated;
grant select on public.bar_revision to authenticated;
create policy revision_read on public.bar_revision for select to authenticated using(true);
alter publication supabase_realtime add table public.bar_revision;

create function private.bar_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select from private.bar_bans where player=new.author_id and until_at>now()) then raise exception 'bar_suspended';end if;
 if (select slow from private.bar_settings) and exists(select from public.chat_messages where author_id=new.author_id and created_at>clock_timestamp()-interval '15 seconds')
 and (private.bar_admin('status',null,null)->>'can_manage') is distinct from 'true'
 then raise exception 'bar_slow';end if;
 new.bar_kind:=nullif(current_setting('app.bar_kind',true),'');
 return new;
end $$;
create trigger bar_guard before insert on public.chat_messages for each row execute function private.bar_guard();
create function private.bar_unpin() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='chat_hidden' then
 update private.bar_settings set pinned=null where pinned=new.message_id;

 elsif old.pinned is not null then update public.bar_revision set rev=rev+1;end if;
 return null;
end $$;
create trigger bar_hidden_pin after insert on public.chat_hidden for each row execute function private.bar_unpin();
create trigger bar_changed_pin after update of pinned on private.bar_settings for each row when (new.pinned is null) execute function private.bar_unpin();
revoke all on function private.bar_guard(),private.bar_unpin() from public,anon,authenticated;

create function private.bar_is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce((private.bar_admin('status',null,null)->>'can_manage')::bool,false)
$$;
revoke all on function private.bar_is_owner() from public,anon;
grant execute on function private.bar_is_owner() to authenticated;
create policy bar_review_audio on storage.objects for select to authenticated using(bucket_id='cori' and (select private.bar_is_owner()));

-- Count genuine participation, not message volume. Snapshot last week once, Rome time.
create function private.bar_award(d date) returns uuid language plpgsql set search_path='' as $$
declare wk date:=date_trunc('week',d::timestamp)::date; winner uuid;
begin
 select player into winner from private.bar_winners where monday=wk;
 if not found then
 with scores as (
 select player, count(*)::int pts from private.arena_shots where day>=wk-7 and day<wk and outcome='goal' group by player
 union all select player,sum(points)::int from private.arena_points where (kickoff at time zone 'Europe/Rome')::date between wk-7 and wk-1 and points>0 group by player
 union all select player,count(*)::int*3 from private.daily where day>=wk-7 and day<wk and task='quiz' group by player
 union all select m.alias_id,count(distinct r.match_id)::int*3 from public.fan_ratings r join private.chat_members m using(user_id) join public.matches g on g.id=r.match_id where (g.kickoff at time zone 'Europe/Rome')::date between wk-7 and wk-1 group by m.alias_id
 union all select c.author_id,least(count(distinct a.player),10)::int from public.chat_messages c join private.applause a on a.message_id=c.id
 where a.player<>c.author_id and a.emoji in ('👏','🔥','🔴','⚫','🐶') and (c.created_at at time zone 'Europe/Rome')::date between wk-7 and wk-1 and not exists(select from public.chat_hidden where message_id=c.id) group by c.author_id
 ) select s.player into winner from scores s join private.tessere t using(player) where t.nickname is not null and not exists(select from private.bar_bans b where b.player=s.player and b.until_at>now())
 group by s.player order by sum(pts) desc,s.player limit 1;
 insert into private.bar_winners values(wk,winner) on conflict do nothing;
 select player into winner from private.bar_winners where monday=wk;
 end if;
 return winner;
end $$;

-- Keep the existing XP formula and add settled flash challenges.
create or replace function private.fan_xp(p uuid) returns int language sql stable set search_path='' as $$
 select (coalesce((select sum(case task when 'bonus' then 0 when 'quiz' then 40 else 15 end) from private.daily where player=p),0)
 + (select count(*)*3 from private.arena_shots where player=p)
 + (select count(*)*20 from private.arena_picks where player=p)
 + (select count(*)*10 from private.arena_cards where player=p)
 + (select count(distinct match_id)*25 from public.fan_ratings where user_id=(select user_id from private.chat_members where alias_id=p)))::int
 +10*(select count(*)::int from private.bar_ballots v join private.bar_polls q on q.id=v.poll where v.player=p and q.game is not null and q.answer=v.choice)
$$;
revoke all on function private.fan_xp(uuid),private.bar_award(date) from public,anon,authenticated;
create function private.bar_social(op text, args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=private.chat_identity(); admin boolean:=private.bar_is_owner();
 d date:=(now() at time zone 'Europe/Rome')::date;
 target uuid:=(args->>'target')::uuid; mid uuid:=(args->>'id')::uuid;
 cfg private.bar_settings; qrow private.bar_polls; f private.tessere; post public.chat_messages;
 question text:=btrim(args->>'question'); opts text[]; seconds int:=(args->>'seconds')::int;
 num int:=(args->>'choice')::int; g text:=args->>'game'; val text:=args->>'value';
 kind text; raw bytea; result jsonb; winner uuid; extras private.bar_cards;
begin
 if auth.uid() is null or me is null then raise insufficient_privilege;end if;
 if op in ('pin','unpin','slow','ban','admin','review','poll','resolve','end','announce','dismiss','removeBio') and not admin then raise insufficient_privilege;end if;
 if op in ('vote','cardSave','gift','voice','sticker') and exists(select from private.bar_bans where player=me and until_at>now()) then raise exception 'bar_suspended';end if;
 if op='board' then
   insert into private.bar_visits values(me,d) on conflict do nothing;
   select * into cfg from private.bar_settings;
   select * into qrow from private.bar_polls where active;
   winner:=private.bar_award(d);
   return jsonb_build_object('slow',cfg.slow,'now',now(),'day',d,
    'ban',(select until_at from private.bar_bans where player=me and until_at>now()),
    'winner',case when winner is not null and not exists(select from private.ignored where player=me and other=winner) then jsonb_build_object('id',winner,'name',private.arena_name(winner)) end,
    'pin',(select jsonb_build_object('id',m.id,'author',m.author_id,'name',m.nickname,'text',m.message,'until',cfg.until_at,'game',cfg.game,'official',cfg.announcement)
     from public.chat_messages m where m.id=cfg.pinned and (cfg.until_at is null or cfg.until_at>now())
     and (cfg.game is null or exists(select from public.matches where id=cfg.game and status='live'))
     and not exists(select from public.chat_hidden where message_id=m.id)
     and not exists(select from private.ignored where player=me and other=m.author_id)),
    'poll',case when qrow.id is not null then to_jsonb(qrow)||jsonb_build_object(
      'mine',(select choice from private.bar_ballots where poll=qrow.id and player=me),
      'counts',(select jsonb_object_agg(choice,n) from (select choice,count(*) n from private.bar_ballots where poll=qrow.id group by choice) b)) end);
 elsif op='card' then
   if target is null or exists(select from private.ignored where (player=me and other=target) or (other=me and player=target)) then raise exception 'unavailable';end if;
   select * into f from private.tessere where player=target;
   if not found then
     if not exists(select from public.chat_messages c where c.author_id=target and not exists(select from public.chat_hidden h where h.message_id=c.id)) then raise exception 'unavailable';end if;
     select c.nickname,c.badge into f.nickname,f.badge from public.chat_messages c where c.author_id=target and not exists(select from public.chat_hidden h where h.message_id=c.id) order by created_at desc limit 1;
   end if;
   select * into extras from private.bar_cards where player=target;
   return jsonb_build_object('id',target,'name',private.arena_name(target),'number',f.number,'joined',f.joined,'avatar',f.avatar,
    'badge',f.badge,'xp',private.fan_xp(target),'city',case when extras.city_visible then f.city end,
    'extra',to_jsonb(extras)-'player',
    'stats',case when me=target or extras.stats_visible then jsonb_build_object(
    'messages',(select count(*) from public.chat_messages c where author_id=target and not exists(select from public.chat_hidden where message_id=c.id)),
    'wins',(select count(*) from private.arena_duels u where accepted and target in (sender,rival)
      and (select count(*) from private.arena_shots where day=u.day and player in (u.sender,u.rival))=10
      and (select sum(case when player=target then 1 else -1 end) from private.arena_shots where day=u.day and player in(u.sender,u.rival) and outcome='goal')>0),
    'cards',(select count(*) from private.arena_cards where player=target),
    'likes',(select count(*) from private.applause z join public.chat_messages c on c.id=z.message_id where c.author_id=target and z.player<>target and z.emoji in ('👏','🔥','🔴','⚫','🐶') and not exists(select from public.chat_hidden where message_id=c.id)),
    'picks',(select count(*) from private.arena_points where player=target and points=5),
    'games',(select count(distinct match_id) from public.fan_ratings where user_id=(select user_id from private.chat_members where alias_id=target)),
    'streak',exists(select from (select day-row_number() over(order by day)::int as grp from private.bar_visits where player=target) v group by grp having count(*)>=7),
    'quiz',exists(select from private.daily where player=target and task='quiz'),
    'cups',(select count(*) from private.bar_winners where player=target)) end);
 elsif op='cardSave' then
   if (args->>'since_year')::int>extract(year from d) or concat(args->>'bio',args->>'memory',args->>'favourite') ~ '[[:cntrl:]]' then raise exception 'invalid';end if;
   insert into private.bar_cards values(me,args->>'bio',args->>'favourite',args->>'memory',(args->>'since_year')::int,
   (args->>'city_visible')::boolean,(args->>'stats_visible')::boolean,(args->>'cover')::int)
   on conflict(player) do update set bio=excluded.bio,favourite=excluded.favourite,memory=excluded.memory,since_year=excluded.since_year,
   city_visible=excluded.city_visible,stats_visible=excluded.stats_visible,cover=excluded.cover;
   return '{}'::jsonb;
 elsif op='removeBio' then
   delete from private.bar_cards where player=target;
 elsif op='pin' or op='announce' then
   if seconds is null or seconds not in (-1,0,3600,86400) then raise exception 'invalid';end if;
   if seconds=-1 and not exists(select from public.matches where id=g and status='live') then raise exception 'not_live';end if;
   if op='announce' then
    if nullif(btrim(val),'') is null then raise exception 'invalid';end if;
    select * into strict f from private.tessere where player=me;
    post:=private.chat_send(f.nickname,f.badge,'📢 '||left(btrim(val),460)); mid:=post.id;
   end if;
   select * into strict post from public.chat_messages m where m.id=mid and not exists(select from public.chat_hidden where message_id=m.id) for update;
   update private.bar_settings set pinned=mid,announcement=op='announce' or coalesce((args->>'official')::bool,false),
    until_at=case when seconds>0 then now()+make_interval(secs=>seconds) end,game=case when seconds=-1 then g end;
 elsif op='unpin' then update private.bar_settings set pinned=null where pinned=mid;
 elsif op='slow' then update private.bar_settings set slow=(args->>'enabled')::bool;
 elsif op='ban' then
   if target=me or seconds is null or seconds not in (0,600,3600,86400,-1) then raise exception 'invalid';end if;
   if seconds=0 then delete from private.bar_bans where player=target;
   else insert into private.bar_bans values(target,case when seconds=-1 then '9999-12-31'::timestamptz else now()+make_interval(secs=>seconds) end)
    on conflict(player) do update set until_at=excluded.until_at;end if;
 elsif op='admin' then
   return jsonb_build_object('count',(select count(*) from public.chat_messages where created_at>now()-interval '24 hours'),
    'fans',(select count(*) from private.bar_visits where day=d),
    'bans',(select jsonb_agg(jsonb_build_object('id',player,'name',private.arena_name(player),'until',until_at)) from private.bar_bans where until_at>now()),
    'flags',(select jsonb_agg(to_jsonb(b)) from (select m.id,m.nickname,m.message,m.author_id,count(*) n from private.chat_reports r join public.chat_messages m on m.id=r.message_id group by m.id order by m.created_at desc limit 40) b),
    'songs',(select jsonb_agg(jsonb_build_object('title',titolo,'file',file)) from public.cori where stato='in_attesa' and exists(select from storage.objects where bucket_id='cori' and name=file)));
 elsif op='review' then
   update public.cori set stato=case when (args->>'approve')::bool then 'approvato'::public.stato_coro else 'rifiutato'::public.stato_coro end where file=val and stato='in_attesa';
   if not found then raise exception 'unavailable';end if;
 elsif op='poll' then
   perform pg_advisory_xact_lock(1910,921);
   opts:=array(select btrim(value) from jsonb_array_elements_text(args->'choices'));
   if seconds is null or seconds not in (45,120,3600,7200,86400) or exists(select from unnest(opts) t where t is null or length(t) not between 1 and 42)
     or (select count(distinct lower(t)) from unnest(opts)t)<>cardinality(opts) then raise exception 'invalid';end if;
   if seconds<3600 and (g is null or not exists(select from public.matches where id=g and status='live')) then raise exception 'not_live';end if;
   if exists(select from private.bar_polls where active and (ends>now() or (game is not null and answer is null))) then raise exception 'poll_active';end if;
   update private.bar_polls set active=false where active;
   insert into private.bar_polls(question,choices,ends,game) values(question,opts,clock_timestamp()+make_interval(secs=>seconds),case when seconds<3600 then g end);
 elsif op in ('vote','resolve','end','dismiss') then
   select * into strict qrow from private.bar_polls where active and id=mid for update;
   if op in ('vote','resolve') and (num is null or num<0 or num>=cardinality(qrow.choices)) then raise exception 'invalid';end if;
   if op='vote' then
     if qrow.ends<=clock_timestamp() then raise exception 'poll_closed';end if;
     insert into private.bar_ballots values(mid,me,num) on conflict do nothing;
     if not found then raise exception 'already_voted';end if;
   elsif op='resolve' then
     if qrow.game is null or qrow.answer is not null or qrow.ends>now() then raise exception 'invalid';end if;
     update private.bar_polls set answer=num where id=mid;
   elsif op='end' then update private.bar_polls set ends=least(now(),ends) where id=mid;
   else update private.bar_polls set active=false where id=mid;end if;
 elsif op in ('gift','sticker','voice') then
   select * into strict f from private.tessere where player=me for update;
   if op='gift' then
     if num is null or num not between 0 and 4 or target=me or exists(select from private.ignored where (player=me and other=target) or (other=me and player=target)) then raise exception 'invalid';end if;
     if (select count(*) from public.chat_messages where author_id=me and bar_kind='gift' and created_at>=d::timestamp at time zone 'Europe/Rome')>=5 then raise exception 'gift_limit';end if;
     select * into strict post from public.chat_messages c where c.id=mid and author_id=target and not exists(select from public.chat_hidden where message_id=mid) for share;
     kind:='gift';val:=(array['🍻 Un brindisi per ','☕ Un caffè per ','🥪 Un panino per ','🧣 Una sciarpa per ','👏 Standing ovation per '])[num+1]||'@'||post.nickname;
     perform set_config('app.reply_id',mid::text,true);
   elsif op='sticker' then
     if num is null or num not between 0 and 9 or (not admin and num>3 and private.fan_xp(me)<(num-3)*100) then raise exception 'locked';end if;
     kind:='sticker-'||num;
     val:=(array['JA’ MOLOSSO!','FORZA NOCERINA!','ARBITROOO!','NUN È POSSIBILE','TI AMO NOCERINA','MA CHE STAMM FACENN?','TUTTI IN CURVA','TE L’AVEVO DETTO','SI GODE!','FINO ALLA FINE'])[num+1];
   else
     if seconds is null or seconds not between 1 and 20 or val is null or length(val)>245000 then raise exception 'invalid';end if;
     if (select count(*) from public.chat_messages where author_id=me and bar_kind='voice' and created_at>now()-interval '24 hours')>=5 then raise exception 'voice_limit';end if;
     raw:=decode(val,'base64');
     if substring(raw from 5 for 4)<>decode('66747970','hex') then raise exception 'invalid';end if;
     perform pg_advisory_xact_lock(1910,922);
     if (select count(*) from private.bar_audio)>=600 then raise exception 'voice_full';end if;
     kind:='voice';val:='🎙 Vocale · '||seconds||' s';
   end if;
   perform set_config('app.bar_kind',kind,true);
   post:=private.chat_send(f.nickname,f.badge,val);
   perform set_config('app.bar_kind','',true);perform set_config('app.reply_id','',true);
   if kind='voice' then insert into private.bar_audio(message_id,data) values(post.id,raw);end if;
   return to_jsonb(post);
 elsif op='listen' then
   select jsonb_build_object('audio',replace(encode(v.data,'base64'),chr(10),'')) into result
    from private.bar_audio v join public.chat_messages m on v.message_id=m.id
    where v.message_id=mid and expires>now() and not exists(select from public.chat_hidden where message_id=mid)
    and not exists(select from private.ignored where (player=me and other=m.author_id) or (other=me and player=m.author_id));
   if result is null then raise exception 'unavailable';end if;
   return result;
 elsif op='paper' then
   select jsonb_build_object('home',h.home,'away',h.away,'score',h.home_score||' – '||h.away_score,'date',h.kickoff,
    'cheers',coalesce((select cheers from public.curva_heat where match_id=h.id),0),
    'messages',count(c.id),'fans',count(distinct c.author_id),
    'picks',(select count(*) from private.arena_points where match_id=h.id and points=5),
    'applause',coalesce(sum((select count(*) from private.applause where message_id=c.id)),0))
   into result from (select * from public.matches where status='finished' and kickoff<=now() order by kickoff desc limit 1) h
   left join public.chat_messages c on c.created_at between h.kickoff-interval '30 minutes' and h.kickoff+interval '150 minutes'
   and not exists(select from public.chat_hidden where message_id=c.id)
   group by h.id,h.kickoff,h.home,h.away,h.home_score,h.away_score;
   return coalesce(result,'{}');
 else raise exception 'invalid';end if;
 update public.bar_revision set rev=rev+1;
 return '{}'::jsonb;
end $$;
create function public.bar_social(op text,args jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select private.bar_social(op,args)
$$;
revoke all on function private.bar_social(text,jsonb),public.bar_social(text,jsonb) from public,anon,authenticated;
grant execute on function private.bar_social(text,jsonb),public.bar_social(text,jsonb) to authenticated;
-- Access expires at 48 hours even if cron is delayed.
do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
 perform cron.schedule('bar-audio-expiry','17 * * * *','delete from private.bar_audio where expires<=now()');
 end if;
end $$;

-- Supabase uses safeupdate for the Data API. Both tables have a single keyed row.
-- Retain the existing routine signatures, ACLs and owner checks.
do $fix$
declare
  fn regprocedure;
  body text;
begin
  foreach fn in array array['private.bar_social(text,jsonb)'::regprocedure,
                            'private.bar_unpin()'::regprocedure]
  loop
    body := pg_get_functiondef(fn);
    body := replace(body, 'update public.bar_revision set rev=rev+1;',
                          'update public.bar_revision set rev=rev+1 where singleton;');
    body := replace(body, 'game=case when seconds=-1 then g end;',
                          'game=case when seconds=-1 then g end where singleton;');
    body := replace(body, 'set slow=(args->>''enabled'')::bool;',
                          'set slow=(args->>''enabled'')::bool where singleton;');
    if strpos(body,'update public.bar_revision set rev=rev+1 where singleton;')=0
       or (fn='private.bar_social(text,jsonb)'::regprocedure and
          (strpos(body,'game=case when seconds=-1 then g end where singleton;')=0
           or strpos(body,'set slow=(args->>''enabled'')::bool where singleton;')=0)) then
      raise exception 'Unexpected Bar routine definition: %',fn;
    end if;
    execute body;
  end loop;
end $fix$;

-- A service-only projection. No account IDs, quoted messages or profile details
-- are returned to the worker. Use the actual recipient, never a nickname match.
create view private.bar_push_context as
select q.id,
 case
  when owner.user_id is not null and m.message like '📢 %' then 'announcement'
  when m.bar_kind='gift' and recipient.alias_id=parent.author_id then 'gift_to_me'
  when m.bar_kind='gift' then 'gift'
  when m.bar_kind='voice' then 'voice'
  when m.bar_kind like 'sticker-%' then 'sticker'
  when recipient.alias_id=parent.author_id then 'reply_to_me'
  when parent.id is not null then 'reply'
  else 'text' end as style
from private.alert_queue q
join public.chat_messages m on m.id=q.message_id
join public.push_tokens t on t.id=q.token_id
left join private.chat_members recipient on recipient.user_id=t.owner_id
left join public.chat_messages parent on parent.id=m.reply_id
left join private.chat_members sender on sender.alias_id=m.author_id
left join private.bar_owner owner on owner.user_id=sender.user_id
where q.kind='chat' and q.created_at>now()-interval '10 minutes';
revoke all on private.bar_push_context from public,anon,authenticated;
grant select on private.bar_push_context to service_role;

-- The existing atomic claim is still the sole consumer of the queue.
create function public.claim_alerts_v2()
returns table(id uuid,token text,kind text,match_id text,message_id uuid,nickname text,detail text,bar_style text)
language sql security invoker set search_path='' as $$
 select a.*,ctx.style from public.claim_alerts() a
 left join private.bar_push_context ctx on ctx.id=a.id
$$;
revoke all on function public.claim_alerts_v2() from public,anon,authenticated;
grant execute on function public.claim_alerts_v2() to service_role;

-- Compare normalized keys, retain the chosen spelling for display.
create function private.nickname_key(v text) returns text
language sql immutable strict parallel safe set search_path='' as $$
  select regexp_replace(lower(normalize(v,nfkd) collate pg_catalog.pg_c_utf8),
     U&'[\0300-\036f[:space:]_.''’-]+','','g')
$$;

-- Conservative checks on Latin words, not a dictionary of names. Preserve
-- abbreviations, dialect, numbers in handles and non-Latin names.
create function private.nickname_problem(v text) returns text
language plpgsql immutable strict set search_path='' as $$
declare
  display text := btrim(normalize(v,nfkc));
  k text :=private.nickname_key(display);
  w text;
begin
  if char_length(display) not between 2 and 24
    or display collate pg_catalog.pg_c_utf8 !~ '^[[:alnum:]][[:alnum:] _.''’-]+$'
    or k collate pg_catalog.pg_c_utf8 !~ '[[:alpha:]]' then return 'nickname_invalid';end if;
  if translate(k,'0314','oeia') in ('cazzo','merda','stronzo','stronza','stronzi','stronze','vaffanculo','fanculo',
    'coglione','coglioni','bastardo','bastarda','bastardi','puttana','pezzodimerda','testadicazzo','figliodiputtana') then
    return 'nickname_invalid';
  end if;
  foreach w in array regexp_split_to_array(k collate pg_catalog."C",'[^a-z]+') loop
    if w ~ '([a-z])\1{4,}' or w ~ '^([a-z]{2})\1{2,}$'
      or w ~ '^(qwerty|asdfgh|zxcvbn|qwertyuiop|asdfghjkl)$'
      or (length(w)>=6 and (w !~ '[aeiouy]'
        or w ~ '^([bcdfghjklmnpqrstvwxz]{2})\1'
        or w ~ '([bcdfghjklmnpqrstvwxz])\1[hjkqwxz]$'))
    then return 'nickname_random';end if;
  end loop;
  return null;
end $$;
alter table private.tessere add column nickname_required boolean not null default false;

-- The earliest issued card keeps the name. Never merge accounts or alter posts.
-- Fail closed if data changed since review rather than rewriting active accounts.
do $$
declare conflicts bigint[];
begin
  select array_agg(number order by number) into conflicts from (
    select number,row_number() over(partition by private.nickname_key(nickname) order by number) as pos
    from private.tessere where nickname is not null
  ) t where pos>1;
  if conflicts is not null then
    if cardinality(conflicts)>2 or exists(
      select from private.tessere t join private.chat_members m on m.alias_id=t.player
      where t.number=any(conflicts) and
       (exists(select from public.chat_messages c where c.author_id=t.player)
        or exists(select from auth.identities i where i.user_id=m.user_id and i.provider='google'))
    ) then raise exception 'review_nickname_conflicts';end if;
    update private.tessere set nickname=null,nickname_required=true where number=any(conflicts);
  end if;
end $$;

create unique index fan_nickname_unique on private.tessere (private.nickname_key(nickname))
 where nickname is not null;

create function private.validate_fan_nickname() returns trigger
language plpgsql set search_path='' as $$
declare problem text;
begin
  if new.nickname is null then return new;end if;
  new.nickname:=btrim(normalize(new.nickname,nfkc));
  problem:=private.nickname_problem(new.nickname);
  if problem is not null then raise exception '%',problem using errcode='23514';end if;
  new.nickname_required:=false;
  return new;
end $$;
create trigger validate_fan_nickname before insert or update of nickname on private.tessere
 for each row execute function private.validate_fan_nickname();

-- A client can supply the display name for its first message only. Other sends
-- (including replies, stickers and push previews) use the saved card.
create function private.use_fan_nickname() returns trigger
language plpgsql set search_path='' as $$
declare f private.tessere;
begin
  select * into f from private.tessere where player=new.author_id for share;
  if f.nickname_required then raise exception 'nickname_required';end if;
  if f.nickname is null then
    insert into private.tessere(player,nickname,badge)
      values(new.author_id,new.nickname,new.badge)
    on conflict(player) do update set nickname=excluded.nickname,badge=excluded.badge
      where tessere.nickname is null and not tessere.nickname_required;
    select * into strict f from private.tessere where player=new.author_id;
  end if;
  if f.nickname is null then raise exception 'nickname_required';end if;
  if private.nickname_problem(f.nickname) is not null then raise exception 'nickname_required';end if;
  new.nickname:=f.nickname;
  new.badge:=coalesce(f.badge,new.badge);
  return new;
end $$;
create trigger use_fan_nickname before insert on public.chat_messages
 for each row execute function private.use_fan_nickname();

-- Advisory check only. The unique index arbitrates concurrent claims.
create function private.nickname_status(candidate text) returns text
language plpgsql stable security definer set search_path='' as $$
declare issue text;
begin
  if auth.uid() is null then raise insufficient_privilege;end if;
  issue:=private.nickname_problem(candidate);
  if candidate is null or issue is not null then return coalesce(issue,'nickname_invalid');end if;
  if exists(select from private.tessere t join private.chat_members m on m.alias_id=t.player
    where t.nickname is not null and private.nickname_key(t.nickname)=private.nickname_key(candidate)
      and m.user_id<>auth.uid()) then return 'nickname_taken';end if;
  return 'available';
end $$;
create function public.nickname_status(candidate text) returns text
language sql stable security invoker set search_path='' as $$
 select private.nickname_status(candidate)
$$;
revoke all on function private.nickname_key(text),private.nickname_problem(text),
 private.validate_fan_nickname(),private.use_fan_nickname(),private.nickname_status(text),
 public.nickname_status(text) from public,anon,authenticated;
grant execute on function private.nickname_status(text),public.nickname_status(text) to authenticated;

-- Observe changes on existing future fixtures only. A second matching calendar
-- read is required before a push. A transient correction back to A cancels A->B.
create table private.kickoff_pending (
 match_id text primary key references public.matches(id) on delete cascade,
 original timestamptz not null, proposed timestamptz not null, seen timestamptz not null
);
alter table private.kickoff_pending enable row level security;
revoke all on private.kickoff_pending from public,anon,authenticated;
grant select,insert,update,delete on private.kickoff_pending to service_role;
alter table private.alert_queue drop constraint alert_queue_kind_check,
 add constraint alert_queue_kind_check check(kind in ('start','end','yellow','red','chat','bulletin','schedule'));

create function private.italian_kickoff(at_time timestamptz) returns text
language sql stable strict set search_path='' as $$
 select (array['domenica','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'])[extract(dow from t)::int+1]
   ||to_char(t,' DD/MM')||' alle '||to_char(t,'HH24:MI')
 from (select at_time at time zone 'Europe/Rome' as t) d
$$;
revoke all on function private.italian_kickoff(timestamptz) from public,anon,authenticated;
grant execute on function private.italian_kickoff(timestamptz) to service_role;

create function private.track_kickoff() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.status<>'scheduled' or new.kickoff<=now() or (old.home,old.away)<>(new.home,new.away)
   or old.status<>'scheduled' then
   delete from private.kickoff_pending where match_id=new.id;
   update private.alert_queue set state='cancelled' where match_id=new.id and kind='schedule' and state='pending';
 elsif date_trunc('minute',new.kickoff)<>date_trunc('minute',old.kickoff) then
   update private.alert_queue set state='cancelled' where match_id=new.id and kind='schedule' and state='pending';
   insert into private.kickoff_pending(match_id,original,proposed,seen)
    values(new.id,old.kickoff,new.kickoff,new.observed_at)
   on conflict(match_id) do update set proposed=excluded.proposed,seen=excluded.seen;
   delete from private.kickoff_pending where match_id=new.id and date_trunc('minute',original)=date_trunc('minute',proposed);
 end if;
 return new;
end $$;
revoke all on function private.track_kickoff() from public,anon,authenticated;
create trigger track_kickoff after update of kickoff,status,home,away on public.matches
 for each row when (old.status='scheduled') execute function private.track_kickoff();

create or replace function public.sync_sport(p_matches jsonb,p_table jsonb) returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1910,1);
  insert into public.matches as m
    select * from jsonb_populate_recordset(null::public.matches,p_matches)
    on conflict(id) do update set kickoff=excluded.kickoff, home=excluded.home, away=excluded.away,
      status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,observed_at=excluded.observed_at,
      desk=case when m.desk ? 'score' and
        (m.kickoff,m.home,m.away,m.home_score,m.away_score) =
        (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score)
      then (case when excluded.status='finished' then m.desk-'clock'-'NocerinaLive'-'ForzaNocerina'
                 else m.desk end - 'score' - 'events' - 'backup')
           || jsonb_build_object('rev',gen_random_uuid(),'aligned_from',m.desk->>'rev')
      else m.desk end
    where excluded.observed_at>m.observed_at and
      (m.status='scheduled' or excluded.status='finished' or (m.status='live' and excluded.status='live'))
      and (m.desk ? 'score' or (m.kickoff,m.home,m.away,m.home_score,m.away_score,m.status) is distinct from
      (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score,excluded.status));
  if exists(select from private.kickoff_pending) then
    with confirmed as (
      delete from private.kickoff_pending p using public.matches m,
       jsonb_populate_recordset(null::public.matches,p_matches) incoming
      where p.match_id=m.id and m.id=incoming.id and m.status='scheduled' and incoming.status='scheduled'
       and m.kickoff=p.proposed and incoming.kickoff=m.kickoff and m.kickoff>now()
       and (m.home,m.away)=(incoming.home,incoming.away)
       and incoming.observed_at>=p.seen+interval '3 seconds'
       and incoming.observed_at>now()-interval '10 minutes'
      returning p.*,m.home,m.away
    )
    insert into private.alert_queue(token_id,kind,match_id,event_key,detail)
      select t.id,'schedule',c.match_id,c.match_id||':'||extract(epoch from c.seen),
       c.home||' – '||c.away||' si giocherà '||private.italian_kickoff(c.proposed)||
       case when (c.original at time zone 'Europe/Rome')::date=(c.proposed at time zone 'Europe/Rome')::date
         then ' anziché alle '||to_char(c.original at time zone 'Europe/Rome','HH24:MI')
         else ' anziché '||private.italian_kickoff(c.original) end||
       case when c.home='Nocerina' then '. Tutti al San Francesco! 🏟️' else '. Forza Molossi! 🔴⚫' end
      from confirmed c cross join public.push_tokens t
      where t.enabled and 'start'=any(t.topics) on conflict do nothing;
  end if;
  if jsonb_array_length(p_table)>0 then
    insert into public.standings as s select * from jsonb_populate_recordset(null::public.standings,p_table)
      on conflict(season,team) do update set position=excluded.position,played=excluded.played,
        points=excluded.points,difference=excluded.difference,
        won=excluded.won, drawn=excluded.drawn, lost=excluded.lost
      where (s.position,s.played,s.points,s.difference,s.won,s.drawn,s.lost) is distinct from
        (excluded.position,excluded.played,excluded.points,excluded.difference,excluded.won,excluded.drawn,excluded.lost);
  end if;
end $$;

create or replace function public.claim_alerts() returns table(id uuid,token text,kind text,match_id text,message_id uuid,nickname text,detail text)
language plpgsql security invoker set search_path='' as $$
begin
  delete from private.alert_queue q where q.created_at<now()-interval '1 day';
  return query with batch as (
    select q.id,t.token,m.nickname,m.message from private.alert_queue q
      join public.push_tokens t on t.id=q.token_id
      left join public.chat_messages m on m.id=q.message_id
    where q.state='pending' and q.ready_at<=now() and t.enabled and (case when q.kind='schedule' then 'start' else q.kind end)=any(t.topics)
      and (q.kind<>'schedule' or exists(select from public.matches g where g.id=q.match_id and g.status='scheduled' and g.kickoff>now()))
      and q.created_at>now()-interval '10 minutes'
      and (q.kind<>'chat' or (m.id is not null and not exists(select from public.chat_hidden h where h.message_id=m.id)))
    order by q.ready_at limit 100 for update of q skip locked
  )
  update private.alert_queue q set state='sending',attempts=attempts+1 from batch b
    where q.id=b.id returning q.id,b.token,q.kind,q.match_id,q.message_id,b.nickname,coalesce(b.message,q.detail);
end $$;

-- Only the cron owner can call this dispatcher. No exposed endpoint can
-- supply a URL or choose credentials. Leases are per job, not per device.
create table private.match_polls(
 task text primary key, sent_at timestamptz, request_id bigint,
 report_at timestamptz, blocked_until timestamptz, failures int not null default 0
);
alter table private.match_polls enable row level security;
revoke all on private.match_polls from public,anon,authenticated,service_role;
insert into private.match_polls(task) values ('score'),('radio'),('table');

create function private.match_cadence(t timestamptz)
returns table(score_seconds int,report_seconds int,radio_seconds int,table_seconds int)
language sql stable set search_path='' as $$
 with game as (
  select status,extract(epoch from t-kickoff) age,
   coalesce(desk->'clock'->>'phase',commentary->>'phase','') phase
  from public.matches
  where status in ('scheduled','live') and kickoff between t-interval '4 hours' and t+interval '95 minutes'
  order by (status='live') desc,kickoff limit 1
 )
 select case
   when status='live' and phase='break' then 15
   when status='live' or age between 0 and 900 then 5
   when age between -600 and 3600 then 15
   when age>=-3600 or exists(select from private.kickoff_pending where proposed>t) then 60
   else 300 end,
   case when phase='break' then 15 else 10 end,
   case when age>=-5400 then 30 else 0 end,
   case when age>=-5400 then 120 else 300 end
 from (values(1)) dummy(n) left join game on true
$$;

create function private.match_tick() returns void
language plpgsql security invoker set search_path='' as $$
declare
 t timestamptz:=clock_timestamp(); cadence record; poll private.match_polls;
 period int; mode text; report boolean; seq bigint; code int; answer text;
 retry int; target text; secret text; desired text;
begin
 if not pg_try_advisory_xact_lock(1910,58) then return;end if;
 select * into cadence from private.match_cadence(t);
 -- Sleep between minutes away from games. Wake before the radio window.
 desired:=case when exists(select from public.matches where status in ('live','scheduled')
   and kickoff between t-interval '4 hours' and t+interval '92 minutes')
   then '5 seconds' else '* * * * *' end;
 if exists(select from cron.job where jobname='molosso-match' and schedule<>desired) then
   perform cron.schedule('molosso-match',desired,'select private.match_tick()');
 end if;
 for poll in select * from private.match_polls order by task desc for update loop
   period:=case poll.task when 'score' then cadence.score_seconds when 'radio' then cadence.radio_seconds else cadence.table_seconds end;
   if period=0 or poll.blocked_until>t or poll.sent_at>t-make_interval(secs=>period-0.8) then continue;end if;
   if poll.request_id is not null then
     select status_code,content into code,answer from net._http_response where id=poll.request_id;
     if not found and poll.sent_at>t-interval '115 seconds' then continue; end if;
     if code is null or code<200 or code>=300 or answer like '%"backoff":true%' then
       retry:=least(300,10*(2^least(poll.failures,5))::int);
       if code=429 or answer like '%"backoff":true%' then
         retry:=greatest(retry,60,least(86400,coalesce(substring(answer from '"retryAfter":([0-9]{1,6})')::int,0)));
       end if;
       update private.match_polls set request_id=null,failures=failures+1,
         blocked_until=poll.sent_at+make_interval(secs=>retry) where task=poll.task;
       if poll.sent_at+make_interval(secs=>retry)>t then continue;end if;
     else
       update private.match_polls set failures=0,blocked_until=null where task=poll.task;
     end if;
   end if;
   if target is null then
     select decrypted_secret into strict target from vault.decrypted_secrets where name='molosso_url';
     select decrypted_secret into strict secret from vault.decrypted_secrets where name='molosso_cron';
     if target !~ '^https://[a-z0-9]{20}\.supabase\.co$' or length(secret)<32 then raise exception 'check_vault';end if;
   end if;
   report:=poll.task='score' and (poll.report_at is null or poll.report_at<=t-make_interval(secs=>cadence.report_seconds-0.8));
   mode:=case when report then 'score-report' else poll.task end;
   select net.http_post(url:=target||'/functions/v1/sync-match-and-notify',
    headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',secret,'x-molosso-job',mode),
    body:='{}'::jsonb,timeout_milliseconds:=110000) into seq;
   update private.match_polls set request_id=seq,sent_at=t,
    report_at=case when report then t else report_at end where task=poll.task;
 end loop;
end $$;
revoke all on function private.match_tick(),private.match_cadence(timestamptz) from public,anon,authenticated,service_role;
-- On a clean install cron.sql schedules these once Vault is configured.
do $$
begin
 if to_regclass('cron.job') is not null then
   if exists(select from cron.job where jobname='molosso-match') then
     perform cron.schedule('molosso-match','* * * * *','select private.match_tick()');
   end if;
 end if;
end $$;

-- Replace a season only with a recent, complete set of league goals.
create table public.season_scorers (
  season integer primary key check (season between 2020 and 2100),
  source text not null check (source='https://www.calciotel.it/classifica-marcatori/serie-d-girone-h/00021/'||season),
  checked_at timestamptz not null,
  scorers jsonb not null check (jsonb_typeof(scorers)='array' and jsonb_array_length(scorers) between 1 and 1500)
);
create table public.season_assists (
  match_id text not null references public.matches(id) on delete cascade,
  credit_no smallint not null check (credit_no between 1 and 99),
  player text not null check (char_length(player) between 2 and 80),
  source text not null check (source like 'https://%'),
  primary key (match_id,credit_no)
);
alter table public.season_scorers enable row level security;
alter table public.season_assists enable row level security;
revoke all on public.season_scorers,public.season_assists from public,anon,authenticated;
grant select on public.season_scorers,public.season_assists to anon,authenticated;
grant select,insert,update,delete on public.season_scorers,public.season_assists to service_role;
create policy read_scorers on public.season_scorers for select to anon,authenticated using (true);
create policy read_assists on public.season_assists for select to anon,authenticated using (true);

create function public.store_scorers(p_snapshot jsonb) returns void
language sql security invoker set search_path='' as $$
 insert into public.season_scorers as current_table
 select * from jsonb_populate_record(null::public.season_scorers,p_snapshot)
 on conflict (season) do update set scorers=excluded.scorers,checked_at=excluded.checked_at
 where excluded.checked_at>current_table.checked_at and
   jsonb_array_length(excluded.scorers)>=jsonb_array_length(current_table.scorers)*0.95
$$;
revoke all on function public.store_scorers(jsonb) from public,anon,authenticated;
grant execute on function public.store_scorers(jsonb) to service_role;

-- Historical goals stay with the team that scored them. The scraped feed remains untouched.
create table public.season_moves (
 season int not null check(season between 2020 and 2100),
 name text not null check(char_length(trim(name)) between 2 and 90),
 moved_on date not null check(moved_on>=make_date(season,7,1) and moved_on<make_date(season+1,7,1)),
 from_team text not null check(char_length(trim(from_team)) between 2 and 60),
 to_team text not null check(char_length(trim(to_team)) between 2 and 60 and from_team<>to_team),
 goals smallint not null check(goals between 0 and 100),
 roster_name text,
 primary key(season,name,moved_on),
 check(from_team<>'Nocerina' or roster_name is not null)
);
create table public.season_overrides (
 season int not null check(season between 2020 and 2100),
 name text not null check(char_length(trim(name)) between 2 and 90),
 team text not null check(char_length(trim(team)) between 2 and 60),
 goals smallint not null check(goals between 0 and 100),
 primary key(season,name)
);
alter table public.season_moves enable row level security;
alter table public.season_overrides enable row level security;
revoke all on public.season_moves,public.season_overrides from public,anon,authenticated;
grant select on public.season_moves,public.season_overrides to anon,authenticated,service_role;
grant insert,update,delete on public.season_moves,public.season_overrides,public.season_assists to authenticated;
create policy read_moves on public.season_moves for select to anon,authenticated using(true);
create policy read_overrides on public.season_overrides for select to anon,authenticated using(true);
do $$ declare t text;
begin
 foreach t in array array['season_moves','season_overrides','season_assists'] loop
  execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select private.bar_is_owner()))',t);
  execute format('create policy owner_update on public.%I for update to authenticated using ((select private.bar_is_owner())) with check ((select private.bar_is_owner()))',t);
  execute format('create policy owner_delete on public.%I for delete to authenticated using ((select private.bar_is_owner()))',t);
 end loop;
end $$;

-- Keep the same player id for past lineups and votes, even if an old feed re-lists him.
alter table public.players add column departed_on date;
create function private.apply_departure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 select case when m.from_team='Nocerina' then m.moved_on end into new.departed_on
 from public.season_moves m where m.season=new.season and m.roster_name=new.name
 and 'Nocerina' in (m.from_team,m.to_team) order by m.moved_on desc limit 1;
 if new.departed_on is not null then new.active:=false; end if;
 return new;
end $$;
create function private.refresh_departure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op<>'INSERT' then
   update public.players set active=true where season=old.season and name=old.roster_name and departed_on is not null;
 end if;
 if tg_op<>'DELETE' and new.roster_name is not null then
   update public.players set active=true where season=new.season and name=new.roster_name;
 end if;
 return null;
end $$;
revoke all on function private.apply_departure(),private.refresh_departure() from public,anon,authenticated;
create trigger enforce_departure before insert or update on public.players for each row execute function private.apply_departure();
create trigger sync_departure after insert or update or delete on public.season_moves for each row execute function private.refresh_departure();
alter policy cast_vote on public.fan_ratings with check (
 user_id=(select auth.uid()) and exists (
 select 1 from public.matches m join public.players p on p.season=extract(year from (m.kickoff - interval '6 months'))
 where m.id=match_id and m.status='finished' and p.id=player_id and
 (p.active or (m.kickoff at time zone 'Europe/Rome')::date<p.departed_on))
);
alter policy revise_vote on public.fan_ratings with check (
 user_id=(select auth.uid()) and exists (
 select 1 from public.matches m join public.players p on p.season=extract(year from (m.kickoff - interval '6 months'))
 where m.id=match_id and m.status='finished' and p.id=player_id and
 (p.active or (m.kickoff at time zone 'Europe/Rome')::date<p.departed_on))
);
insert into public.season_moves(season,name,moved_on,from_team,to_team,goals,roster_name)
values(2026,'Cardella Federico','2026-12-11','Nocerina','Turris',7,'Federico Cardella');

-- A phone keeps its Expo token when a guest restores an Apple or Google profile.
-- The old guest delivery record is retired in the same transaction. Its
-- pending deliveries cannot follow the token to another account.
create or replace function private.register_device(p_token text,p_platform text)
returns void language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  was_muted boolean;
begin
  if uid is null then raise insufficient_privilege; end if;
  if p_platform is null or p_platform not in ('ios','android') or p_token is null
     or p_token !~ '^Expo(nent)?PushToken\[[a-zA-Z0-9_-]{10,255}\]$' then
    raise check_violation;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_token, 1910));
  if exists (select from public.push_tokens where token=p_token and owner_id<>uid) then
    -- Limit handover to the same token/platform, from a guest to a verified
    -- Apple or Google account. Never displace another linked profile or reveal its id.
    delete from public.push_tokens t using auth.users guest
      where t.token=p_token and t.platform=p_platform and t.owner_id<>uid
        and guest.id=t.owner_id and guest.is_anonymous is true
        and (auth.jwt()->>'is_anonymous')='false'
        and exists (
          select from auth.users u join auth.identities i on i.user_id=u.id
          where u.id=uid and u.is_anonymous is false and u.deleted_at is null
            and u.email_confirmed_at is not null and i.provider in ('google','apple')
            and i.identity_data->>'email_verified'='true'
            and lower(i.identity_data->>'email')=lower(u.email)
        )
      returning t.muted into was_muted;
    if not found then
      raise exception 'device_already_linked' using errcode='P0001';
    end if;
  end if;
  -- Keep the destination account's preferences. On first registration,
  -- respect a goal opt-out and require fresh consent for chat previews.
  insert into public.push_tokens as t(owner_id,token,platform,muted,enabled)
    values(uid,p_token,p_platform,coalesce(was_muted,false),not coalesce(was_muted,false))
    on conflict(owner_id) do update set token=excluded.token,platform=excluded.platform,
      enabled=not t.muted or cardinality(t.topics)>0,updated_at=now();
end $$;
revoke all on function private.register_device(text,text) from public,anon;
grant execute on function private.register_device(text,text) to authenticated;

-- Only the current session may request deletion. No client-side account removal.
create table public.account_deletion_requests (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select, insert(owner_id) on public.account_deletion_requests to authenticated;
create policy read_own_deletion_request on public.account_deletion_requests
  for select to authenticated using (owner_id = (select auth.uid()));
create policy request_own_deletion on public.account_deletion_requests
  for insert to authenticated with check (owner_id = (select auth.uid()));

-- One budget across all Edge workers. Never store the provider key or payload here.
create table private.football_polls (
  sent_at timestamptz primary key, match_id text not null, kickoff timestamptz not null,
  fixture integer, state text, home_score integer, away_score integer, received_at timestamptz
);
alter table private.football_polls enable row level security;
revoke all on private.football_polls from public,anon,authenticated;
grant select,insert,update,delete on private.football_polls to service_role;

create function public.claim_football_poll(p_id text, p_kickoff timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  t timestamptz:=clock_timestamp();
  age numeric:=extract(epoch from t-p_kickoff);
  last_sent timestamptz;
  used integer;
  known integer;
  waiting boolean;
begin
  if age is null or age<0 or age>9000 or p_id !~ '^d-[0-9]{4}-[0-9]{1,2}$'
    then return null; end if;
  select status='scheduled' into waiting from public.matches where id=p_id and kickoff=p_kickoff
    and status in ('scheduled','live');
  if not found then return null; end if;
  if not pg_try_advisory_xact_lock(1910,433) then return null; end if;
  -- Rolling 24h count also protects matches that cross midnight.
  select count(*),max(sent_at) into used,last_sent from private.football_polls
    where sent_at>t-interval '24 hours';
  if used>=92 or last_sent>t-make_interval(secs=>case when age<180 then 14 else 99 end)
    then return null; end if;
  select fixture into known from private.football_polls
    where match_id=p_id and kickoff=p_kickoff and fixture is not null
    order by sent_at desc limit 1;
  delete from private.football_polls where sent_at<t-interval '30 days';
  insert into private.football_polls(sent_at,match_id,kickoff) values(t,p_id,p_kickoff);
  return jsonb_build_object('sent',t,'fixture',known);
end $$;

create function public.record_football_poll(p_sent timestamptz, p_fixture integer,
  p_state text,p_home integer,p_away integer)
returns void language sql security invoker set search_path='' as $$
  update private.football_polls set fixture=p_fixture,state=left(p_state,24),
    home_score=p_home,away_score=p_away,received_at=clock_timestamp()
  where sent_at=p_sent and received_at is null and sent_at>now()-interval '1 minute'
$$;
revoke all on function public.claim_football_poll(text,timestamptz),
  public.record_football_poll(timestamptz,integer,text,integer,integer) from public,anon,authenticated;
grant execute on function public.claim_football_poll(text,timestamptz),
  public.record_football_poll(timestamptz,integer,text,integer,integer) to service_role;

-- Server-only observations. No push tokens, keys, article text or profile data.
create table private.live_samples (
  match_id text not null, kickoff timestamptz not null, seen timestamptz not null,
  feeds jsonb not null, votes jsonb not null, degraded boolean not null,
  correction text, primary key(match_id,kickoff,seen)
);
alter table private.live_samples enable row level security;
revoke all on private.live_samples from public,anon,authenticated;
grant select,insert,delete on private.live_samples to service_role;
create index live_expiry on private.live_samples(seen);
create index live_corrections on private.live_samples(match_id,kickoff,seen) where correction is not null;

-- Compare relative detection times for the same score. Each source has a
-- request time as well, distinct from its delay in publishing a change.
create view private.live_lags with (security_invoker=true) as
with first_seen as (
 select match_id,kickoff,f.key as source,f.value->>'score' as score,
   min(seen) as detected, max((f.value->>'ms')::int) as max_request_ms
 from private.live_samples cross join lateral jsonb_each(feeds) f
 where f.value->>'score' is not null
 group by match_id,kickoff,f.key,f.value->>'score'
)
select *,extract(epoch from detected-min(detected) over(partition by match_id,kickoff,score)) as delay_seconds
from first_seen;
revoke all on private.live_lags from public,anon,authenticated;
grant select on private.live_lags to service_role;

-- Votes must come from distinct publishers. Calendar and match feeds of the
-- same publisher have only one vote. A stale board alone cannot remove a goal.
create function public.note_live_poll(p_id text,p_kickoff timestamptz,p_seen timestamptz,p_feeds jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  game public.matches;
  ballots jsonb; last_score text; candidate text; confirmed text;
  weak boolean; guard_at timestamptz;
begin
  if p_seen not between now()-interval '2 minutes' and now()+interval '30 seconds'
      or jsonb_typeof(p_feeds)<>'object' or pg_column_size(p_feeds)>8192 then return null; end if;
  select * into game from public.matches where id=p_id and kickoff=p_kickoff and status<>'finished';
  if not found then return null; end if;
  select coalesce(jsonb_object_agg(f.key,f.value->>'score'),'{}') into ballots
    from jsonb_each(p_feeds) f where f.key in ('partita','camp','datasport','campano','api_football','iamcalcio')
      and f.value->>'score' ~ '^[0-9]{1,2}-[0-9]{1,2}$';
  if ballots ? 'camp' and ballots ? 'partita' and ballots->>'camp'<>ballots->>'partita' then
    ballots:=ballots-'camp'-'partita';
  elsif ballots ? 'partita' then
    ballots:=ballots-'camp';
  elsif ballots ? 'camp' then
    ballots:=(ballots-'camp')||jsonb_build_object('partita',ballots->>'camp');
  end if;
  last_score:=game.home_score||'-'||game.away_score;
  weak:=(select count(*) from jsonb_each_text(ballots) f where f.key in ('partita','datasport')
    and (last_score is null or f.value=last_score))<2
    or exists(select from jsonb_each_text(ballots) f where f.value<>last_score);
  if game.status='live' and not (coalesce(game.desk,'{}') ? 'score') and p_seen>game.observed_at then
    select max(seen) into guard_at from private.live_samples where match_id=p_id and kickoff=p_kickoff
      and correction=last_score and seen>p_seen-interval '3 minutes';
    select min(value) into candidate from jsonb_each_text(ballots)
      having count(*)>=2 and count(distinct value)=1;
    if candidate is not null and candidate<>last_score and
        split_part(candidate,'-',1)::int<=game.home_score and split_part(candidate,'-',2)::int<=game.away_score
        and game.home_score+game.away_score-split_part(candidate,'-',1)::int-split_part(candidate,'-',2)::int=1
        and exists(
         select from private.live_samples prev, lateral jsonb_each_text(prev.votes) v
         where prev.match_id=p_id and prev.kickoff=p_kickoff
           and prev.seen between greatest(p_seen-interval '60 seconds',game.observed_at) and p_seen-interval '8 seconds'
           and v.value=candidate and ballots->>v.key=candidate
           and (select count(*) from jsonb_each_text(prev.votes) b where b.value=candidate)>=2
           and not exists(select from private.live_samples mid where mid.match_id=p_id and mid.kickoff=p_kickoff
             and mid.seen between prev.seen and p_seen and mid.votes->>v.key=last_score)
           and exists(select from private.live_samples high where high.match_id=p_id and high.kickoff=p_kickoff
             and high.seen>=greatest(game.observed_at-interval '1 second',p_seen-interval '8 minutes')
             and high.seen<prev.seen and high.votes->>v.key=last_score)
        ) then confirmed:=candidate; end if;
  end if;
  insert into private.live_samples values(p_id,p_kickoff,p_seen,p_feeds,ballots,weak,confirmed) on conflict do nothing;
  if random()<0.02 then delete from private.live_samples where seen<now()-interval '14 days'; end if;
  return jsonb_build_object('correction',confirmed,'guard',guard_at is not null and candidate is null);
end $$;
revoke all on function public.note_live_poll(text,timestamptz,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.note_live_poll(text,timestamptz,timestamptz,jsonb) to service_role;

-- Release only the goal ordinal actually cancelled by the automatic consensus.
-- Manual edits and ordinary replays retain the normal push de-duplication.
create function private.cancel_confirmed_goal() returns trigger
language plpgsql security invoker set search_path='' as $$
declare cancelled int;
begin
 if new.status='live' and old.status='live' and not (coalesce(old.desk,'{}') ? 'score')
   and old.home_score+old.away_score=new.home_score+new.away_score+1
   and exists(select from private.live_samples where match_id=new.id and kickoff=new.kickoff
     and seen=new.observed_at and correction=new.home_score||'-'||new.away_score) then
   cancelled:=case when new.home_score<old.home_score then old.home_score * (case when new.home='Nocerina' then 1 else -1 end)
     else old.away_score * (case when new.away='Nocerina' then 1 else -1 end) end;
   delete from private.deliveries where match_id=new.id and goal=cancelled;
 end if;
 return new;
end $$;
revoke all on function private.cancel_confirmed_goal() from public,anon,authenticated;
grant delete on private.deliveries to service_role;
create trigger cancel_confirmed_goal after update of home_score,away_score on public.matches
 for each row when (new.home_score<old.home_score or new.away_score<old.away_score)
 execute function private.cancel_confirmed_goal();

create or replace function private.match_cadence(t timestamptz)
returns table(score_seconds int,report_seconds int,radio_seconds int,table_seconds int)
language sql stable set search_path='' as $$
 with game as (
  select status,extract(epoch from t-kickoff) age,
   coalesce(desk->'clock'->>'phase',commentary->>'phase','') phase
  from public.matches
  where status in ('scheduled','live') and kickoff between t-interval '4 hours' and t+interval '95 minutes'
  order by (status='live') desc,kickoff limit 1
 )
 select case
   when status='live' and phase='break' and age<55*60 then 15
   when status='live' or age between 0 and 900 then 5
   when age between -900 and 3600 then 15
   when age>=-3600 or exists(select from private.kickoff_pending where proposed>t) then 60
   else 300 end,
   case when phase='break' then 15 else 10 end,
   case when age>=-5400 then 30 else 0 end,
   case when age>=-5400 then 120 else 300 end
 from (values(1)) dummy(n) left join game on true
$$;

-- Adaptive polling with one shared rolling budget. Keep capacity through
-- minute 125 even during long outages, with headroom for late goals.
create or replace function public.claim_football_poll(p_id text, p_kickoff timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  t timestamptz:=clock_timestamp();
  age numeric:=extract(epoch from t-p_kickoff);
  last_sent timestamptz;
  used integer;
  known integer;
  game public.matches;
  gap integer;
  weak boolean;
  missing boolean;
  phase text;
begin
  if age is null or age< -900 or age>9000 or p_id !~ '^d-[0-9]{4}-[0-9]{1,2}$'
    then return null; end if;
  select * into game from public.matches where id=p_id and kickoff=p_kickoff
    and status in ('scheduled','live');
  if not found or not pg_try_advisory_xact_lock(1910,433) then return null; end if;
  select count(*),max(sent_at) into used,last_sent from private.football_polls
    where sent_at>t-interval '24 hours';
  if used>=92 then return null; end if;
  select fixture into known from private.football_polls
    where match_id=p_id and kickoff=p_kickoff and fixture is not null
    order by sent_at desc limit 1;
  select degraded into weak from private.live_samples where match_id=p_id and kickoff=p_kickoff
    and seen>t-interval '45 seconds' order by seen desc limit 1;
  phase:=game.commentary->>'phase';
  missing:=game.home_score+game.away_score>
    (select count(*) from jsonb_array_elements(game.commentary->'events') e where e->>'kind'='goal');
  if age<0 then
    -- Discover the exact fixture on the match day before the whistle. One
    -- extra attempt if the first probe fails, never activate from schedule.
    if known is not null or (select count(*) from private.football_polls
      where match_id=p_id and kickoff=p_kickoff and sent_at>=p_kickoff-interval '15 minutes')>=2
      then return null; end if;
    gap:=360;
  else
    gap:=case
      when game.status='scheduled' and age<300 then 15
      when game.status='scheduled' and age<600 then 30
      when missing and t-game.observed_at<interval '80 seconds' then 15
      when phase='break' and age<3300 then 240
      when phase='break' and age<4200 then 30
      when missing or coalesce(weak,true) then 60
      when age between 2670 and 3120 or age between 6180 and 6900 then 75
      else 150 end;
    if used>=92-ceil(greatest(0,7500-age)/125.0) then
      gap:=greatest(gap,ceil(greatest(0,7500-age)/(92-used))::int);
    end if;
    -- The warm-up must never defer the first live request.
    if last_sent<p_kickoff then last_sent:=null; end if;
  end if;
  if last_sent>t-make_interval(secs=>gap-1) then return null; end if;
  delete from private.football_polls where sent_at<t-interval '30 days';
  insert into private.football_polls(sent_at,match_id,kickoff) values(t,p_id,p_kickoff);
  return jsonb_build_object('sent',t,'fixture',known);
end $$;

-- Carry source-specific Retry-After deadlines across cold starts. Keep
-- the original job backoff for scheduler/DB failures.
alter table private.match_polls add column pauses jsonb not null default '{}';
create or replace function private.match_tick() returns void
language plpgsql security invoker set search_path='' as $$
declare
 t timestamptz:=clock_timestamp(); cadence record; poll private.match_polls;
 period int; mode text; report boolean; seq bigint; code int; answer text;
 retry int; target text; secret text; desired text;
begin
 if not pg_try_advisory_xact_lock(1910,58) then return;end if;
 select * into cadence from private.match_cadence(t);
 -- Sleep between minutes away from games. Wake before the radio window.
 desired:=case when exists(select from public.matches where status in ('live','scheduled')
   and kickoff between t-interval '4 hours' and t+interval '92 minutes')
   then '5 seconds' else '* * * * *' end;
 if exists(select from cron.job where jobname='molosso-match' and schedule<>desired) then
   perform cron.schedule('molosso-match',desired,'select private.match_tick()');
 end if;
 for poll in select * from private.match_polls order by task desc for update loop
   period:=case poll.task when 'score' then cadence.score_seconds when 'radio' then cadence.radio_seconds else cadence.table_seconds end;
   if period=0 or poll.blocked_until>t or poll.sent_at>t-make_interval(secs=>period-0.8) then continue;end if;
   if poll.request_id is not null then
     select status_code,content into code,answer from net._http_response where id=poll.request_id;
     if not found and poll.sent_at>t-interval '115 seconds' then continue; end if;
     if code is null or code<200 or code>=300 or answer like '%"backoff":true%' then
       retry:=least(300,10*(2^least(poll.failures,5))::int);
       if code=429 or answer like '%"backoff":true%' then
         retry:=greatest(retry,60,least(86400,coalesce(substring(answer from '"retryAfter":([0-9]{1,6})')::int,0)));
       end if;
       update private.match_polls set request_id=null,failures=failures+1,
         blocked_until=poll.sent_at+make_interval(secs=>retry) where task=poll.task;
       if poll.sent_at+make_interval(secs=>retry)>t then continue;end if;
     else
       if poll.task='score' and answer like '%"pauses"%' then
         begin
           if jsonb_typeof(answer::jsonb->'pauses')='object' then
             poll.pauses:=answer::jsonb->'pauses';
           end if;
         exception when invalid_text_representation then poll.pauses:='{}';
         end;
       end if;
       update private.match_polls set failures=0,blocked_until=null where task=poll.task;
     end if;
   end if;
   if target is null then
     select decrypted_secret into strict target from vault.decrypted_secrets where name='molosso_url';
     select decrypted_secret into strict secret from vault.decrypted_secrets where name='molosso_cron';
     if target !~ '^https://[a-z0-9]{20}\.supabase\.co$' or length(secret)<32 then raise exception 'check_vault';end if;
   end if;
   report:=poll.task='score' and (poll.report_at is null or poll.report_at<=t-make_interval(secs=>cadence.report_seconds-0.8));
   mode:=case when report then 'score-report' else poll.task end;
   select coalesce(jsonb_object_agg(key,value),'{}') into poll.pauses from jsonb_each_text(poll.pauses)
     where key~'^[a-z0-9.-]{3,80}$' and case when value~'^[0-9]{13}$'
       then value::bigint between extract(epoch from t)*1000 and extract(epoch from t)*1000+86460000 else false end;
   select net.http_post(url:=target||'/functions/v1/sync-match-and-notify',
    headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',secret,'x-molosso-job',mode,'x-source-pauses',poll.pauses::text),
    body:='{}'::jsonb,timeout_milliseconds:=110000) into seq;
   update private.match_polls set request_id=seq,sent_at=t,pauses=poll.pauses,
    report_at=case when report then t else report_at end where task=poll.task;
 end loop;
end $$;

-- Keep the Calciotel anchor for older apps. Each additional final has one stable
-- key (round + home + away), so retries and overlapping cron jobs cannot add twice.
alter table public.season_scorers add column coverage jsonb;
update public.season_scorers set coverage='{"base":16,"done":{},"pending":0}'::jsonb
where season=2026 and md5(scorers::text)='64a3121f974f58d271a90a7f1d199191';

create or replace function public.store_scorers(p_snapshot jsonb) returns void
language sql security invoker set search_path='' as $$
 insert into public.season_scorers as current_table
 select * from jsonb_populate_record(null::public.season_scorers,p_snapshot)
 on conflict (season) do update set scorers=excluded.scorers,checked_at=excluded.checked_at,
   coverage=excluded.coverage
 where excluded.checked_at>current_table.checked_at and
   jsonb_array_length(excluded.scorers)>=jsonb_array_length(current_table.scorers)*0.95 and
   (current_table.coverage is null or (
     current_table.checked_at=(p_snapshot->>'previous')::timestamptz and
     excluded.coverage->'base'=current_table.coverage->'base' and
     (excluded.coverage->'done') @> (current_table.coverage->'done')
   ))
$$;

-- Separate from the 92 live requests. At most three two-request batches in
-- a rolling day across all workers. No API keys, raw payloads or user data.
create table private.stats_polls (
 sent_at timestamptz primary key, game_day date not null
);
alter table private.stats_polls enable row level security;
revoke all on private.stats_polls from public,anon,authenticated;
grant select,insert,delete on private.stats_polls to service_role;
create function public.claim_stats_poll(p_day date) returns boolean
language plpgsql security invoker set search_path='' as $$
declare t timestamptz:=clock_timestamp();
begin
 if p_day is null or p_day not between (t at time zone 'Europe/Rome')::date-1
    and (t at time zone 'Europe/Rome')::date or not pg_try_advisory_xact_lock(1910,434)
    then return false; end if;
 if (select count(*) from private.stats_polls where sent_at>t-interval '24 hours')>=3
    or exists(select from private.stats_polls where game_day=p_day and sent_at>t-interval '4 hours')
    then return false; end if;
 delete from private.stats_polls where sent_at<t-interval '3 days';
 insert into private.stats_polls values(t,p_day);
 return true;
end $$;
revoke all on function public.claim_stats_poll(date) from public,anon,authenticated;
grant execute on function public.claim_stats_poll(date) to service_role;
