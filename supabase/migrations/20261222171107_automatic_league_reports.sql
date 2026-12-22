-- Keep the Calciotel anchor for older apps. Each additional final has one stable
-- key (round + home + away), so retries and overlapping cron jobs cannot add twice.
alter table public.season_scorers add column coverage jsonb;
update public.season_scorers set coverage='{"base":16,"done":{},"pending":0}'::jsonb
where season=2026 and md5(scorers::text)='64a3121f974f58d271a90a7f1d199191';

create or replace function public.store_scorers(p_snapshot jsonb) returns void
language sql security invoker set search_path='' as $$
 insert into public.season_scorers as current_table
 select * from jsonb_populate_record(null::public.season_scorers,p_snapshot)
 on conflict (season) do update set scorers=excluded.scorers,checked_at=excluded.checked_at,
   coverage=excluded.coverage
 where excluded.checked_at>current_table.checked_at and
   jsonb_array_length(excluded.scorers)>=jsonb_array_length(current_table.scorers)*0.95 and
   (current_table.coverage is null or (
     current_table.checked_at=(p_snapshot->>'previous')::timestamptz and
     excluded.coverage->'base'=current_table.coverage->'base' and
     (excluded.coverage->'done') @> (current_table.coverage->'done')
   ))
$$;

-- Separate from the 92 live requests. At most three two-request batches in
-- a rolling day across all workers. No API keys, raw payloads or user data.
create table private.stats_polls (
 sent_at timestamptz primary key, game_day date not null
);
alter table private.stats_polls enable row level security;
revoke all on private.stats_polls from public,anon,authenticated;
grant select,insert,delete on private.stats_polls to service_role;
create function public.claim_stats_poll(p_day date) returns boolean
language plpgsql security invoker set search_path='' as $$
declare t timestamptz:=clock_timestamp();
begin
 if p_day is null or p_day not between (t at time zone 'Europe/Rome')::date-1
    and (t at time zone 'Europe/Rome')::date or not pg_try_advisory_xact_lock(1910,434)
    then return false; end if;
 if (select count(*) from private.stats_polls where sent_at>t-interval '24 hours')>=3
    or exists(select from private.stats_polls where game_day=p_day and sent_at>t-interval '4 hours')
    then return false; end if;
 delete from private.stats_polls where sent_at<t-interval '3 days';
 insert into private.stats_polls values(t,p_day);
 return true;
end $$;
revoke all on function public.claim_stats_poll(date) from public,anon,authenticated;
grant execute on function public.claim_stats_poll(date) to service_role;
