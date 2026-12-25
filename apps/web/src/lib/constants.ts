export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const intlWithZones = Intl as typeof Intl & { supportedValuesOf?: (k: 'timeZone') => string[] };
export const TIME_ZONES: string[] = (() => {
  const list = intlWithZones.supportedValuesOf?.('timeZone') ?? ['Asia/Kolkata', 'UTC'];
  return list.includes('Asia/Kolkata') ? list : ['Asia/Kolkata', ...list];
})();
