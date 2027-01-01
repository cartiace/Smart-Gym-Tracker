import React, { useMemo, useState } from 'react';
import { Search, Clock, Calendar, ArrowLeftRight, Moon, Dumbbell, History as HistoryIcon, Trash2, MapPin, Edit3, List } from 'lucide-react';
import { Card, Input, Select, Badge, Modal, Button, EmptyState, ConfirmDialog } from '../components/ui/primitives';
import { EditWorkoutModal } from '../components/workout/EditWorkoutModal';
import { WorkoutCalendar } from '../components/analytics/WorkoutCalendar';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { deleteWorkoutSession, hydrateSession, logUnscheduledRestDay, startWorkoutSession } from '../db/repository';
import type { HydratedWorkoutSession, WorkoutSession } from '../types/domain';
import {
  formatDateTime,
  formatDurationHuman,
  formatSetsInline,
  formatVolume,
} from '../lib/utils';

export const HistoryPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.currentUser);
  const {
    sessions,
    gyms,
    templates,
    days,
    completedExercises,
    completedSets,
    preferences,
    selectedSessionId,
    navigate,
    refresh,
    toast,
  } = useAppStore();

  const unit = preferences?.weight_unit ?? 'kg';
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [query, setQuery] = useState('');
  const [gymFilter, setGymFilter] = useState('All');
  const [blockFilter, setBlockFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState<'all' | '7' | '30' | '90'>('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutSession | null>(null);
  const [editTarget, setEditTarget] = useState<HydratedWorkoutSession | null>(null);

  const completedSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'completed')
        .sort((a, b) => new Date(b.completed_at ?? b.started_at).getTime() - new Date(a.completed_at ?? a.started_at).getTime()),
    [sessions]
  );

  const blockNames = useMemo(
    () => Array.from(new Set(completedSessions.map((s) => s.workout_day_name_snapshot))).sort(),
    [completedSessions]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    return completedSessions.filter((s) => {
      if (gymFilter !== 'All' && s.gym_id !== gymFilter) return false;
      if (blockFilter !== 'All' && s.workout_day_name_snapshot !== blockFilter) return false;
      if (dateFilter !== 'all') {
        const cutoff = now - Number(dateFilter) * 86_400_000;
        if (new Date(s.completed_at ?? s.started_at).getTime() < cutoff) return false;
      }
      if (!q) return true;
      const exNames = completedExercises
        .filter((ce) => ce.session_id === s.id)
        .map((ce) => ce.exercise_name_snapshot.toLowerCase());
      return (
        s.workout_day_name_snapshot.toLowerCase().includes(q) ||
        s.template_name_snapshot.toLowerCase().includes(q) ||
        exNames.some((n) => n.includes(q))
      );
    });
  }, [completedSessions, completedExercises, query, gymFilter, blockFilter, dateFilter]);

  const activeDetailSession = useMemo(() => {
    if (!selectedSessionId) return null;
    const raw = completedSessions.find((s) => s.id === selectedSessionId);
    if (!raw) return null;
    return hydrateSession(raw, completedExercises, completedSets);
  }, [selectedSessionId, completedSessions, completedExercises, completedSets]);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const compared = useMemo(() => {
    if (compareIds.length !== 2) return null;
    const s1 = completedSessions.find((s) => s.id === compareIds[0]);
    const s2 = completedSessions.find((s) => s.id === compareIds[1]);
    if (!s1 || !s2) return null;
    return [
      hydrateSession(s1, completedExercises, completedSets),
      hydrateSession(s2, completedExercises, completedSets),
    ] as const;
  }, [compareIds, completedSessions, completedExercises, completedSets]);

  return (
    <div className="space-y-6 min-w-0 max-w-full animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
            Workout History
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            {completedSessions.length} permanently recorded session{completedSessions.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'list' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <List className="h-3.5 w-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'calendar' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" /> Calendar
            </button>
          </div>

          {viewMode === 'list' && compareIds.length === 2 && (
            <Button size="sm" onClick={() => setCompareOpen(true)}>
              <ArrowLeftRight className="h-4 w-4" /> Compare Selected (2)
            </Button>
          )}
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <WorkoutCalendar
          sessions={sessions}
          activeTemplate={
            templates.find((t) => t.id === preferences?.active_template_id) ??
            templates.find((t) => t.is_active) ??
            templates[0] ??
            null
          }
          templateDays={days.filter(
            (d) =>
              d.template_id ===
              (templates.find((t) => t.id === preferences?.active_template_id) ??
                templates.find((t) => t.is_active) ??
                templates[0])?.id
          )}
          defaultRestWeekdays={preferences?.default_rest_weekdays ?? []}
          unit={unit}
          onOpenSession={(sessionId) => navigate('history', { sessionId })}
          onLogRestForDate={async (isoDate) => {
            if (!currentUser) return;
            await logUnscheduledRestDay(currentUser.id, 'Recovery', 'Marked rest day from calendar.', isoDate);
            await refresh();
            toast({ title: 'Rest day logged', variant: 'success' });
          }}
          onDeleteRestSession={async (session) => {
            if (!currentUser) return;
            await deleteWorkoutSession(currentUser.id, session.id);
            await refresh();
            toast({ title: 'Rest day removed' });
          }}
          onStartWorkoutToday={async () => {
            if (!currentUser) return;
            const activeTpl =
              templates.find((t) => t.id === preferences?.active_template_id) ??
              templates.find((t) => t.is_active) ??
              templates[0] ??
              null;
            const tplDays = activeTpl
              ? days.filter((d) => d.template_id === activeTpl.id).sort((a, b) => a.order_index - b.order_index)
              : [];
            const nextDay =
              tplDays.find((d) => d.id === activeTpl?.cycle_cursor_day_id) ?? tplDays[0] ?? null;
            await startWorkoutSession(currentUser.id, {
              templateId: activeTpl?.id ?? null,
              workoutDayId: nextDay?.day_type === 'workout' ? nextDay.id : null,
              customName: nextDay?.day_type === 'workout' ? nextDay.name : 'Quick Workout',
              gymId: preferences?.active_gym_id ?? null,
            });
            await refresh();
            navigate('active-workout');
          }}
          onExportSuccess={(msg) => toast({ title: 'Calendar exported', description: msg, variant: 'success' })}
        />
      ) : (
        <>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto] gap-2.5">
        <div className="relative">
          <Search className="h-4 w-4 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by split, block, or exercise..."
            className="pl-10"
          />
        </div>
        {gyms.length > 1 && (
          <Select value={gymFilter} onChange={(e) => setGymFilter(e.target.value)}>
            <option value="All">All Gyms</option>
            {gyms.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </Select>
        )}
        <Select value={blockFilter} onChange={(e) => setBlockFilter(e.target.value)}>
          <option value="All">All Blocks</option>
          {blockNames.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </Select>
        <Select value={dateFilter} onChange={(e) => setDateFilter(e.target.value as 'all' | '7' | '30' | '90')}>
          <option value="all">All Time</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
        </Select>
      </div>

      {completedSessions.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="h-6 w-6" />}
          title="No recorded workouts yet"
          description="Every finished workout is saved immutably here — even if you later rename blocks or switch splits."
          action={<Button onClick={() => navigate('home')}>Go to Dashboard</Button>}
        />
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--text-muted)]">
          No workouts match your search filters.
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const exList = completedExercises
              .filter((ce) => ce.session_id === s.id && ce.status !== 'skipped')
              .sort((a, b) => a.order_index - b.order_index);
            const isSelectedForCompare = compareIds.includes(s.id);

            return (
              <Card
                key={s.id}
                className={`p-4 transition-colors ${isSelectedForCompare ? 'border-[var(--accent)]' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('history', { sessionId: s.id })}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-base text-[var(--text)]">
                        {s.workout_day_name_snapshot}
                      </span>
                      <Badge variant="muted">{s.template_name_snapshot}</Badge>
                      {s.gym_name_snapshot && gyms.length > 1 && (
                        <Badge variant="info">
                          <MapPin className="h-3 w-3" /> {s.gym_name_snapshot}
                        </Badge>
                      )}
                      {s.workout_type === 'rest' && (
                        <Badge variant="info"><Moon className="h-3 w-3" /> Rest</Badge>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1 flex items-center gap-3 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {formatDateTime(s.completed_at ?? s.started_at)}
                      </span>
                      {s.workout_type === 'workout' && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {formatDurationHuman(s.duration_seconds)}
                        </span>
                      )}
                    </div>
                    {exList.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {exList.slice(0, 5).map((ce) => (
                          <span
                            key={ce.id}
                            className="text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--surface-2)] text-[var(--text-muted)]"
                          >
                            {ce.exercise_name_snapshot}
                          </span>
                        ))}
                        {exList.length > 5 && (
                          <span className="text-[11px] text-[var(--text-dim)] px-1">+{exList.length - 5} more</span>
                        )}
                      </div>
                    )}
                  </button>

                  <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2 shrink-0">
                    {s.workout_type === 'workout' && (
                      <div className="text-left sm:text-right tabular-nums">
                        <div className="font-display text-lg font-bold text-[var(--accent)]">
                          {formatVolume(s.total_volume_kg, unit)}
                        </div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                          {s.total_sets_completed} sets • {s.total_reps_completed} reps
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      {s.workout_type === 'workout' && (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleCompare(s.id)}
                            className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                              isSelectedForCompare
                                ? 'bg-[var(--accent)] text-[var(--accent-text)] border-transparent'
                                : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)]'
                            }`}
                          >
                            {isSelectedForCompare ? 'Selected' : 'Compare'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditTarget(hydrateSession(s, completedExercises, completedSets))}
                            aria-label={`Edit ${s.workout_day_name_snapshot} workout`}
                            title="Edit workout"
                            className="h-7 w-7 rounded-lg flex items-center justify-center bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[rgba(200,241,53,0.4)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        aria-label={`Delete ${s.workout_day_name_snapshot} workout`}
                        title="Delete workout"
                        className="h-7 w-7 rounded-lg flex items-center justify-center bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[#f87171] hover:border-[rgba(239,68,68,0.4)] hover:bg-[rgba(239,68,68,0.1)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Session Detail Modal */}
      <Modal
        open={Boolean(activeDetailSession)}
        onClose={() => navigate('history', { sessionId: null })}
        title={activeDetailSession?.workout_day_name_snapshot ?? 'Workout Details'}
        description={
          activeDetailSession
            ? `${activeDetailSession.gym_name_snapshot ? `${activeDetailSession.gym_name_snapshot} • ` : ''}${activeDetailSession.template_name_snapshot} • ${formatDateTime(activeDetailSession.completed_at ?? activeDetailSession.started_at)}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {activeDetailSession && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[var(--surface-2)] p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-[var(--text-dim)]">Volume</div>
                <div className="font-display font-bold text-base tabular-nums text-[var(--accent)]">
                  {formatVolume(activeDetailSession.total_volume_kg, unit)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-[var(--text-dim)]">Sets</div>
                <div className="font-display font-bold text-base tabular-nums text-[var(--text)]">
                  {activeDetailSession.total_sets_completed}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-[var(--text-dim)]">Duration</div>
                <div className="font-display font-bold text-base tabular-nums text-[var(--text)]">
                  {formatDurationHuman(activeDetailSession.duration_seconds)}
                </div>
              </div>
            </div>

            {activeDetailSession.notes && (
              <div className="rounded-xl bg-[var(--surface-2)] p-3 text-xs text-[var(--text-muted)]">
                <strong className="text-[var(--text)] block mb-1">Session Notes</strong>
                {activeDetailSession.notes}
              </div>
            )}

            <div className="space-y-3">
              {activeDetailSession.exercises.map((ce) => (
                <div key={ce.id} className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => navigate('exercise-detail', { exerciseId: ce.exercise_id })}
                      className="font-display font-bold text-sm text-[var(--text)] hover:text-[var(--accent)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Dumbbell className="h-3.5 w-3.5 text-[var(--accent)]" /> {ce.exercise_name_snapshot}
                    </button>
                    <div className="flex items-center gap-1.5">
                      {ce.replaced_exercise_name_snapshot && (
                        <Badge variant="accent">Swapped from {ce.replaced_exercise_name_snapshot}</Badge>
                      )}
                      {ce.status === 'skipped' && <Badge variant="muted">Skipped</Badge>}
                    </div>
                  </div>
                  <div className="text-xs text-[var(--text-muted)] tabular-nums">
                    {formatSetsInline(ce.sets.filter((s) => !s.is_warmup), unit)}
                  </div>
                  {ce.notes && <div className="text-[11px] text-[var(--text-dim)] italic">{ce.notes}</div>}
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[var(--border)] flex justify-between gap-2">
              {activeDetailSession.workout_type === 'workout' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditTarget(activeDetailSession)}
                >
                  <Edit3 className="h-4 w-4" /> Edit Workout
                </Button>
              ) : (
                <div />
              )}
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDeleteTarget(activeDetailSession)}
              >
                <Trash2 className="h-4 w-4" /> Delete Workout
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <EditWorkoutModal
        session={editTarget}
        unit={unit}
        onClose={() => setEditTarget(null)}
        onSaved={() => setEditTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!currentUser || !deleteTarget) return;
          const deletedId = deleteTarget.id;
          const deletedName = deleteTarget.workout_day_name_snapshot;
          await deleteWorkoutSession(currentUser.id, deletedId);
          setCompareIds((prev) => prev.filter((id) => id !== deletedId));
          if (selectedSessionId === deletedId) {
            navigate('history', { sessionId: null });
          }
          await refresh();
          toast({
            title: `${deletedName} workout deleted`,
            description: 'Progression targets, PRs, and cycle position were updated.',
          });
        }}
        title={`Delete ${deleteTarget?.workout_day_name_snapshot ?? 'workout'}?`}
        message="This permanently removes this workout from history along with its sets, personal records, and progression decision, rolling targets back to your previous state."
        confirmLabel="Delete Workout"
        destructive
      />

      {/* Side-by-side Workout Comparison Modal */}
      <Modal
        open={compareOpen && Boolean(compared)}
        onClose={() => setCompareOpen(false)}
        title="Compare Workouts"
        maxWidthClass="max-w-2xl"
      >
        {compared && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {compared.map((s) => (
              <div key={s.id} className="rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] p-4 space-y-3">
                <div>
                  <div className="font-display font-bold text-base text-[var(--text)]">{s.workout_day_name_snapshot}</div>
                  <div className="text-[11px] text-[var(--text-dim)]">{formatDateTime(s.completed_at ?? s.started_at)}</div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div className="bg-[var(--surface)] rounded-lg p-2">
                    <span className="text-[var(--text-dim)] block text-[10px] uppercase">Volume</span>
                    <strong className="text-[var(--accent)]">{formatVolume(s.total_volume_kg, unit)}</strong>
                  </div>
                  <div className="bg-[var(--surface)] rounded-lg p-2">
                    <span className="text-[var(--text-dim)] block text-[10px] uppercase">Sets / Reps</span>
                    <strong>{s.total_sets_completed} / {s.total_reps_completed}</strong>
                  </div>
                </div>
                <div className="space-y-2 pt-2 border-t border-[var(--border)]">
                  {s.exercises.filter((ce) => ce.status !== 'skipped').map((ce) => (
                    <div key={ce.id} className="text-xs">
                      <div className="font-semibold text-[var(--text)]">{ce.exercise_name_snapshot}</div>
                      <div className="text-[var(--text-muted)] tabular-nums">
                        {formatSetsInline(ce.sets.filter((st) => !st.is_warmup), unit)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};
