-- A service-only projection. No account IDs, quoted messages or profile details
-- are returned to the worker. Use the actual recipient, never a nickname match.
create view private.bar_push_context as
select q.id,
 case
  when owner.user_id is not null and m.message like '📢 %' then 'announcement'
  when m.bar_kind='gift' and recipient.alias_id=parent.author_id then 'gift_to_me'
  when m.bar_kind='gift' then 'gift'
  when m.bar_kind='voice' then 'voice'
  when m.bar_kind like 'sticker-%' then 'sticker'
  when recipient.alias_id=parent.author_id then 'reply_to_me'
  when parent.id is not null then 'reply'
  else 'text' end as style
from private.alert_queue q
join public.chat_messages m on m.id=q.message_id
join public.push_tokens t on t.id=q.token_id
left join private.chat_members recipient on recipient.user_id=t.owner_id
left join public.chat_messages parent on parent.id=m.reply_id
left join private.chat_members sender on sender.alias_id=m.author_id
left join private.bar_owner owner on owner.user_id=sender.user_id
where q.kind='chat' and q.created_at>now()-interval '10 minutes';
revoke all on private.bar_push_context from public,anon,authenticated;
grant select on private.bar_push_context to service_role;

-- The existing atomic claim is still the sole consumer of the queue.
create function public.claim_alerts_v2()
returns table(id uuid,token text,kind text,match_id text,message_id uuid,nickname text,detail text,bar_style text)
language sql security invoker set search_path='' as $$
 select a.*,ctx.style from public.claim_alerts() a
 left join private.bar_push_context ctx on ctx.id=a.id
$$;
revoke all on function public.claim_alerts_v2() from public,anon,authenticated;
grant execute on function public.claim_alerts_v2() to service_role;
