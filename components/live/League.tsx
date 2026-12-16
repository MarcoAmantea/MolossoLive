import { TeamBadge } from '../TeamBadge';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronDown, ChevronUp, Trophy } from 'lucide-react-native';
import { colors, typography } from '@/constants/theme';
import { isClub, zone } from '@/lib/matchday';
import type { Team } from '@/services/club';

const palette = {
  Promozione:'#70DB98', Playoff:'#5EB7FF', Playout:'#FFB34F', Retrocessione:'#FF4967',
};

export function League({ teams,expanded=true,toggle }: { teams: Team[];expanded?:boolean;toggle?:()=>void }) {
  const Arrow=expanded?ChevronUp:ChevronDown;
  const {width,fontScale}=useWindowDimensions();
  const narrow=width<370 || fontScale>1.18;
  const season=teams[0]?.season;
  const team=teams.find(t=>isClub(t.team));
  return <View style={t.box}>
    <Pressable style={t.heading} disabled={!toggle} accessibilityRole={toggle?"button":"header"} accessibilityState={toggle?{expanded}:undefined} onPress={toggle}>
      <Trophy size={20} color={colors.gold} />
      <Text accessibilityRole="header" style={t.title}>Classifica</Text>
      {team && <Text style={t.rank}>{team.position}ª · {team.points} pt</Text>}
      {toggle&&<Arrow size={19} color="white"/>}
    </Pressable>
    {expanded&&<>
    <Text style={t.subtitle}>Serie D · Girone H{season?'  /  '+season+'–'+String(season+1).slice(-2):''}</Text>
    <View style={t.legend}>
      {Object.entries(palette).map(([name,color])=><View key={name} style={t.key}>
        <View style={[t.dot,{backgroundColor:color}]}/><Text style={t.small}>{name}</Text>
      </View>)}
    </View>
    <View style={[t.row,t.head]}>
      <Text style={[t.small,t.position]}>#</Text>
      <Text style={[t.small,t.name]}>Squadra</Text>
      {['G','V','N','P','DR','Pt'].map((key,i)=><Text key={key} style={[t.small,t.stat,narrow&&t.tight,i>=4&&t.wide]}>{key}</Text>)}
    </View>
    {teams.map(row=>{
      const group=zone(row.position,teams.length);
      const mine=isClub(row.team);
      return <LinearGradient key={row.team} start={{x:0,y:0}} end={{x:1,y:0}}
        colors={mine?['#951831','#491420','#1A1014']:['transparent','transparent','transparent']}
        accessible accessibilityLabel={row.position+'ª '+row.team+', '+row.points+' punti. '+row.played+' gare. '+
          (row.won!=null?row.won+' vittorie, '+row.drawn+' pareggi, '+row.lost+' sconfitte. ':'')+
          'Differenza reti '+row.difference+'. '+(group??'')}
        style={[t.row,mine&&t.club]}>
        {group && <View style={[t.marker,mine&&{left:-3}, {backgroundColor:palette[group]}]}/>}
        <Text style={[t.number,t.position,mine&&t.strong]}>{row.position}</Text>
        <View style={[t.name,{flexDirection:'row',alignItems:'center',gap:4}]}>
          <TeamBadge name={row.team} size={narrow?17:20}/>
          <Text numberOfLines={2} adjustsFontSizeToFit style={[t.number,t.team,mine&&t.strong,{flex:1}]}>{row.team}</Text>
        </View>
        {[row.played,row.won,row.drawn,row.lost,row.difference>0?'+'+row.difference:row.difference,row.points].map((n,i)=>
          <Text key={i} style={[t.number,t.stat,narrow&&t.tight,i>=4&&t.wide,(mine||i===5)&&t.strong]}>{n??'–'}</Text>)}
      </LinearGradient>
    })}
    <Text style={t.footer}>Gare · Vittorie · Pareggi · Sconfitte · Diff. reti · Punti</Text>
    </>}
  </View>;
}

const t=StyleSheet.create({
  box:{backgroundColor:'#151519',borderRadius:17,overflow:'hidden',borderWidth:1,borderColor:'#FFFFFF16'},
  heading:{flexDirection:'row',alignItems:'center',gap:9,padding:14},
  title:{...typography.label,color:'white',flex:1},
  rank:{color:'#FFADB5',fontWeight:'800',fontSize:13},
  subtitle:{paddingHorizontal:15,color:'#BBB6BE',fontSize:13},
  legend:{flexDirection:'row',flexWrap:'wrap',gap:10,padding:14},
  key:{flexDirection:'row',gap:4,alignItems:'center'},
  dot:{width:6,height:6,borderRadius:3},
  small:{fontSize:11,color:'#C2BDC7',fontWeight:'600'},
  row:{flexDirection:'row',alignItems:'center',paddingHorizontal:7,paddingVertical:11,minHeight:42,borderTopWidth:StyleSheet.hairlineWidth,borderColor:'#FFFFFF18'},
  head:{backgroundColor:'#FFFFFF06',minHeight:32,paddingVertical:8},
  position:{textAlign:'center',width:26},
  name:{flex:1,paddingHorizontal:3},
  number:{fontVariant:['tabular-nums'],fontSize:12,color:'#C9C4CC'},
  team:{fontWeight:'600',color:'#F0EDF1',fontSize:13},
  stat:{width:23,textAlign:'center'},
  tight:{width:17},
  wide:{width:26},
  strong:{color:'white',fontWeight:'900'},
  marker:{position:'absolute',left:0,top:6,bottom:6,width:3,borderRadius:2},
  club:{borderLeftWidth:3,borderLeftColor:'#FF405C',paddingLeft:4},
  footer:{padding:14,fontSize:11,color:'#C2BDC7'},
});
