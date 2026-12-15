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
