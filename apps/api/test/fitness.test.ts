import { beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);
const today = () => DateTime.now().setZone('Asia/Kolkata').toISODate()!;
type Ex = { id: string; name: string; builtIn: boolean };

describe('fitness', () => {
  it('library is seeded once and is read-only', async () => {
    const c = await signedInUser(app);
    const lib = (await c.get('/api/fitness/exercises').expect(200)).body as Ex[];
    expect(lib.length).toBeGreaterThan(40);
    const again = (await c.get('/api/fitness/exercises').expect(200)).body as Ex[];
    expect(again.length).toBe(lib.length);
    await c.del(`/api/fitness/exercises/${lib[0]!.id}`).expect(404);
    const mine = (await c.post('/api/fitness/exercises', { name: 'Mace swing', category: 'FULL_BODY', equipment: 'mace' }).expect(201)).body;
    await c.del(`/api/fitness/exercises/${mine.id}`).expect(204);
  });

  it('plan needs all answers, then waits for approval', async () => {
    const c = await signedInUser(app);
    const req = (await c.get('/api/fitness/plan/requirements').expect(200)).body;
    expect(req.missing).toHaveLength(5);
    const refused = await c.post('/api/fitness/plan/propose').expect(400);
    expect(refused.body.error.details.missing).toHaveLength(5);
    await c.patch('/api/settings/preferences', { fitnessLevel: 'beginner', fitnessGoal: 'general_health', gymAccess: false, equipment: ['dumbbells'], experience: 'New to training', recoveryNeeds: 'none' }).expect(200);
    const p = (await c.post('/api/fitness/plan/propose').expect(201)).body;
    expect(p.payload.daysPerWeek).toBe(3);
    expect(p.payload.days.filter((d: { rest: boolean }) => d.rest)).toHaveLength(4);
    expect((await c.get('/api/fitness/routines')).body).toHaveLength(0); // not active yet
    await c.post(`/api/fitness/plan/proposals/${p.id}/approve`).expect(200);
    const routines = (await c.get('/api/fitness/routines')).body;
    expect(routines).toHaveLength(3);
    expect(routines[0].exercises.length).toBeGreaterThan(2);
    await c.post(`/api/fitness/plan/proposals/${p.id}/approve`).expect(400);
    // A second approved plan replaces only plan-made routines.
    await c.post('/api/fitness/routines', { name: 'My own', exercises: [] }).expect(201);
    const p2 = (await c.post('/api/fitness/plan/propose').expect(201)).body;
    await c.post(`/api/fitness/plan/proposals/${p2.id}/approve`).expect(200);
    expect((await c.get('/api/fitness/routines')).body).toHaveLength(4);
  });

  it('records a workout from a routine, flags records, estimates calories only with weight', async () => {
    const c = await signedInUser(app);
    const lib = (await c.get('/api/fitness/exercises')).body as Ex[];
    const squat = lib.find((e) => e.name === 'Goblet squat')!;
    const routine = (await c.post('/api/fitness/routines', { name: 'Legs', exercises: [{ exerciseId: squat.id, targetSets: 2, targetReps: 10, targetWeightKg: 10, restSec: 60 }] }).expect(201)).body;
    const w = (await c.post('/api/fitness/workouts', { date: today(), routineId: routine.id }).expect(201)).body;
    let full = (await c.get(`/api/fitness/workouts/${w.id}`).expect(200)).body;
    expect(full.sets).toHaveLength(2);
    expect(full.sets.every((s: { completed: boolean }) => !s.completed)).toBe(true);
    expect(full.restByExercise[squat.id]).toBe(60);
    const first = (await c.patch(`/api/fitness/sets/${full.sets[0].id}`, { completed: true }).expect(200)).body;
    expect(first.newRecord).toBe(true); // first ever
    await c.patch(`/api/fitness/workouts/${w.id}`, { status: 'COMPLETED', durationMin: 30 }).expect(200);
    full = (await c.get(`/api/fitness/workouts/${w.id}`)).body;
    expect(full.sets).toHaveLength(1); // unticked set dropped
    expect(full.caloriesEst).toBeNull();

    await c.post('/api/health/body', { weightKg: 70 });
    const w2 = (await c.post('/api/fitness/workouts', { date: today(), title: 'Legs again' }).expect(201)).body;
    const s1 = (await c.post(`/api/fitness/workouts/${w2.id}/sets`, { exerciseId: squat.id, reps: 10, weightKg: 10 }).expect(201)).body;
    expect(s1.newRecord).toBe(false);
    const s2 = (await c.post(`/api/fitness/workouts/${w2.id}/sets`, { exerciseId: squat.id, reps: 8, weightKg: 14 }).expect(201)).body;
    expect(s2.newRecord).toBe(true);
    const done = (await c.patch(`/api/fitness/workouts/${w2.id}`, { status: 'COMPLETED', durationMin: 60 }).expect(200)).body;
    expect(done.caloriesEst).toBe(350);
    const recs = (await c.get('/api/fitness/records').expect(200)).body;
    expect(recs.find((r: { exerciseId: string }) => r.exerciseId === squat.id)).toMatchObject({ heaviestKg: 14 });
    const hist = (await c.get(`/api/fitness/exercises/${squat.id}/history`)).body;
    expect(hist[0]).toMatchObject({ topWeightKg: 14, totalReps: 28 });

    const sum = (await c.get('/api/fitness/summary').expect(200)).body;
    expect(sum.doneThisWeek).toBe(2);
    const rest = (await c.post('/api/fitness/workouts', { date: today(), isRestDay: true }).expect(201)).body;
    await c.post(`/api/fitness/workouts/${rest.id}/sets`, { exerciseId: squat.id, reps: 1 }).expect(400);
    await c.post('/api/fitness/workouts', { date: today(), isRestDay: true }).expect(200); // idempotent
  });
});
