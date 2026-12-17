import { useCallback, useMemo, useState } from 'react';
import {useVisibleEffect} from '@/lib/useVisibleEffect';

import AsyncStorage from '@react-native-async-storage/async-storage';
import archived from '@/constants/lineups.json';
import type { Match, Player } from '@/services/club';
import { readReport, resolveLineup, type Post, type Report } from './lineups';

const archive:Record<string,Report> = archived;
export const feeds=['https://www.forzanocerina.it','https://www.nocerinalive.it','https://calciowebpuglia.it'];

export async function search(host:string,game:Match,roster:Player[],signal:AbortSignal) {
  const day=game.kickoff.slice(0,10);
  const end=new Date(Date.parse(day)+3*86400000).toISOString().slice(0,10);
  const url=host+'/wp-json/wp/v2/posts?after='+day+'T00:00:00&before='+end+
    'T00:00:00&per_page=30&search=nocerina&_fields=link,date,content';
  const response=await fetch(url,{signal});
  if(!response.ok)return;
  const posts:Post[]=await response.json();
  if(!Array.isArray(posts))return;
  return posts.flatMap(post=>{
    if(!post?.link?.startsWith(host+'/') || !post.content?.rendered || !post.date)return [];
    return readReport(post,game,roster)??[];
  }).sort((a,b)=>b.subs.length-a.subs.length)[0];
}

export function useLineup(game:Match,roster:Player[],local:boolean) {
  const cacheKey=game.status!=='finished'?'starting.v1.'+game.id:'lineup.v1.'+game.id;
  const [report,setReport]=useState<Report|undefined>(archive[game.id]);
  const [loading,setLoading]=useState(!report);
  const [retry,setRetry]=useState(0);
  const lineup=useMemo(()=>resolveLineup(report,roster),[report,roster]);
  useVisibleEffect(useCallback(()=>{
    if(lineup || !roster.length){
      setLoading(false);
      return;
    }
    let active=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),9000);
    async function load(){
      try {
        const saved=await AsyncStorage.getItem(cacheKey).catch(()=>null);
        if(!active)return;
        if(saved){
          try {
            const parsed=JSON.parse(saved);
            if(resolveLineup(parsed,roster)){setReport(parsed);return}
          } catch { /* Re-fetch invalid cache entries. */ }
        }
        if(local||game.status==='scheduled'&&Date.parse(game.kickoff)-Date.now()>4*3600000)return;
        const results=await Promise.all(feeds.map(host=>search(host,game,roster,controller.signal).catch(()=>undefined)));
        const best=results.filter((r):r is Report=>!!r).sort((a,b)=>b.subs.length-a.subs.length)[0];
        if(active && best){
          setReport(best);
          void AsyncStorage.setItem(cacheKey,JSON.stringify(best)).catch(()=>undefined);
        }
      } finally {
        clearTimeout(timeout);
        if(active)setLoading(false);
      }
    }
    void load();
    return ()=>{active=false;controller.abort();clearTimeout(timeout)};
  },[cacheKey,game,roster,local,lineup,retry]));
  return {lineup,loading,reload:()=>{setLoading(true);setRetry(v=>v+1)}};
}
