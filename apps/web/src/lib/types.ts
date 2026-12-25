/** API response shapes used by the web app (dates are 'YYYY-MM-DD', instants ISO strings). */
export type Source = 'manual' | 'google' | 'import' | 'device' | 'demo';

export interface Profile { name: string | null; age: number | null; heightCm: number | null; timeZone: string; language: string; currency: string }

export interface Preferences {
  waterTargetMl: number | null; glassSizeMl: number; sleepTargetMin: number | null; stepsTarget: number | null;
  activeMinutesTarget: number | null; weeklyWorkoutsTarget: number | null; studyMinutesPerWeek: number | null;
  calorieTarget: number | null; proteinTargetG: number | null;
  wakeTime: string | null; sleepTime: string | null; workStart: string | null; workEnd: string | null; workDays: number[]; weekStart: 1 | 7;
  animationsEnabled: boolean; eventReminderMin: number | null; waterReminderMin: number | null; weatherCity: string;
  ollamaModel: string | null;
  preferredWorkoutTime: string | null; mealTimes: Partial<Record<'breakfast' | 'morningSnack' | 'lunch' | 'eveningSnack' | 'dinner', string>> | null;
  freeTime: string | null; fitnessGoal: string | null; fitnessLevel: string | null; experience: string | null; equipment: string[];
  gymAccess: boolean | null; recoveryNeeds: string | null; walkingPreference: string | null; diet: string | null;
  foodRestrictions: string[]; foodBudgetMinor: number | null; healthConsiderations: string | null; personalDevelopment: string | null;
  notificationsEnabled: boolean; quietHoursRespect: boolean; aiConsentAt: string | null; aiExcludeHealth: boolean; aiExcludeFinance: boolean;
}

export interface OnboardingState {
  currentStep: number; completedSteps: string[]; skippedSteps: string[]; completedAt: string | null;
  answers: Record<string, { skipped?: boolean; wantedHabits?: string[]; goals?: Array<{ category: string; title: string; targetDate?: string | null }>; notes?: Record<string, string>; profile?: Record<string, unknown>; preferences?: Record<string, unknown> }>;
}

export type TaskStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'POSTPONED';
export interface Task {
  id: string; title: string; notes: string | null; status: TaskStatus; priority: number; topRank: number | null;
  date: string | null; dueAt: string | null; estimateMin: number | null; category: string | null; goalId: string | null;
  postponedFrom: string | null; completedAt: string | null; source: Source;
}
export interface Occurrence {
  id: string; key: string; kind: 'event' | 'class' | 'important'; title: string; category: string; start: string; end: string;
  allDay: boolean; date: string; endDate?: string; source: Source; recurring: boolean; location: string | null;
  description: string | null; calendar: string | null; isBusy: boolean; editable: boolean;
}
export interface PlanBlock {
  id: string; date: string; startAt: string; endAt: string; kind: string; title: string; taskId: string | null;
  proposalId: string | null; locked: boolean; task: { id: string; status: TaskStatus; title: string } | null;
}
export interface ProposalDay {
  date: string; wakingMinutes: number; freeMinutes: number;
  blocks: Array<{ start: string; end: string; startMin: number; endMin: number; kind: string; title: string; locked: boolean; refId: string | null }>;
  unscheduled: Array<{ refId?: string; title: string; reason: string }>;
}
export interface Proposal {
  id: string; kind: string; origin: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED'; title: string; summary: string | null;
  rangeStart: string; rangeEnd: string; createdAt: string;
  payload: { kind?: string; assumedHours?: boolean; days?: ProposalDay[]; [k: string]: unknown };
}
