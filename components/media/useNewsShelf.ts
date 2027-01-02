import AsyncStorage from '@react-native-async-storage/async-storage';
import {useCallback,useEffect,useRef,useState} from 'react';
import {savedStories,type MediaItem} from '@/lib/media';

const key='molosso.news.saved.v1';
export function useNewsShelf(){
  const [saved,set]=useState<MediaItem[]>([]);
  const [error,warn]=useState('');
  const pending=useRef(Promise.resolve());
  const current=useRef<MediaItem[]>([]);
  useEffect(()=>{
    let active=true;
    pending.current=AsyncStorage.getItem(key).then(raw=>{
      if(active)set(current.current=savedStories(raw));
    }).catch(()=>{if(active)warn('Non riesco ad aprire i salvati.')});
    return ()=>{active=false};
  },[]);
  const toggle=useCallback((item:MediaItem)=>{
    pending.current=pending.current.then(async()=>{
      const rows=current.current;
      const next=rows.some(i=>i.url===item.url)?rows.filter(i=>i.url!==item.url):
        savedStories(JSON.stringify([item,...rows]));
      if(rows.length===100&&next.length===100){warn('Hai salvato 100 articoli. Rimuovine uno per continuare.');return}
      await AsyncStorage.setItem(key,JSON.stringify(next));
      set(current.current=next);
      warn('');
    }).catch(()=>warn('Salvataggio non riuscito. Riprova.'));
  },[]);
  return {saved,toggle,error};
}
