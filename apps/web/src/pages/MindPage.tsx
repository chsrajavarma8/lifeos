import { useState, type FormEvent } from 'react';
import { DateTime } from 'luxon';
import { Feather, Lock, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { api, useApi, useApiMutation } from '../lib/queries';
import { isHostedSite } from '../lib/hosted';
import { useMe } from '../lib/auth';
import { Badge, Button, Empty, ErrorState, Loading, Modal, PageHeader, useToast } from '../components/ui';
import { Reveal } from '../components/motion/Reveal';
import { cx } from '../components/ui/cx';

interface Note {
  id: string; body: string; polished: string | null; summary: string | null; mood: string | null;
  aiStatus: 'PENDING' | 'DONE' | 'FAILED'; aiModel: string | null; aiError: string | null; createdAt: string;
}

const MOOD_TONE: Record<string, string> = {
  happy: 'bg-health-soft text-health-strong', calm: 'bg-health-soft text-health-strong', hopeful: 'bg-health-soft text-health-strong', grateful: 'bg-health-soft text-health-strong',
  stressed: 'bg-highlight-soft text-highlight-strong', anxious: 'bg-highlight-soft text-highlight-strong', tired: 'bg-productivity-soft text-productivity-strong',
  sad: 'bg-fitness-soft text-fitness-strong', confused: 'bg-productivity-soft text-productivity-strong',
};

function NoteCard({ n, tz, onDelete, onRetry, delay }: { n: Note; tz: string; onDelete: () => void; onRetry: () => void; delay: number }) {
  const [showOriginal, setShowOriginal] = useState(false);
  const when = DateTime.fromISO(n.createdAt).setZone(tz);
  return (
    <Reveal as="article" delay={delay} className="glass !rounded-[1.75rem] p-5">
      <header className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <time dateTime={n.createdAt} className="font-semibold text-ink">{when.toFormat('cccc, d LLL yyyy')}</time>
        <span className="text-ink-muted">{when.toFormat('HH:mm')}</span>
        {n.mood && <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', MOOD_TONE[n.mood] ?? 'bg-white/80 text-ink-muted')}>{n.mood}</span>}
        <span className="ml-auto flex items-center gap-1 text-xs text-ink-faint"><Lock aria-hidden className="size-3" />Can't be edited</span>
        <button type="button" onClick={onDelete} aria-label="Delete this note" className="rounded-lg p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
      </header>

      {n.aiStatus === 'PENDING' && (
        <div className="space-y-3">
          <p className="whitespace-pre-wrap leading-relaxed text-ink">{n.body}</p>
          <p role="status" className="flex items-center gap-2 text-sm text-productivity-strong"><Sparkles aria-hidden className="size-4 animate-pulse" />{isHostedSite() ? 'Gemini is' : 'Your local model is'} writing it up in clear English…</p>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-white/60"><div className="shimmer h-full" /></div>
        </div>
      )}

      {n.aiStatus === 'FAILED' && (
        <div className="space-y-3">
          <p className="whitespace-pre-wrap leading-relaxed text-ink">{n.body}</p>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-highlight-soft px-3 py-2 text-sm">
            <span className="flex-1">{n.aiError ?? 'The summary failed.'} Your note is saved.</span>
            <Button size="sm" variant="secondary" onClick={onRetry}><RefreshCw aria-hidden className="size-4" />Try again</Button>
          </div>
        </div>
      )}

      {n.aiStatus === 'DONE' && (
        <div className="space-y-4">
          {n.summary && (
            <p className="rounded-2xl bg-productivity-soft/70 px-4 py-3 text-sm font-medium text-ink">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-productivity-strong"><Sparkles aria-hidden className="size-3.5" />Summary</span>
              {n.summary}
            </p>
          )}
          <p className="whitespace-pre-wrap font-serif text-[1.05rem] leading-relaxed text-ink">{n.polished}</p>
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <button type="button" className="font-semibold text-productivity-strong hover:underline" aria-expanded={showOriginal} onClick={() => setShowOriginal((v) => !v)}>
              {showOriginal ? 'Hide what I wrote' : 'Show what I wrote'}
            </button>
            {n.aiModel && <span>{n.aiModel.startsWith('gemini') ? `Rewritten by Gemini (${n.aiModel})` : `Rewritten on this laptop by ${n.aiModel}`}</span>}
          </div>
          {showOriginal && <p className="whitespace-pre-wrap rounded-xl bg-white/60 px-3 py-2 text-sm text-ink-muted">{n.body}</p>}
        </div>
      )}
    </Reveal>
  );
}

export function MindPage() {
  const me = useMe();
  const tz = me.data?.profile.timeZone ?? 'Asia/Kolkata';
  const toast = useToast();
  const notes = useApi<Note[]>('/api/notes', {
    // Poll while a note is still being written up.
    refetchInterval: (q) => ((q.state.data as Note[] | undefined)?.some((n) => n.aiStatus === 'PENDING') ? 2000 : false),
  });
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Note | null>(null);
  const add = useApiMutation((body: string) => api.post<Note>('/api/notes', { body }));
  const del = useApiMutation((id: string) => api.del(`/api/notes/${id}`));
  const retry = useApiMutation((id: string) => api.post<Note>(`/api/notes/${id}/retry`));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (text.trim().length < 3) { setError('Write at least a few words.'); return; }
    add.mutate(text, { onSuccess: () => { setText(''); toast('Saved. Your thought is being written up.'); void notes.refetch(); }, onError: (err) => setError(err.message) });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Clear your mind" description={isHostedSite()
        ? "Write whatever is on your mind. Gemini turns it into clear, proper English and a short summary (on the hosted site, notes are sent to Google for this). Notes can't be edited."
        : "Write whatever is on your mind. Your local model turns it into clear, proper English and a short summary. Notes stay on this laptop and can't be edited."} />

      <form onSubmit={submit} className="glass-strong space-y-3 !rounded-[1.75rem] p-5">
        <label htmlFor="thought" className="flex items-center gap-2 text-sm font-semibold text-ink"><Feather aria-hidden className="size-4 text-productivity-strong" />What's on your mind?</label>
        <textarea id="thought" value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={8000}
          placeholder="Type freely. Spelling and grammar don't matter here."
          className="w-full resize-y rounded-2xl border border-white/80 bg-white/70 p-4 font-serif text-[1.05rem] leading-relaxed text-ink shadow-inner outline-none placeholder:text-ink-faint focus:border-productivity-strong focus:ring-2 focus:ring-productivity/40"
          aria-describedby="thought-help" aria-invalid={error ? true : undefined} />
        <div className="flex flex-wrap items-center gap-3">
          <p id="thought-help" className="flex-1 text-xs text-ink-muted">{error ? <span className="font-semibold text-danger">{error}</span> : <>Once saved, a note can't be changed, only deleted. {text.length > 0 && <span className="tabular-nums">{text.length}/8000</span>}</>}</p>
          <Button type="submit" disabled={add.isPending}>{add.isPending ? 'Saving…' : 'Save thought'}</Button>
        </div>
      </form>

      {notes.isLoading ? <Loading /> : notes.isError ? <ErrorState onRetry={() => void notes.refetch()} /> : (notes.data ?? []).length === 0 ? (
        <div className="glass !rounded-[1.75rem] p-6"><Empty title="No notes yet" body="Your first thought will appear here, cleaned up and summarised." /></div>
      ) : (
        <section aria-label="Your notes" className="space-y-4">
          <p className="flex items-center gap-2 text-sm text-ink-muted"><Badge>{notes.data!.length}</Badge>{notes.data!.length === 1 ? 'note' : 'notes'}, newest first</p>
          {notes.data!.map((n, i) => (
            <NoteCard key={n.id} n={n} tz={tz} delay={Math.min(i, 6) * 60}
              onDelete={() => setConfirm(n)}
              onRetry={() => retry.mutate(n.id, { onSuccess: () => void notes.refetch(), onError: (e) => toast(e.message) })} />
          ))}
        </section>
      )}

      <Modal open={confirm !== null} onClose={() => setConfirm(null)} title="Delete this note?" description="It will be gone for good. Notes can't be edited, so deleting is the only way to remove one.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>Keep it</Button>
          <Button variant="danger" disabled={del.isPending} onClick={() => confirm && del.mutate(confirm.id, { onSuccess: () => { setConfirm(null); toast('Note deleted'); void notes.refetch(); } })}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
