/** Category and block colours: pastel fills with ink text (AA), plus a stronger left border. */
export const CATEGORY_STYLE: Record<string, { label: string; cls: string; dot: string }> = {
  COLLEGE: { label: 'College', cls: 'bg-productivity-soft border-l-productivity-strong', dot: 'bg-productivity' },
  PERSONAL: { label: 'Personal', cls: 'bg-slate-100 border-l-slate-500', dot: 'bg-slate-400' },
  HEALTH: { label: 'Health', cls: 'bg-health-soft border-l-health-strong', dot: 'bg-health' },
  GYM: { label: 'Gym', cls: 'bg-fitness-soft border-l-fitness-strong', dot: 'bg-fitness' },
  WORK: { label: 'Work', cls: 'bg-[#e0e7ff] border-l-[#4338ca]', dot: 'bg-[#a5b4fc]' },
  MEETINGS: { label: 'Meetings', cls: 'bg-[#fce7f3] border-l-[#be185d]', dot: 'bg-[#f9a8d4]' },
  REMINDERS: { label: 'Reminders', cls: 'bg-highlight-soft border-l-highlight-strong', dot: 'bg-highlight' },
  IMPORTANT_DATES: { label: 'Important dates', cls: 'bg-highlight-soft border-l-highlight-strong', dot: 'bg-[#f59e0b]' },
};

export const BLOCK_STYLE: Record<string, string> = {
  TASK: 'bg-productivity-soft border-l-productivity-strong',
  STUDY: 'bg-productivity-soft border-l-productivity-strong',
  REVISION: 'bg-productivity-soft border-l-productivity-strong',
  WORK: 'bg-[#e0e7ff] border-l-[#4338ca]',
  FITNESS: 'bg-fitness-soft border-l-fitness-strong',
  MEAL: 'bg-health-soft border-l-health-strong',
  HABIT: 'bg-highlight-soft border-l-highlight-strong',
  BREAK: 'bg-white border-l-slate-400 border-dashed',
  PERSONAL: 'bg-slate-100 border-l-slate-500',
  CLASS: 'bg-productivity-soft border-l-productivity-strong',
  EVENT: 'bg-slate-100 border-l-slate-500',
  SLEEP: 'bg-slate-200 border-l-slate-500',
  BUFFER: 'bg-white border-l-slate-300',
};

export const BLOCK_LABEL: Record<string, string> = {
  TASK: 'Task', STUDY: 'Study', REVISION: 'Revision', WORK: 'Work', FITNESS: 'Fitness', MEAL: 'Meal', HABIT: 'Habit',
  BREAK: 'Break', PERSONAL: 'Personal', CLASS: 'Class', EVENT: 'Event', SLEEP: 'Sleep', BUFFER: 'Buffer',
};
