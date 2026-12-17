-- Compare normalized keys, retain the chosen spelling for display.
create function private.nickname_key(v text) returns text
language sql immutable strict parallel safe set search_path='' as $$
  select regexp_replace(lower(normalize(v,nfkd) collate pg_catalog.pg_c_utf8),
     U&'[\0300-\036f[:space:]_.''’-]+','','g')
$$;

-- Conservative checks on Latin words, not a dictionary of names. Preserve
-- abbreviations, dialect, numbers in handles and non-Latin names.
create function private.nickname_problem(v text) returns text
language plpgsql immutable strict set search_path='' as $$
declare
  display text := btrim(normalize(v,nfkc));
  k text :=private.nickname_key(display);
  w text;
begin
  if char_length(display) not between 2 and 24
    or display collate pg_catalog.pg_c_utf8 !~ '^[[:alnum:]][[:alnum:] _.''’-]+$'
    or k collate pg_catalog.pg_c_utf8 !~ '[[:alpha:]]' then return 'nickname_invalid';end if;
  if translate(k,'0314','oeia') in ('cazzo','merda','stronzo','stronza','stronzi','stronze','vaffanculo','fanculo',
    'coglione','coglioni','bastardo','bastarda','bastardi','puttana','pezzodimerda','testadicazzo','figliodiputtana') then
    return 'nickname_invalid';
  end if;
  foreach w in array regexp_split_to_array(k collate pg_catalog."C",'[^a-z]+') loop
    if w ~ '([a-z])\1{4,}' or w ~ '^([a-z]{2})\1{2,}$'
      or w ~ '^(qwerty|asdfgh|zxcvbn|qwertyuiop|asdfghjkl)$'
      or (length(w)>=6 and (w !~ '[aeiouy]'
        or w ~ '^([bcdfghjklmnpqrstvwxz]{2})\1'
        or w ~ '([bcdfghjklmnpqrstvwxz])\1[hjkqwxz]$'))
    then return 'nickname_random';end if;
  end loop;
  return null;
end $$;
alter table private.tessere add column nickname_required boolean not null default false;

-- The earliest issued card keeps the name. Never merge accounts or alter posts.
-- Fail closed if data changed since review rather than rewriting active accounts.
do $$
declare conflicts bigint[];
begin
  select array_agg(number order by number) into conflicts from (
    select number,row_number() over(partition by private.nickname_key(nickname) order by number) as pos
    from private.tessere where nickname is not null
  ) t where pos>1;
  if conflicts is not null then
    if cardinality(conflicts)>2 or exists(
      select from private.tessere t join private.chat_members m on m.alias_id=t.player
      where t.number=any(conflicts) and
       (exists(select from public.chat_messages c where c.author_id=t.player)
        or exists(select from auth.identities i where i.user_id=m.user_id and i.provider='google'))
    ) then raise exception 'review_nickname_conflicts';end if;
    update private.tessere set nickname=null,nickname_required=true where number=any(conflicts);
  end if;
end $$;

create unique index fan_nickname_unique on private.tessere (private.nickname_key(nickname))
 where nickname is not null;

create function private.validate_fan_nickname() returns trigger
language plpgsql set search_path='' as $$
declare problem text;
begin
  if new.nickname is null then return new;end if;
  new.nickname:=btrim(normalize(new.nickname,nfkc));
  problem:=private.nickname_problem(new.nickname);
  if problem is not null then raise exception '%',problem using errcode='23514';end if;
  new.nickname_required:=false;
  return new;
end $$;
create trigger validate_fan_nickname before insert or update of nickname on private.tessere
 for each row execute function private.validate_fan_nickname();

-- A client can supply the display name for its first message only. Other sends
-- (including replies, stickers and push previews) use the saved card.
create function private.use_fan_nickname() returns trigger
language plpgsql set search_path='' as $$
declare f private.tessere;
begin
  select * into f from private.tessere where player=new.author_id for share;
  if f.nickname_required then raise exception 'nickname_required';end if;
  if f.nickname is null then
    insert into private.tessere(player,nickname,badge)
      values(new.author_id,new.nickname,new.badge)
    on conflict(player) do update set nickname=excluded.nickname,badge=excluded.badge
      where tessere.nickname is null and not tessere.nickname_required;
    select * into strict f from private.tessere where player=new.author_id;
  end if;
  if f.nickname is null then raise exception 'nickname_required';end if;
  if private.nickname_problem(f.nickname) is not null then raise exception 'nickname_required';end if;
  new.nickname:=f.nickname;
  new.badge:=coalesce(f.badge,new.badge);
  return new;
end $$;
create trigger use_fan_nickname before insert on public.chat_messages
 for each row execute function private.use_fan_nickname();

-- Advisory check only. The unique index arbitrates concurrent claims.
create function private.nickname_status(candidate text) returns text
language plpgsql stable security definer set search_path='' as $$
declare issue text;
begin
  if auth.uid() is null then raise insufficient_privilege;end if;
  issue:=private.nickname_problem(candidate);
  if candidate is null or issue is not null then return coalesce(issue,'nickname_invalid');end if;
  if exists(select from private.tessere t join private.chat_members m on m.alias_id=t.player
    where t.nickname is not null and private.nickname_key(t.nickname)=private.nickname_key(candidate)
      and m.user_id<>auth.uid()) then return 'nickname_taken';end if;
  return 'available';
end $$;
create function public.nickname_status(candidate text) returns text
language sql stable security invoker set search_path='' as $$
 select private.nickname_status(candidate)
$$;
revoke all on function private.nickname_key(text),private.nickname_problem(text),
 private.validate_fan_nickname(),private.use_fan_nickname(),private.nickname_status(text),
 public.nickname_status(text) from public,anon,authenticated;
grant execute on function private.nickname_status(text),public.nickname_status(text) to authenticated;
