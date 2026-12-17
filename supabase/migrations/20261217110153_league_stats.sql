-- Replace a season only with a recent, complete set of league goals.
create table public.season_scorers (
  season integer primary key check (season between 2020 and 2100),
  source text not null check (source='https://www.calciotel.it/classifica-marcatori/serie-d-girone-h/00021/'||season),
  checked_at timestamptz not null,
  scorers jsonb not null check (jsonb_typeof(scorers)='array' and jsonb_array_length(scorers) between 1 and 1500)
);
create table public.season_assists (
  match_id text not null references public.matches(id) on delete cascade,
  credit_no smallint not null check (credit_no between 1 and 99),
  player text not null check (char_length(player) between 2 and 80),
  source text not null check (source like 'https://%'),
  primary key (match_id,credit_no)
);
alter table public.season_scorers enable row level security;
alter table public.season_assists enable row level security;
revoke all on public.season_scorers,public.season_assists from public,anon,authenticated;
grant select on public.season_scorers,public.season_assists to anon,authenticated;
grant select,insert,update,delete on public.season_scorers,public.season_assists to service_role;
create policy read_scorers on public.season_scorers for select to anon,authenticated using (true);
create policy read_assists on public.season_assists for select to anon,authenticated using (true);

create function public.store_scorers(p_snapshot jsonb) returns void
language sql security invoker set search_path='' as $$
 insert into public.season_scorers as current_table
 select * from jsonb_populate_record(null::public.season_scorers,p_snapshot)
 on conflict (season) do update set scorers=excluded.scorers,checked_at=excluded.checked_at
 where excluded.checked_at>current_table.checked_at and
   jsonb_array_length(excluded.scorers)>=jsonb_array_length(current_table.scorers)*0.95
$$;
revoke all on function public.store_scorers(jsonb) from public,anon,authenticated;
grant execute on function public.store_scorers(jsonb) to service_role;
