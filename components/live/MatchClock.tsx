import { useEffect, useState } from 'react';
import { AppState, Text, type StyleProp, type TextStyle } from 'react-native';
import { matchClock } from '@/lib/matchday';
import type { Match } from '@/services/club';

export function MatchClock({game,style}:{game:Match;style?:StyleProp<TextStyle>}){
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const tick=()=>setNow(Date.now());
    tick();
    if(game.status!=='live')return;
    let timer:ReturnType<typeof setInterval>|undefined;
    function resume(active:boolean){
      clearInterval(timer);
      if(active){tick();timer=setInterval(tick,1000)}
    }
    resume(AppState.currentState!=='background');
    const listener=AppState.addEventListener('change',state=>resume(state==='active'));
    return ()=>{clearInterval(timer);listener.remove()};
  },[game.id,game.status]);
  const value=matchClock(game,now);
  return <Text style={[style,{fontVariant:['tabular-nums'],textAlign:'center'}]} numberOfLines={2}
    adjustsFontSizeToFit minimumFontScale={0.75} accessibilityLabel={value.replace('≈','stima ')}>{value}</Text>;
}
