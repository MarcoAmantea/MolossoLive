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

// Open the article landmark on the original page. Never mirror or store its body.
export function articleTarget(url:string){
  if(!isNewsUrl(url))return null;
  const target=new URL(url);
  if(!target.hash)target.hash=target.hostname.endsWith('forzanocerina.it')?'content':'primary';
  return target.href;
}
export function sameArticle(base:string,url:string){
  if(!isNewsUrl(base)||!isNewsUrl(url))return false;
  const key=(value:string)=>{
    const u=new URL(value);
    return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'')+u.search;
  };
  return key(base)===key(url);
}
const common=new Set(('nocerina rossonera rossoneri molossi molosso nocera calcio serie girone partita gara match giornata classifica campionato stagione tempo primo secondo prima dopo dalla dalle dello della degli delle alla alle allo agli nella nelle nello negli sulla sulle sullo questa questi questo tutti tutte tutto anche come oggi ieri domani nuovo nuova nuovi ultime live forza video foto news diretta risultato risultati contro sfida numero gara conferenza stampa ecco verso ufficiale arriva mercato calciomercato prossimo prossima mister squadra casa trasferta vittoria punti reti minuti rossonere tifosi tifoso parla pagelle domenica sabato').split(' '));
function subjects(title:string){
  const words=title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').match(/[a-z]{4,}/g)??[];
  return new Set(words.filter(w=>!common.has(w)));
}

// Pair only when two distinct subjects agree. Keep the matching one-to-one
// so switching sources always gets the reader back to the same article.
export function doubleVoices(items:MediaItem[]){
  const stories=items.filter(i=>!i.videoId&&isNewsUrl(i.url)).map(item=>({
    item,time:Date.parse(item.published_at),words:subjects(item.title),
    outlet:new URL(item.url).hostname.replace(/^www\./,''),
  })).sort((a,b)=>b.time-a.time);
  const candidates:{left:MediaItem;right:MediaItem;score:number}[]=[];
  const horizon=48*3600000;
  for(let i=0;i<stories.length;i++){
    const a=stories[i]!;
    for(let j=i+1;j<stories.length;j++){
      const b=stories[j]!,gap=a.time-b.time;
      if(gap>horizon)break;
      if(a.outlet===b.outlet)continue;
      const shared=[...a.words].filter(w=>b.words.has(w));
      const overlap=2*shared.length/(a.words.size+b.words.size);
      if(shared.length<2||overlap<.36||!shared.some(w=>w.length>=5))continue;
      candidates.push({left:a.item,right:b.item,score:overlap+shared.length*.1-gap/horizon*.1});
    }
  }
  const pairs=new Map<string,MediaItem>();
  for(const {left,right} of candidates.sort((a,b)=>b.score-a.score)){
    if(pairs.has(left.url)||pairs.has(right.url))continue;
    pairs.set(left.url,right);pairs.set(right.url,left);
  }
  return pairs;
}

export function savedStories(raw:string|null):MediaItem[]{
  try{
    const rows:unknown=JSON.parse(raw??'[]');
    if(!Array.isArray(rows))return [];
    const seen=new Set<string>();
    const valid:MediaItem[]=[];
    for(const row of rows){
      if(!row||typeof row.url!=='string'||!isNewsUrl(row.url)||seen.has(row.url)||
        typeof row.title!=='string'||!row.title.trim()||typeof row.published_at!=='string'||
        !Number.isFinite(Date.parse(row.published_at)))continue;
      seen.add(row.url);
      valid.push({url:row.url,title:row.title,published_at:row.published_at,kind:'articolo',videoId:null,
        source:publisherName(new URL(row.url).hostname)});
      if(valid.length===100)break;
    }
    return valid;
  }catch{return []}
}
