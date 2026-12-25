import { ErrorState } from './States';
import { Button } from './Button';

export function FormFooter({ error, pending, label = 'Save', onCancel }: { error?: string | null; pending?: boolean; label?: string; onCancel?: () => void }) {
  return (
    <div className="space-y-3 pt-2">
      {error && <ErrorState message={error} />}
      <div className="flex justify-end gap-2">
        {onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={pending}>{label}</Button>
      </div>
    </div>
  );
}
