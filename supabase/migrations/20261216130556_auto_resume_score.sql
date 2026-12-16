-- Compare the raw calendar with the current owner revision under the existing
-- sport lock. A scoreless commentary update or a replay of an old poll cannot
-- release the pins. Retain the published timeline until the feed supplies it.
create or replace function public.sync_sport(p_matches jsonb,p_table jsonb) returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1910,1);
  insert into public.matches as m
    select * from jsonb_populate_recordset(null::public.matches,p_matches)
    on conflict(id) do update set kickoff=excluded.kickoff, home=excluded.home, away=excluded.away,
      status=excluded.status,home_score=excluded.home_score,away_score=excluded.away_score,observed_at=excluded.observed_at,
      desk=case when m.desk ? 'score' and
        (m.kickoff,m.home,m.away,m.home_score,m.away_score) =
        (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score)
      then (case when excluded.status='finished' then m.desk-'clock'-'NocerinaLive'-'ForzaNocerina'
                 else m.desk end - 'score' - 'events' - 'backup')
           || jsonb_build_object('rev',gen_random_uuid(),'aligned_from',m.desk->>'rev')
      else m.desk end
    where excluded.observed_at>m.observed_at and
      (m.status='scheduled' or excluded.status='finished' or (m.status='live' and excluded.status='live'))
      and (m.desk ? 'score' or (m.kickoff,m.home,m.away,m.home_score,m.away_score,m.status) is distinct from
      (excluded.kickoff,excluded.home,excluded.away,excluded.home_score,excluded.away_score,excluded.status));
  if jsonb_array_length(p_table)>0 then
    insert into public.standings as s select * from jsonb_populate_recordset(null::public.standings,p_table)
      on conflict(season,team) do update set position=excluded.position,played=excluded.played,
        points=excluded.points,difference=excluded.difference,
        won=excluded.won, drawn=excluded.drawn, lost=excluded.lost
      where (s.position,s.played,s.points,s.difference,s.won,s.drawn,s.lost) is distinct from
        (excluded.position,excluded.played,excluded.points,excluded.difference,excluded.won,excluded.drawn,excluded.lost);
  end if;
end $$;
