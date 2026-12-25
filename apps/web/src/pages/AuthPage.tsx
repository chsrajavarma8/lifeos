import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { en } from '../i18n/en';
import { ApiError } from '../lib/api';
import { useLogin, useMe, useRegister } from '../lib/auth';
import { Button, ErrorState, Field } from '../components/ui';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const me = useMe();
  const login = useLogin();
  const register = useRegister();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const isLogin = mode === 'login';
  const mutation = isLogin ? login : register;

  if (me.data) return <Navigate to={from} replace />;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email') ?? '');
    const password = String(data.get('password') ?? '');
    const name = String(data.get('name') ?? '').trim();
    setFields({});
    setFormError(null);
    try {
      if (isLogin) await login.mutateAsync({ email, password });
      else await register.mutateAsync({ email, password, ...(name ? { name } : {}) });
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) setFields(err.fields);
      else setFormError(err instanceof Error ? err.message : en.errors.generic);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <img src="/favicon.svg" alt="" className="size-14" />
          <p className="mt-3 text-sm font-semibold tracking-wide text-ink-muted">{en.app.name}</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">
            {isLogin ? en.auth.signInTitle : en.auth.signUpTitle}
          </h1>
          <p className="mt-2 text-sm text-ink-muted">{isLogin ? en.auth.signInSubtitle : en.auth.signUpSubtitle}</p>
        </div>
        <form onSubmit={onSubmit} noValidate className="glass space-y-4 p-6 sm:p-8">
          {!isLogin && (
            <Field label={en.auth.name} optional error={fields.name}>
              <input name="name" autoComplete="name" maxLength={80} />
            </Field>
          )}
          <Field label={en.auth.email} error={fields.email}>
            <input name="email" type="email" autoComplete="email" required inputMode="email" />
          </Field>
          <Field label={en.auth.password} hint={isLogin ? undefined : en.auth.passwordHint} error={fields.password}>
            <input name="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} required minLength={isLogin ? 1 : 10} />
          </Field>
          {formError && <ErrorState message={formError} />}
          <Button type="submit" className="w-full" loading={mutation.isPending}>
            {mutation.isPending ? (isLogin ? en.auth.signingIn : en.auth.signingUp) : isLogin ? en.auth.signIn : en.auth.signUp}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-ink-muted">
          {isLogin ? en.auth.noAccount : en.auth.haveAccount}{' '}
          <Link to={isLogin ? '/register' : '/login'} state={location.state} className="font-semibold text-productivity-strong underline-offset-4 hover:underline">
            {isLogin ? en.auth.toSignUp : en.auth.toSignIn}
          </Link>
        </p>
      </div>
    </div>
  );
}
