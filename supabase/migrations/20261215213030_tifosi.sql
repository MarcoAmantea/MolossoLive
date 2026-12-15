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
