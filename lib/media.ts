import type { Article, MediaFilter } from '@/services/club';
import { youtubeId } from '@/lib/matchday';

export type MediaItem = Article & { videoId: string | null };

export function isNewsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      /^(www\.)?(nocerinalive\.it|forzanocerina\.it)$/.test(url.hostname);
  } catch { return false; }
}

export function prepareMedia(records: Article[], filter: MediaFilter) {
  const seen = new Set<string>();
  const items: MediaItem[] = [];
  for (const article of [...records].sort((a,b) => Date.parse(b.published_at)-Date.parse(a.published_at))) {
    if (!article.title?.trim() || !Number.isFinite(Date.parse(article.published_at))) continue;
    const videoId = youtubeId(article.url);
    if (videoId ? filter === 'news' : filter === 'video' || !isNewsUrl(article.url)) continue;
    const key = videoId ?? article.url;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ ...article, videoId });
  }
  // Lead the combined feed with its latest video and keep the remaining items chronological.
  const feature = filter === 'all' ? items.findIndex(item => item.videoId) : -1;
  if (feature > 0) items.unshift(...items.splice(feature,1));
  return items;
}

export function covers(id: string) {
  return ['maxresdefault', 'sddefault', 'hqdefault', 'mqdefault'].map(size =>
    'https://i.ytimg.com/vi/' + id + '/' + size + '.jpg');
}

const stamp = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome', day: 'numeric', month: 'short', year: 'numeric',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23',
});
export const published = (iso: string) => stamp.format(new Date(iso));
