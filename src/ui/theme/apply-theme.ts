export type ThemeChoice = 'seance' | 'daylight' | 'auto';
export type ResolvedTheme = 'seance' | 'daylight';

/**
 * Resolves the theme to show. An explicit choice always wins; 'auto' follows
 * the OS contrast preference (Daylight for `prefers-contrast: more`, else Seance).
 * Implements speak-app R1.2, R1.8.
 */
export function resolveTheme(choice: ThemeChoice, prefersContrastMore: boolean): ResolvedTheme {
  if (choice === 'seance' || choice === 'daylight') return choice;
  return prefersContrastMore ? 'daylight' : 'seance';
}

/** Attributes that tokens.css reads from the root element. */
export interface ThemeAttributes {
  readonly 'data-theme': ResolvedTheme;
  readonly 'data-large-text': 'true' | 'false';
}

/** Implements speak-app R1.3, R1.7. */
export function themeAttributes(
  choice: ThemeChoice,
  prefersContrastMore: boolean,
  largeText: boolean,
): ThemeAttributes {
  return {
    'data-theme': resolveTheme(choice, prefersContrastMore),
    'data-large-text': largeText ? 'true' : 'false',
  };
}

/** Minimal element shape so tests can pass a fake. */
export interface AttributeTarget {
  setAttribute(name: string, value: string): void;
}

/** Writes the theme attributes onto the root element. Implements speak-app R1.3. */
export function applyTheme(
  target: AttributeTarget,
  choice: ThemeChoice,
  prefersContrastMore: boolean,
  largeText: boolean,
): void {
  const attrs = themeAttributes(choice, prefersContrastMore, largeText);
  target.setAttribute('data-theme', attrs['data-theme']);
  target.setAttribute('data-large-text', attrs['data-large-text']);
}
