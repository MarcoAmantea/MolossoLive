-- Supabase uses safeupdate for the Data API. Both tables have a single keyed row.
-- Retain the existing routine signatures, ACLs and owner checks.
do $fix$
declare
  fn regprocedure;
  body text;
begin
  foreach fn in array array['private.bar_social(text,jsonb)'::regprocedure,
                            'private.bar_unpin()'::regprocedure]
  loop
    body := pg_get_functiondef(fn);
    body := replace(body, 'update public.bar_revision set rev=rev+1;',
                          'update public.bar_revision set rev=rev+1 where singleton;');
    body := replace(body, 'game=case when seconds=-1 then g end;',
                          'game=case when seconds=-1 then g end where singleton;');
    body := replace(body, 'set slow=(args->>''enabled'')::bool;',
                          'set slow=(args->>''enabled'')::bool where singleton;');
    if strpos(body,'update public.bar_revision set rev=rev+1 where singleton;')=0
       or (fn='private.bar_social(text,jsonb)'::regprocedure and
          (strpos(body,'game=case when seconds=-1 then g end where singleton;')=0
           or strpos(body,'set slow=(args->>''enabled'')::bool where singleton;')=0)) then
      raise exception 'Unexpected Bar routine definition: %',fn;
    end if;
    execute body;
  end loop;
end $fix$;
