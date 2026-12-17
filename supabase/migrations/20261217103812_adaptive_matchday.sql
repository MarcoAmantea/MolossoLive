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
