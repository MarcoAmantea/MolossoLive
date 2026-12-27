import {useDesktop,desktopWidth} from './desktop/layout';
import {router} from 'expo-router';
import {FormScroll} from './KeyboardFrame';
import {Pressable} from 'react-native';
import {ChevronLeft} from 'lucide-react-native';
import type { PropsWithChildren, Ref } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients, spacing, typography } from '@/constants/theme';

export const barHeight = 72;
export const barGap = 10;

export function TabPage({ title, children, wide=false, back, compact=false, titleSize, scrollRef, keyboardAware }: PropsWithChildren<{title:string;wide?:boolean;back?:boolean;compact?:boolean;titleSize?:number;scrollRef?:Ref<ScrollView>;keyboardAware?:boolean}>) {
  const desktop=useDesktop();
  const { bottom } = useSafeAreaInsets();
  const Content = keyboardAware ? FormScroll : ScrollView;
  return (
    <LinearGradient colors={gradients.stadium} locations={[0, 0.36, 0.72]} style={styles.page}>
      <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
        <Content ref={scrollRef} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.content,compact&&{gap:12,paddingTop:10}, {
          ...(desktop?{maxWidth:wide?desktopWidth:850,padding:24,paddingTop:24,gap:20}:{}),
          paddingBottom: desktop?40:bottom + barHeight + barGap + spacing.xl,
        }]} showsVerticalScrollIndicator={false}>
          <View style={styles.heading}>
            {back&&<Pressable accessibilityLabel="Indietro" accessibilityRole="button" hitSlop={10}
              onPress={()=>router.canGoBack()?router.back():router.replace('/')}><ChevronLeft color="white"/></Pressable>}
            <View style={styles.page}>
              {!desktop&&!compact&&<Text style={styles.brand}>Molosso<Text style={styles.accent}>Live</Text></Text>}
              <Text accessibilityRole="header" adjustsFontSizeToFit numberOfLines={1} style={[styles.title,titleSize?{fontSize:titleSize}:undefined]}>
                {title}
              </Text>
            </View>
            {!desktop&&<Image source={require('../assets/images/mascot.png')} resizeMode="contain"
              style={[styles.crest,compact&&{width:44,height:47}]} accessibilityLabel="MolossoLive" />}
          </View>
          {children}
        </Content>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { alignSelf: 'center', width: '100%', maxWidth: 560, gap: spacing.lg, padding: spacing.lg },
  heading: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, gap: spacing.sm },
  brand: { ...typography.label, color: colors.text, fontSize: 18, fontWeight: '900', fontStyle: 'italic' },
  accent: { color: '#FF5369' },
  title: { ...typography.display, fontSize: 36, color: colors.text, paddingRight: 4 },
  crest: { width: 76, height: 84 },
});
