import type { Article, MediaFilter, Publisher, SourceFilter } from '@/services/club';
import { youtubeId } from '@/lib/matchday';

export type MediaItem = Article & { videoId: string | null };

export function isNewsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      /^(www\.)?(nocerinalive\.it|forzanocerina\.it)$/.test(url.hostname);
  } catch { return false; }
}

export function publisherName(source:string):Publisher {
  return /forza\s*nocerina/i.test(source) ? 'ForzaNocerina' : 'NocerinaLive';
}

export function prepareMedia(records: Article[], filter: MediaFilter, source:SourceFilter='all') {
  const seen = new Set<string>();
  const items: MediaItem[] = [];
  for (const article of [...records].sort((a,b) => Date.parse(b.published_at)-Date.parse(a.published_at))) {
    if(source!=='all' && publisherName(article.source)!==source)continue;
    if (!article.title?.trim() || !Number.isFinite(Date.parse(article.published_at))) continue;
    const videoId = youtubeId(article.url);
    if (videoId ? filter === 'news' : filter === 'video' || !isNewsUrl(article.url)) continue;
    const key = videoId ?? article.url.replace(/[?#].*$/,'').replace(/\/$/,'');
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ ...article, videoId });
  }
  // Pair the most recent item from each outlet. Everything else stays chronological.
  if(source==='all' && items.length>1){
    const first=publisherName(items[0]!.source);
    const other=items.findIndex(item=>publisherName(item.source)!==first);
    if(other>1)items.splice(1,0,...items.splice(other,1));
  }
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
