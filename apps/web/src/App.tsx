import { Suspense, lazy, type ComponentType, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { useMe } from './lib/auth';
import { ApiError } from './lib/api';
import { en } from './i18n/en';
import { AppShell } from './components/layout/AppShell';
import { ErrorState, Loading } from './components/ui';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotFoundPage } from './pages/NotFoundPage';

// Pages other than the dashboard load on first visit, so the app opens faster.
const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));
const SettingsPage = named(() => import('./pages/SettingsPage'), 'SettingsPage');
const OnboardingPage = named(() => import('./pages/OnboardingPage'), 'OnboardingPage');
const PlannerPage = named(() => import('./pages/PlannerPage'), 'PlannerPage');
const CalendarPage = named(() => import('./pages/CalendarPage'), 'CalendarPage');
const HealthPage = named(() => import('./pages/HealthPage'), 'HealthPage');
const HabitsPage = named(() => import('./pages/HabitsPage'), 'HabitsPage');
const FitnessPage = named(() => import('./pages/FitnessPage'), 'FitnessPage');
const NutritionPage = named(() => import('./pages/NutritionPage'), 'NutritionPage');
const MindPage = named(() => import('./pages/MindPage'), 'MindPage');
const page = (el: ReactNode) => <Suspense fallback={<Loading />}>{el}</Suspense>;

/** Shown to anyone who opens a private-link site without the link. Says nothing about what's inside. */
function PrivateSite() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="glass-strong max-w-sm !rounded-[1.75rem] p-8 text-center">
        <h1 className="text-2xl font-extrabold text-ink">This is a private site</h1>
        <p className="mt-2 text-sm text-ink-muted">If it's yours, open it with your private link once on this browser.</p>
      </div>
    </main>
  );
}

function RequireAuth() {
  const me = useMe();
  const location = useLocation();
  if (me.isLoading) {
    return (
      <div className="mx-auto mt-24 max-w-sm px-4">
        <Loading label={en.common.loading} />
      </div>
    );
  }
  if (me.isError && me.error instanceof ApiError && me.error.code === 'private') return <PrivateSite />;
  if (me.isError) {
    return (
      <div className="mx-auto mt-24 max-w-sm px-4">
        <ErrorState message={me.error.message} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Onboarding runs first, before any schedule is made (it can be finished later).
  if (!me.data.onboarding.completedAt && location.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<RequireAuth />}>
        <Route path="/onboarding" element={page(<OnboardingPage />)} />
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="settings" element={page(<SettingsPage />)} />
          <Route path="planner" element={page(<PlannerPage />)} />
          <Route path="calendar" element={page(<CalendarPage />)} />
          <Route path="health" element={page(<HealthPage />)} />
          <Route path="habits" element={page(<HabitsPage />)} />
          <Route path="fitness" element={page(<FitnessPage />)} />
          <Route path="nutrition" element={page(<NutritionPage />)} />
          <Route path="mind" element={page(<MindPage />)} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
