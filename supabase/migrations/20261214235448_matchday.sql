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
