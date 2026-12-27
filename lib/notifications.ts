import { applicationId } from 'expo-application';
import { useEffect } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { goalAlerts, registerToken, notificationTopics } from '@/services/club';

const moderationListeners=new Set<()=>void>();
export function watchModeration(listener:()=>void){
  moderationListeners.add(listener);
  return ()=>{moderationListeners.delete(listener)};
}

type Invitation = 'permission' | 'settings' | 'goals' | null;
let invitation: Invitation = null;
let visitingSettings = false;
export const getInvitation = () => invitation;
type AlertState = 'invite' | 'later' | 'unavailable' | 'busy' | 'denied' | 'on' | 'off' | 'error';
let status: AlertState = 'unavailable';
let accountRevision = 0;
let selectedTopics: Topic[] | undefined;
let problem = '';
export const getAlertProblem = () => problem;
export const getTopics = () => selectedTopics;
const observers = new Set<() => void>();
function publish(value: AlertState, prompt: Invitation = null) {
  if (value !== 'error') problem = '';
  if (value !== 'on' && value !== 'off') selectedTopics = undefined;
  invitation = prompt;
  status = value;
  for (const listener of observers) listener();
}
export const getAlertStatus = () => status;
export function watchAlertStatus(listener: () => void) {
  observers.add(listener);
  return () => { observers.delete(listener); };
}
let retry: ((ask?:boolean) => Promise<void>) | undefined;
export function declineForNow() {
  if (invitation) publish(status === 'invite' ? 'later' : status);
}
export async function openNotificationSettings() {
  // Returning from Settings should refresh permission without another prompt.
  visitingSettings = true;
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 26 && applicationId) {
      try {
        await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
          {key:'android.provider.extra.APP_PACKAGE',value:applicationId},
        ]);
        return;
      } catch { /* Some Android variants only support the app settings screen. */ }
    }
    await Linking.openSettings();
  } catch (error) {
    visitingSettings = false;
    throw error;
  }
}
export async function changeAlerts() {
  if (status === 'invite' || status === 'later') return retry?.(true);
  if (status === 'error') return retry?.();
  if (status !== 'on' && status !== 'off') return;
  const enable = status === 'off';
  const revision = accountRevision;
  publish('busy');
  try {
    await goalAlerts(enable);
    if (revision !== accountRevision) return;
    const values = await notificationTopics();
    if (revision !== accountRevision) return;
    selectedTopics = values;
    publish(values.length ? 'on' : 'off');
  } catch { if (revision === accountRevision) publish('error'); }
}

export const topics=['goal','yellow','red','start','end','chat','bulletin','studio'] as const;
export type Topic=typeof topics[number];
let chatFocused=false;
export function setChatFocused(value:boolean){chatFocused=value}
export async function saveTopics(selected:Topic[]){
  const revision = accountRevision;
  try {
    const result = await notificationTopics(selected);
    if (revision !== accountRevision) throw Error('account_changed');
    selectedTopics = result;
    publish(result.length ? 'on' : 'off');
    return result;
  } catch (error) {
    if (revision === accountRevision && error instanceof Error && error.message === 'device_missing') {
      problem = 'Ricollega questo telefono per aggiornare le preferenze.';
      publish('error');
    }
    throw error;
  }
}
let last: string | undefined;
export function useGoalAlerts(onOpen?:()=>void) {
  useEffect(() => {
    if (!supabase || Platform.OS === 'web' || !Device.isDevice ||
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (typeof projectId !== 'string' || !projectId.trim()) return;
    const N = require('expo-notifications') as typeof import('expo-notifications');
    N.setNotificationHandler({ handleNotification: async note => {
      if(note.request.content.data?.kind==='moderation')for(const listener of moderationListeners)listener();
      const notify=!(chatFocused && AppState.currentState==='active' && note.request.content.data?.kind==='chat');
      return {shouldShowBanner:notify,shouldShowList:notify,shouldPlaySound:notify,shouldSetBadge:false};
    } });
    let disposed = false, running = false, remind = true;
    visitingSettings = false;
    function settle(next: 'later' | 'denied' | 'on' | 'off') {
      if (disposed) return;
      const show = remind || invitation !== null;
      remind = false;
      if (!show || next === 'on') return publish(next);
      if (next === 'later') return publish('invite','permission');
      publish(next, next === 'denied' ? 'settings' : 'goals');
    }
    function canPrompt(p: import('expo-notifications').NotificationPermissionsStatus) {
      return p.canAskAgain && (Platform.OS !== 'android' || Number(Platform.Version) >= 33);
    }
    let account: string | null | undefined;
    let saved: string | undefined;
    let reregister = false;
    let pending: import('expo-notifications').DevicePushToken | undefined;
    async function register(ask = false, devicePushToken?: import('expo-notifications').DevicePushToken) {
      if (disposed) return;
      if (running) {
        if (devicePushToken) pending = devicePushToken;
        return;
      }
      running = true;
      const revision = accountRevision;
      const stale = () => disposed || revision !== accountRevision;
      let stage = 'permission';
      if (ask) remind = false;
      if (ask || (!saved && !invitation && status !== 'later' && status !== 'denied')) publish('busy');
      try {
        if (Platform.OS === 'android' && !saved) {
          await N.setNotificationChannelAsync('gol', {
            name:'Gol della partita',importance:N.AndroidImportance.HIGH,sound:'default',
            lightColor:'#D32F2F',vibrationPattern:[0,250,150,250],
          });
          await N.setNotificationChannelAsync('partita',{name:'Partita e cartellini',importance:N.AndroidImportance.HIGH,sound:'default',
            lightColor:'#FFB644',vibrationPattern:[0,180]});
          await N.setNotificationChannelAsync('bar',{name:'Bar del Molosso',importance:N.AndroidImportance.HIGH,sound:'default',
            lightColor:'#E52145',vibrationPattern:[0,70,80,70]});
          await N.setNotificationChannelAsync('studio',{name:'Trasmissioni in diretta',importance:N.AndroidImportance.DEFAULT,
            sound:'default',lightColor:'#FF3655'});
        }
        let permissions = await N.getPermissionsAsync();
        if (stale()) return;
        if (!permissions.granted || permissions.status === 'denied') {
          saved = undefined;
          if (!canPrompt(permissions)) return settle('denied');
          if (!ask) return settle('later');
          permissions = await N.requestPermissionsAsync();
          if (stale()) return;
          if (!permissions.granted || permissions.status === 'denied') {
            return settle(canPrompt(permissions) ? 'later' : 'denied');
          }
        }
        if (saved && !devicePushToken && !ask && (status === 'on' || status === 'off')) {
          return settle(status);
        }
        stage = 'expo';
        const { data } = await N.getExpoPushTokenAsync({ projectId, devicePushToken });
        if (stale()) return;
        if (!data) throw Error('Token assente');
        stage = 'device';
        if (data !== saved) await registerToken(data, Platform.OS);
        if (stale()) return;
        saved = data;
        stage = 'topics';
        let values = await notificationTopics();
        if (stale()) return;
        if (ask && !values.length && await goalAlerts(true)) values = ['goal'];
        if (stale()) return;
        selectedTopics = values;
        settle(values.length ? 'on' : 'off');
      } catch (error) {
        if (stale()) return;
        saved = undefined;
        problem = error instanceof Error && error.message === 'device_already_linked'
          ? 'Telefono già associato a un altro profilo. Recupera la tessera con l’account già collegato.'
          : stage === 'permission' ? 'Impossibile leggere i permessi del telefono.'
          : stage === 'expo' ? 'Il telefono non ha ottenuto il codice per le notifiche. Controlla la rete e riprova.'
          : stage === 'device' ? 'Impossibile collegare il telefono al profilo. Riprova.'
          : 'Impossibile leggere le preferenze di questo profilo. Riprova.';
        publish('error');
      } finally {
        running = false;
        if ((pending || reregister) && !disposed) {
          reregister = false;
          const next = pending;
          pending = undefined;
          void register(false, next);
        }
      }
    }
    function open(response: import('expo-notifications').NotificationResponse | null) {
      const request = response?.notification.request;
      const id = request?.content.data?.matchId;
      if (!request || disposed || request.identifier === last) return;
      if(request.content.data?.kind==='chat'){
        onOpen?.();
        const message=request.content.data.messageId;
        if(typeof message==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(message)){
          if(chatFocused)router.setParams({message});
          else router.push({pathname:'/chat',params:{message}});
        }else if(!chatFocused)router.push('/chat');
      }else if(request.content.data?.kind==='moderation'){
        const section=request.content.data.section;
        if(section!=='songs'&&section!=='photos'&&section!=='reports')return;
        onOpen?.();
        router.push({pathname:'/amministratore',params:{section}});
      }else if(request.content.data?.kind==='studio'){
        const videoId=request.content.data.videoId;
        if(typeof videoId!=='string'||!/^[-\w]{11}$/.test(videoId))return;
        onOpen?.();
        router.push({pathname:'/media',params:{videoId}});
      }else if(typeof id==='string' && /^[a-z0-9-]{3,80}$/.test(id)){
        onOpen?.();
        router.push({pathname:'/partita',params:{id}});
      }else return;
      last = request.identifier;
      void N.clearLastNotificationResponseAsync().catch(() => undefined);
    }
    // Restoring a Google or Apple profile can keep the same Expo token.
    // Invalidate any guest request and defer Supabase work until the auth callback exits.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const next = session?.user.id ?? null;
      const previous = account;
      account = next;
      if (disposed || previous === next || event === 'INITIAL_SESSION') return;
      if (previous == null && !saved && session?.user.is_anonymous && (running || status !== 'error')) return;
      accountRevision++;
      saved = undefined;
      if (!next) {
        pending = undefined;
        reregister = false;
        problem = 'Sessione terminata. Accedi al profilo o riprova.';
        publish('error');
        return;
      }
      publish('busy');
      if (running) reregister = true;
      else void Promise.resolve().then(() => register());
    });
    const tap = N.addNotificationResponseReceivedListener(open);
    const refresh = N.addPushTokenListener(token => void register(false, token));
    const state = AppState.addEventListener('change', value => {
      if (value === 'background' && !running && !visitingSettings) remind = true;
      if (value === 'active') {
        visitingSettings = false;
        void register();
      }
    });
    void N.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    retry = ask => {
      if (status === 'error') saved = undefined;
      return register(ask);
    };
    void register();
    return () => { disposed = true; subscription.unsubscribe(); retry = undefined; tap.remove(); refresh.remove(); state.remove(); };
  }, [onOpen]);
}
