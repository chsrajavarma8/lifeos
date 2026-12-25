import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { ErrorBoundary } from './ErrorBoundary';

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error('boom');
  return <p>Card works</p>;
}

describe('ErrorBoundary', () => {
  it('one broken card shows a message and Try again; the others keep working', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Page() {
      const [explode, setExplode] = useState(true);
      return (
        <>
          <ErrorBoundary name="Water" compact><Bomb explode={explode} /></ErrorBoundary>
          <ErrorBoundary name="Steps" compact><p>Steps fine</p></ErrorBoundary>
          <button type="button" onClick={() => setExplode(false)}>fix</button>
        </>
      );
    }
    render(<Page />);
    expect(screen.getByRole('alert')).toHaveTextContent("Water couldn't be shown.");
    expect(screen.getByText('Steps fine')).toBeInTheDocument();
    fireEvent.click(screen.getByText('fix'));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Card works')).toBeInTheDocument();
  });
});
