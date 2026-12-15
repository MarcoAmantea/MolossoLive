import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { RefreshCw, WifiOff } from 'lucide-react-native';
import * as WebBrowser from 'expo-web-browser';
import { colors, gradients, typography } from '@/constants/theme';
import { cached } from '@/components/Stadium';
import { barGap, barHeight } from '@/components/TabPage';
import { MediaCard } from '@/components/media/MediaCard';
import { VideoModal } from '@/components/media/VideoModal';
import { useMediaFeed } from '@/components/media/useMediaFeed';
import type { MediaFilter } from '@/services/club';
import { isNewsUrl, type MediaItem } from '@/lib/media';

const filters = [
  {id:'all', title:'Tutti', weight:0.76},
  {id:'video', title:'Video & Highlights', weight:1.75},
  {id:'news', title:'Ultime News', weight:1.26},
] as const;

export default function Media() {
  const [filter,setFilter] = useState<MediaFilter>('all');
  return <LinearGradient style={s.page} colors={gradients.stadium} locations={[0,0.27,0.56]}>
    <SafeAreaView style={s.frame} edges={['top','left','right']}>
      <Feed key={filter} filter={filter} select={setFilter}/>
    </SafeAreaView>
  </LinearGradient>;
}

function Feed({filter,select}:{filter: MediaFilter;select:(filter:MediaFilter)=>void}) {
  const {bottom} = useSafeAreaInsets();
  const {items,loading,request,more,failedPage,local,stale} = useMediaFeed(filter);
  const [video,setVideo] = useState<MediaItem | null>(null);
  const [openError,setOpenError] = useState(false);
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
  const render = useCallback(({item}:{item:MediaItem})=><MediaCard item={item} onOpen={open}/>,[open]);

  return <>
    <View style={s.header}>
      <View style={s.row}>
        <View style={s.page}>
          <Text style={s.brand}>Molosso<Text style={s.accent}>Live</Text></Text>
          <Text style={s.title} accessibilityRole="header">Media</Text>
        </View>
        <Pressable onPress={refresh} accessibilityRole="button" accessibilityLabel="Aggiorna i contenuti"
          disabled={loading==='pull'} style={s.refresh}>
          {loading==='pull' ? <ActivityIndicator color="white"/> : <RefreshCw size={19} color="white"/>}
        </Pressable>
      </View>
      <View style={s.pill} accessibilityRole="tablist">
        {filters.map(option=>{
          const selected=filter===option.id;
          return <Pressable key={option.id} accessibilityRole="tab" accessibilityState={{selected}}
            onPress={()=>select(option.id)} style={[s.choice,{flex:option.weight},selected&&s.chosen]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76}
              style={[s.caption,selected&&s.white]}>{option.title}</Text>
          </Pressable>;
        })}
      </View>
      {(local||stale) && <View style={s.row}>
        <WifiOff size={13} color="#CCBDC6"/>
        <Text style={s.note}>{local?cached:'Aggiornamento non riuscito. Mostro gli ultimi dati ricevuti.'}</Text>
      </View>}
      {openError && <Text accessibilityRole="alert" style={s.warning}>Non riesco ad aprire l’articolo. Tocca la notizia per riprovare.</Text>}
    </View>
    <FlatList style={s.page} data={items} renderItem={render} keyExtractor={item=>item.url}
      initialNumToRender={5} maxToRenderPerBatch={6} windowSize={7}
      contentContainerStyle={[s.list,{paddingBottom:bottom+barHeight+barGap+26}]}
      ItemSeparatorComponent={Gap} showsVerticalScrollIndicator={false} alwaysBounceVertical
      refreshControl={<RefreshControl refreshing={loading==='pull'} onRefresh={refresh}
        colors={[colors.primary]} tintColor="white" progressBackgroundColor="#231E24"/>}
      onEndReachedThreshold={0.65} onEndReached={()=>{
        if (more && !loading && !failedPage) void request('next');
      }}
      ListEmptyComponent={loading ? <ActivityIndicator color={colors.gold} style={s.empty}/> :
        <Text style={[s.note,s.empty]}>Nessun contenuto in questa sezione.</Text>}
      ListFooterComponent={loading==='next' ? <ActivityIndicator color="white" style={s.empty}/> :
        failedPage ? <Pressable onPress={()=>request('next')} accessibilityRole="button" style={s.empty}>
          <Text style={s.warning}>Riprova a caricare altri contenuti</Text>
        </Pressable> : null}
    />
    {video && <VideoModal item={video} onClose={()=>setVideo(null)}/>}
  </>;
}

function Gap() { return <View style={{height:14}}/>; }

const s = StyleSheet.create({
  page:{flex:1},
  frame:{flex:1,width:'100%',alignSelf:'center',maxWidth:570},
  header:{paddingHorizontal:15,paddingTop:12,paddingBottom:13,gap:12},
  row:{flexDirection:'row',alignItems:'center',gap:8},
  brand:{...typography.label,fontSize:17,fontWeight:'900',fontStyle:'italic',color:'white'},
  accent:{color:'#FF5369'},
  title:{...typography.display,color:'white',fontSize:36,paddingRight:4},
  refresh:{height:44,width:44,borderRadius:22,borderWidth:1,borderColor:'#FFFFFF29',backgroundColor:'#FFFFFF0C',
    alignItems:'center',justifyContent:'center'},
  pill:{flexDirection:'row',borderRadius:32,backgroundColor:'#120F14DB',borderWidth:1,borderColor:'#FFFFFF21',padding:4},
  choice:{minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:24,paddingHorizontal:3},
  chosen:{backgroundColor:colors.primary},
  caption:{fontSize:13,fontWeight:'700',color:'#D2C7CE'},
  white:{color:'white'},
  list:{paddingHorizontal:15,paddingTop:2},
  note:{fontSize:12,lineHeight:17,color:'#CCBDC6',flexShrink:1},
  warning:{fontSize:13,color:'#FFD687',textAlign:'center'},
  empty:{textAlign:'center',paddingVertical:28},
});
