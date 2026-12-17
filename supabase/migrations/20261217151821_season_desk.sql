-- Historical goals stay with the team that scored them. The scraped feed remains untouched.
create table public.season_moves (
 season int not null check(season between 2020 and 2100),
 name text not null check(char_length(trim(name)) between 2 and 90),
 moved_on date not null check(moved_on>=make_date(season,7,1) and moved_on<make_date(season+1,7,1)),
 from_team text not null check(char_length(trim(from_team)) between 2 and 60),
 to_team text not null check(char_length(trim(to_team)) between 2 and 60 and from_team<>to_team),
 goals smallint not null check(goals between 0 and 100),
 roster_name text,
 primary key(season,name,moved_on),
 check(from_team<>'Nocerina' or roster_name is not null)
);
create table public.season_overrides (
 season int not null check(season between 2020 and 2100),
 name text not null check(char_length(trim(name)) between 2 and 90),
 team text not null check(char_length(trim(team)) between 2 and 60),
 goals smallint not null check(goals between 0 and 100),
 primary key(season,name)
);
alter table public.season_moves enable row level security;
alter table public.season_overrides enable row level security;
revoke all on public.season_moves,public.season_overrides from public,anon,authenticated;
grant select on public.season_moves,public.season_overrides to anon,authenticated,service_role;
grant insert,update,delete on public.season_moves,public.season_overrides,public.season_assists to authenticated;
create policy read_moves on public.season_moves for select to anon,authenticated using(true);
create policy read_overrides on public.season_overrides for select to anon,authenticated using(true);
do $$ declare t text;
begin
 foreach t in array array['season_moves','season_overrides','season_assists'] loop
  execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select private.bar_is_owner()))',t);
  execute format('create policy owner_update on public.%I for update to authenticated using ((select private.bar_is_owner())) with check ((select private.bar_is_owner()))',t);
  execute format('create policy owner_delete on public.%I for delete to authenticated using ((select private.bar_is_owner()))',t);
 end loop;
end $$;

-- Keep the same player id for past lineups and votes, even if an old feed re-lists him.
alter table public.players add column departed_on date;
create function private.apply_departure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 select case when m.from_team='Nocerina' then m.moved_on end into new.departed_on
 from public.season_moves m where m.season=new.season and m.roster_name=new.name
 and 'Nocerina' in (m.from_team,m.to_team) order by m.moved_on desc limit 1;
 if new.departed_on is not null then new.active:=false; end if;
 return new;
end $$;
create function private.refresh_departure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op<>'INSERT' then
   update public.players set active=true where season=old.season and name=old.roster_name and departed_on is not null;
 end if;
 if tg_op<>'DELETE' and new.roster_name is not null then
   update public.players set active=true where season=new.season and name=new.roster_name;
 end if;
 return null;
end $$;
revoke all on function private.apply_departure(),private.refresh_departure() from public,anon,authenticated;
create trigger enforce_departure before insert or update on public.players for each row execute function private.apply_departure();
create trigger sync_departure after insert or update or delete on public.season_moves for each row execute function private.refresh_departure();
alter policy cast_vote on public.fan_ratings with check (
 user_id=(select auth.uid()) and exists (
 select 1 from public.matches m join public.players p on p.season=extract(year from (m.kickoff - interval '6 months'))
 where m.id=match_id and m.status='finished' and p.id=player_id and
 (p.active or (m.kickoff at time zone 'Europe/Rome')::date<p.departed_on))
);
alter policy revise_vote on public.fan_ratings with check (
 user_id=(select auth.uid()) and exists (
 select 1 from public.matches m join public.players p on p.season=extract(year from (m.kickoff - interval '6 months'))
 where m.id=match_id and m.status='finished' and p.id=player_id and
 (p.active or (m.kickoff at time zone 'Europe/Rome')::date<p.departed_on))
);
insert into public.season_moves(season,name,moved_on,from_team,to_team,goals,roster_name)
values(2026,'Cardella Federico','2026-12-11','Nocerina','Turris',7,'Federico Cardella');
