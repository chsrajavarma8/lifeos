import { useQueryClient } from '@tanstack/react-query';
import type { MealSlotKey } from '@lifeos/shared';
import { api } from '../../lib/queries';
import { dayUrl, type Day } from './types';
import type { FoodChoice } from './FoodSearch';

/**
 * Food diary changes. Each request returns the updated day, which goes straight into the cache, so the list
 * changes at once and you stay where you are. The dashboard and history are marked stale for their next visit.
 */
export function useDiary() {
  const qc = useQueryClient();
  const apply = (day: Day) => {
    qc.setQueryData([dayUrl(day.date)], day);
    void qc.invalidateQueries({ predicate: (q) => { const k = String(q.queryKey[0]); return k.startsWith('/api/dashboard') || k.startsWith('/api/nutrition/history'); } });
    return day;
  };
  return {
    add: async (date: string, slot: MealSlotKey, choice: FoodChoice, servings = 1) => apply(await api.post<Day>('/api/nutrition/items', { date, slot, servings, ...choice })),
    setServings: async (id: string, servings: number) => apply(await api.patch<Day>(`/api/nutrition/items/${id}`, { servings })),
    remove: async (id: string) => apply(await api.del<Day>(`/api/nutrition/items/${id}`)),
  };
}
