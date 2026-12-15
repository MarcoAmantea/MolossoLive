-- Private originals, reviewed in the Supabase dashboard. The app cannot approve files.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('cori','cori',false,12582912,array['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg']);
create type public.stato_coro as enum ('in_attesa','approvato','rifiutato');
create table public.cori(
  titolo text not null check(length(titolo) between 2 and 70 and titolo !~ '[[:cntrl:]]'),
  contesto text not null default '' check(length(contesto)<=80 and contesto !~ '[[:cntrl:]]'),
  stato public.stato_coro not null default 'in_attesa',
  file text primary key check(file ~ '^[0-9a-f-]{36}\.(mp3|m4a|aac|wav|ogg)$'),
  creato timestamptz not null default now(),
  owner_id uuid references auth.users on delete set null
);
create index cori_owner on public.cori(owner_id,creato);
alter table public.cori enable row level security;
revoke all on public.cori from public,anon,authenticated;
grant select(titolo,contesto,file,creato,stato) on public.cori to authenticated;
grant select,update,delete on public.cori to service_role;
create policy cori_approvati on public.cori for select to authenticated using (stato='approvato');

create function private.reserve_chant(p_title text,p_context text,p_extension text)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); path text:=gen_random_uuid()::text||'.'||p_extension;
begin
  if uid is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(1910,12);
  if (select count(*) from public.cori where owner_id=uid and creato>now()-interval '24 hours')>=3
    or (select count(*) from public.cori where stato='in_attesa' and creato>now()-interval '24 hours')>=40
    then raise exception 'chant_limit'; end if;
  insert into public.cori(titolo,contesto,file,owner_id) values(btrim(p_title),btrim(p_context),path,uid);
  return path;
end $$;
create function public.reserve_chant(p_title text,p_context text,p_extension text)
returns text language sql security invoker set search_path='' as $$
  select private.reserve_chant(p_title,p_context,p_extension)
$$;
create function private.can_upload_chant(path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.cori where owner_id=auth.uid() and file=path and stato='in_attesa'
    and creato>now()-interval '15 minutes')
$$;
revoke all on function private.reserve_chant(text,text,text),public.reserve_chant(text,text,text),private.can_upload_chant(text)
  from public,anon,authenticated;
grant execute on function private.reserve_chant(text,text,text),public.reserve_chant(text,text,text),private.can_upload_chant(text)
  to authenticated;
create policy cori_proponi on storage.objects for insert to authenticated
  with check(bucket_id='cori' and private.can_upload_chant(name));
create policy cori_ascolta on storage.objects for select to authenticated
  using(bucket_id='cori' and exists(select from public.cori c where c.file=name and c.stato='approvato'));

create function private.check_chant() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.stato='approvato' and not exists(select from storage.objects where bucket_id='cori' and name=new.file)
    then raise exception 'File audio mancante'; end if;
  return new;
end $$;
revoke all on function private.check_chant() from public,anon,authenticated;
create trigger check_chant before update of stato,file on public.cori for each row execute function private.check_chant();
