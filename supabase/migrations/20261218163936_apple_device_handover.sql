-- A phone keeps its Expo token when a guest restores an Apple or Google profile.
-- The old guest delivery record is retired in the same transaction. Its
-- pending deliveries cannot follow the token to another account.
create or replace function private.register_device(p_token text,p_platform text)
returns void language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  was_muted boolean;
begin
  if uid is null then raise insufficient_privilege; end if;
  if p_platform is null or p_platform not in ('ios','android') or p_token is null
     or p_token !~ '^Expo(nent)?PushToken\[[a-zA-Z0-9_-]{10,255}\]$' then
    raise check_violation;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_token, 1910));
  if exists (select from public.push_tokens where token=p_token and owner_id<>uid) then
    -- Limit handover to the same token/platform, from a guest to a verified
    -- Apple or Google account. Never displace another linked profile or reveal its id.
    delete from public.push_tokens t using auth.users guest
      where t.token=p_token and t.platform=p_platform and t.owner_id<>uid
        and guest.id=t.owner_id and guest.is_anonymous is true
        and (auth.jwt()->>'is_anonymous')='false'
        and exists (
          select from auth.users u join auth.identities i on i.user_id=u.id
          where u.id=uid and u.is_anonymous is false and u.deleted_at is null
            and u.email_confirmed_at is not null and i.provider in ('google','apple')
            and i.identity_data->>'email_verified'='true'
            and lower(i.identity_data->>'email')=lower(u.email)
        )
      returning t.muted into was_muted;
    if not found then
      raise exception 'device_already_linked' using errcode='P0001';
    end if;
  end if;
  -- Keep the destination account's preferences. On first registration,
  -- respect a goal opt-out and require fresh consent for chat previews.
  insert into public.push_tokens as t(owner_id,token,platform,muted,enabled)
    values(uid,p_token,p_platform,coalesce(was_muted,false),not coalesce(was_muted,false))
    on conflict(owner_id) do update set token=excluded.token,platform=excluded.platform,
      enabled=not t.muted or cardinality(t.topics)>0,updated_at=now();
end $$;
revoke all on function private.register_device(text,text) from public,anon;
grant execute on function private.register_device(text,text) to authenticated;
