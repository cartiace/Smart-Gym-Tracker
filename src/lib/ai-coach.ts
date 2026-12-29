import { z } from 'zod';
import type { AiProvider, SetEffort, TrainingGoal, WeightUnit } from '../types/domain';
import { getTrainingGoalPreset } from './training-goals';
import { roundWeight } from './utils';

export const DEFAULT_AI_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  custom_proxy: 'gpt-4o-mini',
};

const AI_KEY_PREFIX = 'smart-gym-ai-key:';

export function getAiApiKey(userId: string): string {
  try {
    return window.localStorage.getItem(`${AI_KEY_PREFIX}${userId}`) ?? '';
  } catch {
    return '';
  }
}

export function setAiApiKey(userId: string, apiKey: string): void {
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      window.localStorage.removeItem(`${AI_KEY_PREFIX}${userId}`);
    } else {
      window.localStorage.setItem(`${AI_KEY_PREFIX}${userId}`, trimmed);
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function clearAiApiKey(userId: string): void {
  try {
    window.localStorage.removeItem(`${AI_KEY_PREFIX}${userId}`);
  } catch {
    // Ignore
  }
}

export interface AiCoachConfig {
  provider: AiProvider;
  model?: string;
  apiKey: string;
  proxyUrl?: string;
}

export interface AiExerciseContext {
  exerciseName: string;
  muscleGroup: string;
  equipmentType: string;
  trainingGoal: TrainingGoal;
  unit: WeightUnit;
  prescribedSets: number;
  minReps: number;
  maxReps: number;
  weightIncrementKg: number;
  currentTargetWeightKg: number | null;
  currentTargetReps: number | null;
  offlineSuggestionsEnabled: boolean;
  offlineHeadline?: string | null;
  plateauHolds: number;
  exerciseNotes: string;
  sessionNotes: string;
  recentSessions: Array<{
    date: string;
    sets: Array<{
      setNumber: number;
      weightKg: number;
      reps: number;
      completed: boolean;
      skipped: boolean;
      effort?: SetEffort | null;
    }>;
  }>;
}

const rawExerciseSuggestionSchema = z.object({
  recommended_weight_kg: z.coerce.number().min(0).max(2000),
  recommended_reps: z.coerce.number().int().min(1).max(200),
  recommended_sets: z.coerce.number().int().min(1).max(20),
  recommended_rest_seconds: z.coerce.number().int().min(10).max(900).optional().default(90),
  headline: z.string().trim().min(1).max(140),
  reason: z.string().trim().min(1).max(500),
  caution: z.string().trim().max(300).nullable().optional().default(null),
  suggested_swap: z.string().trim().max(120).nullable().optional().default(null),
});

export interface AiExerciseSuggestion extends z.infer<typeof rawExerciseSuggestionSchema> {
  clamped: boolean;
}

const rawWorkoutReviewSchema = z.object({
  summary: z.string().trim().min(1).max(500),
  wins: z.array(z.string().trim().min(1).max(220)).max(5).default([]),
  focus_areas: z.array(z.string().trim().min(1).max(220)).max(5).default([]),
  adjustments: z.array(z.string().trim().min(1).max(240)).max(5).default([]),
});

export type AiWorkoutReview = z.infer<typeof rawWorkoutReviewSchema>;

export interface AiWorkoutReviewContext {
  splitName: string;
  trainingGoal: TrainingGoal;
  unit: WeightUnit;
  recentSessionCount: number;
  daysCovered: number;
  recentSessions: Array<{
    date: string;
    dayName: string;
    durationMinutes: number;
    totalSets: number;
    totalVolumeKg: number;
    notes: string;
  }>;
  exerciseHighlights: Array<{
    name: string;
    status: string;
    bestWeightKg: number;
    weightDeltaKg: number;
    repsDeltaLast: number;
    sessionCount: number;
  }>;
}

export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('AI response did not contain valid JSON.');
  }
}

/**
 * Validates and clamps AI numeric recommendations so the model can never suggest unsafe weight jumps.
 */
export function sanitizeAiExerciseSuggestion(
  raw: unknown,
  ctx: Pick<AiExerciseContext, 'trainingGoal' | 'weightIncrementKg' | 'currentTargetWeightKg' | 'recentSessions'>
): AiExerciseSuggestion {
  const parsed = rawExerciseSuggestionSchema.parse(raw);

  const lastCompletedWeight =
    ctx.recentSessions
      .flatMap((s) => s.sets)
      .find((s) => s.completed && !s.skipped && s.weightKg > 0)?.weightKg ?? null;
  const anchorWeight = ctx.currentTargetWeightKg ?? lastCompletedWeight ?? 0;

  let weightKg = roundWeight(Math.max(0, parsed.recommended_weight_kg));
  let clamped = false;
  let caution = parsed.caution ?? null;

  if (anchorWeight > 0) {
    const maxUp =
      ctx.trainingGoal === 'plyo'
        ? 0
        : Math.max(roundWeight(ctx.weightIncrementKg * 2), roundWeight(anchorWeight * 0.15));
    const maxAllowed = roundWeight(anchorWeight + maxUp);
    const minAllowed = roundWeight(Math.max(0, anchorWeight * 0.7));

    if (weightKg > maxAllowed) {
      weightKg = maxAllowed;
      clamped = true;
      const clampNote =
        ctx.trainingGoal === 'plyo'
          ? 'Load capped for Plyo safety — prioritize explosive speed and landing quality.'
          : `Load capped at ${maxAllowed} kg for safety (prevented an aggressive jump).`;
      caution = caution ? `${caution} ${clampNote}` : clampNote;
    } else if (weightKg < minAllowed) {
      weightKg = minAllowed;
      clamped = true;
      const clampNote = `Deload capped at ${minAllowed} kg (max -30% drop from anchor weight).`;
      caution = caution ? `${caution} ${clampNote}` : clampNote;
    }
  }

  return {
    recommended_weight_kg: weightKg,
    recommended_reps: Math.min(100, Math.max(1, parsed.recommended_reps)),
    recommended_sets: Math.min(12, Math.max(1, parsed.recommended_sets)),
    recommended_rest_seconds: Math.min(600, Math.max(15, parsed.recommended_rest_seconds)),
    headline: parsed.headline,
    reason: parsed.reason,
    caution,
    suggested_swap: parsed.suggested_swap ?? null,
    clamped,
  };
}

async function callProviderJson(config: AiCoachConfig, systemPrompt: string, userPayload: unknown): Promise<unknown> {
  const model = (config.model || DEFAULT_AI_MODELS[config.provider]).trim();
  const userText = JSON.stringify(userPayload);

  if (config.provider === 'gemini') {
    if (!config.apiKey.trim()) {
      throw new Error('Add your Gemini API key in Profile → Coaching & AI.');
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey.trim(),
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.25,
        },
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Gemini request failed (${res.status}). ${errBody.slice(0, 140)}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Gemini returned an empty response.');
    return extractJsonObject(rawText);
  }

  const endpoint =
    config.provider === 'custom_proxy'
      ? (config.proxyUrl || '').trim()
      : 'https://api.openai.com/v1/chat/completions';

  if (!endpoint) {
    throw new Error('Enter your custom AI proxy URL in Profile → Coaching & AI.');
  }
  if (config.provider === 'openai' && !config.apiKey.trim()) {
    throw new Error('Add your OpenAI API key in Profile → Coaching & AI.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.25,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userText },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`AI request failed (${res.status}). ${errBody.slice(0, 140)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    content?: string;
  };
  const rawText = json.choices?.[0]?.message?.content ?? json.content;
  if (typeof rawText === 'string') {
    return extractJsonObject(rawText);
  }
  return json;
}

export async function requestAiExerciseSuggestion(
  config: AiCoachConfig,
  ctx: AiExerciseContext
): Promise<AiExerciseSuggestion> {
  const goalPreset = getTrainingGoalPreset(ctx.trainingGoal);
  const systemPrompt = [
    'You are an experienced strength & conditioning coach inside the SMART GYM app.',
    `The user's active training goal for this exercise is "${goalPreset.label}" (${goalPreset.description}).`,
    'Analyze the recorded history, effort tags (easy/good/hard/max), plateau holds, and any pain/fatigue notes.',
    'All numeric weight values in your input and output MUST be in kilograms (kg), rounded sensibly (e.g. 0.5 or 2.5 kg steps).',
    'Never suggest reckless weight jumps. For plyometrics, prioritize quality/explosiveness and full rest over adding load.',
    'If the notes mention joint pain or poor sleep, suggest a safe adjustment or exercise swap.',
    'Respond ONLY with a single JSON object matching:',
    '{"recommended_weight_kg": number, "recommended_reps": integer, "recommended_sets": integer, "recommended_rest_seconds": integer, "headline": string, "reason": string, "caution": string|null, "suggested_swap": string|null}',
  ].join(' ');

  const raw = await callProviderJson(config, systemPrompt, ctx);
  return sanitizeAiExerciseSuggestion(raw, ctx);
}

export async function requestAiWorkoutReview(
  config: AiCoachConfig,
  ctx: AiWorkoutReviewContext
): Promise<AiWorkoutReview> {
  const goalPreset = getTrainingGoalPreset(ctx.trainingGoal);
  const systemPrompt = [
    'You are an experienced strength & conditioning coach reviewing real workout data from the SMART GYM app.',
    `Primary training goal: "${goalPreset.label}".`,
    'Use ONLY the numbers provided. Never fabricate PRs or sessions.',
    'Give concise, actionable coaching tailored to the training goal, progression trends, and session notes.',
    'Respond ONLY with a single JSON object matching:',
    '{"summary": string, "wins": string[], "focus_areas": string[], "adjustments": string[]}',
  ].join(' ');

  const raw = await callProviderJson(config, systemPrompt, ctx);
  return rawWorkoutReviewSchema.parse(raw);
}
