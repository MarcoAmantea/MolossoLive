import {useVisibleEffect} from '@/lib/useVisibleEffect';
import { useCallback, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { matchClock } from '@/lib/matchday';
import type { Match } from '@/services/club';

export function MatchClock({game,style}:{game:Match;style?:StyleProp<TextStyle>}){
  const [now,setNow]=useState(Date.now);
  const stopped=game.desk?.clock?.phase==='break'||(!game.desk?.clock&&game.commentary?.status==='live'&&
    (game.commentary?.phase==='break'||game.commentary?.phase==='end'));
  useVisibleEffect(useCallback(()=>{
    const tick=()=>setNow(Date.now());
    tick();
    const deadline=Date.parse(game.kickoff)+3600000;
    const pending=game.status==='scheduled'&&Date.now()<deadline;
    if((game.status!=='live'&&!pending)||stopped)return;
    const timer=setInterval(()=>{
      tick();
      if(pending&&Date.now()>=deadline)clearInterval(timer);
    },1000);
    return ()=>clearInterval(timer);
  },[game.id,game.status,game.kickoff,stopped]));
  const value=matchClock(game,now);
  return <Text style={[style,{fontVariant:['tabular-nums'],textAlign:'center'}]} numberOfLines={2}
    adjustsFontSizeToFit minimumFontScale={0.75} accessibilityLabel={value.replace('≈','stima ')}>{value}</Text>;
}
