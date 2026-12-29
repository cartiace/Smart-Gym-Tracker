import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { WeightUnit } from '../types/domain';

export const KG_TO_LBS = 2.2046226218;

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function roundWeight(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function kgToDisplay(kg: number, unit: WeightUnit): number {
  if (unit === 'lbs') {
    return Math.round(kg * KG_TO_LBS * 10) / 10;
  }
  return roundWeight(kg);
}

export function displayToKg(value: number, unit: WeightUnit): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (unit === 'lbs') {
    return Math.round((value / KG_TO_LBS) * 1000) / 1000;
  }
  return roundWeight(value);
}

export function formatWeightNumber(kg: number, unit: WeightUnit): string {
  const num = kgToDisplay(kg, unit);
  return Number.isInteger(num) ? String(num) : num.toFixed(num * 10 % 1 === 0 ? 1 : 2).replace(/\.?0+$/, '');
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${formatWeightNumber(kg, unit)} ${unit}`;
}

export function formatVolume(volumeKg: number, unit: WeightUnit): string {
  const val = unit === 'lbs' ? volumeKg * KG_TO_LBS : volumeKg;
  if (val >= 10000) {
    return `${(val / 1000).toFixed(1)}k ${unit}`;
  }
  return `${Math.round(val).toLocaleString()} ${unit}`;
}

export function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatDurationHuman(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${sec}s`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays === 0 && now.getDate() === date.getDate()) return 'Today';
  if (diffDays === 0 || (diffDays === 1 && now.getDate() - date.getDate() === 1)) return 'Yesterday';
  if (diffDays < 7 && diffDays > 0) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: now.getFullYear() !== date.getFullYear() ? 'numeric' : undefined });
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getStartOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + diff);
  return d;
}

export function getWeekKey(iso: string): string {
  const start = getStartOfWeek(new Date(iso));
  return start.toISOString().slice(0, 10);
}

export function epley1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return roundWeight(weightKg);
  return roundWeight(weightKg * (1 + reps / 30));
}

export function formatSetsInline(
  sets: Array<{ weight_kg: number; reps: number; is_completed?: boolean; is_skipped?: boolean }>,
  unit: WeightUnit
): string {
  if (sets.length === 0) return 'No sets logged';
  const validSets = sets.filter((s) => !s.is_skipped && s.is_completed !== false);
  if (validSets.length === 0) {
    return sets.map(() => '—').join(' / ');
  }
  const weights = new Set(validSets.map((s) => formatWeightNumber(s.weight_kg, unit)));
  if (weights.size === 1) {
    const w = formatWeight(validSets[0].weight_kg, unit);
    const repsStr = sets
      .map((s) => (s.is_skipped || s.is_completed === false ? '—' : String(s.reps)))
      .join(' / ');
    return `${w} — ${repsStr}`;
  }
  return sets
    .map((s) => {
      if (s.is_skipped) return 'Skip';
      if (s.is_completed === false) return '—';
      return `${formatWeightNumber(s.weight_kg, unit)}×${s.reps}`;
    })
    .join(', ');
}

export interface PreviousSetsSummary {
  totalSets: number;
  completedSets: number;
  totalReps: number;
  totalVolumeKg: number;
  setsLabel: string;
}

export function summarizePreviousSets(
  sets: Array<{ weight_kg: number; reps: number; is_completed?: boolean; is_skipped?: boolean }>
): PreviousSetsSummary {
  const completed = sets.filter((s) => !s.is_skipped && s.is_completed !== false);
  const totalSets = sets.length;
  const completedSets = completed.length;
  const totalReps = completed.reduce((sum, s) => sum + s.reps, 0);
  const totalVolumeKg = roundWeight(completed.reduce((sum, s) => sum + s.weight_kg * s.reps, 0));
  const setsLabel =
    completedSets === totalSets
      ? `${completedSets} set${completedSets === 1 ? '' : 's'}`
      : `${completedSets}/${totalSets} sets`;

  return { totalSets, completedSets, totalReps, totalVolumeKg, setsLabel };
}

export interface SetDeltaComparison {
  kind: 'up' | 'match' | 'down';
  label: string;
}

export function compareSetWithPrevious(
  current: { weight_kg: number; reps: number },
  previous: { weight_kg: number; reps: number },
  unit: WeightUnit
): SetDeltaComparison {
  const weightDiffKg = roundWeight(current.weight_kg - previous.weight_kg);
  const displayWeightDiff =
    Math.round((kgToDisplay(current.weight_kg, unit) - kgToDisplay(previous.weight_kg, unit)) * 10) / 10;
  const repDiff = current.reps - previous.reps;

  if (Math.abs(weightDiffKg) >= 0.05 && Math.abs(displayWeightDiff) >= 0.1) {
    const absW = Math.abs(displayWeightDiff);
    const formattedAbsW = `${Number.isInteger(absW) ? absW : absW.toFixed(1).replace(/\.0$/, '')} ${unit}`;
    if (displayWeightDiff > 0) {
      if (repDiff > 0) return { kind: 'up', label: `+${formattedAbsW}, +${repDiff}r` };
      if (repDiff < 0) return { kind: 'up', label: `+${formattedAbsW} (${repDiff}r)` };
      return { kind: 'up', label: `+${formattedAbsW}` };
    }
    return { kind: 'down', label: `-${formattedAbsW}` };
  }

  if (repDiff > 0) {
    return { kind: 'up', label: `+${repDiff} rep${repDiff === 1 ? '' : 's'}` };
  }
  if (repDiff < 0) {
    return { kind: 'down', label: `${repDiff} rep${repDiff === -1 ? '' : 's'}` };
  }
  return { kind: 'match', label: 'Matched' };
}

export function formatTargetPattern(weightKg: number, reps: number, setCount: number, unit: WeightUnit): string {
  const repsPattern = Array.from({ length: Math.max(1, setCount) }, () => String(reps)).join(' / ');
  return `${formatWeight(weightKg, unit)} — ${repsPattern}`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
