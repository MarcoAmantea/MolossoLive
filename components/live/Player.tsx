import { applicationId } from 'expo-application';
import { WebView } from 'react-native-webview';

export function Player({ id, onFailure }: { id: string; onFailure?: () => void }) {
  const uri='https://www.youtube.com/embed/'+id+'?playsinline=1&autoplay=1';
  return <WebView style={{flex:1,backgroundColor:'#000'}} source={{
    uri, headers: applicationId ? { Referer:'https://'+applicationId.toLowerCase()+'/' } : undefined,
  }} allowsInlineMediaPlayback allowsFullscreenVideo mediaPlaybackRequiresUserAction={false}
    startInLoadingState onError={onFailure} onHttpError={event=>{
      if(event.nativeEvent.url.startsWith('https://www.youtube.com/embed/')) onFailure?.();
    }}
    onShouldStartLoadWithRequest={request=>request.url==='about:blank'||request.url.startsWith('https://www.youtube.com/embed/')}
    setSupportMultipleWindows={false} />;
}
