-- Keep timing and match facts on the existing Realtime row. Never write scores here.
alter table public.matches
  add column live_since timestamptz,
  add column commentary jsonb check (commentary is null or
    (jsonb_typeof(commentary)='object' and jsonb_typeof(commentary->'events')='array'
    and jsonb_array_length(commentary->'events')<=100));

create function private.match_clock() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status='live' and (tg_op='INSERT' or old.status='scheduled') then
    new.live_since:=new.observed_at;
  elsif new.status='scheduled' then
    new.live_since:=null;
    new.commentary:=null;
  end if;
  return new;
end $$;
revoke all on function private.match_clock() from public,anon,authenticated;
create trigger match_clock before insert or update of status on public.matches
  for each row execute function private.match_clock();

create function public.sync_commentary(p_id text, p_kickoff timestamptz, p_report jsonb)
returns void language sql security invoker set search_path='' as $$
  update public.matches m set commentary=p_report
    where m.id=p_id and m.kickoff=p_kickoff and m.status in ('live','finished')
      and m.status=p_report->>'status'
      and m.home_score=(p_report->>'home')::int and m.away_score=(p_report->>'away')::int
      and (p_report->>'checked')::timestamptz between now()-interval '10 minutes' and now()+interval '1 minute'
      and (m.commentary is null or (m.commentary->>'checked')::timestamptz < (p_report->>'checked')::timestamptz)
      and (m.commentary - 'checked') is distinct from (p_report - 'checked');
$$;
revoke all on function public.sync_commentary(text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.sync_commentary(text,timestamptz,jsonb) to service_role;
