import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * Keeps one broken part from blanking the app: shows a short message and a "Try again" button instead.
 * `resetKey` (e.g. the page path) clears the error when it changes. `compact` fits inside a dashboard card.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: unknown; name?: string; compact?: boolean }, { error: Error | null; key: unknown }> {
  override state: { error: Error | null; key: unknown } = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) { return { error }; }

  static getDerivedStateFromProps(props: { resetKey?: unknown }, state: { error: Error | null; key: unknown }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Only the message and where it happened; never data.
    console.error(`[LIFEOS] ${this.props.name ?? 'Page'} failed: ${error.message}`, info.componentStack?.split('\n').slice(0, 4).join('\n'));
  }

  override render() {
    if (!this.state.error) return this.props.children;
    const what = this.props.name ?? 'This page';
    return (
      <div role="alert" className={this.props.compact
        ? 'glass flex h-full min-h-32 flex-col items-start justify-center gap-2 !rounded-2xl p-3 text-sm'
        : 'glass mx-auto mt-8 flex max-w-md flex-col items-start gap-3 !rounded-2xl p-5'}>
        <p className="flex items-center gap-2 font-semibold text-ink"><AlertTriangle aria-hidden className="size-4 text-highlight-strong" />{what} couldn't be shown.</p>
        <p className="text-ink-muted">Your saved data is safe. Try again, or reload the page if it keeps happening.</p>
        <button type="button" onClick={() => this.setState({ error: null })}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-white/80 px-3 font-semibold text-ink shadow-sm hover:bg-white">
          <RotateCcw aria-hidden className="size-4" />Try again
        </button>
      </div>
    );
  }
}
