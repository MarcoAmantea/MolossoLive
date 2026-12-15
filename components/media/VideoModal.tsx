import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Play, RotateCw, X } from 'lucide-react-native';
import { Player } from '@/components/live/Player';
import { colors, typography } from '@/constants/theme';
import { published, type MediaItem } from '@/lib/media';

export function VideoModal({item, onClose}: {item:MediaItem; onClose:()=>void}) {
  const [failed,setFailed] = useState(false);
  if (!item.videoId) return null;
  return <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
    <SafeAreaView style={m.screen}>
      <View style={m.header}>
        <Play size={16} color={colors.gold} fill={colors.gold}/>
        <Text style={m.logo}>MOLOSSO <Text style={{color:'#FF5369'}}>LIVE</Text></Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Chiudi video" style={m.close}>
          <X color="white" size={22}/>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={m.content}>
        <View style={m.player}>
          {failed ? <View style={m.error}>
            <Text style={m.meta} accessibilityRole="alert">Video non disponibile. Controlla la connessione.</Text>
            <Pressable style={m.retry} onPress={()=>setFailed(false)} accessibilityRole="button">
              <RotateCw size={17} color="white"/><Text style={m.logo}>Riprova</Text>
            </Pressable>
          </View> : <Player id={item.videoId} onFailure={()=>setFailed(true)}/>}
        </View>
        <View style={m.info}>
          <Text style={m.source}>{item.source}</Text>
          <Text style={m.title} accessibilityRole="header">{item.title}</Text>
          <Text style={m.meta}>{published(item.published_at)} · Ora italiana</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const m = StyleSheet.create({
  screen:{flex:1,backgroundColor:'#0C0B0F'},
  header:{flexDirection:'row',alignItems:'center',paddingHorizontal:18,paddingVertical:10,gap:9},
  logo:{flex:1,...typography.label,fontStyle:'italic',fontWeight:'900',color:'white'},
  close:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFFFF16'},
  content:{flexGrow:1,justifyContent:'center',alignSelf:'center',width:'100%',maxWidth:960,paddingBottom:48},
  player:{width:'100%',aspectRatio:16/9,minHeight:200,backgroundColor:'#000'},
  info:{padding:20,gap:10},
  title:{...typography.title,color:'white',fontSize:21,lineHeight:28},
  source:{...typography.label,color:'#FFDD91'},
  meta:{color:'#C4BFC3',fontSize:13},
  error:{flex:1,alignItems:'center',justifyContent:'center',padding:20,gap:14},
  retry:{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:colors.primary,padding:12,borderRadius:12,width:110},
});
