-- Talk shows never set is_live or live_checked_at. Those belong to sync_stream.
alter table public.news_videos add column studio_checked_at timestamptz;
create index studio_active on public.news_videos(studio_checked_at) where studio_checked_at is not null;
alter table public.push_tokens drop constraint push_tokens_topics_check,
 add constraint push_tokens_topics_check check(topics <@ array['yellow','red','start','end','chat','bulletin','studio']);

create or replace function private.notification_topics(p_topics text[]) returns text[]
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then raise insufficient_privilege; end if;
 if p_topics is not null then
   if cardinality(p_topics)>8 or not (p_topics <@ array['goal','yellow','red','start','end','chat','bulletin','studio'])
     then raise check_violation; end if;
   update public.push_tokens set muted=not ('goal'=any(p_topics)),
     topics=array_remove(p_topics,'goal'),enabled=cardinality(p_topics)>0,updated_at=now()
     where owner_id=uid;
 end if;
 return (select case when muted then topics else array_prepend('goal',topics) end
   from public.push_tokens where owner_id=uid);
end $$;

create table private.studio_checks(
 station text primary key, checked timestamptz not null, video text
);
create table private.studio_seen(
 url text primary key, started timestamptz not null default now()
);
create table private.studio_outbox(
 id uuid primary key default gen_random_uuid(),
 token_id uuid not null references public.push_tokens(id) on delete cascade,
 url text not null references private.studio_seen(url) on delete cascade,
 created_at timestamptz not null default now(), claimed boolean not null default false,
 unique(token_id,url)
);
create index studio_outbox_created on private.studio_outbox(created_at);
alter table private.studio_seen enable row level security;
alter table private.studio_checks enable row level security;
alter table private.studio_outbox enable row level security;
revoke all on private.studio_seen,private.studio_checks,private.studio_outbox from public,anon,authenticated;

create function private.radio_priority() returns boolean language sql stable set search_path='' as $$
 select exists(select from public.matches m where m.status='live' or
   (m.status='scheduled' and now()>=m.kickoff-interval '90 minutes' and now()<m.kickoff+interval '4 hours'
   and (m.kickoff at time zone 'Europe/Rome')::date=(now() at time zone 'Europe/Rome')::date))
$$;
revoke all on function private.radio_priority() from public,anon,authenticated;
grant execute on function private.radio_priority() to service_role;

create function public.studio_scan(p_station text,p_video jsonb,p_checked timestamptz) returns boolean
language plpgsql set search_path='' as $$
declare
 outlet text:=case p_station when 'forza' then 'YouTube · ForzaNocerina' when 'nocerina' then 'YouTube · Nocerina Live' end;
 vid text:=p_video->>'id';
 link text:='https://www.youtube.com/watch?v='||vid;
 headline text:=trim(p_video->>'title');
begin
 if outlet is null or p_checked is null or p_checked>now()+interval '1 minute' or p_checked<now()-interval '2 minutes'
    or private.radio_priority() then return false; end if;
 if p_video is not null and p_video<>'null'::jsonb and
    (vid is null or vid!~'^[A-Za-z0-9_-]{11}$' or headline is null or char_length(headline) not between 2 and 500)
 then raise exception 'invalid show'; end if;
 insert into private.studio_checks as c values(p_station,p_checked,vid)
 on conflict(station) do update set checked=excluded.checked,video=excluded.video where c.checked<excluded.checked;
 if not found then return false; end if;
 update public.news_videos set studio_checked_at=null
   where source=outlet and studio_checked_at is not null and url is distinct from link;
 if link is null then return true; end if;
 insert into public.news_videos as n(url,title,kind,source,published_at,studio_checked_at)
   values(link,headline,'video',outlet,p_checked,p_checked)
 on conflict(url) do update set studio_checked_at=p_checked,title=headline
   where n.source=outlet and n.is_live is not true and n.kind<>'diretta';
 if not found then return false; end if;
 insert into private.studio_seen(url) values(link) on conflict do nothing;
 if found then
   insert into private.studio_outbox(token_id,url)
     select id,link from public.push_tokens where enabled and 'studio'=any(topics) on conflict do nothing;
 end if;
 return true;
end $$;

-- Claims are at most once. Never resend an ambiguous Expo request or a stale alert.
create function public.studio_claim() returns table(id uuid,token text,video text,station text,title text)
language sql set search_path='' as $$
 with batch as (
   select q.id,t.token,right(n.url,11) as video,n.source,n.title
   from private.studio_outbox q join public.push_tokens t on t.id=q.token_id
   join public.news_videos n on n.url=q.url
   where not q.claimed and q.created_at>now()-interval '6 minutes'
    and t.enabled and 'studio'=any(t.topics) and n.is_live is not true
    and n.studio_checked_at>now()-interval '6 minutes' and not private.radio_priority()
   order by q.created_at,q.id limit 100 for update of q skip locked
 )
 update private.studio_outbox q set claimed=true from batch b where q.id=b.id
 returning q.id,b.token,b.video,b.source,b.title
$$;
revoke all on function public.studio_scan(text,jsonb,timestamptz), public.studio_claim() from public,anon,authenticated;
grant execute on function public.studio_scan(text,jsonb,timestamptz), public.studio_claim() to service_role;
grant usage on schema private to service_role;
grant select,insert,update on private.studio_checks,private.studio_outbox to service_role;
grant select,insert on private.studio_seen to service_role;

create function private.launch_studio() returns void language plpgsql set search_path='' as $$
declare endpoint text; secret text;
begin
 delete from private.studio_outbox where created_at<now()-interval '1 day';
 if private.radio_priority() then
  update public.news_videos set studio_checked_at=null where studio_checked_at is not null;
  return;
 end if;
 update public.news_videos set studio_checked_at=null where studio_checked_at<now()-interval '6 minutes';
 select decrypted_secret into strict endpoint from vault.decrypted_secrets where name='molosso_url';
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='molosso_cron';
 perform net.http_post(url:=endpoint||'/functions/v1/sync-studio',
   headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',secret),
   body:='{}'::jsonb,timeout_milliseconds:=40000);
end $$;
revoke all on function private.launch_studio() from public,anon,authenticated,service_role;
select cron.schedule('molosso-studio','2-59/5 * * * *','select private.launch_studio()');
