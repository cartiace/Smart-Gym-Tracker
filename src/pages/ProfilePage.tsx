import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  Cloud,
  LogOut,
  UserCheck,
  Database,
  Sun,
  Moon,
  Monitor,
  Sliders,
  Timer,
  FileSpreadsheet,
  MapPin,
  Plus,
  Trash2,
  Edit3,
  Check,
  Sparkles,
  KeyRound,
  Cpu,
  Calendar,
  CalendarPlus,
  Award,
  Scale,
  DownloadCloud,
  RefreshCw,
} from 'lucide-react';
import { Card, Button, Input, Label, Select, Switch, Badge, ConfirmDialog } from '../components/ui/primitives';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  createGym,
  deleteBodyweightEntry,
  deleteGym,
  exportUserBackup,
  exportUserSpreadsheet,
  exportWorkoutHistoryCsv,
  logBodyweightEntry,
  pullBackupFromSupabase,
  pushBackupToSupabase,
  restoreUserBackup,
  setActiveGym,
  updateGym,
  updateUserPreferences,
} from '../db/repository';
import { clearAiApiKey, DEFAULT_AI_MODELS, getAiApiKey, setAiApiKey } from '../lib/ai-coach';
import { APP_VERSION, checkForAppUpdate } from '../lib/app-updates';
import { generateWorkoutCalendarIcs, toLocalDateKey, WEEKDAY_LABELS } from '../lib/calendar-ics';
import { TRAINING_GOAL_LIST, TRAINING_GOAL_PRESETS } from '../lib/training-goals';
import { displayToKg, formatShortDate, formatWeight, kgToDisplay } from '../lib/utils';
import { saveOrShareBinaryFile, saveOrShareTextFile } from '../lib/export-file';
import { preferencesSchema } from '../lib/validation';
import type { AiProvider, ReferenceSex, ThemeMode, TrainingGoal, WeightUnit } from '../types/domain';

export const ProfilePage: React.FC = () => {
  const {
    currentUser,
    localUsers,
    supabaseEnabled,
    supabaseSessionEmail,
    switchLocalUser,
    signOut,
    renameCurrentUser,
  } = useAuthStore();
  const { preferences, gyms, sessions, templates, days, refresh, resetForSignOut, toast, setAvailableUpdate } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const unit: WeightUnit = preferences?.weight_unit ?? 'kg';

  const [nameDraft, setNameDraft] = useState(currentUser?.display_name ?? '');
  const [newGymName, setNewGymName] = useState('');
  const [editingGymId, setEditingGymId] = useState<string | null>(null);
  const [editingGymName, setEditingGymName] = useState('');
  const [deleteGymTarget, setDeleteGymTarget] = useState<{ id: string; name: string } | null>(null);
  const [minReps, setMinReps] = useState(String(preferences?.default_min_reps ?? 8));
  const [maxReps, setMaxReps] = useState(String(preferences?.default_max_reps ?? 12));
  const [incDisplay, setIncDisplay] = useState(
    String(kgToDisplay(preferences?.default_weight_increment_kg ?? 2.5, unit))
  );
  const [restSec, setRestSec] = useState(String(preferences?.default_rest_seconds ?? 90));
  const [defaultGoal, setDefaultGoal] = useState<TrainingGoal>(preferences?.default_training_goal ?? 'hypertrophy');
  const [aiProvider, setAiProvider] = useState<AiProvider>(preferences?.ai_provider ?? 'gemini');
  const [aiModel, setAiModel] = useState(preferences?.ai_model ?? DEFAULT_AI_MODELS[preferences?.ai_provider ?? 'gemini']);
  const [aiProxyUrl, setAiProxyUrl] = useState(preferences?.ai_proxy_url ?? '');
  const [aiKeyDraft, setAiKeyDraft] = useState(() => (currentUser ? getAiApiKey(currentUser.id) : ''));
  const [bwInput, setBwInput] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);

  React.useEffect(() => {
    if (!preferences) return;
    setMinReps(String(preferences.default_min_reps));
    setMaxReps(String(preferences.default_max_reps));
    setIncDisplay(String(kgToDisplay(preferences.default_weight_increment_kg, preferences.weight_unit)));
    setRestSec(String(preferences.default_rest_seconds));
    setDefaultGoal(preferences.default_training_goal ?? 'hypertrophy');
    const nextProvider = preferences.ai_provider ?? 'gemini';
    setAiProvider(nextProvider);
    setAiModel(preferences.ai_model || DEFAULT_AI_MODELS[nextProvider]);
    setAiProxyUrl(preferences.ai_proxy_url ?? '');
  }, [
    preferences?.weight_unit,
    preferences?.default_weight_increment_kg,
    preferences?.default_min_reps,
    preferences?.default_max_reps,
    preferences?.default_rest_seconds,
    preferences?.default_training_goal,
    preferences?.ai_provider,
    preferences?.ai_model,
    preferences?.ai_proxy_url,
  ]);

  React.useEffect(() => {
    if (!currentUser) return;
    setAiKeyDraft(getAiApiKey(currentUser.id));
  }, [currentUser?.id]);

  if (!currentUser || !preferences) return null;

  const handleSavePrefs = async (patch?: Partial<{
    weight_unit: WeightUnit;
    theme: ThemeMode;
    auto_start_rest_timer: boolean;
    sound_enabled: boolean;
    vibration_enabled: boolean;
    default_training_goal: TrainingGoal;
    offline_suggestions_enabled: boolean;
    ai_coach_enabled: boolean;
    ai_provider: AiProvider;
    ai_model: string;
    ai_proxy_url: string;
    default_rest_weekdays: number[];
    ranks_enabled: boolean;
    bodyweight_sex: ReferenceSex;
    auto_check_updates: boolean;
    skipped_update_version: string | null;
  }>) => {
    const nextUnit = patch?.weight_unit ?? unit;
    const incKg = displayToKg(Number(incDisplay), unit);
    const parsed = preferencesSchema.safeParse({
      weight_unit: nextUnit,
      default_min_reps: minReps,
      default_max_reps: maxReps,
      default_weight_increment_kg: incKg > 0 ? incKg : preferences.default_weight_increment_kg,
      default_rest_seconds: restSec,
      auto_start_rest_timer: patch?.auto_start_rest_timer ?? preferences.auto_start_rest_timer,
      sound_enabled: patch?.sound_enabled ?? preferences.sound_enabled,
      vibration_enabled: patch?.vibration_enabled ?? preferences.vibration_enabled,
      theme: patch?.theme ?? preferences.theme,
      default_training_goal: patch?.default_training_goal ?? defaultGoal,
      offline_suggestions_enabled:
        patch?.offline_suggestions_enabled ?? (preferences.offline_suggestions_enabled !== false),
      ai_coach_enabled: patch?.ai_coach_enabled ?? Boolean(preferences.ai_coach_enabled),
      ai_provider: patch?.ai_provider ?? aiProvider,
      ai_model: patch?.ai_model ?? aiModel,
      ai_proxy_url: patch?.ai_proxy_url ?? aiProxyUrl,
      default_rest_weekdays: patch?.default_rest_weekdays ?? (preferences.default_rest_weekdays ?? []),
      ranks_enabled: patch?.ranks_enabled ?? (preferences.ranks_enabled !== false),
      bodyweight_sex: patch?.bodyweight_sex ?? (preferences.bodyweight_sex ?? 'male'),
      auto_check_updates: patch?.auto_check_updates ?? (preferences.auto_check_updates !== false),
      skipped_update_version:
        patch && 'skipped_update_version' in patch
          ? patch.skipped_update_version
          : (preferences.skipped_update_version ?? null),
    });

    if (!parsed.success) {
      toast({
        title: 'Invalid setting',
        description: parsed.error.issues[0]?.message ?? 'Please review your defaults.',
        variant: 'error',
      });
      return;
    }

    await updateUserPreferences(currentUser.id, parsed.data);
    await refresh();
    toast({ title: 'Preferences saved', variant: 'success' });
  };

  const handleExportSpreadsheet = async () => {
    setExportingSheet(true);
    try {
      const { base64, filename, sheetNames } = await exportUserSpreadsheet(currentUser);
      const result = await saveOrShareBinaryFile({
        filename,
        base64,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        title: 'Export SMART GYM Spreadsheet',
      });
      if (result !== 'cancelled') {
        toast({
          title: result === 'shared' ? 'Spreadsheet ready' : 'Spreadsheet downloaded',
          description: `${filename} (${sheetNames.length} sheets)`,
          variant: 'success',
        });
      }
    } catch (err) {
      toast({
        title: 'Spreadsheet export failed',
        description: err instanceof Error ? err.message : 'Unable to generate Excel file.',
        variant: 'error',
      });
    } finally {
      setExportingSheet(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const backup = await exportUserBackup(currentUser);
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `smart-gym-backup-${stamp}.json`;
      const result = await saveOrShareTextFile({
        filename,
        content: JSON.stringify(backup, null, 2),
        mimeType: 'application/json',
        title: 'Export SMART GYM Backup (JSON)',
      });
      if (result !== 'cancelled') {
        toast({
          title: result === 'shared' ? 'Backup ready' : 'Backup downloaded',
          description: filename,
          variant: 'success',
        });
      }
    } catch (err) {
      toast({
        title: 'Backup failed',
        description: err instanceof Error ? err.message : 'Unable to export backup.',
        variant: 'error',
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await exportWorkoutHistoryCsv(currentUser.id);
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `smart-gym-history-${stamp}.csv`;
      const result = await saveOrShareTextFile({
        filename,
        content: csv,
        mimeType: 'text/csv;charset=utf-8',
        title: 'Export SMART GYM History (CSV)',
      });
      if (result !== 'cancelled') {
        toast({
          title: result === 'shared' ? 'CSV ready' : 'CSV exported',
          description: filename,
          variant: 'success',
        });
      }
    } catch (err) {
      toast({
        title: 'CSV export failed',
        description: err instanceof Error ? err.message : 'Unable to export CSV.',
        variant: 'error',
      });
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await restoreUserBackup(currentUser.id, text);
      await refresh();
      toast({
        title: 'Backup restored',
        description: `Restored ${res.templatesRestored} splits and ${res.sessionsRestored} workout sessions.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Restore failed',
        description: err instanceof Error ? err.message : 'Invalid backup JSON file.',
        variant: 'error',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-3xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
          Profile & Settings
        </h1>
        <p className="text-sm text-[var(--text-muted)] mt-0.5">
          Units, default progressive overload rules, rest timer, backups, and accounts
        </p>
      </div>

      {/* Account Summary */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center font-display font-bold text-lg">
              {currentUser.display_name.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="font-display font-bold text-base text-[var(--text)]">{currentUser.display_name}</div>
              <div className="text-xs text-[var(--text-muted)]">{currentUser.email}</div>
              <div className="flex items-center gap-1.5 mt-1">
                <Badge variant="accent">
                  {currentUser.auth_provider === 'supabase' ? 'Supabase Cloud' : currentUser.is_guest ? 'Local Device Profile' : 'Protected Local Account'}
                </Badge>
              </div>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await signOut();
              resetForSignOut();
            }}
          >
            <LogOut className="h-4 w-4" /> Switch / Sign Out
          </Button>
        </div>

        <form
          className="flex gap-2 pt-2 border-t border-[var(--border)]"
          onSubmit={async (e) => {
            e.preventDefault();
            if (nameDraft.trim().length < 2) return;
            await renameCurrentUser(nameDraft.trim());
            toast({ title: 'Display name updated', variant: 'success' });
          }}
        >
          <Input
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Display name"
            className="flex-1"
          />
          <Button type="submit" variant="secondary">Save Name</Button>
        </form>

        {localUsers.length > 1 && (
          <div className="pt-2 border-t border-[var(--border)] space-y-2">
            <Label>Switch Device Account</Label>
            <div className="flex flex-wrap gap-2">
              {localUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={async () => {
                    await switchLocalUser(u.id);
                    await refresh(u.id);
                    toast({ title: `Switched to ${u.display_name}` });
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                    u.id === currentUser.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[rgba(200,241,53,0.3)]'
                      : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--border)]'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" /> {u.display_name}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* My Gyms */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <MapPin className="h-4.5 w-4.5 text-[var(--accent)]" /> My Gyms
          </h2>
          <Badge variant="muted">{gyms.length} {gyms.length === 1 ? 'gym' : 'gyms'}</Badge>
        </div>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Machine, cable, and other equipment weights track <strong>separately per gym</strong>.{' '}
          <strong>Dumbbell</strong> and <strong>Barbell</strong> lifts stay <strong>shared across all gyms</strong>.
        </p>

        <div className="space-y-2">
          {gyms.map((g) => {
            const isActive = preferences.active_gym_id === g.id;
            const isEditing = editingGymId === g.id;
            return (
              <div
                key={g.id}
                className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                {isEditing ? (
                  <form
                    className="flex gap-2 flex-1"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!editingGymName.trim()) return;
                      await updateGym(currentUser.id, g.id, { name: editingGymName.trim() });
                      setEditingGymId(null);
                      await refresh();
                      toast({ title: 'Gym renamed', variant: 'success' });
                    }}
                  >
                    <Input
                      value={editingGymName}
                      onChange={(e) => setEditingGymName(e.target.value)}
                      className="h-9"
                      autoFocus
                    />
                    <Button type="submit" size="sm">Save</Button>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setEditingGymId(null)}>Cancel</Button>
                  </form>
                ) : (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-sm text-[var(--text)] truncate">{g.name}</span>
                      {isActive && <Badge variant="accent">Active</Badge>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            await setActiveGym(currentUser.id, g.id);
                            await refresh();
                            toast({ title: `Active gym set to ${g.name}` });
                          }}
                        >
                          <Check className="h-3.5 w-3.5" /> Set Active
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGymId(g.id);
                          setEditingGymName(g.name);
                        }}
                        aria-label={`Rename ${g.name}`}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {gyms.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setDeleteGymTarget({ id: g.id, name: g.name })}
                          aria-label={`Delete ${g.name}`}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[#f87171] hover:bg-[rgba(239,68,68,0.1)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newGymName.trim()) return;
            await createGym(currentUser.id, { name: newGymName.trim(), setActive: true });
            setNewGymName('');
            await refresh();
            toast({ title: 'Gym added', description: 'Set as your active gym.', variant: 'success' });
          }}
        >
          <Input
            value={newGymName}
            onChange={(e) => setNewGymName(e.target.value)}
            placeholder="Add gym (e.g., Office Gym, Home Gym)"
            className="flex-1"
          />
          <Button type="submit" variant="secondary">
            <Plus className="h-4 w-4" /> Add
          </Button>
        </form>
      </Card>

      {/* Units & Appearance */}
      <Card className="p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-[var(--text)]">Units & Theme</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label>Weight Unit</Label>
            <Select
              value={unit}
              onChange={(e) => handleSavePrefs({ weight_unit: e.target.value as WeightUnit })}
            >
              <option value="kg">Kilograms (kg)</option>
              <option value="lbs">Pounds (lbs)</option>
            </Select>
          </div>
          <div>
            <Label>Theme</Label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] h-11">
              {([
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'system', label: 'Auto', icon: Monitor },
              ] as const).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSavePrefs({ theme: t.id })}
                    className={`rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      preferences.theme === t.id
                        ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" /> {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {/* App Updates */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <DownloadCloud className="h-4.5 w-4.5 text-[var(--accent)]" /> App Updates
          </h2>
          <Badge variant="muted">Current: v{APP_VERSION}</Badge>
        </div>

        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
          <div>
            <div className="text-sm font-semibold text-[var(--text)]">Notify on app open</div>
            <div className="text-xs text-[var(--text-muted)]">
              Checks GitHub Releases on launch and shows Update / Close / Skip when a newer version is available.
            </div>
          </div>
          <Switch
            checked={preferences.auto_check_updates !== false}
            onCheckedChange={(val) => handleSavePrefs({ auto_check_updates: val })}
            ariaLabel="Toggle automatic update notifications"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant="secondary"
            disabled={checkingUpdate}
            onClick={async () => {
              setCheckingUpdate(true);
              try {
                const res = await checkForAppUpdate();
                if (res.status === 'update_available' && res.update) {
                  setAvailableUpdate(res.update);
                } else if (res.status === 'up_to_date') {
                  toast({
                    title: `You're up to date (v${APP_VERSION})`,
                    description: 'No newer release found on GitHub.',
                    variant: 'success',
                  });
                } else {
                  toast({
                    title: 'Could not check for updates',
                    description: res.errorMessage || 'Check your internet connection and try again.',
                    variant: 'error',
                  });
                }
              } finally {
                setCheckingUpdate(false);
              }
            }}
          >
            <RefreshCw className={`h-4 w-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Checking…' : 'Check for Updates'}
          </Button>
          {preferences.skipped_update_version && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => handleSavePrefs({ skipped_update_version: null })}
            >
              Reset skipped (v{preferences.skipped_update_version})
            </Button>
          )}
        </div>
      </Card>

      {/* Schedule & Default Rest Days */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Calendar className="h-4.5 w-4.5 text-[var(--accent)]" /> Schedule &amp; Default Rest Days
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const activeTpl =
                templates.find((t) => t.id === preferences.active_template_id) ??
                templates.find((t) => t.is_active) ??
                templates[0] ??
                null;
              const tplDays = activeTpl
                ? days.filter((d) => d.template_id === activeTpl.id)
                : [];
              const ics = generateWorkoutCalendarIcs({
                sessions,
                activeTemplate: activeTpl,
                templateDays: tplDays,
                defaultRestWeekdays: preferences.default_rest_weekdays ?? [],
                unit,
              });
              const filename = `smart-gym-calendar-${toLocalDateKey(new Date())}.ics`;
              const res = await saveOrShareTextFile({
                filename,
                content: ics,
                mimeType: 'text/calendar;charset=utf-8',
                title: 'Export SMART GYM Calendar (.ics)',
              });
              if (res !== 'cancelled') {
                toast({
                  title: 'Calendar exported',
                  description: 'Import into Google Calendar, Apple Calendar, or Outlook.',
                  variant: 'success',
                });
              }
            }}
          >
            <CalendarPlus className="h-4 w-4" /> Export .ics
          </Button>
        </div>

        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Tap the weekdays you normally take off (e.g., <strong>Sat</strong> &amp; <strong>Sun</strong>). They won’t break your streak and show as scheduled rest days on your Dashboard &amp; Calendar. If you lift on a default rest day, tap <strong>Train Anyway (Count Today)</strong> and it still counts!
        </p>

        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAY_LABELS.map((w) => {
            const current = preferences.default_rest_weekdays ?? [];
            const isRest = current.includes(w.idx);
            return (
              <button
                key={w.idx}
                type="button"
                onClick={() => {
                  const next = isRest
                    ? current.filter((d) => d !== w.idx)
                    : [...current, w.idx];
                  void handleSavePrefs({ default_rest_weekdays: next });
                }}
                className={`h-11 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  isRest
                    ? 'bg-[rgba(56,189,248,0.18)] text-[#38bdf8] border-[rgba(56,189,248,0.45)]'
                    : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]'
                }`}
              >
                {w.short}
              </button>
            );
          })}
        </div>
        <div className="text-[11px] text-[var(--text-dim)]">
          {(preferences.default_rest_weekdays ?? []).length === 0
            ? 'No default rest days selected (legacy 2-day gap bridge active).'
            : `Default rest days: ${WEEKDAY_LABELS.filter((w) => (preferences.default_rest_weekdays ?? []).includes(w.idx)).map((w) => w.long).join(', ')}.`}
        </div>
      </Card>

      {/* Strength Ranks & Bodyweight Tracker */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Award className="h-4.5 w-4.5 text-[var(--accent)]" /> Strength Ranks &amp; Bodyweight
          </h2>
          <Switch
            checked={preferences.ranks_enabled !== false}
            onCheckedChange={(val) => handleSavePrefs({ ranks_enabled: val })}
            ariaLabel="Toggle Strength Ranks"
          />
        </div>

        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Compares your estimated 1RM on standardized free-weight &amp; bodyweight lifts against trained lifters at your bodyweight across 8 crest badges (<strong>Iron I → Mythic Atlas</strong>).
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>Reference Category</Label>
            <Select
              value={preferences.bodyweight_sex ?? 'male'}
              onChange={(e) => handleSavePrefs({ bodyweight_sex: e.target.value as ReferenceSex })}
            >
              <option value="male">Male Lifter Standards</option>
              <option value="female">Female Lifter Standards</option>
              <option value="unisex">Blended / General</option>
            </Select>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = Number(bwInput);
              if (!Number.isFinite(val) || val <= 0) return;
              const kg = displayToKg(val, unit);
              if (kg < 20 || kg > 400) {
                toast({ title: 'Enter a valid bodyweight', variant: 'error' });
                return;
              }
              await logBodyweightEntry(currentUser.id, kg);
              setBwInput('');
              await refresh();
              toast({ title: 'Bodyweight logged', description: formatWeight(kg, unit), variant: 'success' });
            }}
          >
            <Label className="flex items-center gap-1">
              <Scale className="h-3.5 w-3.5 text-[var(--accent)]" /> Log Bodyweight ({unit})
            </Label>
            <div className="flex gap-2">
              <Input
                type="number"
                inputMode="decimal"
                step="0.1"
                value={bwInput}
                onChange={(e) => setBwInput(e.target.value)}
                placeholder={
                  preferences.bodyweight_kg
                    ? String(kgToDisplay(preferences.bodyweight_kg, unit))
                    : unit === 'kg'
                    ? 'e.g., 75'
                    : 'e.g., 165'
                }
                className="tabular-nums flex-1"
              />
              <Button type="submit" variant="secondary">Log</Button>
            </div>
          </form>
        </div>

        {(preferences.bodyweight_log ?? []).length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
              Recent Weigh-Ins (Current: {preferences.bodyweight_kg ? formatWeight(preferences.bodyweight_kg, unit) : '—'})
            </div>
            <div className="flex flex-wrap gap-2">
              {(preferences.bodyweight_log ?? []).slice(0, 6).map((entry) => (
                <div
                  key={entry.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs tabular-nums"
                >
                  <strong className="text-[var(--text)]">{formatWeight(entry.weight_kg, unit)}</strong>
                  <span className="text-[var(--text-dim)]">{formatShortDate(entry.recorded_at)}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteBodyweightEntry(currentUser.id, entry.id);
                      await refresh();
                    }}
                    aria-label="Delete weigh-in"
                    className="text-[var(--text-dim)] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Coaching & AI Suggestions */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-[var(--accent)]" /> Coaching &amp; AI Suggestions
          </h2>
          <Badge
            variant={
              preferences.offline_suggestions_enabled === false && !preferences.ai_coach_enabled
                ? 'muted'
                : 'accent'
            }
          >
            {preferences.offline_suggestions_enabled === false && !preferences.ai_coach_enabled
              ? 'Pure Manual Mode'
              : preferences.ai_coach_enabled && preferences.offline_suggestions_enabled !== false
              ? 'Hybrid (Offline + AI)'
              : preferences.ai_coach_enabled
              ? 'AI Only'
              : 'Offline Engine'}
          </Badge>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
            <div>
              <div className="text-sm font-semibold text-[var(--text)] flex items-center gap-1.5">
                <Cpu className="h-4 w-4 text-[var(--accent)]" /> Offline Goal-Based Suggestions
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Auto-calculates rep/weight targets &amp; plateau hints locally with zero internet. Turn off for pure manual tracking.
              </div>
            </div>
            <Switch
              checked={preferences.offline_suggestions_enabled !== false}
              onCheckedChange={(val) => handleSavePrefs({ offline_suggestions_enabled: val })}
              ariaLabel="Toggle offline goal-based suggestions"
            />
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
            <div>
              <div className="text-sm font-semibold text-[var(--text)] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[var(--info)]" /> AI Coach (On-Demand)
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Adds “Ask AI” inside workouts &amp; AI Reviews on Analytics using your own API key or proxy.
              </div>
            </div>
            <Switch
              checked={Boolean(preferences.ai_coach_enabled)}
              onCheckedChange={(val) => handleSavePrefs({ ai_coach_enabled: val })}
              ariaLabel="Toggle AI Coach"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--border)] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
            <div>
              <Label>Default Training Goal</Label>
              <Select
                value={defaultGoal}
                onChange={(e) => {
                  const g = e.target.value as TrainingGoal;
                  setDefaultGoal(g);
                  void handleSavePrefs({ default_training_goal: g });
                }}
              >
                {TRAINING_GOAL_LIST.map((g) => (
                  <option key={g} value={g}>
                    {TRAINING_GOAL_PRESETS[g].label}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-11"
              onClick={() => {
                const preset = TRAINING_GOAL_PRESETS[defaultGoal];
                setMinReps(String(preset.minReps));
                setMaxReps(String(preset.maxReps));
                setIncDisplay(String(kgToDisplay(preset.weightIncrementKg, unit)));
                setRestSec(String(preset.restSeconds));
                toast({
                  title: `${preset.shortLabel} preset loaded`,
                  description: 'Click "Save Progression Defaults" below to apply.',
                });
              }}
            >
              Load Goal Preset
            </Button>
          </div>
          <p className="text-xs text-[var(--text-dim)]">
            {TRAINING_GOAL_PRESETS[defaultGoal].description} You can override the goal per split or per exercise anytime.
          </p>
        </div>

        {preferences.ai_coach_enabled && (
          <div className="pt-3 border-t border-[var(--border)] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>AI Provider</Label>
                <Select
                  value={aiProvider}
                  onChange={(e) => {
                    const p = e.target.value as AiProvider;
                    setAiProvider(p);
                    setAiModel(DEFAULT_AI_MODELS[p]);
                  }}
                >
                  <option value="gemini">Google Gemini (BYOK)</option>
                  <option value="openai">OpenAI (BYOK)</option>
                  <option value="custom_proxy">Custom Proxy / OpenAI-Compatible</option>
                </Select>
              </div>
              <div>
                <Label>Model Name</Label>
                <Input
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder={DEFAULT_AI_MODELS[aiProvider]}
                />
              </div>
            </div>

            {aiProvider === 'custom_proxy' && (
              <div>
                <Label>Proxy Endpoint URL</Label>
                <Input
                  value={aiProxyUrl}
                  onChange={(e) => setAiProxyUrl(e.target.value)}
                  placeholder="https://your-worker.workers.dev/v1/chat/completions"
                />
              </div>
            )}

            <div>
              <Label className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[var(--accent)]" /> API Key (Device-Only)
              </Label>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={aiKeyDraft}
                  onChange={(e) => setAiKeyDraft(e.target.value)}
                  placeholder={
                    aiProvider === 'custom_proxy' ? 'Optional bearer token' : 'Paste your API key'
                  }
                  className="flex-1"
                />
                {aiKeyDraft && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      clearAiApiKey(currentUser.id);
                      setAiKeyDraft('');
                      toast({ title: 'API key cleared from device' });
                    }}
                  >
                    Clear
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-dim)] mt-1">
                Stored only in this device’s local storage and <strong>never</strong> included in JSON backups or Excel exports. All numeric weight suggestions are safety-clamped before applying.
              </p>
            </div>

            <Button
              size="sm"
              onClick={async () => {
                setAiApiKey(currentUser.id, aiKeyDraft);
                await handleSavePrefs({
                  ai_provider: aiProvider,
                  ai_model: aiModel.trim() || DEFAULT_AI_MODELS[aiProvider],
                  ai_proxy_url: aiProxyUrl.trim(),
                });
              }}
            >
              Save AI Settings
            </Button>
          </div>
        )}
      </Card>

      {/* Progressive Overload Defaults */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Sliders className="h-4.5 w-4.5 text-[var(--accent)]" /> Default Progressive Overload Rules
          </h2>
          <Badge variant="muted">All sets together</Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label>Default Min Reps</Label>
            <Input type="number" min={1} max={100} value={minReps} onChange={(e) => setMinReps(e.target.value)} className="tabular-nums" />
          </div>
          <div>
            <Label>Default Max Reps</Label>
            <Input type="number" min={1} max={100} value={maxReps} onChange={(e) => setMaxReps(e.target.value)} className="tabular-nums" />
          </div>
          <div>
            <Label>Default Step ({unit})</Label>
            <Input type="number" step="0.1" min={0.1} value={incDisplay} onChange={(e) => setIncDisplay(e.target.value)} className="tabular-nums" />
          </div>
        </div>
        <p className="text-xs text-[var(--text-dim)]">
          Applies to newly added exercises. Existing exercises retain their own custom progression settings.
        </p>
        <Button size="sm" onClick={() => handleSavePrefs()}>Save Progression Defaults</Button>
      </Card>

      {/* Rest Timer Preferences */}
      <Card className="p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
          <Timer className="h-4.5 w-4.5 text-[var(--accent)]" /> Rest Timer
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label>Default Duration (seconds)</Label>
            <div className="flex gap-2">
              <Input type="number" min={5} max={1800} value={restSec} onChange={(e) => setRestSec(e.target.value)} className="tabular-nums" />
              <Button variant="secondary" onClick={() => handleSavePrefs()}>Save</Button>
            </div>
          </div>
        </div>
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-[var(--text)]">Auto-start after completing a set</div>
              <div className="text-xs text-[var(--text-muted)]">Starts the non-blocking timer automatically</div>
            </div>
            <Switch
              checked={preferences.auto_start_rest_timer}
              onCheckedChange={(val) => handleSavePrefs({ auto_start_rest_timer: val })}
              ariaLabel="Auto-start rest timer"
            />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-[var(--text)]">Sound cue on finish</div>
              <div className="text-xs text-[var(--text-muted)]">Subtle chime when rest ends</div>
            </div>
            <Switch
              checked={preferences.sound_enabled}
              onCheckedChange={(val) => handleSavePrefs({ sound_enabled: val })}
              ariaLabel="Toggle sound cue"
            />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-[var(--text)]">Vibration feedback</div>
              <div className="text-xs text-[var(--text-muted)]">Supported on compatible mobile devices</div>
            </div>
            <Switch
              checked={preferences.vibration_enabled}
              onCheckedChange={(val) => handleSavePrefs({ vibration_enabled: val })}
              ariaLabel="Toggle vibration"
            />
          </div>
        </div>
      </Card>

      {/* Supabase Cloud Sync */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Cloud className="h-4.5 w-4.5 text-[var(--info)]" /> Supabase PostgreSQL Sync
          </h2>
          <Badge variant={supabaseEnabled ? 'success' : 'muted'}>
            {supabaseEnabled ? 'Configured' : 'Local Only'}
          </Badge>
        </div>
        {supabaseEnabled ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              {supabaseSessionEmail
                ? `Signed in to Supabase as ${supabaseSessionEmail}. Push or pull your complete database anytime.`
                : 'Sign out and sign in with the Cloud Sync tab to push/pull your workout history across devices.'}
            </p>
            {supabaseSessionEmail && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    try {
                      await pushBackupToSupabase(currentUser);
                      toast({ title: 'Synced to cloud', variant: 'success' });
                    } catch (err) {
                      toast({ title: 'Sync failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
                    } finally {
                      setSyncing(false);
                    }
                  }}
                >
                  Push to Supabase
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    try {
                      const res = await pullBackupFromSupabase(currentUser.id);
                      await refresh();
                      toast({ title: 'Pulled from cloud', description: `${res.sessionsPulled} sessions loaded.`, variant: 'success' });
                    } catch (err) {
                      toast({ title: 'Pull failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
                    } finally {
                      setSyncing(false);
                    }
                  }}
                >
                  Pull from Supabase
                </Button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Running 100% offline with local IndexedDB relational persistence. To enable multi-device cloud sync, apply the migration in{' '}
            <code className="text-[var(--accent)]">supabase/migrations/0001_initial_schema.sql</code> and{' '}
            <code className="text-[var(--accent)]">0002_gyms_and_swaps.sql</code> and set{' '}
            <code className="text-[var(--accent)]">VITE_SUPABASE_URL</code> &amp;{' '}
            <code className="text-[var(--accent)]">VITE_SUPABASE_ANON_KEY</code> in your <code className="text-[var(--accent)]">.env</code> file.
          </p>
        )}
      </Card>

      {/* Export, Backup & Restore */}
      <Card className="p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
          <Database className="h-4.5 w-4.5 text-[var(--accent)]" /> Data Backup & Export
        </h2>
        <div className="flex flex-wrap gap-2.5">
          <Button size="sm" onClick={handleExportSpreadsheet} disabled={exportingSheet}>
            <FileSpreadsheet className="h-4 w-4" />
            {exportingSheet ? 'Generating Spreadsheet…' : 'Export Spreadsheet (.xlsx)'}
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportJson}>
            <Download className="h-4 w-4" /> Export Full Backup (JSON)
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <FileSpreadsheet className="h-4 w-4" /> Export History (CSV)
          </Button>
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" /> Restore Backup
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleRestoreFile}
            className="hidden"
          />
        </div>
        <p className="text-xs text-[var(--text-dim)]">
          Spreadsheet export (.xlsx) creates 9 sheets — Summary, Gyms, Workouts, Sets Log, Progression Rules, Progression History, Personal Records, Splits &amp; Blocks, and Custom Exercises — ready for Excel or Google Sheets. Full JSON backups can be restored anytime.
        </p>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteGymTarget)}
        onClose={() => setDeleteGymTarget(null)}
        onConfirm={async () => {
          if (!deleteGymTarget) return;
          try {
            await deleteGym(currentUser.id, deleteGymTarget.id);
            await refresh();
            toast({ title: 'Gym removed', description: 'Past workout history snapshots remain intact.' });
          } catch (err) {
            toast({ title: 'Cannot delete gym', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
          }
        }}
        title={`Delete ${deleteGymTarget?.name ?? 'gym'}?`}
        message="This removes the gym profile from your selector, while keeping all past workout history snapshots intact."
        confirmLabel="Delete Gym"
        destructive
      />
    </div>
  );
};
