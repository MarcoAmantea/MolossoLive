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
