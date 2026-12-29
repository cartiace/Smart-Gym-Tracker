import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../db/database';
import {
  addExerciseToWorkoutDay,
  addWorkoutDay,
  completeWorkoutSession,
  createGym,
  createLocalAccount,
  createTemplateFromBlueprint,
  createWorkoutTemplate,
  deleteWorkoutSession,
  deleteWorkoutTemplate,
  ensureDefaultGym,
  exportUserBackup,
  exportUserSpreadsheet,
  exportWorkoutHistoryCsv,
  loadUserBundle,
  makeSwappedExercisePermanent,
  overrideExerciseRecommendation,
  restoreUserBackup,
  revertSwappedExerciseInActiveSession,
  setActiveGym,
  setActiveWorkoutTemplate,
  startWorkoutSession,
  swapExerciseInActiveSession,
  switchActiveSessionGym,
  updateActiveSet,
  updateCompletedWorkoutSession,
  updateUserPreferences,
} from '../db/repository';
import { SHARED_GYM_ID } from '../lib/gym-scope';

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
      'Gyms',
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

  it('supports session-only swap, revert, and permanent swap to Cable Hammer Curl', async () => {
    const user = await createLocalAccount({
      displayName: 'Swap Tester',
      email: 'swap@smartgym.test',
      password: 'securepassword123',
    });

    const split = await createWorkoutTemplate(user.id, { name: 'Pull Split', setActive: true });
    const pull = await addWorkoutDay(user.id, split.id, { name: 'Pull', day_type: 'workout' });
    await addExerciseToWorkoutDay(user.id, {
      templateId: split.id,
      workoutDayId: pull.id,
      exerciseId: 'ex-hammer-curl',
      targetSets: 3,
      startingWeightKg: 15,
    });

    // Session 1: swap Dumbbell Hammer Curl -> Cable Hammer Curl (session-only)
    const s1 = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: pull.id });
    const ce1 = s1.exercises[0];
    expect(ce1.exercise_id).toBe('ex-hammer-curl');

    await swapExerciseInActiveSession(user.id, ce1.id, 'ex-cable-hammer-curl', false);
    let bundle = await loadUserBundle(user.id);
    const swapped = bundle.activeSession!.exercises[0];
    expect(swapped.exercise_id).toBe('ex-cable-hammer-curl');
    expect(swapped.replaced_exercise_name_snapshot).toBe('Dumbbell Hammer Curl');
    // Must not inherit Dumbbell Hammer Curl's 15 kg target
    expect(swapped.target_weight_kg_snapshot).toBeNull();

    for (const s of swapped.sets) {
      await updateActiveSet(user.id, s.id, { weight_kg: 25, reps: 8, is_completed: true });
    }
    await completeWorkoutSession(user.id, s1.id);

    // Split default MUST STILL be Dumbbell Hammer Curl, and Cable progression saved separately
    bundle = await loadUserBundle(user.id);
    expect(bundle.workoutExercises[0].exercise_id).toBe('ex-hammer-curl');
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-cable-hammer-curl')?.current_target_weight_kg).toBe(25);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-cable-hammer-curl')?.current_target_reps).toBe(9);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-hammer-curl')?.current_target_weight_kg).toBe(15);

    // Session 2: swap -> revert restores default; then swap -> make permanent updates split!
    const s2 = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: pull.id });
    expect(s2.exercises[0].exercise_id).toBe('ex-hammer-curl');
    await swapExerciseInActiveSession(user.id, s2.exercises[0].id, 'ex-cable-hammer-curl', false);
    await revertSwappedExerciseInActiveSession(user.id, s2.exercises[0].id);
    bundle = await loadUserBundle(user.id);
    expect(bundle.activeSession!.exercises[0].exercise_id).toBe('ex-hammer-curl');
    expect(bundle.activeSession!.exercises[0].replaced_exercise_id_snapshot).toBeNull();

    await swapExerciseInActiveSession(user.id, s2.exercises[0].id, 'ex-cable-hammer-curl', false);
    await makeSwappedExercisePermanent(user.id, s2.exercises[0].id);
    bundle = await loadUserBundle(user.id);
    expect(bundle.workoutExercises[0].exercise_id).toBe('ex-cable-hammer-curl');
    expect(bundle.activeSession!.exercises[0].replaced_exercise_id_snapshot).toBeNull();
  });

  it('tracks cables/machines per gym while sharing Dumbbell & Barbell across all gyms', async () => {
    const user = await createLocalAccount({
      displayName: 'Travel Lifter',
      email: 'travel@smartgym.test',
      password: 'securepassword123',
    });

    const gymA = await ensureDefaultGym(user.id);
    const gymB = await createGym(user.id, { name: 'Office Gym', setActive: false });

    const split = await createWorkoutTemplate(user.id, { name: 'Hybrid', setActive: true });
    const day = await addWorkoutDay(user.id, split.id, { name: 'Upper', day_type: 'workout' });
    await addExerciseToWorkoutDay(user.id, { templateId: split.id, workoutDayId: day.id, exerciseId: 'ex-lat-pulldown', targetSets: 3 });
    await addExerciseToWorkoutDay(user.id, { templateId: split.id, workoutDayId: day.id, exerciseId: 'ex-barbell-bench-press', targetSets: 3, startingWeightKg: 40 });
    await addExerciseToWorkoutDay(user.id, { templateId: split.id, workoutDayId: day.id, exerciseId: 'ex-hammer-curl', targetSets: 3, startingWeightKg: 15 });

    // Workout 1 at Gym A
    const sA = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: day.id, gymId: gymA.id });
    for (const ce of sA.exercises) {
      const w = ce.exercise_id === 'ex-lat-pulldown' ? 60 : ce.exercise_id === 'ex-barbell-bench-press' ? 40 : 15;
      for (const s of ce.sets) await updateActiveSet(user.id, s.id, { weight_kg: w, reps: 8, is_completed: true });
    }
    await completeWorkoutSession(user.id, sA.id);

    // Switch to Gym B and start Workout 2
    await setActiveGym(user.id, gymB.id);
    const sB = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: day.id, gymId: gymB.id });

    const latB = sB.exercises.find((e) => e.exercise_id === 'ex-lat-pulldown')!;
    const benchB = sB.exercises.find((e) => e.exercise_id === 'ex-barbell-bench-press')!;
    const hammerB = sB.exercises.find((e) => e.exercise_id === 'ex-hammer-curl')!;

    // Cable (Lat Pulldown) MUST be isolated at Gym B (no previous, null target)
    expect(latB.previous_summary_snapshot).toBeNull();
    expect(latB.target_weight_kg_snapshot).toBeNull();

    // Barbell & Dumbbell MUST be shared across both gyms!
    expect(benchB.target_weight_kg_snapshot).toBe(40);
    expect(benchB.target_reps_snapshot).toBe(9);
    expect(hammerB.target_weight_kg_snapshot).toBe(15);
    expect(hammerB.target_reps_snapshot).toBe(9);

    for (const s of latB.sets) await updateActiveSet(user.id, s.id, { weight_kg: 35, reps: 8, is_completed: true });
    for (const s of benchB.sets) await updateActiveSet(user.id, s.id, { weight_kg: 40, reps: 9, is_completed: true });
    for (const s of hammerB.sets) await updateActiveSet(user.id, s.id, { weight_kg: 15, reps: 9, is_completed: true });
    await completeWorkoutSession(user.id, sB.id);

    let bundle = await loadUserBundle(user.id);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-lat-pulldown' && p.gym_id === gymA.id)?.current_target_weight_kg).toBe(60);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-lat-pulldown' && p.gym_id === gymB.id)?.current_target_weight_kg).toBe(35);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press' && p.gym_id === SHARED_GYM_ID)?.current_target_reps).toBe(10);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-hammer-curl' && p.gym_id === SHARED_GYM_ID)?.current_target_reps).toBe(10);

    // Deleting Gym B session must roll back Gym B cable & shared bench/curl WITHOUT touching Gym A cable!
    await deleteWorkoutSession(user.id, sB.id);
    bundle = await loadUserBundle(user.id);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-lat-pulldown' && p.gym_id === gymA.id)?.current_target_weight_kg).toBe(60);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-lat-pulldown' && p.gym_id === gymB.id)?.current_target_weight_kg).toBeNull();
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press' && p.gym_id === SHARED_GYM_ID)?.current_target_reps).toBe(9);

    // Test mid-session gym switching refreshes cable target only
    const sSwitch = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: day.id, gymId: gymB.id });
    expect(sSwitch.exercises.find((e) => e.exercise_id === 'ex-lat-pulldown')?.target_weight_kg_snapshot).toBeNull();
    await switchActiveSessionGym(user.id, sSwitch.id, gymA.id);
    bundle = await loadUserBundle(user.id);
    expect(bundle.activeSession!.gym_id).toBe(gymA.id);
    expect(bundle.activeSession!.exercises.find((e) => e.exercise_id === 'ex-lat-pulldown')?.target_weight_kg_snapshot).toBe(60);
    expect(bundle.activeSession!.exercises.find((e) => e.exercise_id === 'ex-barbell-bench-press')?.target_reps_snapshot).toBe(9);

    // Test backward-compatible v1 backup restore (without gyms array or gym_id fields)
    const v1Backup = await exportUserBackup(user);
    delete (v1Backup as { gyms?: unknown }).gyms;
    v1Backup.schema_version = 1;
    await restoreUserBackup(user.id, JSON.stringify(v1Backup));
    bundle = await loadUserBundle(user.id);
    expect(bundle.gyms.length).toBeGreaterThanOrEqual(1);
    expect(bundle.sessions.filter((s) => s.status === 'completed').length).toBe(1);
  });

  it('respects offline_suggestions_enabled=false while still saving history, PRs, and cycle position', async () => {
    const user = await createLocalAccount({
      displayName: 'Manual Mode User',
      email: 'manual@smartgym.test',
      password: 'securepassword123',
    });

    await updateUserPreferences(user.id, {
      offline_suggestions_enabled: false,
      ai_coach_enabled: false,
    });

    const split = await createWorkoutTemplate(user.id, { name: 'Custom Split', setActive: true });
    const day1 = await addWorkoutDay(user.id, split.id, { name: 'Day A', day_type: 'workout' });
    const day2 = await addWorkoutDay(user.id, split.id, { name: 'Day B', day_type: 'workout' });
    await addExerciseToWorkoutDay(user.id, {
      templateId: split.id,
      workoutDayId: day1.id,
      exerciseId: 'ex-barbell-bench-press',
      targetSets: 3,
      startingWeightKg: 40,
    });

    const s1 = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: day1.id });
    for (const s of s1.exercises[0].sets) {
      await updateActiveSet(user.id, s.id, { weight_kg: 40, reps: 12, is_completed: true });
    }
    const res = await completeWorkoutSession(user.id, s1.id);

    // No automatic progression results emitted or applied
    expect(res.progressionResults.length).toBe(0);
    expect(res.newPersonalRecords.length).toBeGreaterThan(0);

    const bundle = await loadUserBundle(user.id);
    expect(bundle.sessions.filter((s) => s.status === 'completed').length).toBe(1);
    expect(bundle.progressionHistory.length).toBe(0);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.current_target_weight_kg).toBe(40);
    expect(bundle.progressionSettings.find((p) => p.exercise_id === 'ex-barbell-bench-press')?.current_target_reps).toBe(8);
    expect(bundle.templates[0].cycle_cursor_day_id).toBe(day2.id);
  });

  it('edits completed workout weights, reps, exercises & substitutions and rebuilds progression and PRs', async () => {
    const user = await createLocalAccount({
      displayName: 'Edit History Tester',
      email: 'edit@smartgym.test',
      password: 'securepassword123',
    });

    const split = await createWorkoutTemplate(user.id, { name: 'Upper', setActive: true });
    const day = await addWorkoutDay(user.id, split.id, { name: 'Push/Pull', day_type: 'workout' });
    await addExerciseToWorkoutDay(user.id, {
      templateId: split.id,
      workoutDayId: day.id,
      exerciseId: 'ex-barbell-bench-press',
      targetSets: 3,
      startingWeightKg: 40,
    });
    await addExerciseToWorkoutDay(user.id, {
      templateId: split.id,
      workoutDayId: day.id,
      exerciseId: 'ex-hammer-curl',
      targetSets: 3,
      startingWeightKg: 12.5,
    });

    // Session 1: Bench 40 kg x 10/10/10 (next 40x11), Hammer Curl 12.5 kg x 8/8/8 (next 12.5x9)
    const s1 = await startWorkoutSession(user.id, { templateId: split.id, workoutDayId: day.id });
    for (const s of s1.exercises[0].sets) {
      await updateActiveSet(user.id, s.id, { weight_kg: 40, reps: 10, is_completed: true });
    }
    for (const s of s1.exercises[1].sets) {
      await updateActiveSet(user.id, s.id, { weight_kg: 12.5, reps: 8, is_completed: true });
    }
    await completeWorkoutSession(user.id, s1.id);

    // Edit Session 1:
    // - Bench actually hit 40 kg x 12/12/12 (should rebuild target to 42.5 kg x 8!)
    // - Hammer Curl was actually Cable Hammer Curl (substituted from Dumbbell Hammer Curl) at 25 kg x 10/10/10
    const updated = await updateCompletedWorkoutSession(user.id, s1.id, {
      notes: 'Corrected after gym',
      exercises: [
        {
          id: s1.exercises[0].id,
          exercise_id: 'ex-barbell-bench-press',
          replaced_exercise_id_snapshot: null,
          replaced_exercise_name_snapshot: null,
          prescribed_sets_count: 3,
          status: 'completed',
          notes: 'Felt strong',
          sets: s1.exercises[0].sets.map((s) => ({
            id: s.id,
            set_number: s.set_number,
            weight_kg: 40,
            reps: 12,
            is_completed: true,
            is_skipped: false,
          })),
        },
        {
          id: s1.exercises[1].id,
          exercise_id: 'ex-cable-hammer-curl',
          replaced_exercise_id_snapshot: 'ex-hammer-curl',
          replaced_exercise_name_snapshot: 'Dumbbell Hammer Curl',
          prescribed_sets_count: 3,
          status: 'completed',
          notes: 'Rope attachment',
          sets: s1.exercises[1].sets.map((s) => ({
            set_number: s.set_number,
            weight_kg: 25,
            reps: 10,
            is_completed: true,
            is_skipped: false,
          })),
        },
      ],
    });

    expect(updated.notes).toBe('Corrected after gym');
    expect(updated.total_volume_kg).toBe(40 * 36 + 25 * 30);
    expect(updated.total_sets_completed).toBe(6);
    expect(updated.exercises[1].exercise_name_snapshot).toBe('Cable Hammer Curl');
    expect(updated.exercises[1].replaced_exercise_name_snapshot).toBe('Dumbbell Hammer Curl');

    const bundle = await loadUserBundle(user.id);
    // Bench target rebuilt to 42.5 kg x 8!
    const benchProg = bundle.progressionSettings.find(
      (p) => p.exercise_id === 'ex-barbell-bench-press' && p.gym_id === SHARED_GYM_ID
    );
    expect(benchProg?.current_target_weight_kg).toBe(42.5);
    expect(benchProg?.current_target_reps).toBe(8);

    // Dumbbell Hammer Curl rolled back cleanly (no sessions left!)
    const dbCurlProg = bundle.progressionSettings.find(
      (p) => p.exercise_id === 'ex-hammer-curl' && p.gym_id === SHARED_GYM_ID
    );
    expect(dbCurlProg?.current_target_weight_kg).toBeNull();
    expect(bundle.personalRecords.filter((pr) => pr.exercise_id === 'ex-hammer-curl').length).toBe(0);

    // Cable Hammer Curl progression & PRs rebuilt accurately under the gym!
    const cableCurlProg = bundle.progressionSettings.find(
      (p) => p.exercise_id === 'ex-cable-hammer-curl'
    );
    expect(cableCurlProg?.current_target_weight_kg).toBe(25);
    expect(cableCurlProg?.current_target_reps).toBe(11);
    expect(
      bundle.personalRecords.find(
        (pr) => pr.exercise_id === 'ex-cable-hammer-curl' && pr.record_type === 'max_weight'
      )?.value
    ).toBe(25);
  });
});
