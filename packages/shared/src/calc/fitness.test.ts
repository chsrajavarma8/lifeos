import { describe, expect, it } from 'vitest';
import { generateWorkoutPlan, isNewRecord, missingPlanInputs, personalRecords, type LibraryExercise, type PlanInputs } from './fitness';
import { fitsDiet, groceryList, scaleNutrients, suggestSwaps, sumNutrients } from './nutrition';

const lib: LibraryExercise[] = [
  { id: 'squat', name: 'Bodyweight squat', category: 'LEGS', equipment: null, measure: 'reps' },
  { id: 'lunge', name: 'Lunge', category: 'LEGS', equipment: null, measure: 'reps' },
  { id: 'bsquat', name: 'Barbell squat', category: 'LEGS', equipment: 'barbell', measure: 'reps' },
  { id: 'push', name: 'Push-up', category: 'CHEST', equipment: null, measure: 'reps' },
  { id: 'bench', name: 'Bench press', category: 'CHEST', equipment: 'barbell', measure: 'reps' },
  { id: 'row', name: 'Dumbbell row', category: 'BACK', equipment: 'dumbbells', measure: 'reps' },
  { id: 'super', name: 'Superman', category: 'BACK', equipment: null, measure: 'reps' },
  { id: 'pike', name: 'Pike push-up', category: 'SHOULDERS', equipment: null, measure: 'reps' },
  { id: 'plank', name: 'Plank', category: 'ABS', equipment: null, measure: 'time' },
  { id: 'walk', name: 'Brisk walk', category: 'CARDIO', equipment: null, measure: 'time' },
];
const base: PlanInputs = { fitnessLevel: 'beginner', fitnessGoal: 'general_health', equipment: [], gymAccess: false, experience: 'Some walking', recoveryNeeds: 'none', weeklyWorkoutsTarget: null, healthConsiderations: null };

describe('workout plan', () => {
  it('refuses until all inputs are known', () => {
    expect(missingPlanInputs({ ...base, fitnessLevel: null, gymAccess: null, recoveryNeeds: ' ' })).toEqual([
      'Fitness level', 'Equipment or gym access', 'Recovery needs (write “none” if there are none)',
    ]);
    expect(() => generateWorkoutPlan({ ...base, experience: null }, lib)).toThrow(/Training experience/);
  });
  it('beginner: 3 full-body days with rest between, bodyweight only', () => {
    const p = generateWorkoutPlan(base, lib);
    expect(p.daysPerWeek).toBe(3);
    expect(p.days.filter((d) => !d.rest).map((d) => d.weekday)).toEqual([1, 3, 5]);
    const ids = p.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
    expect(ids).not.toContain('bench');
    expect(ids).not.toContain('row');
    expect(p.days[0]!.exercises[0]).toMatchObject({ sets: 2, reps: 10 });
  });
  it('recovery needs and health notes reduce volume and add advice', () => {
    const p = generateWorkoutPlan({ ...base, fitnessLevel: 'intermediate', recoveryNeeds: 'knee pain', healthConsiderations: 'asthma', equipment: ['dumbbells'] }, lib);
    expect(p.daysPerWeek).toBe(3);
    expect(p.notes.join(' ')).toMatch(/doctor or physiotherapist/);
    expect(p.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))).toContain('row');
  });
  it('4 days: upper/lower, gym access unlocks all equipment', () => {
    const p = generateWorkoutPlan({ ...base, fitnessLevel: 'intermediate', fitnessGoal: 'strength', gymAccess: true }, lib);
    expect(p.days.filter((d) => !d.rest).map((d) => d.title)).toEqual(['Upper', 'Lower', 'Upper', 'Lower']);
    expect(p.days.find((d) => d.title === 'Upper')!.exercises[0]).toMatchObject({ sets: 5, reps: 5, restSec: 180 });
  });
});

describe('records', () => {
  it('tracks best weight, 1RM and reps', () => {
    const pr = personalRecords([
      { exerciseId: 'b', date: '2027-01-01', reps: 5, weightKg: 60, durationSec: null, distanceKm: null },
      { exerciseId: 'b', date: '2027-01-08', reps: 3, weightKg: 65, durationSec: null, distanceKm: null },
      { exerciseId: 'p', date: '2027-01-01', reps: 20, weightKg: null, durationSec: null, distanceKm: null },
    ]);
    expect(pr.get('b')).toMatchObject({ heaviestKg: 65, best1RM: 71.5 });
    expect(pr.get('b')!.dates.heaviestKg).toBe('2027-01-08');
    expect(pr.get('p')!.mostReps).toBe(20);
    expect(isNewRecord(pr.get('p'), { reps: 21, weightKg: null, durationSec: null, distanceKm: null })).toBe(true);
    expect(isNewRecord(pr.get('b'), { reps: 5, weightKg: 60, durationSec: null, distanceKm: null })).toBe(false);
  });
});

describe('nutrition', () => {
  it('scales and sums', () => {
    expect(scaleNutrients({ calories: 120, proteinG: 3.3, carbsG: 20, fatG: 3, fibreG: 2 }, 1.5)).toEqual({ calories: 180, proteinG: 5, carbsG: 30, fatG: 4.5, fibreG: 3 });
    expect(sumNutrients([{ calories: 1, proteinG: 0.1, carbsG: 0, fatG: 0, fibreG: 0 }, { calories: 2, proteinG: 0.2, carbsG: 0, fatG: 0, fibreG: 0 }]).proteinG).toBe(0.3);
  });
  it('diet fit', () => {
    expect(fitsDiet(['veg'], 'vegetarian')).toBe(true);
    expect(fitsDiet(['egg'], 'vegetarian')).toBe(false);
    expect(fitsDiet(['egg'], 'eggetarian')).toBe(true);
    expect(fitsDiet(['veg'], 'vegan')).toBe(false);
    expect(fitsDiet(['veg', 'jain'], 'jain')).toBe(true);
    expect(fitsDiet(['veg', 'contains-peanut'], 'vegetarian', ['peanut'])).toBe(false);
  });
  it('swaps and groceries', () => {
    const food = { id: 'a', name: 'Aloo paratha', tags: ['veg'], calories: 300, proteinG: 6, carbsG: 40, fatG: 12, fibreG: 3 };
    const pool = [food,
      { id: 'b', name: 'Moong dal chilla', tags: ['veg'], calories: 220, proteinG: 12, carbsG: 25, fatG: 6, fibreG: 5 },
      { id: 'c', name: 'Egg bhurji', tags: ['egg'], calories: 250, proteinG: 15, carbsG: 4, fatG: 18, fibreG: 1 }];
    const s = suggestSwaps(food, pool, 'vegetarian');
    expect(s.map((x) => x.food.id)).toEqual(['b']);
    expect(s[0]!.reasons).toContain('+6 g protein');
    expect(groceryList([{ name: 'Poha', servings: 1, servingDesc: '1 plate' }, { name: 'poha ', servings: 2 }])).toEqual([{ name: 'Poha', quantity: '3 × 1 plate' }]);
  });
});
