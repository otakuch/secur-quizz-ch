import { useEffect, useState } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import config from '../config/supabase.json';

export type AccountStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function accountStorage(userId?: string, root?: AccountStorage): AccountStorage {
  const prefix = userId ? 'sq_account_' + userId + ':' : '';
  return {
    getItem(key) {
      try { return (root ?? localStorage).getItem(prefix + key); } catch { return null; }
    },
    setItem(key, value) {
      (root ?? localStorage).setItem(prefix + key, value);
    },
  };
}

/** The publishable key is public; the service role / secret key is never accepted. */
export function validConfig(url: string, key: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      parsed.pathname === '/' && !parsed.search && !parsed.hash &&
      /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  } catch { return false; }
}

const url = (import.meta.env.VITE_SUPABASE_URL || config.url).trim();
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || config.publishableKey).trim();
export const authClient: SupabaseClient | null = import.meta.env.MODE !== 'test' && validConfig(url, key)
  ? createClient(url, key, {
      auth: {
        persistSession: true, autoRefreshToken: true,
        detectSessionInUrl: true, flowType: 'pkce',
        storageKey: 'sq_supabase_auth_v1',
      },
    })
  : null;

export const returnUrl = () => new URL(window.location.pathname, window.location.origin).href;

export function useAccount() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(authClient !== null);
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    if (!authClient) return;
    const { data: { subscription } } = authClient.auth.onAuthStateChange((event, next) => {
      setSession(next);
      setLoading(false);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') setRecovering(false);
    });
    return () => subscription.unsubscribe();
  }, []);
  return {
    session, loading, recovering, configured: authClient !== null,
    finishRecovery: () => setRecovering(false),
  };
}
