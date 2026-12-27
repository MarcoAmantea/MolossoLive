import type { PropsWithChildren } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';

export const desktopWidth=1280;
export function useDesktop(){
  const {width,height}=useWindowDimensions();
  return Platform.OS==='web' && width>=1024 && width>height;
}

// Keep the original vertical flow and native layout when the window is narrow.
export function Columns({children}:PropsWithChildren){
  return useDesktop()?<View style={{flexDirection:'row',gap:24,alignItems:'flex-start'}}>{children}</View>:<>{children}</>;
}
export function Column({children,weight=1,gap=16}:PropsWithChildren<{weight?:number;gap?:number}>){
  return useDesktop()?<View style={{flex:weight,minWidth:0,gap}}>{children}</View>:<>{children}</>;
}
