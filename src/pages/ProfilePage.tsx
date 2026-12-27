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
} from 'lucide-react';
import { Card, Button, Input, Label, Select, Switch, Badge } from '../components/ui/primitives';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  exportUserBackup,
  exportUserSpreadsheet,
  exportWorkoutHistoryCsv,
  pullBackupFromSupabase,
  pushBackupToSupabase,
  restoreUserBackup,
  updateUserPreferences,
} from '../db/repository';
import { displayToKg, kgToDisplay } from '../lib/utils';
import { saveOrShareBinaryFile, saveOrShareTextFile } from '../lib/export-file';
import { preferencesSchema } from '../lib/validation';
import type { ThemeMode, WeightUnit } from '../types/domain';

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
  const { preferences, refresh, resetForSignOut, toast } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const unit: WeightUnit = preferences?.weight_unit ?? 'kg';

  const [nameDraft, setNameDraft] = useState(currentUser?.display_name ?? '');
  const [minReps, setMinReps] = useState(String(preferences?.default_min_reps ?? 8));
  const [maxReps, setMaxReps] = useState(String(preferences?.default_max_reps ?? 12));
  const [incDisplay, setIncDisplay] = useState(
    String(kgToDisplay(preferences?.default_weight_increment_kg ?? 2.5, unit))
  );
  const [restSec, setRestSec] = useState(String(preferences?.default_rest_seconds ?? 90));
  const [syncing, setSyncing] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);

  React.useEffect(() => {
    if (!preferences) return;
    setMinReps(String(preferences.default_min_reps));
    setMaxReps(String(preferences.default_max_reps));
    setIncDisplay(String(kgToDisplay(preferences.default_weight_increment_kg, preferences.weight_unit)));
    setRestSec(String(preferences.default_rest_seconds));
  }, [preferences?.weight_unit, preferences?.default_weight_increment_kg, preferences?.default_min_reps, preferences?.default_max_reps, preferences?.default_rest_seconds]);

  if (!currentUser || !preferences) return null;

  const handleSavePrefs = async (patch?: Partial<{
    weight_unit: WeightUnit;
    theme: ThemeMode;
    auto_start_rest_timer: boolean;
    sound_enabled: boolean;
    vibration_enabled: boolean;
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
            <code className="text-[var(--accent)]">supabase/migrations/0001_initial_schema.sql</code> and set{' '}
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
          Spreadsheet export (.xlsx) creates 8 sheets — Summary, Workouts, Sets Log, Progression Rules, Progression History, Personal Records, Splits &amp; Blocks, and Custom Exercises — ready for Excel or Google Sheets. Full JSON backups can be restored anytime.
        </p>
      </Card>
    </div>
  );
};
