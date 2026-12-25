import { useSyncExternalStore } from 'react';
import { CloudOff } from 'lucide-react';
import { useTodaySaver } from '../../lib/todaySaver';

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
};

/** Says so when there's no connection, or when taps are waiting to be saved. Announced politely, never blocks. */
export function OfflineNotice() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const saver = useTodaySaver();
  if (online && !saver.waiting) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-2 z-50 mx-auto flex w-fit max-w-[calc(100vw-16px)] items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-white shadow-lg">
      <CloudOff aria-hidden className="size-4 shrink-0" />
      {online ? 'Saving your changes… the server is not answering yet. We keep trying.' : "You're offline. Your changes stay here and save when you're back."}
    </div>
  );
}
