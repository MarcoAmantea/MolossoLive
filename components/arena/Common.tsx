import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Trophy } from 'lucide-react-native';
import type { ArenaAction,ArenaState,Rank } from '@/lib/arena';
import { s } from '../Stadium';
export type ArenaProps={data:ArenaState;busy:boolean;run:(action:ArenaAction,args?:object)=>Promise<ArenaState|undefined>};
export function Action({children,onPress,disabled=false,secondary=false}:{children:string;onPress:()=>void;disabled?:boolean;secondary?:boolean}){
  return <Pressable onPress={onPress} accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}}
    style={({pressed})=>({opacity:disabled?0.48:pressed?0.75:1})}>
    <LinearGradient colors={secondary?['#32252D','#231A21']:['#F72444','#B4062C']} style={a.action}>
      <Text style={s.label}>{children}</Text>
    </LinearGradient>
  </Pressable>
}
export function Ranking({rows,me,title,challenge}:{rows:Rank[];me:string;title:string;challenge?:(id:string)=>void}){
  return <View style={a.panel}>
    <View style={s.row}><Trophy color={gold} size={19}/><Text style={a.heading}>{title}</Text></View>
    {!!challenge&&!!rows.length&&<View style={[s.row,{alignItems:'flex-end',justifyContent:'center',paddingTop:10}]}>
      {[1,0,2].map(n=>{
        const r=rows[n];if(!r)return null;
        return <View style={[s.flex,{alignItems:'center',gap:6}]} key={r.player}>
          <Text style={{fontSize:25}}>{['🥇','🥈','🥉'][r.pos-1]}</Text>
          <Text style={s.label} numberOfLines={1} adjustsFontSizeToFit>{r.player===me?'Tu':r.name}</Text>
          <LinearGradient colors={r.pos===1?['#89531C','#3B211E']:['#46353D','#2B202A']} style={{height:96-16*r.pos,width:'100%',borderTopLeftRadius:10,borderTopRightRadius:10,alignItems:'center',paddingTop:9}}>
            <Text style={a.gold}>{r.score} gol</Text>
          </LinearGradient>
        </View>
      })}
    </View>}
    {!rows.length&&<Text style={a.sub}>La classifica si apre con i primi risultati.</Text>}
    {rows.map(r=><View key={r.player} style={[s.row,a.entry,r.player===me&&{backgroundColor:'#741528'}]}>
      <Text style={a.gold}>{r.pos}°</Text><Text style={[s.label,s.flex]} numberOfLines={1}>{r.player===me?'Tu':r.name}</Text>
      {!!challenge&&r.player!==me&&<Pressable onPress={()=>challenge(r.player)} accessibilityRole="button" style={a.chip}><Text style={a.gold}>Sfida</Text></Pressable>}
      <Text style={s.label}>{r.score} {challenge?'gol':'pt'}</Text>
    </View>)}
  </View>
}
export const gold='#FFD18C';
export const a=StyleSheet.create({
  panel:{borderRadius:20,borderWidth:1,borderColor:'#FFFFFF20',backgroundColor:'#1C181E',padding:15,gap:12},
  action:{borderRadius:15,minHeight:48,paddingHorizontal:14,justifyContent:'center',alignItems:'center'},
  heading:{fontSize:18,letterSpacing:-.4,fontWeight:'900',color:'white',flexShrink:1},
  gold:{fontSize:13,fontWeight:'800',color:gold},sub:{color:'#D0C6CE',fontSize:13,lineHeight:19},
  chip:{backgroundColor:'#FFFFFF0F',borderRadius:12,paddingVertical:10,paddingHorizontal:12},
  entry:{borderRadius:11,padding:8,minHeight:41,backgroundColor:'#100E12'},
  kicker:{color:gold,fontSize:11,fontWeight:'900',letterSpacing:1.4,textTransform:'uppercase'},
});
