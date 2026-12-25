export interface DayHealthRow {
  date: string; waterMl: number | null; sleepMin: number | null; sleepQuality: number | null; steps: number | null;
  activeMinutes: number | null; walkKm: number | null; weightKg: number | null; restingHr: number | null;
  systolic: number | null; diastolic: number | null; energy: number | null; mood: number | null; workouts: number; hasDemo: boolean;
}
export interface Overview {
  days: DayHealthRow[];
  latest: { weightKg: number | null; weightDate: string | null; heightCm: number | null; age: number | null; bmi: number | null; bmiHiddenReason: string | null };
}
