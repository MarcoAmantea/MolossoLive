-- Vault entries must already exist. Never put secrets into cron.job.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
do $$
begin
  if not exists(select 1 from vault.decrypted_secrets where name='molosso_url' and decrypted_secret ~ '^https://[a-z0-9]{20}\.supabase\.co$')
    or not exists(select 1 from vault.decrypted_secrets where name='molosso_cron' and length(decrypted_secret)>=32)
  then raise exception 'Missing or invalid MolossoLive Vault entries'; end if;
end $$;
select cron.schedule('molosso-match','*/2 * * * *',$job$
 select net.http_post(
 url:=(select decrypted_secret from vault.decrypted_secrets where name='molosso_url')||'/functions/v1/sync-match-and-notify',
 headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='molosso_cron')),
 body:='{}'::jsonb,timeout_milliseconds:=110000);
$job$);
select cron.schedule('molosso-media','0 * * * *',$job$
 select net.http_post(
 url:=(select decrypted_secret from vault.decrypted_secrets where name='molosso_url')||'/functions/v1/sync-media',
 headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='molosso_cron')),
 body:='{}'::jsonb,timeout_milliseconds:=110000);
$job$);
commit;
