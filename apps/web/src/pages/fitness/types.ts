export interface Exercise { id: string; name: string; category: string; equipment: string | null; description: string | null; measure: string; builtIn: boolean }
export interface RoutineExercise { id: string; exerciseId: string; position: number; targetSets: number | null; targetReps: number | null; targetWeightKg: number | null; targetDurationSec: number | null; restSec: number | null; exercise: Exercise }
export interface Routine { id: string; name: string; notes: string | null; daysOfWeek: number[]; exercises: RoutineExercise[] }
export interface WorkoutSet { id: string; exerciseId: string; setIndex: number; reps: number | null; weightKg: number | null; durationSec: number | null; distanceKm: number | null; completed: boolean; exercise: Exercise }
export interface Workout {
  id: string; date: string; title: string; routineId: string | null; status: 'PLANNED' | 'COMPLETED' | 'SKIPPED'; isRestDay: boolean;
  startedAt: string | null; durationMin: number | null; caloriesEst: number | null; notes: string | null; source: 'manual' | 'google' | 'import' | 'device' | 'demo';
}
export interface WorkoutDetail extends Workout { sets: WorkoutSet[]; bests: Record<string, PersonalBest | null>; restByExercise: Record<string, number | null> }
export interface PersonalBest { exerciseId: string; name?: string; category?: string; heaviestKg: number | null; best1RM: number | null; mostReps: number | null; longestSec: number | null; longestKm: number | null; dates: Record<string, string> }
export interface Summary {
  weekStart: string; target: number | null; doneThisWeek: number; restDaysThisWeek: number; inProgress: Workout | null;
  todaysRoutines: Array<{ id: string; name: string }>; recent: Array<Workout & { _count: { sets: number } }>;
}
export const CATEGORY_LABEL: Record<string, string> = {
  CHEST: 'Chest', BACK: 'Back', SHOULDERS: 'Shoulders', BICEPS: 'Biceps', TRICEPS: 'Triceps', LEGS: 'Legs', ABS: 'Core', CARDIO: 'Cardio',
  FULL_BODY: 'Full body', STRETCHING: 'Stretching', YOGA: 'Yoga',
};
export const secs = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`);
