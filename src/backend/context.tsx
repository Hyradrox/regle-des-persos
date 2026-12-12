/**
 * Choix de la source de données et session :
 * - VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY définies : base Supabase de la famille ;
 * - sinon : mode démo (famille fictive, données dans ce navigateur).
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { setGameSource } from '../jeux/source';
import type { FamilySettings, Me, Member } from '../types';
import { DemoBackend, memoryStore, type KeyValueStore } from './demo';
import { onDataChange } from './events';
import type { Backend } from './types';

const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
export const cloudEnabled = Boolean(url && key);

function browserStore(): KeyValueStore {
  try {
    const t = '__test__';
    localStorage.setItem(t, t);
    localStorage.removeItem(t);
    return localStorage;
  } catch {
    return memoryStore();
  }
}

let backendPromise: Promise<Backend> | null = null;

export function getBackend(): Promise<Backend> {
  backendPromise ??= cloudEnabled
    ? Promise.all([import('@supabase/supabase-js'), import('./supabase')]).then(
        ([{ createClient }, { SupabaseBackend }]) =>
          new SupabaseBackend(
            createClient(url, key, {
              auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'regle-des-persos-auth' },
            }),
          ),
      )
    : Promise.resolve(new DemoBackend(browserStore()));
  return backendPromise;
}

interface Session {
  backend: Backend;
  me: Me;
  members: Member[];
  /** Membre connecté (profil). */
  self: Member | undefined;
  memberById: Map<string, Member>;
  /** Réglages de la famille (null : ancienne base). */
  settings: FamilySettings | null;
}

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession hors de la session');
  return s;
}

export type SessionState = { kind: 'loading' } | { kind: 'error'; error: unknown } | { kind: 'signed-out'; backend: Backend } | { kind: 'signed-in'; session: Session };

/** Charge la source de données, suit la connexion et la liste des membres. */
export function useSessionState(): [SessionState, () => void] {
  const [state, setState] = useState<SessionState>({ kind: 'loading' });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  // Abonnement aux connexions et déconnexions : une seule fois. (Le refaire à chaque rechargement
  // créait une boucle : Supabase signale la session à chaque nouvel abonnement.)
  useEffect(() => {
    let alive = true;
    let off: (() => void) | undefined;
    getBackend().then(
      (backend) => {
        if (alive) off = backend.onAuthChange(() => setTick((t) => t + 1));
      },
      () => undefined,
    );
    return () => {
      alive = false;
      off?.();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const backend = await getBackend();
        const me = await backend.currentUser();
        if (!alive) return;
        if (!me) {
          setState({ kind: 'signed-out', backend });
          return;
        }
        const [members, settings] = await Promise.all([backend.listMembers(), backend.settings().catch(() => null)]);
        if (!alive) return;
        // Source des jeux vidéo choisie par l'administrateur (avant d'afficher les écrans).
        setGameSource(settings?.gamesSource);
        setState({ kind: 'signed-in', session: { backend, me, members, self: members.find((m) => m.id === me.id), memberById: new Map(members.map((m) => [m.id, m])), settings } });
      } catch (error) {
        if (alive) setState({ kind: 'error', error });
      }
    })();
    return () => {
      alive = false;
    };
  }, [tick]);

  // Profil modifié (pseudo, avatar) : on recharge la liste des membres.
  useEffect(() => onDataChange(refresh), [refresh]);
  return [state, refresh];
}

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
