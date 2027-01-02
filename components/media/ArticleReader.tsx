import {useEffect,useMemo,useState} from 'react';
import {ActivityIndicator,Linking,Modal,Pressable,Share,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import {ArrowLeftRight,Bookmark,ChevronLeft,ExternalLink,RotateCw,Share2} from 'lucide-react-native';
import {articleTarget,published,publisherName,sameArticle,type MediaItem} from '@/lib/media';
import {useReading} from '@/components/Reading';

type Props={story:MediaItem;other?:MediaItem;saved:MediaItem[];toggle:(item:MediaItem)=>void;error:string;close:()=>void};
const gold='#FFDC97';
export function ArticleReader({story,other,saved,toggle,error,close}:Props){
  const [second,switchTo]=useState(false),[visited,visit]=useState(false);
  const item=second&&other?other:story,target=second?story:other;
  const marked=saved.some(article=>article.url===item.url);
  const [notice,tell]=useState('');
  async function share(){
    try{await Share.share({title:item.title,message:item.title+'\n'+item.url})}
    catch{tell('Condivisione non disponibile.')}
  }
  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
    <SafeAreaView style={c.screen}>
      <View style={c.header}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Torna alla rassegna" style={c.icon}><ChevronLeft color="white" size={25}/></Pressable>
        <View style={c.fill}>
          <Text style={{color:publisherName(item.source)==='ForzaNocerina'?gold:'#FF92A2',fontSize:16,fontWeight:'900'}} numberOfLines={1} adjustsFontSizeToFit>{publisherName(item.source)}</Text>
          <Text style={c.note} numberOfLines={1}>{published(item.published_at)}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={marked?'Rimuovi dai salvati':'Salva articolo'} accessibilityState={{selected:marked}} style={c.icon} onPress={()=>toggle(item)}>
          <Bookmark size={20} color={gold} fill={marked?gold:'transparent'}/>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Condividi articolo" onPress={share} style={c.icon}><Share2 size={20} color="white"/></Pressable>
      </View>
      {!!(error||notice)&&<Text style={c.note} accessibilityRole="alert">{error||notice}</Text>}
      <View style={c.fill}>
        <Page item={story} hidden={second}/>
        {other&&visited&&<Page item={other} hidden={!second}/>}
      </View>
      {target&&<Pressable accessibilityRole="button" accessibilityLabel={'Doppia voce. Leggi anche '+publisherName(target.source)+'. '+target.title}
        onPress={()=>{tell('');visit(true);switchTo(!second)}} style={c.compare}>
        <ArrowLeftRight color={gold} size={19}/>
        <View style={c.fill}>
          <Text style={c.kicker}>DOPPIA VOCE  ·  {publisherName(target.source)}</Text>
          <Text style={c.label} numberOfLines={2}>{target.title}</Text>
        </View>
      </Pressable>}
    </SafeAreaView>
  </Modal>;
}

// Only mount a second page on request. The first retains the reader's scroll position.
function Page({item,hidden}:{item:MediaItem;hidden:boolean}){
  const [attempt,retry]=useState(0);
  return <View style={[StyleSheet.absoluteFill,hidden&&{display:'none'}]} accessibilityElementsHidden={hidden}
    importantForAccessibility={hidden?'no-hide-descendants':'auto'}>
    <Document key={attempt} item={item} retry={()=>retry(n=>n+1)}/>
  </View>;
}

function Document({item,retry}:{item:MediaItem;retry:()=>void}){
  const [state,set]=useState<'loading'|'ready'|'error'>('loading');
  const [hint,hintAt]=useState(''),{large}=useReading();
  const url=item.url;
  const source=useMemo(()=>({uri:articleTarget(url)??''}),[url]);
  const fail=()=>set('error');
  useEffect(()=>{
    if(state!=='loading')return;
    const timer=setTimeout(()=>set('error'),20000);
    return ()=>clearTimeout(timer);
  },[state]);
  const original=()=>void Linking.openURL(url).catch(()=>hintAt('Impossibile aprire il collegamento.'));
  if(!source.uri||state==='error')return <View style={[c.fill,c.center]}>
    <Text style={c.label}>{item.title}</Text>
    <Text style={c.note}>{hint||'La pagina non risponde. Verifica la connessione o riprova tra poco.'}</Text>
    {source.uri&&<>
      <Pressable accessibilityRole="button" style={c.action} onPress={retry}><RotateCw size={17} color={gold}/><Text style={c.label}>Riprova</Text></Pressable>
      <Pressable accessibilityRole="link" style={c.action} onPress={original}><ExternalLink size={17} color={gold}/><Text style={c.label}>Apri sul sito</Text></Pressable>
    </>}
  </View>;
  return <>
    <WebView source={source} style={c.fill}
      // Intercept every scheme here. WebView otherwise delegates unlisted schemes to the OS.
      originWhitelist={['*']} onShouldStartLoadWithRequest={request=>{
        if(sameArticle(url,request.url))return true;
        if(request.isTopFrame!==false)hintAt('Per altri link, apri la pagina sul sito.');
        return false;
      }}
      javaScriptEnabled={false} domStorageEnabled={false} thirdPartyCookiesEnabled={false}
      allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
      mixedContentMode="never" allowsLinkPreview={false} mediaCapturePermissionGrantType="deny"
      geolocationEnabled={false} setSupportMultipleWindows onOpenWindow={()=>hintAt('Per altri link, apri la pagina sul sito.')}
      textZoom={large?125:100} setBuiltInZoomControls setDisplayZoomControls={false}
      onError={fail} onContentProcessDidTerminate={fail} onRenderProcessGone={fail}
      onHttpError={e=>{if(sameArticle(url,e.nativeEvent.url))fail()}}
      onLoad={e=>set(sameArticle(url,e.nativeEvent.url)?'ready':'error')}/>
    {state==='loading'&&<View style={[StyleSheet.absoluteFill,c.center]}>
      <ActivityIndicator color={gold}/><Text style={c.label}>{item.title}</Text>
    </View>}
    {!!hint&&<View style={c.header}>
      <Text style={[c.note,c.fill]}>{hint}</Text>
      <Pressable accessibilityRole="link" onPress={original} style={c.action}><Text style={c.kicker}>Apri sito</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={()=>hintAt('')} style={c.action}><Text style={c.label}>Chiudi</Text></Pressable>
    </View>}
  </>;
}

const c=StyleSheet.create({
  screen:{flex:1,backgroundColor:'#100E13'},fill:{flex:1},
  header:{flexDirection:'row',alignItems:'center',paddingHorizontal:6,paddingVertical:7,gap:4},
  icon:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  center:{alignItems:'center',justifyContent:'center',padding:24,gap:16,backgroundColor:'#130F14'},
  note:{color:'#CBBCC5',fontSize:12,lineHeight:17},
  label:{color:'white',fontWeight:'700',fontSize:15,lineHeight:21},
  action:{flexDirection:'row',alignItems:'center',gap:8,padding:12,borderRadius:15,backgroundColor:'#38232C',minHeight:44},
  compare:{flexDirection:'row',alignItems:'center',backgroundColor:'#321420',borderTopWidth:1,borderTopColor:'#8A3148',padding:14,gap:12},
  kicker:{color:gold,fontSize:12,fontWeight:'800',letterSpacing:.5,marginBottom:3},
});
