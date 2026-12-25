import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Ring } from './Ring';

describe('Ring', () => {
  it('shows "No data yet" rather than 0% when value is missing', () => {
    render(<Ring value={null} label="Health" />);
    expect(screen.getByRole('img', { name: /Health: No data yet/ })).toBeInTheDocument();
    expect(screen.queryByText('0%')).toBeNull();
  });
  it('caps and rounds the percentage', () => {
    render(<Ring value={142.4} label="Water" />);
    expect(screen.getByRole('img', { name: 'Water: 100%' })).toBeInTheDocument();
  });
  it('renders a real 0% when the value is a real zero', () => {
    render(<Ring value={0} label="Tasks" />);
    expect(screen.getByRole('img', { name: 'Tasks: 0%' })).toBeInTheDocument();
  });
});
