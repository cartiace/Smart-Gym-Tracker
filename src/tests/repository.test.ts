import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../db/database';
import {
  addExerciseToWorkoutDay,
  addWorkoutDay,
  completeWorkoutSession,
  createLocalAccount,
  createTemplateFromBlueprint,
  createWorkoutTemplate,
  deleteWorkoutSession,
  deleteWorkoutTemplate,
  exportUserBackup,
  exportUserSpreadsheet,
  exportWorkoutHistoryCsv,
  loadUserBundle,
  overrideExerciseRecommendation,
  restoreUserBackup,
  setActiveWorkoutTemplate,
  startWorkoutSession,
  updateActiveSet,
} from '../db/repository';

describe('Full IndexedDB Relational Persistence & Integration', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('executes complete PPLUL flow, W1->W6 progression, failure hold, independence, split switch & backup', async () => {
    // 1. Create isolated account
    const user = await createLocalAccount({
      displayName: 'Test Athlete',
      email: 'athlete@smartgym.test',
      password: 'securepassword123',
    });

    // 2. Create custom PPLUL split
    const pplul = await createWorkoutTemplate(user.id, { name: 'My PPLUL', setActive: true });
    const push = await addWorkoutDay(user.id, pplul.id, { name: 'Push', day_type: 'workout' });
    await addWorkoutDay(user.id, pplul.id, { name: 'Pull', day_type: 'workout' });
    await addWorkoutDay(user.id, pplul.id, { name: 'Legs', day_type: 'workout' });
    await addWorkoutDay(user.id, pplul.id, { name: 'Upper', day_type: 'workout' });
    await addWorkoutDay(user.id, pplul.id, { name: 'Lower', day_type: 'workout' });

    await addExerciseToWorkoutDay(user.id, {
      templateId: pplul.id,
      workoutDayId: push.id,
      exerciseId: 'ex-barbell-bench-press',
      targetSets: 3,
      startingWeightKg: 40,
    });
    await addExerciseToWorkoutDay(user.id, {
      templateId: pplul.id,
      workoutDayId: push.id,
      exerciseId: 'ex-lateral-raises',
      targetSets: 3,
      startingWeightKg: 7.5,
    });

    // 3. Run Workouts 1 through 5 for Bench Press (8->9->10->11->12 -> 42.5 x 8)
    // while keeping Lateral Raises independent (holding at 7.5 x 8/8/7)!
    const repsSequence = [8, 9, 10, 11, 12];
    for (let i = 0; i < repsSequence.length; i++) {
      const targetR = repsSequence[i];
      const session = await startWorkoutSession(user.id, {
        templateId: pplul.id,
        workoutDayId: push.id,
      });

      const bench = session.exercises.find((e) => e.exercise_id === 'ex-barbell-bench-press')!;
      const lateral = session.exercises.find((e) => e.exercise_id === 'ex-lateral-raises')!;

      expect(bench.target_weight_kg_snapshot).toBe(40);
      expect(bench.target_reps_snapshot).toBe(targetR);

      for (const s of bench.sets) {
        await updateActiveSet(user.id, s.id, { weight_kg: 40, reps: targetR, is_completed: true });
      }
      // Lateral raises fails set 3 so it must stay independent at 7.5 x 8!
      await updateActiveSet(user.id, lateral.sets[0].id, { weight_kg: 7.5, reps: 8, is_completed: true });
      await updateActiveSet(user.id, lateral.sets[1].id, { weight_kg: 7.5, reps: 8, is_completed: true });
      await updateActiveSet(user.id, lateral.sets[2].id, { weight_kg: 7.5, reps: 7, is_completed: true });

      await completeWorkoutSession(user.id, session.id);
    }

    // 4. Verify Workout 6 target is 42.5 kg — 8 / 8 / 8 for Bench Press & 7.5 — 8 for Lateral Raises!
    let bundle = await loadUserBundle(user.id);
    const benchProg = bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')!;
    const lateralProg = bundle.progressionSettings.find((p) => p.exercise_id === 'ex-lateral-raises')!;
    expect(benchProg.current_target_weight_kg).toBe(42.5);
    expect(benchProg.current_target_reps).toBe(8);
    expect(lateralProg.current_target_weight_kg).toBe(7.5);
    expect(lateralProg.current_target_reps).toBe(8);

    // 5. Verify active workout recovery persists unfinished sets
    const active = await startWorkoutSession(user.id, {
      templateId: pplul.id,
      workoutDayId: push.id,
    });
    const benchActive = active.exercises.find((e) => e.exercise_id === 'ex-barbell-bench-press')!;
    await updateActiveSet(user.id, benchActive.sets[0].id, { weight_kg: 42.5, reps: 8, is_completed: true });

    const recoveredBundle = await loadUserBundle(user.id);
    expect(recoveredBundle.activeSession?.id).toBe(active.id);
    const recBench = recoveredBundle.activeSession!.exercises.find((e) => e.exercise_id === 'ex-barbell-bench-press')!;
    expect(recBench.sets[0].is_completed).toBe(true);
    expect(recBench.sets[0].weight_kg).toBe(42.5);

    // 6. Test manual override
    await overrideExerciseRecommendation(user.id, 'ex-barbell-bench-press', {
      weight_kg: 45,
      reps: 8,
      reason: 'Testing manual override',
    });
    bundle = await loadUserBundle(user.id);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.current_target_weight_kg).toBe(45);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.manual_override).toBe(true);

    // 7. Create a different 4-block split, switch to it, delete original PPLUL — history MUST remain intact!
    const pplArms = await createTemplateFromBlueprint(user.id, 'bp-ppl-arms');
    await setActiveWorkoutTemplate(user.id, pplArms.id);
    await deleteWorkoutTemplate(user.id, pplul.id);

    bundle = await loadUserBundle(user.id);
    const completedHistory = bundle.sessions.filter((s) => s.status === 'completed');
    expect(completedHistory.length).toBe(5);
    expect(bundle.progressionHistory.length).toBeGreaterThanOrEqual(10);
    expect(bundle.personalRecords.length).toBeGreaterThan(0);

    // 8. Account isolation: second user must see zero data from first user
    const user2 = await createLocalAccount({
      displayName: 'Second User',
      email: 'other@smartgym.test',
      password: 'otherpassword123',
    });
    const bundle2 = await loadUserBundle(user2.id);
    expect(bundle2.sessions.length).toBe(0);
    expect(bundle2.templates.length).toBe(0);
    expect(bundle2.personalRecords.length).toBe(0);

    // 9. Backup JSON export/restore, CSV export & multi-sheet Excel export
    const backup = await exportUserBackup(user);
    expect(backup.workout_sessions.filter((s) => s.status === 'completed').length).toBe(5);
    const csv = await exportWorkoutHistoryCsv(user.id);
    expect(csv).toContain('Barbell Bench Press');
    const xlsxExport = await exportUserSpreadsheet(user);
    expect(xlsxExport.filename).toMatch(/^smart-gym-data-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(xlsxExport.base64.length).toBeGreaterThan(200);
    expect(xlsxExport.sheetNames).toEqual([
      'Summary',
      'Workouts',
      'Sets Log',
      'Progression Rules',
      'Progression History',
      'Personal Records',
      'Splits & Blocks',
      'Custom Exercises',
    ]);

    await restoreUserBackup(user2.id, JSON.stringify(backup));
    const restored2 = await loadUserBundle(user2.id);
    expect(restored2.sessions.filter((s) => s.status === 'completed').length).toBe(5);
  });

  it('never defaults first-time exercises without starting weight to 0 kg', async () => {
    const user = await createLocalAccount({
      displayName: 'First Time User',
      email: 'first@smartgym.test',
      password: 'securepassword123',
    });

    const split = await createWorkoutTemplate(user.id, { name: 'Custom', setActive: true });
    const day = await addWorkoutDay(user.id, split.id, { name: 'Shoulders', day_type: 'workout' });
    await addExerciseToWorkoutDay(user.id, {
      templateId: split.id,
      workoutDayId: day.id,
      exerciseId: 'ex-rear-delt-fly',
      targetSets: 3,
    });

    const session = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: day.id });
    const fly = session.exercises[0];
    expect(fly.target_weight_kg_snapshot).toBeNull();

    await updateActiveSet(user.id, fly.sets[0].id, { weight_kg: 35, reps: 7, is_completed: true });
    await updateActiveSet(user.id, fly.sets[1].id, { weight_kg: 35, reps: 7, is_completed: true });
    await updateActiveSet(user.id, fly.sets[2].id, { weight_kg: 35, reps: 6, is_completed: true });

    const done = await completeWorkoutSession(user.id, session.id);
    expect(done.progressionResults[0].next_weight_kg).toBe(35);
    expect(done.progressionResults[0].next_reps).toBe(8);
    expect(done.progressionResults[0].reason).toContain('35 kg');

    const bundle = await loadUserBundle(user.id);
    const flyProg = bundle.progressionSettings.find((p) => p.exercise_id === 'ex-rear-delt-fly')!;
    expect(flyProg.current_target_weight_kg).toBe(35);
    expect(flyProg.current_target_reps).toBe(8);
  });

  it('deletes a completed workout cleanly and rolls back progression, PRs, and cycle pointer', async () => {
    const user = await createLocalAccount({
      displayName: 'Delete Test',
      email: 'delete@smartgym.test',
      password: 'securepassword123',
    });

    const split = await createWorkoutTemplate(user.id, { name: 'PPL', setActive: true });
    const push = await addWorkoutDay(user.id, split.id, { name: 'Push', day_type: 'workout' });
    const pull = await addWorkoutDay(user.id, split.id, { name: 'Pull', day_type: 'workout' });
    await addExerciseToWorkoutDay(user.id, {
      templateId: split.id,
      workoutDayId: push.id,
      exerciseId: 'ex-barbell-bench-press',
      targetSets: 3,
      startingWeightKg: 40,
    });

    // Session 1: 40 kg x 8/8/8 -> next target 40 kg x 9
    const s1 = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: push.id });
    for (const s of s1.exercises[0].sets) {
      await updateActiveSet(user.id, s.id, { weight_kg: 40, reps: 8, is_completed: true });
    }
    await completeWorkoutSession(user.id, s1.id);

    // Session 2: 40 kg x 9/9/9 -> next target 40 kg x 10
    const s2 = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: push.id });
    for (const s of s2.exercises[0].sets) {
      await updateActiveSet(user.id, s.id, { weight_kg: 40, reps: 9, is_completed: true });
    }
    await completeWorkoutSession(user.id, s2.id);

    let bundle = await loadUserBundle(user.id);
    expect(bundle.sessions.length).toBe(2);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.current_target_reps).toBe(10);
    expect(bundle.templates[0].cycle_cursor_day_id).toBe(pull.id);

    // Delete Session 2 -> should roll back target to 40 kg x 9 and cycle cursor back to Push!
    await deleteWorkoutSession(user.id, s2.id);
    bundle = await loadUserBundle(user.id);
    expect(bundle.sessions.length).toBe(1);
    expect(bundle.sessions[0].id).toBe(s1.id);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.current_target_reps).toBe(9);
    expect(bundle.personalRecords.every((p) => p.session_id === s1.id)).toBe(true);
    expect(bundle.templates[0].cycle_cursor_day_id).toBe(push.id);

    // Delete Session 1 -> resets progression baseline cleanly
    await deleteWorkoutSession(user.id, s1.id);
    bundle = await loadUserBundle(user.id);
    expect(bundle.sessions.length).toBe(0);
    expect(bundle.personalRecords.length).toBe(0);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.current_target_weight_kg).toBeNull();
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.current_target_reps).toBe(8);
  });
});
