import type { FormEvent } from 'react';
import { DateTime } from 'luxon';
import { CalendarHeart, Trash2 } from 'lucide-react';
import { IMPORTANT_DATE_KINDS } from '@lifeos/shared';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import type { Source } from '../../lib/types';
import { Badge, Card, Empty, ErrorState, Field, FormFooter, Loading, SourceBadge, Toggle, useToast, Select } from '../../components/ui';

interface ImportantDate { id: string; title: string; date: string; kind: string; recursYearly: boolean; notes: string | null; source: Source }

export function ImportantDatesSection() {
  const list = useApi<ImportantDate[]>('/api/important-dates');
  const toast = useToast();
  const add = useSubmit((body: unknown) => api.post('/api/important-dates', body));
  const del = useApiMutation((id: string) => api.del(`/api/important-dates/${id}`));
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
      <Card title="Add an important date" icon={<CalendarHeart className="size-5" />} accent="highlight">
        <form noValidate className="space-y-4" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = e.currentTarget;
          if (await add.submit(formValues(f))) { f.reset(); toast('Date saved'); }
        }}>
          <Field label="Title" error={add.fields.title}><input name="title" required placeholder="e.g. Amma's birthday" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Date" error={add.fields.date}><input name="date" type="date" required /></Field>
            <Field label="Type"><Select name="kind" defaultValue="BIRTHDAY">{IMPORTANT_DATE_KINDS.map((k) => <option key={k} value={k}>{k.charAt(0) + k.slice(1).toLowerCase()}</option>)}</Select></Field>
          </div>
          <Toggle name="recursYearly" label="Repeats every year" defaultChecked />
          <Field label="Notes" optional><input name="notes" /></Field>
          <FormFooter error={add.error} pending={add.pending} label="Add date" />
        </form>
      </Card>
      <Card title="Your important dates">
        {list.isLoading ? <Loading /> : list.isError ? <ErrorState onRetry={() => void list.refetch()} /> : (list.data ?? []).length === 0 ? <Empty body="Birthdays, anniversaries, fee deadlines and more. They show up in your calendar." /> : (
          <ul className="divide-y divide-line">{list.data!.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-24 shrink-0 tabular-nums text-ink-muted">{DateTime.fromISO(d.date).toFormat(d.recursYearly ? 'd LLL' : 'd LLL yyyy')}</span>
              <span className="flex-1 font-medium">{d.title}</span>
              {d.recursYearly && <Badge>Yearly</Badge>}
              <Badge tone="highlight">{d.kind.toLowerCase()}</Badge>
              <SourceBadge source={d.source} />
              <button type="button" aria-label={`Delete ${d.title}`} className="rounded-lg p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger" onClick={async () => { await del.mutateAsync(d.id); toast('Deleted'); }}><Trash2 aria-hidden className="size-4" /></button>
            </li>
          ))}</ul>
        )}
      </Card>
    </div>
  );
}

