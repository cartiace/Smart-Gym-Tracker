import React, { useEffect, useState } from 'react';
import { Timer, Play, Pause, RotateCcw, SkipForward, ChevronDown, ChevronUp, Plus, Minus } from 'lucide-react';
import { useRestTimerStore } from '../../store/useRestTimerStore';
import { useAppStore } from '../../store/useAppStore';
import { cn, formatDuration } from '../../lib/utils';

const PRESETS = [30, 60, 90, 120];

export const RestTimerBar: React.FC<{ insideActiveWorkout?: boolean }> = ({ insideActiveWorkout = false }) => {
  const {
    status,
    durationSeconds,
    remainingSeconds,
    expanded,
    start,
    pause,
    resume,
    skip,
    reset,
    adjustSeconds,
    setExpanded,
    tick,
  } = useRestTimerStore();
  const prefs = useAppStore((s) => s.preferences);
  const [customSec, setCustomSec] = useState(String(prefs?.default_rest_seconds ?? 90));

  useEffect(() => {
    const id = window.setInterval(() => {
      tick(prefs?.sound_enabled ?? true, prefs?.vibration_enabled ?? true);
    }, 250);
    return () => window.clearInterval(id);
  }, [tick, prefs?.sound_enabled, prefs?.vibration_enabled]);

  // Hide completely when idle outside active workout
  if (!insideActiveWorkout && status === 'idle') return null;

  const progress =
    durationSeconds > 0
      ? Math.max(0, Math.min(100, ((durationSeconds - remainingSeconds) / durationSeconds) * 100))
      : 0;

  return (
    <div
      className={cn(
        'fixed right-0 z-30 px-3 sm:px-6 transition-all pointer-events-none',
        insideActiveWorkout
          ? 'left-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
          : 'left-0 md:left-60 lg:left-64 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4'
      )}
    >
      <div className="max-w-2xl mx-auto pointer-events-auto">
        <div
          className={cn(
            'rounded-2xl border shadow-2xl backdrop-blur-md overflow-hidden transition-colors',
            status === 'finished'
              ? 'bg-[#1f290a]/95 border-[var(--accent)]'
              : 'bg-[var(--surface)]/95 border-[var(--border-strong)]'
          )}
        >
          {/* Progress hairline */}
          {(status === 'running' || status === 'paused' || status === 'finished') && (
            <div className="h-1 w-full bg-[var(--surface-2)]">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${status === 'finished' ? 100 : progress}%` }}
              />
            </div>
          )}

          {/* Compact non-blocking bar */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              <div
                className={cn(
                  'h-9 w-9 rounded-xl flex items-center justify-center shrink-0',
                  status === 'running' || status === 'finished'
                    ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                    : 'bg-[var(--surface-2)] text-[var(--accent)]'
                )}
              >
                <Timer className="h-4.5 w-4.5" />
              </div>
              <div className="text-left min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {status === 'finished'
                    ? 'Rest complete'
                    : status === 'running'
                    ? 'Resting'
                    : status === 'paused'
                    ? 'Timer paused'
                    : 'Rest timer'}
                </div>
                <div className="font-display text-lg font-bold tabular-nums leading-tight text-[var(--text)]">
                  {formatDuration(remainingSeconds)}
                </div>
              </div>
              {expanded ? (
                <ChevronDown className="h-4 w-4 text-[var(--text-dim)] ml-1" />
              ) : (
                <ChevronUp className="h-4 w-4 text-[var(--text-dim)] ml-1" />
              )}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {status === 'running' ? (
                <button
                  type="button"
                  onClick={pause}
                  aria-label="Pause rest timer"
                  className="h-9 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Pause className="h-3.5 w-3.5" /> Pause
                </button>
              ) : status === 'paused' ? (
                <button
                  type="button"
                  onClick={resume}
                  aria-label="Resume rest timer"
                  className="h-9 px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" /> Resume
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => start(prefs?.default_rest_seconds ?? 90)}
                  aria-label="Start rest timer"
                  className="h-9 px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" /> {status === 'finished' ? 'Restart' : 'Start'}
                </button>
              )}

              {status !== 'idle' && (
                <button
                  type="button"
                  onClick={skip}
                  aria-label="Skip rest timer"
                  className="h-9 w-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center cursor-pointer"
                  title="Skip"
                >
                  <SkipForward className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Expandable controls */}
          {expanded && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--border)] space-y-3">
              <div className="grid grid-cols-4 gap-2">
                {PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => start(sec)}
                    className={cn(
                      'h-10 rounded-xl text-xs font-bold tabular-nums border transition-colors cursor-pointer',
                      durationSeconds === sec && status === 'running'
                        ? 'bg-[var(--accent)] text-[var(--accent-text)] border-transparent'
                        : 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--border)] hover:border-[var(--accent)]'
                    )}
                  >
                    {sec}s
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => adjustSeconds(-15)}
                    className="h-9 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold flex items-center gap-1 cursor-pointer hover:bg-[var(--surface-hover)]"
                  >
                    <Minus className="h-3.5 w-3.5" /> 15s
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustSeconds(15)}
                    className="h-9 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold flex items-center gap-1 cursor-pointer hover:bg-[var(--surface-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" /> 15s
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    className="h-9 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold flex items-center gap-1 cursor-pointer hover:bg-[var(--surface-hover)] text-[var(--text-muted)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </button>
                </div>

                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(customSec);
                    if (Number.isFinite(parsed) && parsed >= 5) {
                      start(parsed);
                    }
                  }}
                >
                  <input
                    type="number"
                    min={5}
                    max={1800}
                    value={customSec}
                    onChange={(e) => setCustomSec(e.target.value)}
                    aria-label="Custom rest duration in seconds"
                    className="w-16 h-9 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] px-2 text-center text-xs font-semibold tabular-nums text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-9 px-3 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] border border-[rgba(200,241,53,0.28)] text-xs font-bold cursor-pointer"
                  >
                    Set
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
