import {useEffect,useState} from 'react';
import {ActivityIndicator,Image,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {Check,ChevronRight,Heart,LayoutGrid,ListOrdered,Plus,Quote,RectangleHorizontal} from 'lucide-react-native';
import {TabPage} from '@/components/TabPage';
import {s} from '@/components/Stadium';
import {changeTheme,pinWidget,previewWidget,widgetTheme} from '@/lib/widget';

const widgets=[
  {name:'Matchday Premium',size:'4 × 2',icon:LayoutGrid,detail:'Dal conto alla rovescia all’ultimo gol. Tocca il risultato per la cronaca.'},
  {name:'Cuore Molosso',size:'2 × 2',icon:Heart,detail:'Lo scudo della Nocerina, il tempo al via e il punteggio.'},
  {name:'Live Strip',size:'4 × 1',icon:RectangleHorizontal,detail:'Stemmi e risultato in una sola riga.'},
  {name:'La nostra classifica',size:'4 × 2',icon:ListOrdered,detail:'Le squadre vicine in classifica e le ultime cinque gare di campionato.'},
  {name:'Identità Rossonera',size:'4 × 2',icon:Quote,detail:'Ogni giorno una frase diversa, con la prossima gara o il risultato.'},
];
const themes=['Rossonero','OLED Black','Heritage 1910'];
const gold='#FFDB91';

export default function WidgetGallery(){
  const [selected,select]=useState(0);
  const [theme,setTheme]=useState<number>();
  const [preview,setPreview]=useState<string>();
  const [busy,wait]=useState(false);
  const [message,tell]=useState('');
  const current=widgets[selected]!;
  const iphone=Platform.OS==='ios';
  useEffect(()=>{
    let active=true;
    widgetTheme().catch(()=>0).then(t=>{if(active)setTheme(t)});
    return ()=>{active=false};
  },[]);
  useEffect(()=>{
    if(theme==null||iphone)return;
    let active=true;
    setPreview(undefined);
    previewWidget(selected,theme).then(uri=>{if(active)setPreview(uri??'')})
      .catch(()=>{if(active)setPreview('')});
    return ()=>{active=false};
  },[selected,theme,iphone]);
  async function apply(index:number){
    wait(true);
    try{
      if(!await changeTheme(index))throw Error();
      setTheme(index);
      tell('');
    }catch{tell('Tema non disponibile su questo dispositivo.')}
    finally{wait(false)}
  }
  async function pin(){
    wait(true);
    const ok=await pinWidget(selected);
    tell(ok?'Conferma l’aggiunta nella schermata Android.':'Tieni premuta la Home, scegli Widget e cerca MolossoLive.');
    wait(false);
  }
  if(Platform.OS==='web')return <TabPage title="Widget" back><Text style={s.body}>Disponibili nelle app per iPhone e Android.</Text></TabPage>;
  return <TabPage title="La tua Home" compact back>
    {iphone?<View style={c.stage}>
      <Text style={c.overline}>{current.name}</Text>
      <Text style={c.description}>{selected===2?'Punteggio e stemmi nel formato medio di iPhone.':current.detail}</Text>
      <Text style={s.meta}>Tieni premuta la schermata Home, tocca Modifica e poi Aggiungi widget. Cerca MolossoLive e scorri fino a {current.name}.</Text>
    </View>:<>
    <View style={c.stage}>
      <Text style={c.overline}>ANTEPRIMA  ·  DATI DI ESEMPIO</Text>
      <View style={c.canvas}>
        {preview===undefined?<ActivityIndicator color={gold}/>:preview?
          <Image source={{uri:preview}} resizeMode="contain" accessibilityLabel={current.name}
            style={{width:'100%',height:156}}/>:<Text style={s.meta}>Anteprima nel selettore Widget di Android.</Text>}
      </View>
      <Text style={c.description}>{current.detail}</Text>
    </View>
    <Pressable onPress={pin} disabled={busy} accessibilityRole="button" style={({pressed})=>[c.pin,pressed&&{opacity:.7}]}>
      <Plus size={19} color="#2B0D12"/><Text style={c.pinText}>Aggiungi alla Home</Text>
    </Pressable></>}
    {!!message&&<Text accessibilityLiveRegion="polite" style={s.meta}>{message}</Text>}
    <View style={c.list}>{widgets.map(({name,icon:Icon,size},i)=>{
      const active=selected===i;
      return <Pressable key={name} onPress={()=>{select(i);tell('')}} disabled={busy} accessibilityRole="button"
        accessibilityState={{selected:active}} style={[c.row,active&&c.active]}>
        <Icon size={18} color={active?gold:'#F18A9D'}/>
        <Text style={[s.label,{flex:1}]}>{name}</Text><Text style={s.meta}>{iphone?(i===1?'Piccolo':'Medio'):size}</Text>
        {active?<Check size={18} color={gold}/>:<ChevronRight size={18} color="#B5A9B2"/>}
      </Pressable>;
    })}</View>
    <Text style={s.label}>Tema per tutti i widget</Text>
    <View style={c.themes}>{themes.map((name,i)=><Pressable key={name} accessibilityRole="button"
      accessibilityState={{selected:theme===i}} onPress={()=>apply(i)} disabled={busy||theme==null}
      style={[c.theme,{backgroundColor:['#72132B','#000','#382415'][i],borderColor:theme===i?gold:'#655660'}]}>
      <Text style={c.themeText}>{name}</Text>
    </Pressable>)}</View>
    <Text style={s.meta}>{iphone?'iOS decide quando aggiornare i widget. Per i gol attiva le notifiche della partita.':'Il tempo con ≈ è stimato. Per aggiornamenti più rapidi abilita gli avvisi di partita.'}</Text>
  </TabPage>;
}

const c=StyleSheet.create({
 stage:{backgroundColor:'#171217',padding:12,borderRadius:22,gap:9,borderColor:'#FFFFFF20',borderWidth:1},
 overline:{color:gold,fontSize:10,letterSpacing:1.6,fontWeight:'800',textAlign:'center'},
 canvas:{height:156,alignItems:'center',justifyContent:'center'},
 description:{fontSize:13,lineHeight:19,color:'#F0E3E6',textAlign:'center'},
 pin:{backgroundColor:gold,borderRadius:16,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,minHeight:48},
 pinText:{color:'#2B0D12',fontWeight:'900',fontSize:16},
 list:{borderRadius:18,overflow:'hidden',gap:2},
 row:{flexDirection:'row',gap:10,alignItems:'center',backgroundColor:'#21191F',padding:12,minHeight:48},
 active:{backgroundColor:'#67162A'},
 themes:{flexDirection:'row',gap:6,flexWrap:'wrap'},
 theme:{flex:1,minWidth:83,borderRadius:14,minHeight:48,borderWidth:1.5,justifyContent:'center',paddingHorizontal:4},
 themeText:{textAlign:'center',fontWeight:'700',fontSize:12,color:'#FFF'},
});
