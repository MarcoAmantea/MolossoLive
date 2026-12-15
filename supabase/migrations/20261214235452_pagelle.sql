-- Keep historical scores intact. Enforce half points on all new or edited votes.
alter table public.fan_ratings alter column rating type numeric using rating::numeric;
alter table public.fan_ratings add constraint fan_rating_half_points
  check (rating between 4 and 10 and rating * 2 = trunc(rating * 2)) not valid;

alter policy revise_vote on public.fan_ratings with check (
  user_id=(select auth.uid()) and exists (
    select 1 from public.matches m join public.players p on p.season=extract(year from (m.kickoff - interval '6 months'))
    where m.id=match_id and m.status='finished' and p.id=player_id and p.active
  )
);

-- Public totals, never the individual ballots, are published over Realtime.
create table public.rating_totals (
  match_id text not null references public.matches(id),
  player_id uuid not null references public.players(id),
  vote_count bigint not null check (vote_count >= 0),
  rating_sum numeric not null check (rating_sum >= 0),
  primary key (match_id, player_id)
);
create index rating_totals_by_player on public.rating_totals(player_id);
alter table public.rating_totals enable row level security;
revoke all on public.rating_totals from public, anon, authenticated;
grant select on public.rating_totals to anon, authenticated, service_role;
create policy read_rating_totals on public.rating_totals for select to anon, authenticated using (true);

insert into public.rating_totals(match_id,player_id,vote_count,rating_sum)
  select match_id,player_id,count(*),sum(rating) from public.fan_ratings group by match_id,player_id;

create function private.sync_rating_totals() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and (old.match_id,old.player_id)=(new.match_id,new.player_id) then
    update public.rating_totals set rating_sum=rating_sum+new.rating-old.rating
      where match_id=new.match_id and player_id=new.player_id;
    return null;
  end if;
  if tg_op in ('UPDATE','DELETE') then
    update public.rating_totals set vote_count=vote_count-1,rating_sum=rating_sum-old.rating
      where match_id=old.match_id and player_id=old.player_id;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    insert into public.rating_totals as t(match_id,player_id,vote_count,rating_sum)
      values(new.match_id,new.player_id,1,new.rating)
      on conflict(match_id,player_id) do update
        set vote_count=t.vote_count+1,rating_sum=t.rating_sum+excluded.rating_sum;
  end if;
  return null;
end $$;
revoke execute on function private.sync_rating_totals() from public, anon, authenticated;
create trigger sync_rating_totals after insert or update or delete on public.fan_ratings
  for each row execute function private.sync_rating_totals();

-- One transaction, with identity, eligibility and score range enforced by RLS and checks.
create function public.submit_ratings(p_match_id text,p_ratings jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or jsonb_typeof(p_ratings) is distinct from 'object' or p_ratings='{}' then
    raise exception 'Invalid ballot' using errcode='22023';
  end if;
  if exists(select from jsonb_each(p_ratings) where jsonb_typeof(value)<>'number') then
    raise exception 'Invalid score' using errcode='22023';
  end if;
  insert into public.fan_ratings as f(user_id,match_id,player_id,rating)
    select auth.uid(),p_match_id,key::uuid,value::numeric from jsonb_each(p_ratings) order by key::uuid
    on conflict(user_id,match_id,player_id) do update set rating=excluded.rating
      where f.rating is distinct from excluded.rating;
end $$;
revoke execute on function public.submit_ratings(text,jsonb) from public,anon;
grant execute on function public.submit_ratings(text,jsonb) to authenticated;

do $$
declare relation text;
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach relation in array array['players','rating_totals'] loop
      if not exists(select from pg_publication_tables where pubname='supabase_realtime'
          and schemaname='public' and tablename=relation) then
        execute format('alter publication supabase_realtime add table public.%I',relation);
      end if;
    end loop;
  end if;
end $$;
