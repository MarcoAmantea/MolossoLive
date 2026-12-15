-- Keep the existing service-only RPC signature for the original live feed.
-- ForzaNocerina sends a separate envelope, including when its broadcast ends.
create or replace function public.sync_stream(p_stream jsonb, p_checked timestamptz)
returns void language plpgsql set search_path='' as $$
declare
  forza boolean := coalesce(p_stream->>'station'='forza',false);
  station_name text := case when forza then 'YouTube · ForzaNocerina' else 'YouTube · Nocerina Live' end;
  video jsonb := case when forza then nullif(p_stream->'video','null'::jsonb) else p_stream end;
begin
  perform pg_advisory_xact_lock(1910,3);
  if p_checked is null or p_checked > now()+interval '1 minute' or
     p_checked < now()-interval '6 minutes' or
     exists(select from public.news_videos where source=station_name and live_checked_at>p_checked) then return; end if;
  update public.news_videos set is_live=false, live_checked_at=p_checked
    where source=station_name and is_live and url is distinct from video->>'url';
  if video is not null then
    if video->>'url' is null or video->>'url' !~ '^https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}$'
      then raise exception 'invalid radio URL'; end if;
    insert into public.news_videos(url,title,kind,source,published_at,is_live,live_checked_at)
      values(video->>'url',video->>'title','diretta',station_name,
        coalesce((video->>'published_at')::timestamptz,p_checked),true,p_checked)
      on conflict(url) do update set title=excluded.title, is_live=true, live_checked_at=p_checked
      where news_videos.source=station_name;
  end if;
end $$;
revoke all on function public.sync_stream(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.sync_stream(jsonb,timestamptz) to service_role;
