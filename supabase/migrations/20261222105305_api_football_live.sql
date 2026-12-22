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
