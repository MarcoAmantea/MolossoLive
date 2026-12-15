import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, processLock } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { toByteArray } from 'base64-js';

// This only catches configuration mistakes. Supabase validates the JWT and applies RLS.
function publicKey(key: string) {
  if (/^sb_publishable_[\w-]{16,}$/.test(key)) return true;
  const parts = key.split('.');
  const payload = parts[1];
  if (parts.length !== 3 || !payload || parts.some(p => !/^[\w-]+$/.test(p))) return false;
  const bytes = toByteArray(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='));
  return JSON.parse(String.fromCharCode(...bytes)).role === 'anon';
}

function configureClient() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password ||
        parsed.pathname !== '/' || parsed.search || parsed.hash || !publicKey(key)) return null;
    return createClient(parsed.origin, key, {
      auth: {
        ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
        autoRefreshToken: true, persistSession: true, ...(process.env.EXPO_PUBLIC_GOOGLE_LOGIN==='1'?{flowType:'pkce' as const}:{}),
        detectSessionInUrl: Platform.OS==='web' && process.env.EXPO_PUBLIC_GOOGLE_LOGIN==='1', lock: processLock,
      },
    });
  } catch {
    return null;
  }
}

export const supabase = configureClient();

export function client() {
  if (!supabase) throw Error('Configurazione Supabase assente.');
  return supabase;
}

let login: Promise<string> | undefined;
async function getIdentity() {
  const { data: { session }, error } = await client().auth.getSession();
  if (error) throw error;
  if (session) return session.user.id;
  const result = await client().auth.signInAnonymously();
  if (result.error || !result.data.user) throw Error('Accesso anonimo non disponibile.');
  return result.data.user.id;
}
export function identify() {
  return login ??= getIdentity().finally(() => { login = undefined; });
}
