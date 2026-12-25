import { describe, expect, it } from 'vitest';
import { cappedPercent, dailyProgress, fitnessScore, habitsScore, healthScore, productivityScore } from './scores';

describe('scores', () => {
  it('caps at 100 and refuses bad targets', () => {
    expect(cappedPercent(3000, 2000)).toBe(100);
    expect(cappedPercent(1000, 2000)).toBe(50);
    expect(cappedPercent(1000, null)).toBeNull();
    expect(cappedPercent(1000, 0)).toBeNull();
  });
  it('health averages available parts only', () => {
    expect(healthScore({ waterMl: 1000, waterTargetMl: 2000, sleepMin: null, sleepTargetMin: 480 })).toBe(50);
    expect(healthScore({ waterMl: 1000, waterTargetMl: 2000, sleepMin: 480, sleepTargetMin: 480 })).toBe(75);
    expect(healthScore({ waterMl: null, waterTargetMl: 2000, sleepMin: null, sleepTargetMin: 480 })).toBeNull();
    expect(healthScore({ waterMl: 500, waterTargetMl: null, sleepMin: null, sleepTargetMin: null })).toBeNull();
  });
  it('productivity ignores postponed', () => {
    expect(productivityScore([{ status: 'COMPLETED' }, { status: 'POSTPONED' }, { status: 'NOT_STARTED' }])).toBe(50);
    expect(productivityScore([{ status: 'POSTPONED' }])).toBeNull();
    expect(productivityScore([])).toBeNull();
  });
  it('habits ignore paused and unscheduled', () => {
    expect(habitsScore([
      { scheduledToday: true, paused: false, completed: true },
      { scheduledToday: true, paused: true, completed: false },
      { scheduledToday: false, paused: false, completed: false },
      { scheduledToday: true, paused: false, completed: false },
    ])).toBe(50);
    expect(habitsScore([{ scheduledToday: true, paused: true, completed: false }])).toBeNull();
  });
  it('fitness: rest day does not lower the score', () => {
    expect(fitnessScore({ steps: 8000, stepsTarget: 8000, workout: 'rest' })).toBe(100);
    expect(fitnessScore({ steps: 4000, stepsTarget: 8000, workout: 'planned-done' })).toBe(75);
    expect(fitnessScore({ steps: null, stepsTarget: 8000, workout: 'planned-not-done' })).toBe(0);
    expect(fitnessScore({ steps: null, stepsTarget: 8000, workout: 'none' })).toBeNull();
  });
  it('daily progress averages scores with data', () => {
    expect(dailyProgress({ health: 50, productivity: null, habits: 100, fitness: null })).toBe(75);
    expect(dailyProgress({ health: null, productivity: null, habits: null, fitness: null })).toBeNull();
  });
});
