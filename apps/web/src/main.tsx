import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from './lib/api';
import { App } from './App';
import { ToastProvider } from './components/ui/Toast';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

/**
 * Private link (hosted site): /?key=… is exchanged once for a secure cookie. The key is removed from the
 * address bar first, so it isn't left on screen or sent anywhere else.
 */
async function unlockFromLink() {
  const url = new URL(window.location.href);
  const key = url.searchParams.get('key');
  if (!key) return;
  url.searchParams.delete('key');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  // Never leave the screen blank: give up after 8 s (a cold API start) and show the app anyway.
  await Promise.race([api.post('/api/access', { key }).catch(() => undefined), new Promise((r) => setTimeout(r, 8000))]);
}

void unlockFromLink().finally(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <App />
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
));
