import {useDesktop,desktopWidth} from '@/components/desktop/layout';
import {router,useLocalSearchParams} from 'expo-router';
import {Studio} from '@/components/media/Studio';
import {showById} from '@/services/club';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowLeftRight, Bookmark, Check, ChevronDown, RefreshCw, WifiOff } from 'lucide-react-native';
import * as WebBrowser from 'expo-web-browser';
import { colors, gradients, typography } from '@/constants/theme';
import { date, useClub } from '@/components/Stadium';
import offline from '@/constants/offline.json';
import { barGap, barHeight } from '@/components/TabPage';
import {Universe} from '@/components/media/Universe';
import { MediaCard } from '@/components/media/MediaCard';
import { VideoModal } from '@/components/media/VideoModal';
import { useMediaFeed } from '@/components/media/useMediaFeed';
import type { MediaFilter, SourceFilter } from '@/services/club';
import {ArticleReader} from '@/components/media/ArticleReader';
import {useNewsShelf} from '@/components/media/useNewsShelf';
import { doubleVoices, isNewsUrl, publisherName, type MediaItem } from '@/lib/media';

const filters = [
  {id:'all', title:'Tutti'},
  {id:'news', title:'Notizie'},
  {id:'video', title:'Video'},
] as const;
const outlets = {all:'Tutte le fonti',NocerinaLive:'NocerinaLive',ForzaNocerina:'ForzaNocerina'};

export default function Media() {
  const desktop=useDesktop();
  const shelf=useNewsShelf();
  const [onlySaved,showSaved]=useState(false);
  const [filter,setFilter] = useState<MediaFilter>('all');
  const [source,setSource]=useState<SourceFilter>('all');
  return <LinearGradient style={s.page} colors={gradients.stadium} locations={[0,0.27,0.56]}>
    <SafeAreaView style={[s.frame,desktop&&{maxWidth:desktopWidth,paddingHorizontal:9,paddingTop:10}]} edges={['top','left','right']}>
      <Feed key={source+filter} source={source} choose={setSource} filter={filter} select={setFilter}
        shelf={shelf} onlySaved={onlySaved} showSaved={showSaved}/>
    </SafeAreaView>
  </LinearGradient>;
}

function Feed({filter,select,source,choose,shelf,onlySaved,showSaved}:{
  shelf:ReturnType<typeof useNewsShelf>;onlySaved:boolean;showSaved:(active:boolean)=>void;
  filter:MediaFilter;select:(filter:MediaFilter)=>void;
  source:SourceFilter;choose:(source:SourceFilter)=>void;
}) {
  const [choosing,setChoosing]=useState(false);
  const desktop=useDesktop();
  const compact=useWindowDimensions().width<390;
  const {shows}=useClub();
  const live=onlySaved||filter==='news'?[]:shows.filter(s=>source==='all'||s.station===source);
  const {videoId}=useLocalSearchParams<{videoId?:string}>();
  const {bottom} = useSafeAreaInsets();
  const {items,loading,request,more,failedPage,local,stale} = useMediaFeed(filter,source);
  const [video,setVideo] = useState<MediaItem | null>(null);
  const [openError,setOpenError] = useState(false);
  useEffect(()=>{
    if(typeof videoId!=='string'||!videoId)return;
    let cancelled=false;
    void showById(videoId).then(item=>{
      if(cancelled)return;
      if(item)setVideo(item);else setOpenError(true);
    }).catch(()=>{if(!cancelled)setOpenError(true)}).finally(()=>{
      if(!cancelled)router.setParams({videoId:undefined});
    });
    return ()=>{cancelled=true};
  },[videoId]);
  const [reading,read]=useState<{story:MediaItem;other?:MediaItem}>();
  const stories=onlySaved?shelf.saved:items;
  const pairs=useMemo(()=>doubleVoices(stories),[stories]);
  const stored=useMemo(()=>new Set(shelf.saved.map(i=>i.url)),[shelf.saved]);
  const open = useCallback(async (item: MediaItem) => {
    setOpenError(false);
    if (item.videoId) { setVideo(item); return; }
    if (!isNewsUrl(item.url)) return;
    if(Platform.OS!=='web'){
      read({story:item,other:pairs.get(item.url)});
      return;
    }
    try {
      await WebBrowser.openBrowserAsync(item.url,{
        toolbarColor:'#171418', controlsColor:'#F7D685', showTitle:true, createTask:false,
        dismissButtonStyle:'close',enableBarCollapsing:true,
        windowFeatures:{noopener:true,noreferrer:true},
      });
    } catch { setOpenError(true); }
  },[pairs]);
  const refresh = useCallback(()=>{
    setOpenError(false);
    void request('pull');
  },[request]);
  const visible=useMemo(()=>{
    const grouped=new Set<string>();
    return stories.filter(item=>{
      if(grouped.has(item.url))return false;
      const other=pairs.get(item.url);
      if(other)grouped.add(other.url);
      return true;
    });
  },[stories,pairs]);
  const paired=!onlySaved&&source==='all' && !!visible[0] && !!visible[1] &&
    !pairs.has(visible[0].url)&&publisherName(visible[0].source)!==publisherName(visible[1].source);
  const render = useCallback(({item,index}:{item:MediaItem;index:number})=>{
    const other=pairs.get(item.url);
    const card=(article:MediaItem)=><MediaCard key={article.url} item={article}
      marked={stored.has(article.url)} toggle={shelf.toggle} featured={!other&&(desktop||paired&&index<2)} onOpen={open}/>;
    return <View style={desktop?{width:'50%',paddingHorizontal:6,paddingBottom:6}:undefined}>
      {!desktop&&paired&&index===0&&<Text style={s.kicker}>Ultime dalle testate</Text>}
      {!desktop&&paired&&index===2&&<Text style={[s.kicker,{marginTop:12,marginBottom:0}]}>Altri aggiornamenti</Text>}
      {other?<LinearGradient colors={['#421420','#21171D','#241D18']} style={s.double}>
        <View style={s.row}><ArrowLeftRight size={17} color="#FFCE88"/>
          <Text style={{color:'#FFCE88',fontWeight:'900',letterSpacing:1.6,fontSize:11}}>DOPPIA VOCE</Text>
        </View>
        {card(item)}{card(other)}
      </LinearGradient>:card(item)}
    </View>;
  },[open,paired,desktop,pairs,stored,shelf.toggle]);

  return <>
    <View style={s.header}>
      <View style={s.row}>
        <Text style={[s.title,compact&&{fontSize:24}]} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">{onlySaved?'Salvati':'Media'}</Text>
        {!onlySaved&&<Pressable onPress={()=>setChoosing(!choosing)} accessibilityRole="button"
          accessibilityLabel={'Filtra per testata, '+outlets[source]} accessibilityState={{expanded:choosing}} style={s.source}>
          <Text style={[s.caption,{flexShrink:1},source!=='all'&&s.gold]} numberOfLines={1} adjustsFontSizeToFit>{compact?source==='all'?'Fonti':source==='ForzaNocerina'?'FN':'NLive':outlets[source]}</Text>
          <ChevronDown size={16} color="#FFE0AE"/>
        </Pressable>}
        <Pressable onPress={()=>{setChoosing(false);showSaved(!onlySaved)}} accessibilityRole="button"
          accessibilityLabel={onlySaved?'Torna a Media':'Articoli salvati'} accessibilityState={{selected:onlySaved}}
          style={[s.refresh,onlySaved&&{backgroundColor:'#533321',borderColor:'#FFC26D'}]}>
          <Bookmark size={18} color="#FFDA97" fill={onlySaved?'#FFDA97':'transparent'}/>
        </Pressable>
        {!onlySaved&&<Pressable onPress={refresh} accessibilityRole="button" accessibilityLabel="Aggiorna i contenuti"
          disabled={loading==='pull'} style={s.refresh}>
          {loading==='pull' ? <ActivityIndicator color="white"/> : <RefreshCw size={19} color="white"/>}
        </Pressable>}
      </View>
      {choosing&&<View style={s.menu}>
        {(Object.keys(outlets) as SourceFilter[]).map(name=>
          <Pressable key={name} onPress={()=>{setChoosing(false);choose(name)}} accessibilityRole="button"
            accessibilityState={{selected:source===name}} style={s.option}>
            <Text style={[s.caption,source===name&&s.gold]}>{outlets[name]}</Text>
            {source===name&&<Check size={17} color="#FFD68E"/>}
          </Pressable>)}
      </View>}
      {onlySaved?<Pressable accessibilityRole="button" onPress={()=>showSaved(false)} style={[s.row,{minHeight:44}]}>
        <Text style={s.gold}>‹  Torna alla rassegna</Text>
        <Text style={s.note}>·  {shelf.saved.length} su 100</Text>
      </Pressable>:<View style={[s.pill,desktop&&{width:480}]} accessibilityRole="tablist">
        {filters.map(option=>{
          const selected=filter===option.id;
          return <Pressable key={option.id} accessibilityRole="tab" accessibilityState={{selected}}
            onPress={()=>{setChoosing(false);select(option.id)}} style={[s.choice,selected&&s.chosen]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76}
              style={[s.caption,selected&&s.white]}>{option.title}</Text>
          </Pressable>;
        })}
      </View>}
      {!!shelf.error&&<Text accessibilityRole="alert" style={s.warning}>{shelf.error}</Text>}
      {!onlySaved&&(local||stale) && <View style={s.row}>
        <WifiOff size={13} color="#CCBDC6"/>
        <Text style={s.note}>{local?'Copia offline · '+date(offline.mediaDate):'Aggiornamento non riuscito. Mostro gli ultimi dati ricevuti.'}</Text>
      </View>}
      {openError && <Text accessibilityRole="alert" style={s.warning}>Contenuto non disponibile. Riprova tra poco.</Text>}
    </View>
    <FlatList key={onlySaved?'saved':desktop?'grid':'list'} numColumns={desktop?2:1} ListHeaderComponent={onlySaved?null:<>
      {!!live.length&&<View style={{marginBottom:12}}><Studio shows={live} open={open}/></View>}
      <Universe/>
    </>} style={s.page} data={live.length?visible.filter(item=>!live.some(show=>item.videoId===show.videoId)):visible} renderItem={render} keyExtractor={item=>item.url}
      initialNumToRender={5} maxToRenderPerBatch={6} windowSize={7}
      contentContainerStyle={[s.list,{paddingBottom:desktop?36:bottom+barHeight+barGap+26}]}
      showsVerticalScrollIndicator={false} alwaysBounceVertical
      refreshControl={onlySaved?undefined:<RefreshControl refreshing={loading==='pull'} onRefresh={refresh}
        colors={[colors.primary]} tintColor="white" progressBackgroundColor="#231E24"/>}
      onEndReachedThreshold={0.65} onEndReached={()=>{
        if (!onlySaved && more && !loading && !failedPage) void request('next');
      }}
      ListEmptyComponent={onlySaved?<View style={[s.empty,{gap:14,alignItems:'center'}]}>
        <Bookmark color="#FFDA97" size={28}/><Text style={s.caption}>La tua rassegna personale</Text>
        <Text style={[s.note,{textAlign:'center'}]}>Tocca il segnalibro di una notizia per ritrovarla qui. Per leggerla serve la connessione.</Text>
      </View>:live.length?null:loading ? <ActivityIndicator color={colors.gold} style={s.empty}/> :
        <Text style={[s.note,s.empty]}>Nessun contenuto in questa sezione.</Text>}
      ListFooterComponent={onlySaved?null:loading==='next' ? <ActivityIndicator color="white" style={s.empty}/> :
        failedPage ? <Pressable onPress={()=>request('next')} accessibilityRole="button" style={s.empty}>
          <Text style={s.warning}>Riprova a caricare altri contenuti</Text>
        </Pressable> : null}
    />
    {reading&&<ArticleReader {...reading} {...shelf} close={()=>read(undefined)}/>}
    {video && <VideoModal key={video.videoId} item={video} onClose={()=>setVideo(null)}/>}
  </>;
}


const s = StyleSheet.create({
  page:{flex:1},
  double:{borderColor:'#954453',borderWidth:1,borderRadius:19,paddingHorizontal:10,paddingTop:14,marginBottom:10,overflow:'hidden'},
  frame:{flex:1,width:'100%',alignSelf:'center',maxWidth:570},
  header:{paddingHorizontal:15,paddingTop:12,paddingBottom:13,gap:12},
  row:{flexDirection:'row',alignItems:'center',gap:8},
  title:{...typography.display,flex:1,color:'white',fontSize:31,paddingRight:4},
  source:{flexDirection:'row',gap:5,alignItems:'center',paddingHorizontal:12,minHeight:44,maxWidth:'45%',backgroundColor:'#21141BC9',borderRadius:22,borderWidth:1,borderColor:'#FFFFFF22'},
  gold:{color:'#FFD68E'},
  menu:{backgroundColor:'#231920',borderRadius:16,paddingHorizontal:15,borderWidth:1,borderColor:'#FFFFFF20'},
  option:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  kicker:{fontSize:11,fontWeight:'800',letterSpacing:1.5,textTransform:'uppercase',color:'#C4AEB7',marginBottom:9,marginLeft:5},
  refresh:{height:44,width:44,borderRadius:22,borderWidth:1,borderColor:'#FFFFFF29',backgroundColor:'#FFFFFF0C',
    alignItems:'center',justifyContent:'center'},
  pill:{flexDirection:'row',borderRadius:32,backgroundColor:'#120F14DB',borderWidth:1,borderColor:'#FFFFFF21',padding:4},
  choice:{flex:1,minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:24,paddingHorizontal:3},
  chosen:{backgroundColor:colors.primary},
  caption:{fontSize:14,fontWeight:'700',color:'#D2C7CE'},
  white:{color:'white'},
  list:{paddingHorizontal:15,paddingTop:2},
  note:{fontSize:12,lineHeight:17,color:'#CCBDC6',flexShrink:1},
  warning:{fontSize:13,color:'#FFD687',textAlign:'center'},
  empty:{textAlign:'center',paddingVertical:28},
});
