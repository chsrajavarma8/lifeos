import { Link } from 'react-router';
import { en } from '../i18n/en';
import { Card } from '../components/ui';

export function NotFoundPage() {
  return (
    <Card className="mx-auto mt-10 max-w-md text-center">
      <h1 className="text-2xl font-extrabold text-ink">{en.errors.notFoundTitle}</h1>
      <p className="mt-2 text-sm text-ink-muted">{en.errors.notFoundBody}</p>
      <Link to="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-productivity px-4 text-sm font-semibold text-ink">
        {en.errors.backHome}
      </Link>
    </Card>
  );
}
