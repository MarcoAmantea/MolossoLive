import {useDesktop} from '@/components/desktop/layout';
import {useClub} from '@/components/Stadium';
import {BarTab} from '@/components/BarTab';
import {PlatformPressable} from '@react-navigation/elements';
import {useRef,useState,useEffect} from 'react';
import {Text,Platform} from 'react-native';
import {stops} from '@/components/Guide';
import { Tabs, router } from 'expo-router';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radio, Clapperboard, MessagesSquare, Megaphone, Gamepad2 } from 'lucide-react-native';
import { barHeight, barGap } from '@/components/TabPage';
import { colors } from '@/constants/theme';

const sections = [
  { name: 'index', title: 'Live', Icon: Radio },
  { name: 'media', title: 'Media', Icon: Clapperboard },
  { name: 'bar', title: 'Bar', Icon: MessagesSquare },
  { name: 'curva', title: 'Curva', Icon: Megaphone },
  { name: 'museo', title: 'Arena', Icon: Gamepad2 },
] as const;

function Glass() {
  return (
    <View pointerEvents="none" style={styles.glass}>
      <BlurView tint="dark" intensity={64} experimentalBlurMethod="dimezisBlurView"
        style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(46,39,44,0.65)', 'rgba(12,12,16,0.86)']}
        style={StyleSheet.absoluteFill} />
    </View>
  );
}

export default function TabLayout() {
  const desktop=useDesktop();
  const inStudio=useClub().shows.length>0;
  const { bottom, left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [hint,show]=useState('');
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function tip(value:string){
    clearTimeout(timer.current);show(value);
    if(value)timer.current=setTimeout(()=>show(''),3800);
  }
  const margin = Math.max(width < 360 ? 8 : 16, (width - 520) / 2, left, right);
  return (
    <>
      <Tabs initialRouteName="index" backBehavior="history" safeAreaInsets={{ bottom: 0 }}
        screenOptions={{
          headerShown: false, tabBarHideOnKeyboard: true, tabBarLabelPosition: 'below-icon',
          tabBarStyle: desktop?{display:'none'}:[styles.bar, { marginHorizontal: margin, bottom: bottom + barGap }],
          tabBarBackground: Glass,
          tabBarActiveTintColor: colors.text,
          tabBarInactiveTintColor: '#C4BDC1',
          tabBarLabelStyle: styles.label,
          tabBarItemStyle: styles.item,
          sceneStyle: { backgroundColor: colors.background },
        }}>
        {sections.map(({ name, title, Icon },i) => (
          <Tabs.Screen key={name} name={name} listeners={name==='bar'?{
            tabPress:event=>{event.preventDefault();router.push('/chat')},
          }:undefined} options={{
            title, tabBarAccessibilityLabel: name==='bar'?'Bar del Molosso, chat live':name==='media'&&inStudio?'Media, trasmissione in diretta':title,
            tabBarButton:props=><PlatformPressable {...props} accessibilityHint={stops[i]!.hint}
              onLongPress={e=>{props.onLongPress?.(e);tip(stops[i]!.hint)}}
              onPress={e=>{tip('');props.onPress?.(e)}}
              {...(Platform.OS==='web'?{onHoverIn:()=>tip(stops[i]!.hint),onHoverOut:()=>tip('')}: {})}/>,
            tabBarIcon: ({ focused, color }) => name==='bar'?desktop?null:<BarTab/>:(
              <View style={[styles.icon, focused && styles.selected]}>
                <Icon color={color} size={21} strokeWidth={focused ? 2.5 : 1.8} />
                {name==='media'&&inStudio&&<View style={styles.dot}/>}
              </View>
            ),
          }} />
        ))}
      </Tabs>
      {!!hint&&<View pointerEvents="none" style={{position:'absolute',bottom:bottom+barHeight+barGap+8,alignSelf:'center',maxWidth:'92%',borderRadius:18,backgroundColor:'#FDEAD3',paddingVertical:10,paddingHorizontal:18}}>
        <Text accessibilityLiveRegion="polite" style={{color:'#22121B',textAlign:'center',fontWeight:'700'}}>{hint}</Text>
      </View>}
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute', height: barHeight, borderTopWidth: 0, backgroundColor: 'transparent',
    paddingVertical: 6, paddingHorizontal: 4, elevation: 0, borderRadius: 30,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 7 },
  },
  glass: {
    ...StyleSheet.absoluteFillObject, overflow: 'hidden', borderRadius: 30,
    borderWidth: 1, borderColor: '#FFFFFF29', borderTopColor: '#FFFFFF50',
  },
  item: { paddingVertical: 2 },
  label: { fontWeight: '700', fontSize: 11, lineHeight: 16 },
  icon: { width: 42, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  dot:{position:'absolute',right:1,top:0,width:10,height:10,borderRadius:5,backgroundColor:'#FF304B',borderWidth:1.5,borderColor:'#FFE7DA'},
  selected: { backgroundColor: colors.primary },
});
