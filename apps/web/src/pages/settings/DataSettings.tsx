import { Database } from 'lucide-react';
import { Card } from '../../components/ui';

/** Backup, restore, exports, demo data and delete-all arrive in Phase 11. */
export function DataSettings() {
  return (
    <Card title="Your data" icon={<Database className="size-5" />}>
      <p className="text-sm text-ink-muted">All your records are stored in the local PostgreSQL database on this computer.</p>
    </Card>
  );
}
