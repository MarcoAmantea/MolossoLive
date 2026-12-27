-- Owner-only moderation. The queue derives from live records, including legacy reviews.
alter table private.bar_owner add column inbox_push boolean not null default true;

create view private.owner_items as
 select 'songs'::text as section,c.file as id,c.titolo as title,c.contesto as detail,
   c.creato as stamp,0::bigint as flags,false as hidden,false as voice
 from public.cori c
 where c.stato='in_attesa' and exists(select from storage.objects where bucket_id='cori' and name=c.file)
 union all
 select 'photos',p.id::text,p.credit,concat(m.home,' – ',m.away),p.sent,v.flags,p.published is null,false
 from private.terrace_photos p join public.matches m on p.fixture=m.id
 cross join lateral (select count(*) as flags from private.terrace_votes where photo=p.id and reported) v
 where p.published is null or v.flags>0
 union all
 select 'reports',c.id::text,c.nickname,c.message,c.created_at,r.flags,
   exists(select from public.chat_hidden h where h.message_id=c.id),coalesce(c.bar_kind='voice',false)
 from (select message_id,count(*) as flags from private.chat_reports group by message_id) r
 join public.chat_messages c on c.id=r.message_id;

-- Never send a token supplied by a client or use an alias for authorization.
create view private.owner_device as
 select t.token,o.inbox_push,t.enabled
 from private.bar_owner o join auth.users u on u.id=o.user_id
 join auth.identities i on i.user_id=u.id and i.id=o.google_identity
 join public.push_tokens t on t.owner_id=u.id
 where o.singleton and i.provider='google' and i.identity_data->>'email_verified'='true'
 and lower(i.identity_data->>'email')=lower(u.email) and u.email_confirmed_at is not null
 and u.deleted_at is null and u.is_anonymous is false and (u.banned_until is null or u.banned_until<=now());

create table private.owner_notices(
 section text not null, id text not null, ticket uuid, tries int not null default 0,
 next_try timestamptz not null default now(), primary key(section,id)
);
alter table private.owner_notices enable row level security;
revoke all on private.owner_notices,private.owner_items,private.owner_device from public,anon,authenticated,service_role;

create function private.owner_inbox(op text,section_key text,item_key text,offset_rows int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare row_item private.owner_items; answer jsonb; target uuid;
begin
 if not private.bar_is_owner() then raise insufficient_privilege; end if;
 if op in ('enable','disable') then
   update private.bar_owner set inbox_push=(op='enable') where user_id=auth.uid();
   if op='disable' then update private.owner_notices set tries=4 where ticket is null; end if;
 elsif op in ('keep','remove','voice') then
   if section_key='reports' then
     target:=item_key::uuid;
     perform 1 from public.chat_messages where id=target for update;
   elsif section_key='photos' then
     target:=item_key::uuid;
     perform 1 from private.terrace_photos where id=target for update;
   elsif section_key='songs' then
     perform 1 from public.cori where file=item_key for update;
   else raise invalid_parameter_value; end if;
   select * into row_item from private.owner_items where section=section_key and id=item_key;
   if not found then raise exception 'already_reviewed'; end if;
   if op='voice' then
     if section_key<>'reports' or not row_item.voice then raise invalid_parameter_value; end if;
     return (select to_jsonb(replace(encode(data,'base64'),chr(10),'')) from private.bar_audio
             where message_id=target and expires>now());
   elsif section_key='songs' then
     update public.cori set stato=case when op='keep' then 'approvato'::public.stato_coro
       else 'rifiutato'::public.stato_coro end where file=item_key and stato='in_attesa';
   elsif section_key='photos' then
     perform private.terrace(case when op='keep' then 'approve' else 'reject' end,jsonb_build_object('id',target));
   elsif op='remove' then
     perform private.delete_bar_message(target);
   else
     delete from private.chat_reports where message_id=target;
     delete from public.chat_hidden where message_id=target;
   end if;
   delete from private.owner_notices where section=section_key and id=item_key;
   update public.bar_revision set rev=rev+1;
 elsif op is distinct from 'list' then raise invalid_parameter_value;
 end if;
 with pending as materialized (select * from private.owner_items)
 select jsonb_build_object(
   'push',(select inbox_push from private.bar_owner where user_id=auth.uid()),
   'device',exists(select from private.owner_device where enabled),
   'songs',count(*) filter(where section='songs'),
   'photos',count(*) filter(where section='photos'),
   'reports',count(*) filter(where section='reports'),
   'items',coalesce((select jsonb_agg(z order by z.stamp,z.id) from
     (select * from pending where section=section_key order by stamp,id
      limit 12 offset greatest(0,offset_rows)) z),'[]'::jsonb)
 ) into answer from pending;
 return answer;
end $$;

create function public.owner_inbox(op text default 'list',section_key text default '',item_key text default '',offset_rows int default 0)
returns jsonb language sql set search_path='' as $$
 select private.owner_inbox(op,section_key,item_key,offset_rows)
$$;
revoke all on function private.owner_inbox(text,text,text,int),public.owner_inbox(text,text,text,int)
 from public,anon,authenticated,service_role;
grant execute on function private.owner_inbox(text,text,text,int),public.owner_inbox(text,text,text,int) to authenticated;

-- Only queue new pending work. No network call on quiet minutes or while opted out.
-- Existing submissions are still visible but do not trigger retrospective pushes.
insert into private.owner_notices(section,id,tries) select section,id,4 from private.owner_items;

create function private.scan_owner_items() returns void language plpgsql set search_path='' as $$
declare endpoint text; secret text; available boolean;
begin
 select exists(select from private.owner_device where enabled and inbox_push) into available;
 delete from private.owner_notices q where not exists(
   select from private.owner_items i where i.section=q.section and i.id=q.id);
 insert into private.owner_notices(section,id,tries)
   select section,id,case when available then 0 else 4 end from private.owner_items on conflict do nothing;
 if not available then
   update private.owner_notices set tries=4 where ticket is null and tries<=3;
   return;
 end if;
 if not exists(select from private.owner_notices where ticket is null and tries<3 and next_try<=now()) then return; end if;
 select decrypted_secret into strict endpoint from vault.decrypted_secrets where name='molosso_url';
 select decrypted_secret into strict secret from vault.decrypted_secrets where name='molosso_cron';
 update private.owner_notices set tries=tries+1,next_try=now()+interval '90 seconds'
 where ticket is null and tries<3 and next_try<=now();
 perform net.http_post(url:=endpoint||'/functions/v1/sync-owner',
   headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',secret),
   body:='{}'::jsonb,timeout_milliseconds:=30000);
end $$;
revoke all on function private.scan_owner_items() from public,anon,authenticated,service_role;

-- Claim once, rechecking both pending status and recipient. No user text leaves the database.
create function public.owner_claim() returns table(section text,amount bigint,token text,batch uuid)
language sql set search_path='' as $$
 with batch_key as (select gen_random_uuid() k), claimed as (
   update private.owner_notices q set ticket=b.k
   from private.owner_items i, private.owner_device d,batch_key b
   where q.ticket is null and q.tries between 1 and 3 and q.section=i.section and q.id=i.id
     and d.enabled and d.inbox_push
   returning q.section,d.token,q.ticket
 )
 select c.section,count(*),c.token,c.ticket from claimed c group by c.section,c.token,c.ticket order by c.section
$$;
-- Release only explicit delivery rejections. Never retry ambiguous network timeouts.
create function public.owner_retry(batch uuid,category text) returns void language sql set search_path='' as $$
 update private.owner_notices set ticket=null where ticket=batch and section=category and tries<3
$$;
revoke all on function public.owner_claim(),public.owner_retry(uuid,text) from public,anon,authenticated;
grant execute on function public.owner_claim(),public.owner_retry(uuid,text) to service_role;
grant usage on schema private to service_role;
grant select on private.owner_device,private.owner_items,private.owner_notices to service_role;
grant update(ticket) on private.owner_notices to service_role;
select cron.schedule('molosso-owner','* * * * *','select private.scan_owner_items()');
