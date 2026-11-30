import { useEffect, type KeyboardEvent, type RefObject } from 'react';
import './telegraph-key.css';

export interface TelegraphKeyProps {
  /** Ref the app registers with the switch sensor and focuses on Screen activation. */
  readonly keyRef: RefObject<HTMLButtonElement | null>;
  readonly label: string;
}

const isSwitchKey = (e: KeyboardEvent): boolean => e.key === ' ' || e.key === 'Enter' || e.code === 'Space';

/**
 * The on-screen switch. Space and Enter are handled by the switch sensor, so the button's
 * own click is suppressed. At least 96 px tall.
 *
 * Implements speak-app R3.11, R5.10
 */
export function TelegraphKey({ keyRef, label }: TelegraphKeyProps) {
  const suppress = (e: KeyboardEvent<HTMLButtonElement>): void => {
    if (isSwitchKey(e)) e.preventDefault();
  };
  return (
    <button
      type="button"
      ref={keyRef}
      className="telegraph-key"
      onKeyDown={suppress}
      onKeyUp={suppress}
    >
      {label}
    </button>
  );
}

/**
 * Focuses the Telegraph_Key when a Screen becomes active (and when `trigger` changes,
 * for example after Caregiver_View or a dialog closes).
 *
 * Implements speak-app R4.7
 */
export function useFocusTelegraphKey(
  keyRef: RefObject<HTMLButtonElement | null>,
  screen: string,
  trigger?: unknown,
): void {
  useEffect(() => {
    keyRef.current?.focus();
  }, [keyRef, screen, trigger]);
}
