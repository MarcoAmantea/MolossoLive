import {useCallback,useState} from 'react';
import {Text} from 'react-native';
import {TabPage} from '@/components/TabPage';
import {s,useClub} from '@/components/Stadium';
import {RadioCard,RadioDock} from '@/components/live/Radio';
import {featuredMatch,radioStations} from '@/lib/matchday';
import {useVisibleEffect} from '@/lib/useVisibleEffect';

export default function WidgetRadio(){
  const {data,calendarLoading,fallbackKeys}=useClub();
  const [now,tick]=useState(Date.now);
  const [id,listen]=useState('');
  useVisibleEffect(useCallback(()=>{
    tick(Date.now());
    const timer=setInterval(()=>tick(Date.now()),15000);
    return ()=>{clearInterval(timer);listen('')};
  },[]));
  const game=featuredMatch(data.matches,now);
  const streams=fallbackKeys.includes('matches')?[]:radioStations(fallbackKeys.includes('articles')?[]:data.articles,now,game);
  const playing=streams.find(item=>item.id===id);
  return <TabPage title="Radiocronaca" back compact>
    {calendarLoading?<Text style={s.meta}>Verifico le dirette…</Text>:playing?
      <RadioDock key={id} stream={playing} alternate={streams.find(item=>item.id!==id)} onListen={listen} close={()=>listen('')}/>
      :<RadioCard streams={streams} onListen={listen}/>}
  </TabPage>;
}
