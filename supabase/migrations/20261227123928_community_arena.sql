-- Only the participant RPC sees pending directions. Completed rounds are immutable.
create table private.shootouts (
 day date not null, sender uuid not null, rival uuid not null, game int not null default 1,
 primary key(day,sender,rival,game),
 foreign key(sender,rival,day) references private.arena_duels(sender,rival,day) on delete cascade,
 left_pick int check(left_pick between -1 and 1), right_pick int check(right_pick between -1 and 1),
 turns jsonb not null default '[]', a int not null default 0, b int not null default 0,
 winner uuid, replay uuid
);
create index shootout_week on private.shootouts(day,winner) where winner is not null;
create table private.level_packs (
 player uuid references private.tessere(player) on delete cascade,
 milestone int check(milestone in (5,10,20,30,50)), cards int[] not null,
 primary key(player,milestone)
);
create table private.terrace_photos (
 id uuid primary key default gen_random_uuid(),
 player uuid not null references private.tessere(player) on delete cascade,
 fixture text not null references public.matches(id) on update cascade on delete cascade,
 credit text not null check(length(credit) between 2 and 48),
 sent timestamptz not null default now(), published timestamptz,
 jpg bytea not null check(octet_length(jpg) between 128 and 145000 and
   substring(jpg from 1 for 3)=decode('ffd8ff','hex') and
   substring(jpg from octet_length(jpg)-1)=decode('ffd9','hex'))
);
create index terrace_fixture on private.terrace_photos(fixture,published);
create index terrace_sender on private.terrace_photos(player,sent);
create table private.terrace_votes (
 photo uuid references private.terrace_photos on delete cascade,
 player uuid references private.tessere(player) on delete cascade,
 reported boolean not null, primary key(photo,player)
);
create table private.museum_memories (
 id uuid primary key default gen_random_uuid(), author text not null check(length(author) between 2 and 60),
 story text not null check(length(story) between 10 and 900), published timestamptz default now()
);
create table private.broadcast_links (
 fixture text primary key references public.matches(id) on update cascade on delete cascade,
 link text not null check(length(link)<=400 and link ~ '^https://(www\.)?(nocerina\.it|forzanocerina\.it|nocerinalive\.it|youtube\.com|youtu\.be)/[^[:space:]\\]+$'),
 paid boolean not null
);
do $$
declare t text;
begin
 foreach t in array array['shootouts','level_packs','terrace_photos','terrace_votes','museum_memories','broadcast_links'] loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public,anon,authenticated',t);
 end loop;
end $$;

create function private.play_duel(me uuid, args jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
 d date:=(now() at time zone 'Europe/Rome')::date;
 opp uuid:=(args->>'target')::uuid; pair private.arena_duels;
 g private.shootouts; n int; dir int; shooting boolean; goal boolean;
begin
 if args->>'day' is distinct from d::text then raise exception 'expired'; end if;
 if exists(select from private.ignored where (player=me and other=opp) or (other=me and player=opp)) then raise insufficient_privilege; end if;
 select * into strict pair from private.arena_duels where day=d and accepted
 and ((sender=me and rival=opp) or (sender=opp and rival=me)) for update;
 select * into g from private.shootouts where day=d and sender=pair.sender and rival=pair.rival order by game desc limit 1;
 if not found then
  insert into private.shootouts(day,sender,rival) values(d,pair.sender,pair.rival) returning * into g;
 end if;
 n:=jsonb_array_length(g.turns);
 if args ? 'pick' or args ? 'replay' then
  if (args->>'game')::int is distinct from g.game or (args->>'turn')::int is distinct from n then raise exception 'stale'; end if;
  if args ? 'replay' then
   if g.winner is null or g.game>=5 then raise exception 'stale'; end if;
   if g.replay=opp then
    insert into private.shootouts(day,sender,rival,game) values(d,g.sender,g.rival,g.game+1) returning * into g;
    n:=0;
   else g.replay:=me; end if;
  else
   dir:=(args->>'pick')::int;
   if dir is null or dir not between -1 and 1 or g.winner is not null then raise exception 'stale'; end if;
   if me=g.sender and g.left_pick is null then g.left_pick:=dir;
   elsif me=g.rival and g.right_pick is null then g.right_pick:=dir;
   else raise exception 'stale'; end if;
   if g.left_pick is not null and g.right_pick is not null then
    shooting:=(n+g.game)%2=1;
    goal:=g.left_pick<>g.right_pick;
    if goal and shooting then g.a:=g.a+1; elsif goal then g.b:=g.b+1; end if;
    g.turns:=g.turns||jsonb_build_object('shot',case when shooting then g.left_pick else g.right_pick end,
     'save',case when shooting then g.right_pick else g.left_pick end,'sender',shooting);
    g.left_pick:=null; g.right_pick:=null; n:=n+1;
    if n>=10 and n%2=0 and g.a<>g.b then g.winner:=case when g.a>g.b then g.sender else g.rival end; end if;
   end if;
  end if;
  update private.shootouts set left_pick=g.left_pick,right_pick=g.right_pick,a=g.a,b=g.b,turns=g.turns,winner=g.winner,replay=g.replay
    where day=d and sender=g.sender and rival=g.rival and game=g.game;
 end if;
 return jsonb_build_object('game',g.game,'turn',n,'last',g.turns->-1,'sender',g.sender=me,
 'mine',case when g.sender=me then g.a else g.b end,'theirs',case when g.sender=me then g.b else g.a end,
 'shoot',((n+g.game)%2=1)=(me=g.sender),'waiting',case when me=g.sender then g.left_pick is not null else g.right_pick is not null end,
 'won',g.winner=me,'replay',g.replay=me,
 'wins',(select count(*) from private.shootouts where winner=me and (sender=opp or rival=opp)),
 'losses',(select count(*) from private.shootouts where winner=opp and (sender=me or rival=me)));
end $$;
revoke all on function private.play_duel(uuid,jsonb) from public,anon,authenticated;

create function private.terrace(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid; admin boolean; item uuid:=(args->>'id')::uuid; fixture_id text:=args->>'fixture';
 d date:=(now() at time zone 'Europe/Rome')::date;
 batch int[]; lvl int; credit_name text; list jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 me:=private.chat_identity();
 if op in ('duel','heart','report','submit') and exists(select from private.bar_bans where player=me and until_at>now()) then raise insufficient_privilege; end if;
 if op='duel' then return private.play_duel(me,args); end if;
 if op='table' then
  return coalesce((select jsonb_agg(z) from (
   select private.arena_name(winner) as name,count(*) as score from private.shootouts
   where winner is not null and day>=date_trunc('week',d::timestamp)::date
   group by winner order by count(*) desc,winner limit 10) z),'[]');
 end if;
 if op='packs' then
  if args ? 'level' then
   perform pg_advisory_xact_lock(1910,58);
   lvl:=(args->>'level')::int;
   if lvl is null or lvl not in (5,10,20,30,50) or private.fan_xp(me)<100*(lvl-1) then raise exception 'locked'; end if;
   batch:=array(select k from generate_series(13,20) k order by random() limit 2)||array[21+floor(random()*4)::int];
   insert into private.level_packs values(me,lvl,batch) on conflict do nothing;
   if found then
    insert into private.arena_cards as t select me,k,1 from unnest(batch) k on conflict(player,card) do update set copies=t.copies+1;
    delete from private.arena_offers where player=me and want=any(batch);
   end if;
  end if;
  return coalesce((select jsonb_object_agg(milestone,cards) from private.level_packs where player=me),'{}');
 end if;
 if op='broadcast' then
  return coalesce((select jsonb_build_object('url',b.link,'paid',b.paid) from private.broadcast_links b
   join public.matches m on m.id=b.fixture where b.fixture=fixture_id and m.status<>'finished'
   and now() between m.kickoff-interval '90 minutes' and m.kickoff+interval '4 hours'
   and (m.kickoff at time zone 'Europe/Rome')::date=d),'{}');
 end if;
 admin:=coalesce((private.bar_admin('status',null,null)->>'can_manage')::boolean,false);
 if op in ('editBroadcast','setBroadcast','publish','removeStory','approve','reject') and not admin then raise insufficient_privilege; end if;
 case op
 when 'editBroadcast' then
  return coalesce((select jsonb_build_object('url',link,'paid',paid) from private.broadcast_links where fixture=fixture_id),'{}');
 when 'setBroadcast' then
  if args->>'url'='' then delete from private.broadcast_links where fixture=fixture_id;
  else
   insert into private.broadcast_links values(fixture_id,args->>'url',(args->>'paid')::boolean)
    on conflict(fixture) do update set link=excluded.link,paid=excluded.paid;
  end if;
  return 'true';
 when 'publish' then
  insert into private.museum_memories(author,story) values(btrim(args->>'author'),btrim(args->>'story'));
 when 'removeStory' then delete from private.museum_memories where id=item;
 when 'memories' then null;
 when 'submit' then
  if coalesce(auth.jwt()->>'is_anonymous','true')<>'false' or args->>'consent' is distinct from 'true'
   then raise insufficient_privilege; end if;
  select nickname into credit_name from private.tessere where player=me for update;
  if credit_name is null or not exists(select from public.matches where id=fixture_id and kickoff<now()+interval '1 day') then raise exception 'profile'; end if;
  if (select count(*) from private.terrace_photos where player=me and sent>now()-interval '24 hours')>=2
    or (select count(*) from private.terrace_photos where player=me and published is null)>=3 then raise exception 'quota'; end if;
  if admin and nullif(btrim(args->>'credit'),'') is not null then credit_name:=btrim(args->>'credit'); end if;
  insert into private.terrace_photos(player,fixture,credit,jpg) values(me,fixture_id,credit_name,decode(args->>'jpg','base64'));
 when 'approve' then
  update private.terrace_photos set published=now() where id=item and published is null;
  delete from private.terrace_votes where photo=item and reported;
 when 'reject' then delete from private.terrace_photos where id=item;
 when 'withdraw' then delete from private.terrace_photos where id=item and player=me;
 when 'heart','report' then
  perform 1 from private.terrace_photos where id=item and published is not null and player<>me for update;
  if not found then raise exception 'stale'; end if;
  if op='report' then
   insert into private.terrace_votes values(item,me,true) on conflict(photo,player) do update set reported=true;
   if (select count(*) from private.terrace_votes where photo=item and reported)>=3 then
    update private.terrace_photos set published=null where id=item;
   end if;
  elsif args->>'like'='true' then insert into private.terrace_votes values(item,me,false) on conflict do nothing;
  else delete from private.terrace_votes where photo=item and player=me and not reported; end if;
 when 'photo' then
  return (select to_jsonb(replace(encode(jpg,'base64'),chr(10),'')) from private.terrace_photos p where p.id=item
   and (admin or p.player=me or (p.published is not null and not exists(select from private.ignored where player=me and other=p.player)
   and not exists(select from private.terrace_votes where photo=item and player=me and reported))));
 when 'gallery' then null;
 else raise exception 'invalid';
 end case;
 if op in ('memories','removeStory','publish') then
  return jsonb_build_object('admin',admin,'stories',coalesce((select jsonb_agg(z) from
    (select id,author,story from private.museum_memories order by published desc limit 50) z),'[]'));
 end if;
 select coalesce(jsonb_agg(z),'[]') into list from (
  select p.id,p.player,p.player=me as mine,p.credit,p.fixture,m.home,m.away,m.kickoff,p.published,
   (select count(*) from private.terrace_votes where photo=p.id and not reported) as hearts,
   exists(select from private.terrace_votes where photo=p.id and player=me and not reported) as liked,
   case when admin then (select count(*) from private.terrace_votes where photo=p.id and reported) end as flags
  from private.terrace_photos p join public.matches m on m.id=p.fixture
  where admin or p.player=me or (p.published is not null and not exists(select from private.ignored where player=me and other=p.player)
    and not exists(select from private.terrace_votes where photo=p.id and player=me and reported))
  order by p.published desc nulls first,p.sent desc,p.id limit 1000) z;
 return jsonb_build_object('admin',admin,'photos',list,'week',date_trunc('week',now() at time zone 'Europe/Rome') at time zone 'Europe/Rome');
end $$;

create function public.terrace(op text,args jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select private.terrace(op,args)
$$;
revoke all on function private.terrace(text,jsonb),public.terrace(text,jsonb) from public,anon,authenticated;
grant execute on function private.terrace(text,jsonb),public.terrace(text,jsonb) to authenticated;
