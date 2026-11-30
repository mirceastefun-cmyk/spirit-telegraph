// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import { attachSwitchInput } from './switch';

let events: SignalEvent[];
let detach: () => void;
let keyBtn: HTMLButtonElement;

function setup(twoSwitchMode = false): void {
  detach = attachSwitchInput(window, {
    twoSwitchMode,
    onEvent: (e) => events.push(e),
    getTelegraphKey: () => keyBtn,
  });
}

function key(
  target: Element | Window,
  type: 'keydown' | 'keyup',
  k: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

function pointer(target: Element, type: string, id = 1, button = 0): void {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerId: id, button });
  target.dispatchEvent(e);
}

function touch(target: Element, type: string, remaining = 0): void {
  const e = new Event(type, { bubbles: true });
  Object.assign(e, { touches: new Array(remaining).fill({ target }) });
  target.dispatchEvent(e);
}

beforeEach(() => {
  events = [];
  document.body.innerHTML = '<button id="key">key</button><button id="other">o</button><input id="field"><div role="tab" tabindex="0" id="tab"></div>';
  keyBtn = document.getElementById('key') as HTMLButtonElement;
});

afterEach(() => detach());

describe('switch input keyboard', () => {
  it('emits down on Space and Enter keydown and up on keyup (R3.1, R3.2)', () => {
    setup();
    key(document.body, 'keydown', ' ');
    key(document.body, 'keyup', ' ');
    key(document.body, 'keydown', 'Enter');
    key(document.body, 'keyup', 'Enter');
    expect(events.map((e) => e.type)).toEqual(['down', 'up', 'down', 'up']);
    expect(events.every((e) => e.source === 'switch' && e.channel === 0)).toBe(true);
    expect(Number.isInteger(events[0]?.t)).toBe(true);
  });

  it('uses the rounded event timeStamp (R3.10)', () => {
    setup();
    const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true });
    Object.defineProperty(e, 'timeStamp', { value: 456.7 });
    document.body.dispatchEvent(e);
    expect(events[0]?.t).toBe(457);
  });

  it('ignores repeat keydown (R3.3)', () => {
    setup();
    key(document.body, 'keydown', ' ');
    key(document.body, 'keydown', ' ', { repeat: true });
    key(document.body, 'keydown', ' ', { repeat: true });
    expect(events).toHaveLength(1);
  });

  it('emits no up for a keyup without a matching down (R3.2)', () => {
    setup();
    key(document.body, 'keyup', ' ');
    expect(events).toHaveLength(0);
  });

  it('leaves keys on buttons, tabs and text fields alone (R3.6)', () => {
    setup();
    for (const id of ['other', 'tab', 'field']) {
      const el = document.getElementById(id)!;
      const down = key(el, 'keydown', ' ');
      key(el, 'keyup', ' ');
      key(el, 'keydown', 'Enter');
      expect(down.defaultPrevented).toBe(false);
    }
    expect(events).toHaveLength(0);
  });

  it('handles keys on the Telegraph_Key and prevents default (R3.6, R3.11)', () => {
    setup();
    const d = key(keyBtn, 'keydown', ' ');
    const u = key(keyBtn, 'keyup', ' ');
    const d2 = key(keyBtn, 'keydown', 'Enter');
    const u2 = key(keyBtn, 'keyup', 'Enter');
    expect(events.map((e) => e.type)).toEqual(['down', 'up', 'down', 'up']);
    for (const e of [d, u, d2, u2]) expect(e.defaultPrevented).toBe(true);
  });

  it('emits a single down/up pair when two keys overlap', () => {
    setup();
    key(document.body, 'keydown', ' ');
    key(document.body, 'keydown', 'Enter');
    key(document.body, 'keyup', ' ');
    key(document.body, 'keyup', 'Enter');
    expect(events.map((e) => e.type)).toEqual(['down', 'up']);
  });
});

describe('switch input two-switch mode', () => {
  it('emits pulses on channel 0 for J and 1 for K, ignoring repeat (R3.7)', () => {
    setup(true);
    key(document.body, 'keydown', 'j');
    key(document.body, 'keydown', 'K');
    key(document.body, 'keydown', 'j', { repeat: true });
    expect(events.map((e) => [e.type, e.channel])).toEqual([
      ['pulse', 0],
      ['pulse', 1],
    ]);
  });

  it('emits no pulses when two-switch mode is off', () => {
    setup(false);
    key(document.body, 'keydown', 'j');
    key(document.body, 'keydown', 'k');
    expect(events).toHaveLength(0);
  });

  it('does not pulse while typing j in a text field', () => {
    setup(true);
    key(document.getElementById('field')!, 'keydown', 'j');
    expect(events).toHaveLength(0);
  });
});

describe('switch input pointer and touch', () => {
  it('emits down on pointerdown and up on pointerup on the Telegraph_Key (R3.4, R3.5)', () => {
    setup();
    pointer(keyBtn, 'pointerdown');
    pointer(keyBtn, 'pointerup');
    expect(events.map((e) => e.type)).toEqual(['down', 'up']);
  });

  it('emits up on pointercancel (R3.5)', () => {
    setup();
    pointer(keyBtn, 'pointerdown');
    pointer(keyBtn, 'pointercancel');
    expect(events.map((e) => e.type)).toEqual(['down', 'up']);
  });

  it('emits up when the pointer is released outside the key', () => {
    setup();
    pointer(keyBtn, 'pointerdown');
    pointer(document.body, 'pointerup');
    expect(events.map((e) => e.type)).toEqual(['down', 'up']);
  });

  it('ignores pointer presses elsewhere', () => {
    setup();
    pointer(document.getElementById('other')!, 'pointerdown');
    pointer(document.getElementById('other')!, 'pointerup');
    expect(events).toHaveLength(0);
  });

  it('emits down/up for touchstart, touchend and touchcancel (R3.4, R3.5)', () => {
    setup();
    touch(keyBtn, 'touchstart', 1);
    touch(keyBtn, 'touchend');
    touch(keyBtn, 'touchstart', 1);
    touch(keyBtn, 'touchcancel');
    expect(events.map((e) => e.type)).toEqual(['down', 'up', 'down', 'up']);
  });

  it('does not double-emit when pointer and touch events both fire', () => {
    setup();
    pointer(keyBtn, 'pointerdown');
    touch(keyBtn, 'touchstart', 1);
    pointer(keyBtn, 'pointerup');
    touch(keyBtn, 'touchend');
    expect(events.map((e) => e.type)).toEqual(['down', 'up']);
  });
});

describe('switch input blur and detach', () => {
  it('emits up on window blur while held (R3.9)', () => {
    setup();
    key(document.body, 'keydown', ' ');
    window.dispatchEvent(new Event('blur'));
    expect(events.map((e) => e.type)).toEqual(['down', 'up']);
    key(document.body, 'keyup', ' ');
    expect(events).toHaveLength(2);
  });

  it('emits nothing on blur when nothing is held', () => {
    setup();
    window.dispatchEvent(new Event('blur'));
    expect(events).toHaveLength(0);
  });

  it('stops emitting after detach', () => {
    setup();
    detach();
    key(document.body, 'keydown', ' ');
    expect(events).toHaveLength(0);
  });
});
