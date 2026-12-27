import {useDesktop,desktopWidth} from '@/components/desktop/layout';
import {router,useLocalSearchParams} from 'expo-router';
import {Studio} from '@/components/media/Studio';
import {showById} from '@/services/club';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, ChevronDown, RefreshCw, WifiOff } from 'lucide-react-native';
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
import { isNewsUrl, publisherName, type MediaItem } from '@/lib/media';

const filters = [
  {id:'all', title:'Tutti'},
  {id:'news', title:'Notizie'},
  {id:'video', title:'Video'},
] as const;
const outlets = {all:'Tutte le fonti',NocerinaLive:'NocerinaLive',ForzaNocerina:'ForzaNocerina'};

export default function Media() {
  const desktop=useDesktop();
  const [filter,setFilter] = useState<MediaFilter>('all');
  const [source,setSource]=useState<SourceFilter>('all');
  return <LinearGradient style={s.page} colors={gradients.stadium} locations={[0,0.27,0.56]}>
    <SafeAreaView style={[s.frame,desktop&&{maxWidth:desktopWidth,paddingHorizontal:9,paddingTop:10}]} edges={['top','left','right']}>
      <Feed key={source+filter} source={source} choose={setSource} filter={filter} select={setFilter}/>
    </SafeAreaView>
  </LinearGradient>;
}

function Feed({filter,select,source,choose}:{
  filter:MediaFilter;select:(filter:MediaFilter)=>void;
  source:SourceFilter;choose:(source:SourceFilter)=>void;
}) {
  const [choosing,setChoosing]=useState(false);
  const desktop=useDesktop();
  const {shows}=useClub();
  const live=filter==='news'?[]:shows.filter(s=>source==='all'||s.station===source);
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
  const opening = useRef(false);
  const open = useCallback(async (item: MediaItem) => {
    setOpenError(false);
    if (item.videoId) { setVideo(item); return; }
    if (opening.current || !isNewsUrl(item.url)) return;
    opening.current = true;
    try {
      await WebBrowser.openBrowserAsync(item.url,{
        toolbarColor:'#171418', controlsColor:'#F7D685', showTitle:true, createTask:false,
        dismissButtonStyle:'close',enableBarCollapsing:true,
        windowFeatures:{noopener:true,noreferrer:true},
      });
    } catch { setOpenError(true); }
    finally { opening.current = false; }
  },[]);
  const refresh = useCallback(()=>{
    setOpenError(false);
    void request('pull');
  },[request]);
  const paired=source==='all' && !!items[0] && !!items[1] &&
    publisherName(items[0].source)!==publisherName(items[1].source);
  const render = useCallback(({item,index}:{item:MediaItem;index:number})=>desktop?
    <View style={{width:'50%',paddingHorizontal:6,paddingBottom:6}}>
      <MediaCard item={item} featured onOpen={open}/>
    </View>:<>
    {paired&&index===0&&<Text style={s.kicker}>Ultime dalle testate</Text>}
    {paired&&index===2&&<Text style={[s.kicker,{marginTop:12,marginBottom:0}]}>Altri aggiornamenti</Text>}
    <MediaCard item={item} featured={paired&&index<2} onOpen={open}/>
  </>,[open,paired,desktop]);

  return <>
    <View style={s.header}>
      <View style={s.row}>
        <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">Media</Text>
        <Pressable onPress={()=>setChoosing(!choosing)} accessibilityRole="button"
          accessibilityLabel={'Filtra per testata, '+outlets[source]} accessibilityState={{expanded:choosing}} style={s.source}>
          <Text style={[s.caption,{flexShrink:1},source!=='all'&&s.gold]} numberOfLines={1} adjustsFontSizeToFit>{outlets[source]}</Text>
          <ChevronDown size={16} color="#FFE0AE"/>
        </Pressable>
        <Pressable onPress={refresh} accessibilityRole="button" accessibilityLabel="Aggiorna i contenuti"
          disabled={loading==='pull'} style={s.refresh}>
          {loading==='pull' ? <ActivityIndicator color="white"/> : <RefreshCw size={19} color="white"/>}
        </Pressable>
      </View>
      {choosing&&<View style={s.menu}>
        {(Object.keys(outlets) as SourceFilter[]).map(name=>
          <Pressable key={name} onPress={()=>{setChoosing(false);choose(name)}} accessibilityRole="button"
            accessibilityState={{selected:source===name}} style={s.option}>
            <Text style={[s.caption,source===name&&s.gold]}>{outlets[name]}</Text>
            {source===name&&<Check size={17} color="#FFD68E"/>}
          </Pressable>)}
      </View>}
      <View style={[s.pill,desktop&&{width:480}]} accessibilityRole="tablist">
        {filters.map(option=>{
          const selected=filter===option.id;
          return <Pressable key={option.id} accessibilityRole="tab" accessibilityState={{selected}}
            onPress={()=>{setChoosing(false);select(option.id)}} style={[s.choice,selected&&s.chosen]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76}
              style={[s.caption,selected&&s.white]}>{option.title}</Text>
          </Pressable>;
        })}
      </View>
      {(local||stale) && <View style={s.row}>
        <WifiOff size={13} color="#CCBDC6"/>
        <Text style={s.note}>{local?'Copia offline · '+date(offline.mediaDate):'Aggiornamento non riuscito. Mostro gli ultimi dati ricevuti.'}</Text>
      </View>}
      {openError && <Text accessibilityRole="alert" style={s.warning}>Contenuto non disponibile. Riprova tra poco.</Text>}
    </View>
    <FlatList key={desktop?'grid':'list'} numColumns={desktop?2:1} ListHeaderComponent={<>
      {!!live.length&&<View style={{marginBottom:12}}><Studio shows={live} open={open}/></View>}
      <Universe/>
    </>} style={s.page} data={live.length?items.filter(item=>!live.some(show=>item.videoId===show.videoId)):items} renderItem={render} keyExtractor={item=>item.url}
      initialNumToRender={5} maxToRenderPerBatch={6} windowSize={7}
      contentContainerStyle={[s.list,{paddingBottom:desktop?36:bottom+barHeight+barGap+26}]}
      showsVerticalScrollIndicator={false} alwaysBounceVertical
      refreshControl={<RefreshControl refreshing={loading==='pull'} onRefresh={refresh}
        colors={[colors.primary]} tintColor="white" progressBackgroundColor="#231E24"/>}
      onEndReachedThreshold={0.65} onEndReached={()=>{
        if (more && !loading && !failedPage) void request('next');
      }}
      ListEmptyComponent={live.length?null:loading ? <ActivityIndicator color={colors.gold} style={s.empty}/> :
        <Text style={[s.note,s.empty]}>Nessun contenuto in questa sezione.</Text>}
      ListFooterComponent={loading==='next' ? <ActivityIndicator color="white" style={s.empty}/> :
        failedPage ? <Pressable onPress={()=>request('next')} accessibilityRole="button" style={s.empty}>
          <Text style={s.warning}>Riprova a caricare altri contenuti</Text>
        </Pressable> : null}
    />
    {video && <VideoModal key={video.videoId} item={video} onClose={()=>setVideo(null)}/>}
  </>;
}


const s = StyleSheet.create({
  page:{flex:1},
  frame:{flex:1,width:'100%',alignSelf:'center',maxWidth:570},
  header:{paddingHorizontal:15,paddingTop:12,paddingBottom:13,gap:12},
  row:{flexDirection:'row',alignItems:'center',gap:8},
  title:{...typography.display,flex:1,color:'white',fontSize:31,paddingRight:4},
  source:{flexDirection:'row',gap:5,alignItems:'center',paddingHorizontal:12,minHeight:44,maxWidth:'53%',backgroundColor:'#21141BC9',borderRadius:22,borderWidth:1,borderColor:'#FFFFFF22'},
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
