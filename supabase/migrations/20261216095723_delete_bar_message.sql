-- Owner-only moderation. The UUID is a single message, never a cutoff or a bulk ticket.
create function private.delete_bar_message(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or
     (private.bar_admin('status',null,null)->>'can_manage') is distinct from 'true'
  then raise insufficient_privilege; end if;
  if p_id is null then raise exception 'bar_message_required'; end if;
  delete from public.chat_messages where id=p_id;
  return found;
end $$;

create function public.delete_bar_message(p_id uuid)
returns boolean language sql security invoker set search_path='' as $$
  select private.delete_bar_message(p_id)
$$;
revoke all on function private.delete_bar_message(uuid),public.delete_bar_message(uuid) from public,anon,authenticated;
grant execute on function private.delete_bar_message(uuid),public.delete_bar_message(uuid) to authenticated;
