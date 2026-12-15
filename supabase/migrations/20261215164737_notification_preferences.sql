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
