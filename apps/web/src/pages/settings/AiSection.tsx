import { useState } from 'react';
import { Bot, Cpu, Lightbulb, RefreshCw, Sparkles } from 'lucide-react';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { Badge, Button, Card, ErrorState, Loading, Toggle, useToast, Select } from '../../components/ui';

interface AiStatus {
  hosted?: boolean;
  ollama: { running: boolean; error: string | null; models: string[]; model: string | null };
  gemini: { configured: boolean; consent: boolean; excludeHealth: boolean };
}
interface Suggestions { suggestions: Array<{ title: string; detail: string }>; provider: 'ollama' | 'gemini'; model: string; note: string | null }

function SuggestionsCard() {
  const toast = useToast();
  const [area, setArea] = useState<'general' | 'health'>('general');
  const [result, setResult] = useState<Suggestions | null>(null);
  const ask = useApiMutation((a: 'general' | 'health') => api.post<Suggestions>('/api/ai/suggestions', { area: a }));
  const run = (a: 'general' | 'health') => { setArea(a); setResult(null); ask.mutate(a, { onSuccess: setResult, onError: (e) => toast(e.message) }); };
  return (
    <Card title="Suggestions for you" icon={<Lightbulb className="size-5" />} accent="highlight" className="lg:col-span-2"
      info="Built from your last 7 days: tasks, habits, calendar and (for health) water, steps, active energy, workouts and meals. Suggestions are ideas, not instructions or medical advice.">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => run('general')} disabled={ask.isPending}><Sparkles aria-hidden className="size-4" />{ask.isPending && area === 'general' ? 'Thinking…' : 'Plan & habits'}</Button>
        <Button variant="secondary" onClick={() => run('health')} disabled={ask.isPending}>{ask.isPending && area === 'health' ? 'Thinking…' : 'Health & food'}</Button>
      </div>
      {ask.isPending && <div aria-hidden className="mt-4 h-24 rounded-2xl bg-white/40"><div className="shimmer h-full rounded-2xl" /></div>}
      {result && (
        <div className="mt-4 space-y-3">
          <ol className="grid gap-3 md:grid-cols-2">
            {result.suggestions.map((s, i) => (
              <li key={i} className="rounded-2xl bg-white/65 p-4">
                <p className="font-semibold text-ink">{s.title}</p>
                <p className="mt-1 text-sm text-ink-muted">{s.detail}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs text-ink-muted">From {result.provider === 'gemini' ? 'Gemini' : 'your local model'} ({result.model}).{result.note ? ` ${result.note}` : ''} For medical questions, talk to a doctor or dietitian.</p>
        </div>
      )}
    </Card>
  );
}

export function AiSection() {
  const toast = useToast();
  const s = useApi<AiStatus>('/api/ai/status');
  const setModel = useApiMutation((model: string) => api.put('/api/ai/ollama', { model }));
  const consent = useApiMutation((allow: boolean) => api.post('/api/ai/consent', { allow }));
  if (s.isLoading) return <Loading />;
  if (!s.data) return <ErrorState message={s.error?.message} onRetry={() => void s.refetch()} />;
  const { ollama, gemini, hosted } = s.data;
  const toggleConsent = (v: boolean) => consent.mutate(v, { onSuccess: () => toast(v ? 'Gemini allowed' : 'Gemini turned off') });
  if (hosted) return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="AI on the hosted site: Gemini" icon={<Bot className="size-5" />} accent="productivity" className="lg:col-span-2"
        info="This site runs on Vercel's servers, which can't reach Ollama on your laptop. So here Gemini answers everything: Clear your mind, suggestions, food and health. The laptop copy of LIFEOS still uses Ollama.">
        <div className="space-y-4 text-sm">
          <p>{gemini.configured ? <Badge tone="health">Key saved</Badge> : <Badge tone="highlight">No key</Badge>} {gemini.consent && gemini.configured ? <Badge tone="health">Allowed</Badge> : null}{' '}
            <span className="text-ink-muted">{gemini.configured ? 'Manage the key under Integrations.' : 'Add a Gemini API key under Settings → Integrations (free at aistudio.google.com).'}</span></p>
          <Toggle label="Allow Gemini for all AI on this site" checked={gemini.consent} disabled={consent.isPending}
            hint="Your Clear your mind notes, suggestion requests, meal descriptions and a 7-day health summary are sent to Google to answer. No device keys or passwords."
            onChange={toggleConsent} />
          {gemini.excludeHealth && <p className="rounded-xl bg-highlight-soft px-3 py-2">“Never send health data” is on in Privacy, so food and health AI stay off here.</p>}
          {!gemini.configured || !gemini.consent ? <p className="rounded-xl bg-highlight-soft px-3 py-2">Until a key is saved and Gemini is allowed, AI features on this site say so instead of answering. Your notes are still saved.</p> : null}
        </div>
      </Card>
      <SuggestionsCard />
    </div>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Local AI (Ollama)" icon={<Cpu className="size-5" />} accent="productivity"
        info="Runs on this laptop. Used for your notebook, suggestions and everything else that isn't health or food. Nothing leaves your computer.">
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-sm">
            {ollama.running ? <Badge tone="health">Running</Badge> : <Badge tone="highlight">Not running</Badge>}
            <span className="text-ink-muted">{ollama.running ? `${ollama.models.length} ${ollama.models.length === 1 ? 'model' : 'models'} installed` : ollama.error}</span>
            <button type="button" onClick={() => void s.refetch()} aria-label="Check again" className="ml-auto rounded-lg p-1.5 text-ink-muted hover:bg-white/70"><RefreshCw aria-hidden className="size-4" /></button>
          </p>
          {ollama.models.length > 0 && (
            <label className="block text-sm font-semibold text-ink">Model
              <Select className="mt-1 block w-full" value={ollama.model ?? ''} disabled={setModel.isPending}
                onChange={(e) => setModel.mutate(e.target.value, { onSuccess: () => toast(`Using ${e.target.value}`), onError: (err) => toast(err.message) })}>
                {ollama.models.map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
            </label>
          )}
          {!ollama.running && (
            <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted">
              <li>Install Ollama for Windows from <a href="https://ollama.com/download" target="_blank" rel="noopener noreferrer" className="font-semibold text-productivity-strong hover:underline">ollama.com/download</a>.</li>
              <li>Open a terminal and run <code className="rounded bg-white/70 px-1">ollama pull qwen2.5:3b</code> (about 2 GB).</li>
              <li>Ollama starts on its own; press the refresh button above.</li>
            </ol>
          )}
        </div>
      </Card>

      <Card title="Gemini for health & food" icon={<Bot className="size-5" />} accent="health"
        info="Only meal estimates and health suggestions use Gemini, and only if you allow it here. Everything else stays on the local model.">
        <div className="space-y-4">
          <p className="text-sm">{gemini.configured ? <Badge tone="health">Key saved</Badge> : <Badge>No key</Badge>} <span className="text-ink-muted">{gemini.configured ? 'Manage the key under Integrations.' : 'Add a Gemini API key under Integrations.'}</span></p>
          <Toggle label="Allow Gemini for health and food" checked={gemini.consent} disabled={consent.isPending}
            hint="Sends a 7-day summary (water, steps, active energy, workouts, meals) or the meal you describe to Google. No names, notes or calendar details."
            onChange={(v) => consent.mutate(v, { onSuccess: () => toast(v ? 'Gemini allowed for health and food' : 'Gemini turned off; the local model will answer') })} />
          {gemini.excludeHealth && <p className="rounded-xl bg-highlight-soft px-3 py-2 text-sm">“Never send health data” is on in Privacy, so health and food stay on the local model.</p>}
          {!gemini.configured || !gemini.consent ? <p className="text-xs text-ink-muted">Until then, health and food requests use your local model.</p> : null}
        </div>
      </Card>

      <SuggestionsCard />
    </div>
  );
}
