/** Workout planning and personal records. Pure and deterministic. */

export type ExerciseCategory = 'CHEST' | 'BACK' | 'SHOULDERS' | 'BICEPS' | 'TRICEPS' | 'LEGS' | 'ABS' | 'CARDIO' | 'FULL_BODY' | 'STRETCHING' | 'YOGA';
export interface LibraryExercise { id: string; name: string; category: ExerciseCategory; equipment: string | null; measure: string }

export interface PlanInputs {
  fitnessLevel: string | null;
  fitnessGoal: string | null;
  equipment: string[];
  gymAccess: boolean | null;
  experience: string | null;
  recoveryNeeds: string | null;
  weeklyWorkoutsTarget: number | null;
  healthConsiderations: string | null;
}

export const PLAN_REQUIREMENTS: Array<{ key: keyof PlanInputs | 'equipmentKnown'; label: string }> = [
  { key: 'fitnessLevel', label: 'Fitness level' },
  { key: 'fitnessGoal', label: 'Fitness goal' },
  { key: 'equipmentKnown', label: 'Equipment or gym access' },
  { key: 'experience', label: 'Training experience' },
  { key: 'recoveryNeeds', label: 'Recovery needs (write “none” if there are none)' },
];

/** Which answers are still missing. A plan is only generated when this is empty. */
export function missingPlanInputs(i: PlanInputs): string[] {
  const missing: string[] = [];
  if (!i.fitnessLevel) missing.push('Fitness level');
  if (!i.fitnessGoal) missing.push('Fitness goal');
  if (i.gymAccess === null && i.equipment.length === 0) missing.push('Equipment or gym access');
  if (!i.experience?.trim()) missing.push('Training experience');
  if (!i.recoveryNeeds?.trim()) missing.push('Recovery needs (write “none” if there are none)');
  return missing;
}

export interface PlannedExercise { exerciseId: string; name: string; sets: number; reps: number | null; durationSec: number | null; restSec: number }
export interface PlanDay { weekday: number; rest: boolean; title: string; exercises: PlannedExercise[] }
export interface WorkoutPlan { daysPerWeek: number; days: PlanDay[]; notes: string[] }

/** Training weekdays for N sessions, spread so there is never more than two days in a row (up to 5). */
const DAY_PATTERNS: Record<number, number[]> = { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 4, 5, 6], 6: [1, 2, 3, 4, 5, 6] };

const TEMPLATES: Record<string, ExerciseCategory[]> = {
  'Full body': ['LEGS', 'CHEST', 'BACK', 'SHOULDERS', 'ABS'],
  Upper: ['CHEST', 'BACK', 'SHOULDERS', 'BICEPS', 'TRICEPS'],
  Lower: ['LEGS', 'LEGS', 'LEGS', 'ABS'],
  Push: ['CHEST', 'CHEST', 'SHOULDERS', 'TRICEPS'],
  Pull: ['BACK', 'BACK', 'BICEPS', 'ABS'],
  Legs: ['LEGS', 'LEGS', 'LEGS', 'ABS'],
  Cardio: ['CARDIO', 'CARDIO', 'ABS', 'STRETCHING'],
  Mobility: ['STRETCHING', 'YOGA', 'YOGA', 'STRETCHING'],
};

function split(goal: string, n: number): string[] {
  if (goal === 'flexibility') return Array.from({ length: n }, (_, i) => (i % 3 === 2 ? 'Full body' : 'Mobility'));
  if (goal === 'endurance') return Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 'Cardio' : 'Full body'));
  if (n <= 3) return Array.from({ length: n }, () => 'Full body');
  if (n === 4) return ['Upper', 'Lower', 'Upper', 'Lower'];
  return ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full body'].slice(0, n);
}

function dose(goal: string, level: string, lighter: boolean) {
  const base = {
    strength: { sets: 5, reps: 5, rest: 180 },
    build_muscle: { sets: 4, reps: 10, rest: 90 },
    endurance: { sets: 3, reps: 15, rest: 45 },
    lose_fat: { sets: 3, reps: 12, rest: 60 },
    flexibility: { sets: 2, reps: 10, rest: 30 },
    general_health: { sets: 3, reps: 10, rest: 60 },
  }[goal] ?? { sets: 3, reps: 10, rest: 60 };
  let sets = base.sets - (level === 'beginner' ? 1 : 0) - (lighter ? 1 : 0);
  if (level === 'advanced' && !lighter) sets += 1;
  return { sets: Math.max(2, sets), reps: base.reps, rest: base.rest };
}

const NO_RECOVERY = /^(none|no|nothing|n\/a|na|-)$/i;

export function generateWorkoutPlan(i: PlanInputs, library: LibraryExercise[]): WorkoutPlan {
  const missing = missingPlanInputs(i);
  if (missing.length) throw new Error(`Missing: ${missing.join(', ')}`);
  const level = i.fitnessLevel!;
  const goal = i.fitnessGoal!;
  const recovery = !NO_RECOVERY.test(i.recoveryNeeds!.trim());
  const defaultDays = level === 'beginner' ? 3 : level === 'intermediate' ? 4 : 5;
  let n = i.weeklyWorkoutsTarget && i.weeklyWorkoutsTarget > 0 ? i.weeklyWorkoutsTarget : defaultDays;
  n = Math.min(n, level === 'beginner' ? 4 : 6);
  if (recovery) n = Math.max(2, n - 1);
  n = Math.max(1, Math.min(6, n));

  const available = new Set(['bodyweight', 'none', ...i.equipment.map((e) => e.toLowerCase())]);
  const usable = library.filter((e) => i.gymAccess || !e.equipment || available.has(e.equipment.toLowerCase()));
  const d = dose(goal, level, recovery);
  const titles = split(goal, n);
  const pattern = DAY_PATTERNS[n]!;
  const used = new Map<ExerciseCategory, number>();

  const days: PlanDay[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const idx = pattern.indexOf(weekday);
    if (idx === -1) return { weekday, rest: true, title: 'Rest day', exercises: [] };
    const title = titles[idx]!;
    const picked = new Set<string>();
    const exercises: PlannedExercise[] = [];
    for (const cat of TEMPLATES[title]!) {
      const pool = usable.filter((e) => e.category === cat && !picked.has(e.id));
      if (!pool.length) continue;
      const k = used.get(cat) ?? 0;
      const ex = pool[k % pool.length]!;
      used.set(cat, k + 1);
      picked.add(ex.id);
      const timed = ex.measure === 'time' || cat === 'CARDIO' || cat === 'YOGA' || cat === 'STRETCHING';
      exercises.push({
        exerciseId: ex.id, name: ex.name,
        sets: cat === 'CARDIO' ? 1 : timed ? 2 : d.sets,
        reps: timed ? null : cat === 'ABS' ? 15 : d.reps,
        durationSec: cat === 'CARDIO' ? (goal === 'endurance' ? 1500 : 900) : timed ? 45 : null,
        restSec: timed ? 30 : d.rest,
      });
    }
    return { weekday, rest: false, title, exercises };
  });

  const notes = [
    'Warm up for 5–10 minutes before each session and cool down after.',
    'Stop an exercise if it causes pain (not the same as normal effort). Rest days are part of the plan.',
    level === 'beginner' ? 'Start with weights you can lift with good form for every rep; add a little when the last set feels easy.' : 'Add weight or reps gradually, about one small step a week when all sets feel solid.',
  ];
  if (recovery) notes.push('Because you mentioned recovery needs, this plan has one fewer session and lighter volume.');
  if (i.healthConsiderations?.trim()) notes.push('You mentioned health considerations. Please check this plan with a doctor or physiotherapist before starting.');
  if (days.some((x) => !x.rest && x.exercises.length < 2)) notes.push('Some days have few exercises because of the equipment you have. Adding equipment in Settings gives more choice.');
  return { daysPerWeek: n, days, notes };
}

/** Epley estimate of a one-rep max. Shown as an estimate. */
export const estimated1RM = (weightKg: number, reps: number) => (reps <= 1 ? weightKg : Math.round(weightKg * (1 + reps / 30) * 10) / 10);

export interface SetRecord { exerciseId: string; date: string; reps: number | null; weightKg: number | null; durationSec: number | null; distanceKm: number | null }
export interface PersonalBest { exerciseId: string; heaviestKg: number | null; best1RM: number | null; mostReps: number | null; longestSec: number | null; longestKm: number | null; dates: Record<string, string> }

export function personalRecords(sets: SetRecord[]): Map<string, PersonalBest> {
  const out = new Map<string, PersonalBest>();
  const bump = (pb: PersonalBest, k: 'heaviestKg' | 'best1RM' | 'mostReps' | 'longestSec' | 'longestKm', v: number | null, date: string) => {
    if (v === null || v <= 0) return;
    if (pb[k] === null || v > pb[k]!) { pb[k] = v; pb.dates[k] = date; }
  };
  for (const s of [...sets].sort((a, b) => a.date.localeCompare(b.date))) {
    const pb = out.get(s.exerciseId) ?? { exerciseId: s.exerciseId, heaviestKg: null, best1RM: null, mostReps: null, longestSec: null, longestKm: null, dates: {} };
    bump(pb, 'heaviestKg', s.weightKg, s.date);
    if (s.weightKg && s.reps) bump(pb, 'best1RM', estimated1RM(s.weightKg, s.reps), s.date);
    if (!s.weightKg) bump(pb, 'mostReps', s.reps, s.date);
    bump(pb, 'longestSec', s.durationSec, s.date);
    bump(pb, 'longestKm', s.distanceKm, s.date);
    out.set(s.exerciseId, pb);
  }
  return out;
}

/** True when a new set beats the previous best for that exercise. */
export function isNewRecord(prev: PersonalBest | undefined, s: Omit<SetRecord, 'exerciseId' | 'date'>): boolean {
  if (!prev) return Boolean(s.weightKg || s.reps || s.durationSec || s.distanceKm);
  if (s.weightKg && prev.heaviestKg !== null && s.weightKg > prev.heaviestKg) return true;
  if (s.weightKg && s.reps && prev.best1RM !== null && estimated1RM(s.weightKg, s.reps) > prev.best1RM) return true;
  if (!s.weightKg && s.reps && prev.mostReps !== null && s.reps > prev.mostReps) return true;
  if (s.durationSec && prev.longestSec !== null && s.durationSec > prev.longestSec) return true;
  return Boolean(s.distanceKm && prev.longestKm !== null && s.distanceKm > prev.longestKm);
}
