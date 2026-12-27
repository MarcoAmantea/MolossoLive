import {Pressable, type PressableProps} from 'react-native';

// Expo Router's asChild merges the style prop as a DOM object. Resolve RN
// style arrays and hover callbacks inside Pressable, after link composition.
export function NavButton({look,...props}:PressableProps & {look?:PressableProps['style']}){
  return <Pressable {...props} style={look}/>;
}
