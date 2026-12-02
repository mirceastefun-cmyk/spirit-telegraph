import { TAP_GRID } from '@/core/tapcode/tap-alphabet';
import type { TapCol } from '@/core/tapcode/tap-alphabet';
import { t } from '@/i18n/t';
import type { UiLanguage } from '@/i18n/t';

const INDEXES = [1, 2, 3, 4, 5] as const;

export interface TapGridProps {
  /** Current row, 1 to 5, or 0 for none. */
  readonly row: number;
  /** Current column, 1 to 5, or 0 for none. */
  readonly col: number;
  readonly lang: UiLanguage;
}

/**
 * Tap_Grid: the 5x5 tap-code alphabet with row and column numbers as text.
 * The current row and column carry an outline and a text marker, never colour alone.
 *
 * Implements knock-input R13.3, R13.4, R13.5
 */
export function TapGrid({ row, col, lang }: TapGridProps) {
  const rowLabel = t(lang, 'tap.row');
  const colLabel = t(lang, 'tap.column');
  const current = t(lang, 'tap.current');
  const none = t(lang, 'tap.none');
  const status = `${rowLabel}: ${row > 0 ? row : none}. ${colLabel}: ${col > 0 ? col : none}.`;

  return (
    <section className="tap-grid" aria-label={t(lang, 'tap.grid.label')} data-testid="tap-grid">
      <table className="tap-grid-table">
        <thead>
          <tr>
            <td aria-hidden="true" className="tap-grid-corner" />
            {INDEXES.map((c) => (
              <th
                key={c}
                scope="col"
                className="tap-grid-head"
                data-current={col === c ? 'true' : undefined}
              >
                <span className="visually-hidden">{colLabel} </span>
                {c}
                {col === c ? (
                  <span className="tap-grid-marker">
                    <span aria-hidden="true"> ▼</span>
                    <span className="visually-hidden"> ({current})</span>
                  </span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {INDEXES.map((r) => (
            <tr key={r} data-current={row === r ? 'true' : undefined}>
              <th scope="row" className="tap-grid-head" data-current={row === r ? 'true' : undefined}>
                <span className="visually-hidden">{rowLabel} </span>
                {r}
                {row === r ? (
                  <span className="tap-grid-marker">
                    <span aria-hidden="true"> ▶</span>
                    <span className="visually-hidden"> ({current})</span>
                  </span>
                ) : null}
              </th>
              {INDEXES.map((c: TapCol) => (
                <td
                  key={c}
                  className="tap-grid-cell"
                  data-in-row={row === r ? 'true' : undefined}
                  data-in-col={col === c ? 'true' : undefined}
                  data-current={row === r && col === c ? 'true' : undefined}
                >
                  {TAP_GRID[r][c] === 'C' ? 'C/K' : TAP_GRID[r][c]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tap-grid-status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
