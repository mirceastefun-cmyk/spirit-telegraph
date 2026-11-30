import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import { attachSwitchInput } from '@/sensors/switch';
import { TelegraphKey, useFocusTelegraphKey } from './TelegraphKey';

function Harness({ keyRef, screen }: { keyRef: React.RefObject<HTMLButtonElement | null>; screen: string }) {
  useFocusTelegraphKey(keyRef, screen);
  return (
    <div>
      <button role="tab" type="button">
        Tab
      </button>
      <TelegraphKey keyRef={keyRef} label="Key" />
    </div>
  );
}

function setup() {
  const events: SignalEvent[] = [];
  const keyRef = createRef<HTMLButtonElement>();
  const detach = attachSwitchInput(window, {
    twoSwitchMode: false,
    onEvent: (e) => events.push(e),
    getTelegraphKey: () => keyRef.current,
  });
  const clicks = vi.fn();
  render(<Harness keyRef={keyRef} screen="a" />);
  document.addEventListener('click', clicks);
  return {
    events,
    clicks,
    detach: () => {
      detach();
      document.removeEventListener('click', clicks);
    },
  };
}

describe('TelegraphKey', () => {
  it('is focused on activation and Space on it emits events but no click', async () => {
    const user = userEvent.setup();
    const { events, clicks, detach } = setup();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Key' }));
    await user.keyboard(' ');
    await user.keyboard('{Enter}');
    expect(events.map((e) => e.type)).toEqual(['down', 'up', 'down', 'up']);
    expect(clicks).not.toHaveBeenCalled();
    detach();
  });

  it('Space on a tab reaches no decoder', async () => {
    const user = userEvent.setup();
    const { events, detach } = setup();
    screen.getByRole('tab').focus();
    await user.keyboard(' ');
    expect(events).toEqual([]);
    detach();
  });

  it('is at least 96 px tall in CSS', async () => {
    // @ts-expect-error node:fs has no type declarations here
    const fs = (await import('node:fs')) as { readFileSync(p: string, enc: string): string };
    expect(fs.readFileSync('src/ui/telegraph-key.css', 'utf8')).toMatch(/min-height:\s*96px/);
  });
});
