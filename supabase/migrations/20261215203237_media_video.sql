-- Accept talk shows, full matches and other uploads without labelling them as highlights.
alter table public.news_videos
  drop constraint news_videos_kind_matchday,
  add constraint news_videos_kind_matchday check
    (kind in ('articolo','highlights','intervista','conferenza','diretta','video'));
