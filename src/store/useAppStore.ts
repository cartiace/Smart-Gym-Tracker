import { create } from 'zustand';
import type {
  AppRoute,
  CompletedExercise,
  CompletedSet,
  Exercise,
  ExerciseProgressionHistory,
  Gym,
  HydratedWorkoutSession,
  PersonalRecord,
  ProgressionSettings,
  UserPreferences,
  WorkoutCompletionResult,
  WorkoutDay,
  WorkoutExercise,
  WorkoutSession,
  WorkoutTemplate,
} from '../types/domain';
import { loadUserBundle } from '../db/repository';
import type { AvailableUpdateInfo } from '../lib/app-updates';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'error';
}

interface AppState {
  route: AppRoute;
  selectedExerciseId: string | null;
  selectedSessionId: string | null;
  activeWorkoutCompletion: WorkoutCompletionResult | null;

  userId: string | null;
  hydrated: boolean;
  loading: boolean;

  preferences: UserPreferences | null;
  gyms: Gym[];
  templates: WorkoutTemplate[];
  days: WorkoutDay[];
  workoutExercises: WorkoutExercise[];
  exercises: Exercise[];
  progressionSettings: ProgressionSettings[];
  sessions: WorkoutSession[];
  completedExercises: CompletedExercise[];
  completedSets: CompletedSet[];
  progressionHistory: ExerciseProgressionHistory[];
  personalRecords: PersonalRecord[];
  activeSession: HydratedWorkoutSession | null;

  toasts: ToastMessage[];
  availableUpdate: AvailableUpdateInfo | null;

  navigate: (route: AppRoute, opts?: { exerciseId?: string | null; sessionId?: string | null }) => void;
  setCompletionResult: (result: WorkoutCompletionResult | null) => void;
  setAvailableUpdate: (update: AvailableUpdateInfo | null) => void;
  refresh: (userId?: string) => Promise<void>;
  resetForSignOut: () => void;
  toast: (t: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  route: 'home',
  selectedExerciseId: null,
  selectedSessionId: null,
  activeWorkoutCompletion: null,

  userId: null,
  hydrated: false,
  loading: false,

  preferences: null,
  gyms: [],
  templates: [],
  days: [],
  workoutExercises: [],
  exercises: [],
  progressionSettings: [],
  sessions: [],
  completedExercises: [],
  completedSets: [],
  progressionHistory: [],
  personalRecords: [],
  activeSession: null,

  toasts: [],
  availableUpdate: null,

  navigate: (route, opts) => {
    set({
      route,
      ...(opts && 'exerciseId' in opts ? { selectedExerciseId: opts.exerciseId ?? null } : {}),
      ...(opts && 'sessionId' in opts ? { selectedSessionId: opts.sessionId ?? null } : {}),
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  },

  setCompletionResult: (result) => set({ activeWorkoutCompletion: result }),
  setAvailableUpdate: (update) => set({ availableUpdate: update }),

  refresh: async (overrideUserId) => {
    const uid = overrideUserId ?? get().userId;
    if (!uid) return;
    set({ loading: true, userId: uid });
    try {
      const bundle = await loadUserBundle(uid);
      set({
        userId: uid,
        hydrated: true,
        loading: false,
        preferences: bundle.preferences,
        gyms: bundle.gyms,
        templates: bundle.templates,
        days: bundle.days,
        workoutExercises: bundle.workoutExercises,
        exercises: bundle.exercises,
        progressionSettings: bundle.progressionSettings,
        sessions: bundle.sessions,
        completedExercises: bundle.completedExercises,
        completedSets: bundle.completedSets,
        progressionHistory: bundle.progressionHistory,
        personalRecords: bundle.personalRecords,
        activeSession: bundle.activeSession,
      });
    } catch (err) {
      set({ loading: false, hydrated: true });
      get().toast({
        title: 'Database Error',
        description: err instanceof Error ? err.message : 'Unable to load your workout data.',
        variant: 'error',
      });
    }
  },

  resetForSignOut: () =>
    set({
      userId: null,
      hydrated: false,
      loading: false,
      route: 'home',
      selectedExerciseId: null,
      selectedSessionId: null,
      activeWorkoutCompletion: null,
      preferences: null,
      gyms: [],
      templates: [],
      days: [],
      workoutExercises: [],
      exercises: [],
      progressionSettings: [],
      sessions: [],
      completedExercises: [],
      completedSets: [],
      progressionHistory: [],
      personalRecords: [],
      activeSession: null,
    }),

  toast: (t) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...t, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3600);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((item) => item.id !== id) })),
}));
