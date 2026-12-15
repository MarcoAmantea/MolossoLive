-- Preserve existing keys and the claim_push() contract. In this private queue,
-- +n denotes Nocerina's nth goal, -n the opponents' nth goal. No score backfill.
create or replace function private.goal_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status='scheduled' or old.status='finished'
    or new.kickoff not between now()-interval '4 hours' and now()+interval '5 minutes'
    or new.observed_at < now()-interval '10 minutes' then return new; end if;

  insert into private.deliveries(match_id,token_id,goal,score)
    select new.id,t.id,case when team.name='Nocerina' then g.n else -g.n end,
           new.home||' '||new.home_score||'–'||new.away_score||' '||new.away
    from (values (new.home,old.home_score,new.home_score),
                 (new.away,old.away_score,new.away_score)) team(name,previous,current_score)
    cross join lateral generate_series(coalesce(team.previous,0)+1,team.current_score) g(n)
    cross join public.push_tokens t
    where t.enabled and not t.muted
    on conflict (match_id,goal,token_id) do nothing;
  return new;
end $$;

revoke all on function private.goal_changed() from public,anon,authenticated;
