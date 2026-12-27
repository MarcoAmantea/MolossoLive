import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useClub } from '@/components/Stadium';
import offline from '@/constants/offline.json';
import { prepareMedia } from '@/lib/media';
import { supabase } from '@/lib/supabase';
import { mediaPage, type Article, type MediaFilter, type SourceFilter } from '@/services/club';

type RequestKind = 'auto' | 'pull' | 'next';
type Feed = { extra?:Article[]; entries: Article[]; more: boolean; local: boolean; stale: boolean };
const fallback: Feed = { entries: offline.articles, more: false, local: true, stale: false };
const initial: Feed = { entries: [], more: false, local: false, stale: false };

// One instance per filter. A manual refresh supersedes a pending page or background refresh.
export function useMediaFeed(filter: MediaFilter, source:SourceFilter="all") {
  const { data, shows } = useClub();
  const onAir=shows.map(s=>s.videoId).join(',');
  const [feed, setFeed] = useState(supabase ? initial : fallback);
  const [loading, setLoading] = useState<RequestKind | null>(supabase ? 'auto' : null);
  const [failedPage, setFailedPage] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const active = useRef(false);
  const current = useRef(feed);

  const request = useCallback(async (kind: RequestKind) => {
    if (!active.current || !supabase) return;
    if (pending.current && kind !== 'pull') return;
    const previous = current.current;
    const next = kind === 'next';
    if (next && !previous.more) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 12000);
    setLoading(kind);
    if (kind !== 'auto') setFailedPage(false);
    function commit(value: Feed) {
      current.current = value;
      setFeed(value);
    }
    try {
      const offset = next ? previous.entries.length : 0;
      const page = await mediaPage(filter, offset, controller.signal,source);
      if (controller.signal.aborted) throw Error('Richiesta interrotta');
      if (!next && !page.entries.length) {
        // An empty category on a populated server should stay empty.
        const hasOthers = (source !== 'all' || filter !== 'all') &&
          (await mediaPage('all', 0, controller.signal)).entries.length;
        if (controller.signal.aborted) throw Error('Richiesta interrotta');
        commit(hasOthers ? initial : fallback);
        setFailedPage(false);
        return;
      }
      // When Realtime prepends a story, keep the already loaded pages after the overlap.
      const last = page.entries[page.entries.length-1];
      const overlap = kind === 'auto' && !previous.local && page.more && last
        ? previous.entries.findIndex(entry => entry.url === last.url) : -1;
      const keepTail = overlap >= 0 && overlap < previous.entries.length-1;
      const entries = next ? [...previous.entries, ...page.entries] :
        keepTail ? [...page.entries, ...previous.entries.slice(overlap+1)] : page.entries;
      commit({ entries, extra:next?previous.extra:page.extra, more: keepTail ? previous.more : page.more, local: false, stale: false });
      setFailedPage(false);
    } catch {
      if (pending.current !== controller) return;
      if (next) setFailedPage(true);
      else commit(previous.entries.length ? { ...previous, stale: true } : fallback);
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setLoading(null);
      }
    }
  }, [filter,source]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    void request('auto');
    return () => {
      active.current = false;
      pending.current?.abort();
      pending.current = null;
    };
  }, [request]));

  // The shared provider already subscribes to news_videos and handles resume and polling.
  useEffect(() => { void request('auto'); }, [data.date, onAir, request]);
  const items = useMemo(() => prepareMedia([...feed.entries,...(feed.extra??[])], filter, source), [feed.entries, feed.extra, filter, source]);
  return { items, loading, failedPage, request, more: feed.more, local: feed.local, stale: feed.stale };
}
