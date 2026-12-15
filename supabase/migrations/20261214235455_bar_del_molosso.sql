-- Auth identifiers, report authors and rate limits stay outside the Data API.
create table private.chat_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alias_id uuid not null unique default gen_random_uuid(),
  last_sent timestamptz
);
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null,
  nickname text not null check (char_length(nickname) between 2 and 24 and nickname !~ '[[:cntrl:]]' and nickname ~ '[^[:space:]]'),
  badge text not null check (badge in ('Curva Sud','Distinti','Tribuna','Fuori Sede')),
  message text not null check (char_length(message) between 1 and 500 and message ~ '[^[:space:]]'),
  created_at timestamptz not null default clock_timestamp()
);
create index chat_recent on public.chat_messages(created_at desc,id desc);

create table private.chat_reports (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  reporter uuid not null references auth.users(id) on delete cascade,
  primary key (message_id,reporter)
);
create index chat_reporter on private.chat_reports(reporter);

-- Visible tombstones notify clients even when RLS no longer permits reading the message.
create table public.chat_hidden (
  message_id uuid primary key references public.chat_messages(id) on delete cascade
);
alter table private.chat_members enable row level security;
alter table private.chat_reports enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_hidden enable row level security;
revoke all on private.chat_members,private.chat_reports,public.chat_messages,public.chat_hidden from public,anon,authenticated;
grant select on public.chat_messages,public.chat_hidden to authenticated;
create policy read_chat_hidden on public.chat_hidden for select to authenticated using (true);
create policy visible_chat on public.chat_messages for select to authenticated
  using (not exists(select 1 from public.chat_hidden h where h.message_id=chat_messages.id));

create function private.chat_identity() returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); token uuid;
begin
  if uid is null then raise insufficient_privilege; end if;
  insert into private.chat_members(user_id) values(uid) on conflict do nothing;
  select alias_id into strict token from private.chat_members where user_id=uid;
  return token;
end $$;

create function private.chat_send(p_nickname text,p_badge text,p_message text)
returns public.chat_messages language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); token uuid; posted public.chat_messages;
begin
  if uid is null then raise insufficient_privilege; end if;
  -- The row lock serializes submissions across devices and simultaneous requests.
  token:=private.chat_identity();
  update private.chat_members set last_sent=clock_timestamp()
    where user_id=uid and (last_sent is null or last_sent <= clock_timestamp()-interval '3 seconds');
  if not found then raise exception 'chat_rate_limit' using errcode='P0001'; end if;
  insert into public.chat_messages(author_id,nickname,badge,message)
    values(token,btrim(p_nickname),p_badge,btrim(p_message)) returning * into posted;
  return posted;
end $$;

create function private.chat_report(p_id uuid) returns text
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); author uuid;
begin
  if uid is null then raise insufficient_privilege; end if;
  select author_id into strict author from public.chat_messages where id=p_id for update;
  if exists(select from private.chat_members where user_id=uid and alias_id=author) then
    raise insufficient_privilege;
  end if;
  if exists(select from public.chat_hidden where message_id=p_id) then return 'hidden'; end if;
  insert into private.chat_reports(message_id,reporter) values(p_id,uid) on conflict do nothing;
  if not found then return 'duplicate'; end if;
  if (select count(*) from private.chat_reports where message_id=p_id)>=3 then
    insert into public.chat_hidden(message_id) values(p_id) on conflict do nothing;
    return 'hidden';
  end if;
  return 'reported';
end $$;

create function public.chat_identity() returns uuid language sql security invoker set search_path=''
  as $$ select private.chat_identity() $$;
create function public.chat_send(p_nickname text,p_badge text,p_message text) returns public.chat_messages
  language sql security invoker set search_path='' as $$ select private.chat_send(p_nickname,p_badge,p_message) $$;
create function public.chat_report(p_id uuid) returns text language sql security invoker set search_path=''
  as $$ select private.chat_report(p_id) $$;
revoke all on function private.chat_identity(),private.chat_send(text,text,text),private.chat_report(uuid),
  public.chat_identity(),public.chat_send(text,text,text),public.chat_report(uuid) from public,anon,authenticated;
grant execute on function private.chat_identity(),private.chat_send(text,text,text),private.chat_report(uuid),
  public.chat_identity(),public.chat_send(text,text,text),public.chat_report(uuid) to authenticated;

do $$
declare relation text;
begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach relation in array array['chat_messages','chat_hidden'] loop
      if not exists(select from pg_publication_tables where pubname='supabase_realtime'
          and schemaname='public' and tablename=relation) then
        execute format('alter publication supabase_realtime add table public.%I',relation);
      end if;
    end loop;
  end if;
end $$;
