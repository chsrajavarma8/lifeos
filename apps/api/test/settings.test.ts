import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);

describe('profile and preferences', () => {
  it('starts with null targets (no invented values)', async () => {
    const c = await signedInUser(app);
    const prefs = (await c.get('/api/settings/preferences').expect(200)).body;
    expect(prefs.waterTargetMl).toBeNull();
    expect(prefs.sleepTargetMin).toBeNull();
    expect(prefs.stepsTarget).toBeNull();
    expect(prefs.userId).toBeUndefined();
  });

  it('updates profile with validation', async () => {
    const c = await signedInUser(app);
    const p = (await c.patch('/api/settings/profile', { name: 'Ravi', age: 21, heightCm: 172, timeZone: 'Europe/London' }).expect(200)).body;
    expect(p).toMatchObject({ name: 'Ravi', age: 21, heightCm: 172, timeZone: 'Europe/London' });
    const bad = await c.patch('/api/settings/profile', { timeZone: 'Mars/Base' }).expect(400);
    expect(bad.body.error.details.fields.timeZone).toBe('Unknown time zone');
  });

  it('refuses extreme calorie targets', async () => {
    const c = await signedInUser(app);
    const res = await c.patch('/api/settings/preferences', { calorieTarget: 800 }).expect(400);
    expect(res.body.error.details.fields.calorieTarget).toMatch(/doctor or dietitian/);
  });

  it('saves targets and routine, and clears meal times', async () => {
    const c = await signedInUser(app);
    await c.patch('/api/settings/preferences', { waterTargetMl: 2500, wakeTime: '06:30', mealTimes: { breakfast: '08:00' } }).expect(200);
    const cleared = (await c.patch('/api/settings/preferences', { mealTimes: null }).expect(200)).body;
    expect(cleared.waterTargetMl).toBe(2500);
    expect(cleared.mealTimes).toBeNull();
  });
});

describe('onboarding', () => {
  it('saves steps, resumes, applies answers, and creates only confirmed habits/goals', async () => {
    const c = await signedInUser(app);
    await c.put('/api/onboarding/steps/profile', { profile: { name: 'Meera', age: 20, heightCm: 160, weightKg: 55, timeZone: 'Asia/Kolkata' } }).expect(200);
    await c.put('/api/onboarding/steps/routine', { skipped: true }).expect(200);
    const s = (await c.put('/api/onboarding/steps/habits', { preferences: { waterTargetMl: 2000 }, wantedHabits: ['Read 20 minutes', 'Stretch'] }).expect(200)).body;
    expect(s.completedSteps).toEqual(expect.arrayContaining(['profile', 'habits']));
    expect(s.skippedSteps).toEqual(['routine']);
    expect(s.answers.habits.wantedHabits).toHaveLength(2);

    const me = (await c.get('/api/auth/me')).body;
    expect(me.profile.name).toBe('Meera');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: c.email }, include: { bodyMetrics: true, habits: true } });
    expect(user.bodyMetrics[0]!.weightKg).toBe(55);
    expect(user.habits).toHaveLength(0); // nothing created automatically

    await c.post('/api/onboarding/finish', { createHabits: ['Stretch'], createGoals: [{ category: 'FITNESS', title: 'Run 5 km' }] }).expect(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { email: c.email }, include: { habits: true, goals: true, onboarding: true } });
    expect(after.habits.map((h) => h.name)).toEqual(['Stretch']);
    expect(after.goals.map((g) => g.title)).toEqual(['Run 5 km']);
    expect(after.onboarding!.completedAt).not.toBeNull();
  });

  it('rejects an unknown step', async () => {
    const c = await signedInUser(app);
    await c.put('/api/onboarding/steps/nope', {}).expect(400);
  });
});

describe('isolation', () => {
  it('one user never sees or changes another user\'s settings', async () => {
    const a = await signedInUser(app);
    const b = await signedInUser(app);
    await a.patch('/api/settings/preferences', { waterTargetMl: 3000 }).expect(200);
    await a.patch('/api/settings/profile', { name: 'Alpha' }).expect(200);
    expect((await b.get('/api/settings/preferences')).body.waterTargetMl).toBeNull();
    expect((await b.get('/api/settings/profile')).body.name).toBe('Test');
  });
});
