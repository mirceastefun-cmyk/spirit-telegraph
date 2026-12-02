import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TapGrid } from './TapGrid';

describe('TapGrid (knock-input R13.3, R13.4, R13.5)', () => {
  it('shows all 25 cells with row and column numbers as text, and no highlight when idle', () => {
    const { container } = render(<TapGrid row={0} col={0} lang="en" />);
    expect(screen.getByRole('region', { name: 'Tap-code grid' })).toBeTruthy();
    expect(container.querySelectorAll('td.tap-grid-cell')).toHaveLength(25);
    expect(container.querySelectorAll('th.tap-grid-head')).toHaveLength(10);
    expect(container.querySelector('[data-current="true"]')).toBeNull();
    expect(screen.getByText('Row: none yet. Column: none yet.')).toBeTruthy();
    expect(screen.getByText('C/K')).toBeTruthy();
  });

  it('marks the current row with a text marker, not colour alone', () => {
    const { container } = render(<TapGrid row={2} col={0} lang="en" />);
    const rowHead = container.querySelector('th[scope="row"][data-current="true"]');
    expect(rowHead?.textContent).toContain('2');
    expect(rowHead?.textContent).toContain('▶');
    expect(rowHead?.textContent).toContain('(current)');
    expect(container.querySelectorAll('th[scope="row"][data-current="true"]')).toHaveLength(1);
    expect(container.querySelectorAll('td[data-in-row="true"]')).toHaveLength(5);
    expect(container.querySelector('th[scope="col"][data-current="true"]')).toBeNull();
    expect(screen.getByText('Row: 2. Column: none yet.')).toBeTruthy();
  });

  it('marks the current column and the selected cell', () => {
    const { container } = render(<TapGrid row={2} col={3} lang="en" />);
    const colHead = container.querySelector('th[scope="col"][data-current="true"]');
    expect(colHead?.textContent).toContain('3');
    expect(colHead?.textContent).toContain('▼');
    expect(colHead?.textContent).toContain('(current)');
    expect(container.querySelectorAll('td[data-in-col="true"]')).toHaveLength(5);
    const current = container.querySelectorAll('td[data-current="true"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe('H');
    expect(screen.getByText('Row: 2. Column: 3.')).toBeTruthy();
  });

  it('announces progress in a polite live region', () => {
    render(<TapGrid row={1} col={1} lang="en" />);
    const region = screen.getByRole('region', { name: 'Tap-code grid' });
    expect(within(region).getByText('Row: 1. Column: 1.').getAttribute('aria-live')).toBe('polite');
  });
});
