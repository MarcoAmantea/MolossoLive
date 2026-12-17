import {forwardRef, useCallback, useEffect, useRef, useState} from 'react';
import {Dimensions, Keyboard, Platform, ScrollView, View, type ScrollViewProps, type ViewProps} from 'react-native';
import {KeyboardAwareScrollView, useReanimatedKeyboardAnimation} from 'react-native-keyboard-controller';
import Animated, {useAnimatedStyle} from 'react-native-reanimated';
import {remainingInset} from '@/lib/keyboardGeometry';

// Measure the outer frame, never the child whose padding changes with the IME.
// Android can resize the window itself. Mobile browsers can instead pan the visual viewport.
export function KeyboardFrame({children,style,safe=0,dialog=false}:ViewProps & {safe?:number;dialog?:boolean}){
  const outer=useRef<View>(null);
  const {height}=useReanimatedKeyboardAnimation();
  const nativeDialog=dialog&&Platform.OS==='android';
  const [bottom,setBottom]=useState(0);
  const [top,setTop]=useState<number|null>(null);
  const measure=useCallback(()=>{
    if(Platform.OS==='web'){
      const viewport=window.visualViewport;
      const rect=(outer.current as unknown as HTMLElement|null)?.getBoundingClientRect();
      if(rect)setBottom(rect.bottom);
      setTop(viewport?viewport.offsetTop+viewport.height:window.innerHeight);
    }else{
      outer.current?.measureInWindow((_,y,w,h)=>{if(w&&h)setBottom(y+h)});
    }
  },[]);
  useEffect(()=>{
    measure();
    if(Platform.OS==='web'){
      const viewport=window.visualViewport;
      const reveal=()=>{
        measure();
        requestAnimationFrame(()=>{
          const field=document.activeElement;
          if (!(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement))return;
          if(!(outer.current as unknown as HTMLElement|null)?.contains(field))return;
          const rect=field.getBoundingClientRect();
          if(rect.bottom>(viewport?viewport.offsetTop+viewport.height:window.innerHeight)-8||rect.top<(viewport?.offsetTop??0))
            field.scrollIntoView({block:'center',inline:'nearest'});
        });
      };
      window.addEventListener('focusin',reveal);
      viewport?.addEventListener('resize',reveal);
      viewport?.addEventListener('scroll',measure);
      window.addEventListener('resize',reveal);
      return ()=>{
        window.removeEventListener('focusin',reveal);
        viewport?.removeEventListener('resize',reveal);
        viewport?.removeEventListener('scroll',measure);
        window.removeEventListener('resize',reveal);
      };
    }
    const show=Keyboard.addListener('keyboardDidShow',e=>{
      setTop(e.endCoordinates.screenY);measure();
    });
    const hide=Keyboard.addListener('keyboardDidHide',()=>{setTop(null);measure()});
    const frame=Keyboard.addListener('keyboardWillChangeFrame',e=>setTop(e.endCoordinates.screenY));
    const resize=Dimensions.addEventListener('change',measure);
    return ()=>{show.remove();hide.remove();frame.remove();resize.remove()};
  },[measure]);
  const screen=Dimensions.get('screen').height;
  const padding=useAnimatedStyle(()=>{
    const animated=Platform.OS==='web'||nativeDialog?0:Math.abs(height.value);
    return {paddingBottom:remainingInset(bottom,screen,top,animated,safe)};
  },[bottom,screen,top,safe,nativeDialog,height]);
  return <Animated.View ref={outer} collapsable={false} onLayout={measure} style={[style,padding]}>{children}</Animated.View>;
}

// Native inputs inside Android dialogs live in their own adjustResize window.
// Regular screens can follow the focused caret through the keyboard controller.
export const FormScroll=forwardRef<ScrollView,ScrollViewProps>(function FormScroll(props,ref){
  if(Platform.OS!=='web')return <KeyboardAwareScrollView ref={ref} bottomOffset={18} keyboardShouldPersistTaps="handled" {...props}/>;
  return <KeyboardFrame style={{flex:1}}><ScrollView ref={ref} keyboardShouldPersistTaps="handled" {...props}/></KeyboardFrame>;
});
