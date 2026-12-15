-- One app owner. Provisioned separately by the database administrator after Google verification.
-- No client may assign roles. Never return an auth user id, identity id or email to the Bar.
create table private.bar_owner (
  singleton boolean primary key default true check(singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  google_identity uuid not null,
  confirmation uuid,
  cutoff timestamptz
);
alter table private.bar_owner enable row level security;
revoke all on private.bar_owner from public, anon, authenticated;

create function private.bar_admin(p_action text, p_confirmation uuid, p_phrase text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  owner_id uuid;
  owner_alias uuid;
  allowed boolean;
  ticket uuid;
  until_time timestamptz;
  n bigint;
begin
  if uid is null then raise insufficient_privilege; end if;
  select o.user_id,m.alias_id into owner_id,owner_alias
    from private.bar_owner o
    join auth.users u on u.id=o.user_id
    join auth.identities i on i.user_id=u.id and i.id=o.google_identity
    left join private.chat_members m on m.user_id=u.id
   where o.singleton and i.provider='google' and i.identity_data->>'email_verified'='true'
     and lower(i.identity_data->>'email')=lower(u.email)
     and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous is false;
  allowed:=coalesce(uid=owner_id and (auth.jwt()->>'is_anonymous')='false',false);
  if p_action='status' then
    return jsonb_build_object('owner',owner_alias,'can_manage',allowed);
  end if;
  if not allowed then raise insufficient_privilege; end if;
  if p_action='preview' then
    update private.bar_owner set confirmation=gen_random_uuid(),cutoff=clock_timestamp()
      where user_id=uid returning confirmation,cutoff into strict ticket,until_time;
    select count(*) into n from public.chat_messages where created_at<=until_time;
    return jsonb_build_object('count',n,'ticket',ticket);
  end if;
  if p_action is distinct from 'clear' or p_phrase is distinct from 'SVUOTA' then
    raise exception 'bar_confirmation_required';
  end if;
  -- A second preview invalidates the first one. Consume the ticket atomically.
  select cutoff into until_time from private.bar_owner
    where user_id=uid and confirmation=p_confirmation
      and cutoff>clock_timestamp()-interval '5 minutes' for update;
  if not found then raise exception 'bar_confirmation_expired'; end if;
  update private.bar_owner set confirmation=null,cutoff=null where user_id=uid;
  -- Keep messages sent while the owner was confirming. Existing FKs remove only
  -- dependent reactions, reports, tombstones and queued alerts for these posts.
  delete from public.chat_messages where created_at<=until_time;
  get diagnostics n = row_count;
  return jsonb_build_object('deleted',n,'cutoff',until_time);
end $$;

create function public.bar_admin(p_action text,p_confirmation uuid default null,p_phrase text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select private.bar_admin(p_action,p_confirmation,p_phrase)
$$;
revoke all on function private.bar_admin(text,uuid,text),public.bar_admin(text,uuid,text) from public,anon,authenticated;
grant execute on function private.bar_admin(text,uuid,text),public.bar_admin(text,uuid,text) to authenticated;
