import { create } from 'zustand';

const STORAGE_KEY = 'smart_gym_rest_timer_v1';

interface PersistedTimer {
  status: 'idle' | 'running' | 'paused' | 'finished';
  durationSeconds: number;
  remainingSeconds: number;
  endTimeMs: number | null;
  expanded: boolean;
}

function loadPersisted(): PersistedTimer {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error('empty');
    const parsed = JSON.parse(raw) as PersistedTimer;
    if (parsed.status === 'running' && parsed.endTimeMs) {
      const rem = Math.max(0, Math.ceil((parsed.endTimeMs - Date.now()) / 1000));
      return {
        ...parsed,
        remainingSeconds: rem,
        status: rem === 0 ? 'finished' : 'running',
        endTimeMs: rem === 0 ? null : parsed.endTimeMs,
      };
    }
    return parsed;
  } catch {
    return {
      status: 'idle',
      durationSeconds: 90,
      remainingSeconds: 90,
      endTimeMs: null,
      expanded: false,
    };
  }
}

function savePersisted(state: PersistedTimer): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function triggerFinishFeedback(soundEnabled: boolean, vibrationEnabled: boolean): void {
  if (vibrationEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate([180, 100, 180]);
  }
  if (soundEnabled && typeof window !== 'undefined') {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Audio playback blocked or unsupported
    }
  }
}

interface RestTimerState extends PersistedTimer {
  start: (durationSeconds?: number) => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  reset: () => void;
  adjustSeconds: (delta: number) => void;
  setExpanded: (expanded: boolean) => void;
  tick: (soundEnabled?: boolean, vibrationEnabled?: boolean) => void;
}

const initial = loadPersisted();

export const useRestTimerStore = create<RestTimerState>((set, get) => ({
  ...initial,

  start: (duration) => {
    const dur = Math.max(5, Math.min(1800, Math.round(duration ?? get().durationSeconds)));
    const next: PersistedTimer = {
      status: 'running',
      durationSeconds: dur,
      remainingSeconds: dur,
      endTimeMs: Date.now() + dur * 1000,
      expanded: get().expanded,
    };
    savePersisted(next);
    set(next);
  },

  pause: () => {
    const s = get();
    if (s.status !== 'running') return;
    const rem = s.endTimeMs ? Math.max(0, Math.ceil((s.endTimeMs - Date.now()) / 1000)) : s.remainingSeconds;
    const next: PersistedTimer = {
      status: 'paused',
      durationSeconds: s.durationSeconds,
      remainingSeconds: rem,
      endTimeMs: null,
      expanded: s.expanded,
    };
    savePersisted(next);
    set(next);
  },

  resume: () => {
    const s = get();
    if (s.status !== 'paused' || s.remainingSeconds <= 0) return;
    const next: PersistedTimer = {
      status: 'running',
      durationSeconds: s.durationSeconds,
      remainingSeconds: s.remainingSeconds,
      endTimeMs: Date.now() + s.remainingSeconds * 1000,
      expanded: s.expanded,
    };
    savePersisted(next);
    set(next);
  },

  skip: () => {
    const next: PersistedTimer = {
      status: 'idle',
      durationSeconds: get().durationSeconds,
      remainingSeconds: get().durationSeconds,
      endTimeMs: null,
      expanded: false,
    };
    savePersisted(next);
    set(next);
  },

  reset: () => {
    const dur = get().durationSeconds;
    const next: PersistedTimer = {
      status: 'idle',
      durationSeconds: dur,
      remainingSeconds: dur,
      endTimeMs: null,
      expanded: get().expanded,
    };
    savePersisted(next);
    set(next);
  },

  adjustSeconds: (delta) => {
    const s = get();
    if (s.status === 'running' && s.endTimeMs) {
      const nextEnd = Math.max(Date.now() + 1000, s.endTimeMs + delta * 1000);
      const rem = Math.max(1, Math.ceil((nextEnd - Date.now()) / 1000));
      const nextDur = Math.max(rem, s.durationSeconds);
      const next: PersistedTimer = {
        ...s,
        durationSeconds: nextDur,
        remainingSeconds: rem,
        endTimeMs: nextEnd,
      };
      savePersisted(next);
      set(next);
    } else {
      const rem = Math.max(5, Math.min(1800, s.remainingSeconds + delta));
      const next: PersistedTimer = {
        ...s,
        durationSeconds: s.status === 'idle' ? rem : Math.max(rem, s.durationSeconds),
        remainingSeconds: rem,
      };
      savePersisted(next);
      set(next);
    }
  },

  setExpanded: (expanded) => {
    const s = get();
    const next: PersistedTimer = {
      status: s.status,
      durationSeconds: s.durationSeconds,
      remainingSeconds: s.remainingSeconds,
      endTimeMs: s.endTimeMs,
      expanded,
    };
    savePersisted(next);
    set({ expanded });
  },

  tick: (soundEnabled = true, vibrationEnabled = true) => {
    const s = get();
    if (s.status !== 'running' || !s.endTimeMs) return;
    const rem = Math.max(0, Math.ceil((s.endTimeMs - Date.now()) / 1000));
    if (rem === 0) {
      const next: PersistedTimer = {
        status: 'finished',
        durationSeconds: s.durationSeconds,
        remainingSeconds: 0,
        endTimeMs: null,
        expanded: true,
      };
      savePersisted(next);
      set(next);
      triggerFinishFeedback(soundEnabled, vibrationEnabled);
    } else if (rem !== s.remainingSeconds) {
      set({ remainingSeconds: rem });
    }
  },
}));
