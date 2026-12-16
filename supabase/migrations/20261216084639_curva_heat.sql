-- Only the match aggregate is public. One cooldown record per account and game.
create table public.curva_heat (
 match_id text primary key references public.matches(id) on delete cascade,
 energy numeric not null check(energy between 0 and 100),
 cheers bigint not null check(cheers>0),
 updated_at timestamptz not null
);
create table private.curva_cooldowns (
 match_id text references public.matches(id) on delete cascade,
 supporter uuid references auth.users(id) on delete cascade,
 last_tap timestamptz not null,
 primary key(match_id,supporter)
);
alter table public.curva_heat enable row level security;
alter table private.curva_cooldowns enable row level security;
revoke all on public.curva_heat,private.curva_cooldowns from public,anon,authenticated;
grant select on public.curva_heat to anon,authenticated;
create policy read_temperature on public.curva_heat for select to anon,authenticated using (true);
alter publication supabase_realtime add table public.curva_heat;

create function private.cheer(p_match text) returns public.curva_heat
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 stamp timestamptz;
 result public.curva_heat;
begin
 if uid is null then raise insufficient_privilege; end if;
 perform 1 from public.matches where id=p_match and status='live' for share;
 if not found then raise exception 'not_live'; end if;
 stamp:=clock_timestamp();
 insert into private.curva_cooldowns as c values(p_match,uid,stamp)
 on conflict(match_id,supporter) do update set last_tap=excluded.last_tap
 where c.last_tap<=excluded.last_tap-interval '3 seconds';
 if not found then raise exception 'wait_cheer'; end if;
 insert into public.curva_heat as h values(p_match,6,1,stamp)
 on conflict(match_id) do update set
   energy=least(100,6+greatest(0,h.energy-greatest(0,extract(epoch from excluded.updated_at-h.updated_at)))),
   updated_at=greatest(h.updated_at,excluded.updated_at),cheers=h.cheers+1
 returning * into result;
 return result;
end $$;
create function public.cheer(p_match text) returns jsonb
language sql security invoker set search_path='' as $$select to_jsonb(private.cheer(p_match))$$;
revoke all on function private.cheer(text),public.cheer(text) from public,anon,authenticated;
grant execute on function private.cheer(text),public.cheer(text) to authenticated;
