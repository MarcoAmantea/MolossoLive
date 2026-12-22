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
