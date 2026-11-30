import type { SignalEvent } from '@/core/signal/signal-event';
import { eventMs, nowMs } from './clock';

/** Implements speak-app R3 */
export interface SwitchInputOptions {
  readonly twoSwitchMode: boolean;
  readonly onEvent: (event: SignalEvent) => void;
  /** Returns the registered Telegraph_Key element of the active Screen, if any. */
  readonly getTelegraphKey?: () => Element | null;
}

const FIELD_SELECTOR =
  'button, input, textarea, select, a[href], summary, [role="tab"], [role="button"], [contenteditable=""], [contenteditable="true"]';

/**
 * Attaches keyboard, pointer, touch and blur listeners that emit switch
 * SignalEvents. Returns a function that detaches them.
 *
 * Implements speak-app R3.1-R3.7, R3.9, R3.10, R3.11
 */
export function attachSwitchInput(target: Window, options: SwitchInputOptions): () => void {
  const { twoSwitchMode, onEvent } = options;
  /** Holders of the single logical switch: 'Space', 'Enter', 'pointer'. */
  const held = new Set<string>();

  const emit = (type: SignalEvent['type'], t: number, channel: 0 | 1 = 0): void => {
    onEvent({ type, t, source: 'switch', channel });
  };

  const press = (holder: string, t: number): void => {
    const wasHeld = held.size > 0;
    held.add(holder);
    if (!wasHeld) emit('down', t);
  };

  const release = (holder: string, t: number): void => {
    if (!held.delete(holder)) return;
    if (held.size === 0) emit('up', t);
  };

  const telegraphKey = (): Element | null => options.getTelegraphKey?.() ?? null;

  const isOnKey = (node: EventTarget | null): boolean => {
    const key = telegraphKey();
    return key !== null && node instanceof Node && key.contains(node);
  };

  const isInteractive = (node: EventTarget | null): boolean =>
    node instanceof Element && node.closest(FIELD_SELECTOR) !== null;

  const holderFor = (e: KeyboardEvent): string | null =>
    e.key === ' ' || e.code === 'Space' ? 'Space' : e.key === 'Enter' ? 'Enter' : null;

  const onKeyDown = (e: KeyboardEvent): void => {
    const onKey = isOnKey(e.target);
    const holder = holderFor(e);
    if (holder !== null) {
      if (onKey) e.preventDefault();
      else if (isInteractive(e.target)) return;
      if (e.repeat) return;
      press(holder, eventMs(e));
      return;
    }
    if (twoSwitchMode && !e.repeat && (onKey || !isInteractive(e.target))) {
      const k = e.key.toLowerCase();
      if (k === 'j') emit('pulse', eventMs(e), 0);
      else if (k === 'k') emit('pulse', eventMs(e), 1);
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    const holder = holderFor(e);
    if (holder === null) return;
    if (isOnKey(e.target)) e.preventDefault();
    release(holder, eventMs(e));
  };

  let activePointer: number | null = null;

  const onPointerDown = (e: PointerEvent): void => {
    if (!isOnKey(e.target) || activePointer !== null) return;
    if (e.button !== undefined && e.button > 0) return;
    activePointer = e.pointerId;
    press('pointer', eventMs(e));
  };

  const onPointerEnd = (e: PointerEvent): void => {
    if (activePointer === null || e.pointerId !== activePointer) return;
    activePointer = null;
    release('pointer', eventMs(e));
  };

  let touchActive = false;

  const onTouchStart = (e: TouchEvent): void => {
    if (!isOnKey(e.target) || touchActive || held.has('pointer')) return;
    touchActive = true;
    press('pointer', eventMs(e));
  };

  const onTouchEnd = (e: TouchEvent): void => {
    if (!touchActive) return;
    if (e.touches.length > 0 && isOnKey(e.touches[0]?.target ?? null)) return;
    touchActive = false;
    release('pointer', eventMs(e));
  };

  const onBlur = (): void => {
    if (held.size === 0) return;
    held.clear();
    activePointer = null;
    touchActive = false;
    emit('up', nowMs());
  };

  const capture = { capture: true } as const;
  target.addEventListener('keydown', onKeyDown, capture);
  target.addEventListener('keyup', onKeyUp, capture);
  target.addEventListener('pointerdown', onPointerDown, capture);
  target.addEventListener('pointerup', onPointerEnd, capture);
  target.addEventListener('pointercancel', onPointerEnd, capture);
  target.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  target.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
  target.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });
  target.addEventListener('blur', onBlur);

  return () => {
    target.removeEventListener('keydown', onKeyDown, capture);
    target.removeEventListener('keyup', onKeyUp, capture);
    target.removeEventListener('pointerdown', onPointerDown, capture);
    target.removeEventListener('pointerup', onPointerEnd, capture);
    target.removeEventListener('pointercancel', onPointerEnd, capture);
    target.removeEventListener('touchstart', onTouchStart, capture);
    target.removeEventListener('touchend', onTouchEnd, capture);
    target.removeEventListener('touchcancel', onTouchEnd, capture);
    target.removeEventListener('blur', onBlur);
    held.clear();
  };
}
