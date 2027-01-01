import type { EquipmentType, WeightUnit } from '../types/domain';
import { KG_TO_LBS, roundWeight } from './utils';

export interface GeneratedWarmupSet {
  weight_kg: number;
  reps: number;
  label: string;
}

function roundToPlate(kg: number, stepKg: number): number {
  return roundWeight(Math.max(0, Math.round(kg / stepKg) * stepKg));
}

function roundForDisplayUnit(kg: number, unit: WeightUnit, isBarbell: boolean): number {
  if (unit === 'lbs') {
    const lbs = kg * KG_TO_LBS;
    const stepLbs = isBarbell ? 5 : 2.5;
    const roundedLbs = Math.max(0, Math.round(lbs / stepLbs) * stepLbs);
    return roundWeight(roundedLbs / KG_TO_LBS);
  }
  return roundToPlate(kg, isBarbell ? 2.5 : 1);
}

/**
 * Generates progressive warm-up ramp sets strictly below the working weight.
 * Warm-up sets are flagged with `is_warmup: true`, so they never affect progression or PRs.
 */
export function generateWarmupSets(
  workingWeightKg: number,
  equipmentType: EquipmentType,
  unit: WeightUnit = 'kg'
): GeneratedWarmupSet[] {
  if (!Number.isFinite(workingWeightKg) || workingWeightKg <= 0) {
    return [];
  }

  const isBarbell = equipmentType === 'Barbell' || equipmentType === 'Smith Machine';
  const emptyBarKg = unit === 'lbs' ? roundWeight(45 / KG_TO_LBS) : 20;

  if (equipmentType === 'Bodyweight' || equipmentType === 'Pull-Up Bar') {
    return [{ weight_kg: 0, reps: 5, label: 'Easy activation reps' }];
  }

  const rawScheme: Array<{ weightKg: number; reps: number; label: string }> =
    isBarbell && workingWeightKg >= emptyBarKg + 10
      ? [
          { weightKg: emptyBarKg, reps: 10, label: 'Empty bar' },
          { weightKg: workingWeightKg * 0.5, reps: 6, label: '50% ramp' },
          { weightKg: workingWeightKg * 0.7, reps: 4, label: '70% ramp' },
          ...(workingWeightKg >= emptyBarKg + 35
            ? [{ weightKg: workingWeightKg * 0.85, reps: 2, label: '85% primer' }]
            : []),
        ]
      : [
          { weightKg: workingWeightKg * 0.5, reps: 8, label: '50% ramp' },
          { weightKg: workingWeightKg * 0.75, reps: 4, label: '75% primer' },
        ];

  const deduped: GeneratedWarmupSet[] = [];
  for (const item of rawScheme) {
    const rounded = roundForDisplayUnit(item.weightKg, unit, isBarbell);
    // Keep strictly below working weight (allow 0 for empty/light activation)
    if (rounded >= workingWeightKg - 0.1) continue;
    // Skip duplicate weights
    if (deduped.some((existing) => Math.abs(existing.weight_kg - rounded) < 0.25)) continue;
    deduped.push({ weight_kg: rounded, reps: item.reps, label: item.label });
  }

  return deduped;
}
