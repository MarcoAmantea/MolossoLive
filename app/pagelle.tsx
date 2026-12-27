import {useDesktop,Column,Columns} from '@/components/desktop/layout';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { s, Score, useClub } from '@/components/Stadium';
import { TabPage } from '@/components/TabPage';
import { RatingBoard } from '@/components/RatingBoard';
import { finishedGames } from '@/lib/matchday';
import { seasonRoster } from '@/lib/ratings';
import offline from '@/constants/offline.json';
import { colors } from '@/constants/theme';

export default function Pagelle() {
  const {data, fallbackKeys, update, error} = useClub();
  const [history, setHistory] = useState(false);
  const [lastOnline,setLastOnline] = useState<typeof data>();
  const missing = fallbackKeys.includes('matches') || fallbackKeys.includes('players');
  useEffect(()=>{
    if (!missing) setLastOnline(data);
  },[data,missing]);
  // Keep the mounted ballot and its player IDs through a failed periodic refresh.
  const source = missing && lastOnline ? lastOnline : data;
  const [game, ...past] = finishedGames(source.matches);
  const team = useMemo(()=>game ? seasonRoster(game,source.players) : [],[game,source.players]);
  const local = (missing && !lastOnline) || !team.length;
  const roster = useMemo(()=>team.length || !game ? team : seasonRoster(game,offline.players),[team,game]);
  const desktop=useDesktop();
  return <TabPage wide={!!past.length} title="Pagelle" back>
    <Columns><Column weight={1.35}>
    {missing && !!error && <Pressable onPress={update} accessibilityRole="button"><Text style={s.gold}>
      {lastOnline ? 'Ultimi dati disponibili. Tocca per aggiornare.' : error}
    </Text></Pressable>}
    {game&&<Pressable style={s.line} accessibilityRole="button" onPress={()=>router.push({pathname:'/gazzetta',params:{id:game.id}})}><Text style={s.gold}>Gazzetta del Molosso  ›</Text></Pressable>}
    {game ? <RatingBoard key={game.id+String(local)} game={game} roster={roster} local={local}/>
      : <Text style={s.body}>Le pagelle apriranno al termine della prima partita.</Text>}
    </Column>
    {!!past.length && <Column><View style={s.card}>
      <Pressable style={s.row} onPress={()=>setHistory(!history)} disabled={desktop} accessibilityRole={desktop?"header":"button"} accessibilityState={{expanded:desktop||history}}>
        <Text style={[s.flex,s.label]}>Partite precedenti</Text>
        {!desktop&&(history ? <ChevronUp color={colors.gold}/> : <ChevronDown color={colors.gold}/>)}
      </Pressable>
      {(desktop||history) && past.map(item=><Pressable key={item.id} accessibilityRole="button" style={s.line}
        onPress={()=>router.push({pathname:'/partita',params:{id:item.id}})}>
        <Score game={item}/><Text style={s.gold}>Apri pagelle ›</Text>
      </Pressable>)}
    </View></Column>}
    </Columns>
  </TabPage>;
}
