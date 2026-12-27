import { create } from 'zustand';
import type { User } from '../types/domain';
import {
  createLocalAccount,
  ensureMirroredSupabaseUser,
  getOrCreateGuestUser,
  listLocalUsers,
  signInLocalAccount,
  updateUserDisplayName,
} from '../db/repository';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

const SESSION_KEY = 'smart_gym_active_user_id_v1';

interface AuthState {
  currentUser: User | null;
  localUsers: User[];
  initialized: boolean;
  loading: boolean;
  error: string | null;
  supabaseEnabled: boolean;
  supabaseSessionEmail: string | null;
  initialize: () => Promise<void>;
  continueAsGuest: () => Promise<User>;
  signUpLocal: (displayName: string, email: string, password: string) => Promise<User>;
  signInLocal: (email: string, password: string) => Promise<User>;
  switchLocalUser: (userId: string) => Promise<void>;
  signInSupabase: (email: string, password: string) => Promise<void>;
  signUpSupabase: (displayName: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  renameCurrentUser: (name: string) => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  currentUser: null,
  localUsers: [],
  initialized: false,
  loading: false,
  error: null,
  supabaseEnabled: isSupabaseConfigured,
  supabaseSessionEmail: null,

  initialize: async () => {
    set({ loading: true, error: null });
    try {
      const users = await listLocalUsers();
      let savedUserId: string | null = null;
      try {
        savedUserId = localStorage.getItem(SESSION_KEY);
      } catch {
        savedUserId = null;
      }

      const supabase = getSupabaseClient();
      let supabaseSessionEmail: string | null = null;
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          supabaseSessionEmail = data.session.user.email ?? null;
        }
      }

      let active = savedUserId ? users.find((u) => u.id === savedUserId) ?? null : null;

      // On very first launch, automatically enter the local device profile so the app opens
      // straight into a usable gym companion with zero blocking walls (users can create/switch
      // password-protected accounts or connect Supabase anytime from Profile).
      if (!active && !savedUserId) {
        active = await getOrCreateGuestUser();
        try {
          localStorage.setItem(SESSION_KEY, active.id);
        } catch {
          // ignore storage quota errors
        }
      }

      const refreshedUsers = await listLocalUsers();
      set({
        currentUser: active,
        localUsers: refreshedUsers,
        supabaseSessionEmail,
        initialized: true,
        loading: false,
      });
    } catch (err) {
      set({
        initialized: true,
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to initialize profile',
      });
    }
  },

  continueAsGuest: async () => {
    set({ loading: true, error: null });
    try {
      const guest = await getOrCreateGuestUser();
      try {
        localStorage.setItem(SESSION_KEY, guest.id);
      } catch {
        // ignore
      }
      const localUsers = await listLocalUsers();
      set({ currentUser: guest, localUsers, loading: false });
      return guest;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start device profile';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  signUpLocal: async (displayName, email, password) => {
    set({ loading: true, error: null });
    try {
      const user = await createLocalAccount({ displayName, email, password });
      try {
        localStorage.setItem(SESSION_KEY, user.id);
      } catch {
        // ignore
      }
      const localUsers = await listLocalUsers();
      set({ currentUser: user, localUsers, loading: false });
      return user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign up failed';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  signInLocal: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const user = await signInLocalAccount(email, password);
      try {
        localStorage.setItem(SESSION_KEY, user.id);
      } catch {
        // ignore
      }
      const localUsers = await listLocalUsers();
      set({ currentUser: user, localUsers, loading: false });
      return user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  switchLocalUser: async (userId) => {
    const target = get().localUsers.find((u) => u.id === userId);
    if (!target) return;
    try {
      localStorage.setItem(SESSION_KEY, target.id);
    } catch {
      // ignore
    }
    set({ currentUser: target, error: null });
  },

  signInSupabase: async (email, password) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase is not configured in .env.');
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) throw new Error(error?.message || 'Cloud sign-in failed.');
      const mirrored = await ensureMirroredSupabaseUser({
        id: data.user.id,
        email: data.user.email ?? email,
        displayName: (data.user.user_metadata?.display_name as string) || email.split('@')[0],
      });
      try {
        localStorage.setItem(SESSION_KEY, mirrored.id);
      } catch {
        // ignore
      }
      const localUsers = await listLocalUsers();
      set({
        currentUser: mirrored,
        localUsers,
        supabaseSessionEmail: data.user.email ?? null,
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : 'Cloud sign-in failed' });
      throw err;
    }
  },

  signUpSupabase: async (displayName, email, password) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase is not configured in .env.');
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName } },
      });
      if (error) throw new Error(error.message);
      if (data.user) {
        const mirrored = await ensureMirroredSupabaseUser({
          id: data.user.id,
          email: data.user.email ?? email,
          displayName,
        });
        try {
          localStorage.setItem(SESSION_KEY, mirrored.id);
        } catch {
          // ignore
        }
        const localUsers = await listLocalUsers();
        set({
          currentUser: mirrored,
          localUsers,
          supabaseSessionEmail: data.session?.user?.email ?? null,
          loading: false,
        });
      } else {
        set({ loading: false });
      }
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : 'Cloud sign-up failed' });
      throw err;
    }
  },

  signOut: async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    try {
      localStorage.setItem(SESSION_KEY, 'SIGNED_OUT');
    } catch {
      // ignore
    }
    set({ currentUser: null, supabaseSessionEmail: null, error: null });
  },

  renameCurrentUser: async (name) => {
    const user = get().currentUser;
    if (!user) return;
    await updateUserDisplayName(user.id, name);
    const updated = { ...user, display_name: name.trim() };
    const localUsers = await listLocalUsers();
    set({ currentUser: updated, localUsers });
  },

  clearError: () => set({ error: null }),
}));
