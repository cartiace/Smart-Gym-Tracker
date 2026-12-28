import type { EquipmentType } from '../types/domain';

export const SHARED_GYM_ID = '__shared__';

export const SHARED_EQUIPMENT_TYPES: ReadonlySet<EquipmentType> = new Set([
  'Dumbbell',
  'Barbell',
]);

/**
 * Dumbbell and Barbell lifts share one unified progression & PR history across all gyms.
 * All other equipment (Machine, Cable, Smith Machine, etc.) tracks independently per gym.
 */
export function isExerciseSharedAcrossGyms(equipmentType: EquipmentType | string | undefined | null): boolean {
  if (!equipmentType) return false;
  return SHARED_EQUIPMENT_TYPES.has(equipmentType as EquipmentType);
}

/**
 * Resolves the canonical gym_id key used in progression_settings,
 * exercise_progression_history, and personal_records.
 */
export function resolveProgressionGymKey(
  equipmentType: EquipmentType | string | undefined | null,
  activeGymId: string | null | undefined
): string {
  if (isExerciseSharedAcrossGyms(equipmentType)) {
    return SHARED_GYM_ID;
  }
  return activeGymId || SHARED_GYM_ID;
}
