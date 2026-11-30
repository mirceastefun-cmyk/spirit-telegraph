import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from './storage-adapter';
import { useAppStore } from './store';
import App from './App';
import en from '@/i18n/en.json';
import ro from '@/i18n/ro.json';

// jsdom here has no usable localStorage; install one before the store module loads.
vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if ((globalThis as { storageBroken?: boolean }).storageBroken) throw new Error('full');
        data.set(k, v);
      },
    },
  });
});

beforeEach(() => {
  act(() => {
    useAppStore.setState({ settings: { ...DEFAULT_SETTINGS }, persistenceDegraded: false });
  });
});

describe('App shell', () => {
  it('renders the heading and three tabs plus a Settings button', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Spirit Telegraph' })).toBeTruthy();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Spell',
      'Yes/No',
      'Phrases',
    ]);
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
  });

  it('activates a tab by click, Enter and Space', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('tab', { name: 'Yes/No' }));
    expect(screen.getByRole('tab', { name: 'Yes/No' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toContain('One signal means YES');

    screen.getByRole('tab', { name: 'Phrases' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('tab', { name: 'Phrases' }).getAttribute('aria-selected')).toBe('true');

    screen.getByRole('tab', { name: 'Spell' }).focus();
    await user.keyboard(' ');
    expect(screen.getByRole('tab', { name: 'Spell' }).getAttribute('aria-selected')).toBe('true');
  });

  it('moves focus with Left and Right arrows and wraps', async () => {
    const user = userEvent.setup();
    render(<App />);
    screen.getByRole('tab', { name: 'Spell' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Yes/No' }));
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Phrases' }));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Spell' }));
  });

  it('switches UI language from the store', () => {
    render(<App />);
    act(() => useAppStore.getState().updateSettings({ uiLanguage: 'ro' }));
    expect(screen.getByRole('tab', { name: 'Da/Nu' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Setări' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('ro');
  });

  it('shows the persistence notice only when degraded', () => {
    render(<App />);
    expect(screen.queryByRole('status')).toBeNull();
    (globalThis as { storageBroken?: boolean }).storageBroken = true;
    act(() => useAppStore.getState().updateSettings({ largeText: true }));
    expect(screen.getByRole('status').textContent).toContain('cannot be saved');
  });

  it('applies theme and large text to the root element', () => {
    render(<App />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('seance');
    act(() => useAppStore.getState().updateSettings({ theme: 'daylight', largeText: true }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('daylight');
    expect(document.documentElement.getAttribute('data-large-text')).toBe('true');
  });

  it('has the same keys in en.json and ro.json', () => {
    expect(Object.keys(ro).sort()).toEqual(Object.keys(en).sort());
  });

  it('sets a minimum 48x48 px target size in CSS', async () => {
    // Vitest stubs CSS imports, so read the file directly (no @types/node in the app project).
    // @ts-expect-error node:fs has no type declarations here
    const fs = (await import('node:fs')) as { readFileSync(p: string, enc: string): string };
    const css = fs.readFileSync('src/app/app.css', 'utf8');
    expect(css).toMatch(/\.app-button\s*{[^}]*min-width:\s*48px/);
    expect(css).toMatch(/\.app-button\s*{[^}]*min-height:\s*48px/);
  });
});




describe('Caregiver view keeps the switch live (R6.10)', () => {
  it('keeps focus on the Telegraph_Key; close stays reachable by Shift+Tab, Escape and pointer', async () => {
    const user = userEvent.setup();
    render(<App />);
    const key = screen.getByRole('button', { name: en['key.label'] });
    await user.click(screen.getByRole('button', { name: 'Caregiver view' }));
    expect(document.activeElement).toBe(key);
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close caregiver view' }));
    key.focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Close caregiver view' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Caregiver view' }));
    await user.click(screen.getByRole('button', { name: 'Caregiver view' }));
    await user.click(screen.getByRole('button', { name: 'Close caregiver view' }));
    expect(screen.getByRole('button', { name: 'Caregiver view' })).toBeTruthy();
  });
});