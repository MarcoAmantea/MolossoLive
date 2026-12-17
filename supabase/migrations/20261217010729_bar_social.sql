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
