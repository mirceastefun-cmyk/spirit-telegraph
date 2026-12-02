/**
 * Public API of the pure signal-core. Named exports only.
 * Implements signal-core R1.5
 */

// Types. `Thresholds` is defined in signal/types and re-exported by
// adaptive-timing; it is exported once, from its defining module.
export type {
  CommandName,
  CharToken,
  SpaceToken,
  CommandToken,
  UnknownToken,
  AnswerToken,
  Token,
  ComposerEvent,
  Thresholds,
} from './signal/types';
export type { SignalSource, SignalEvent, TimelineDescriptor } from './signal/signal-event';
export type { MorseDecoderConfig } from './morse/morse-decoder';
export type { TapDecoderConfig, TapProgress } from './tapcode/tap-decoder';
export type { YesNoDecoderConfig } from './yesno/yesno-decoder';
export type { LongHoldDetectorConfig } from './commands/long-hold-detector';
export type { AdaptiveTimingConfig } from './morse/adaptive-timing';
export type { TapRow, TapCol, TapGrid } from './tapcode/tap-alphabet';

// Timeline helpers
export { buildTimeline, decodeTimeline } from './signal/signal-event';

// Encoders
export { morseEncode } from './morse/morse-encoder';
export { tapEncode, tapEncodeTimeline } from './tapcode/tap-encoder';

// Decoders and stateful classes
export { MorseDecoder } from './morse/morse-decoder';
export { TapDecoder } from './tapcode/tap-decoder';
export { YesNoDecoder } from './yesno/yesno-decoder';
export { AdaptiveTiming } from './morse/adaptive-timing';
export { SPEED_RANGE, calibrationResult } from './morse/calibration';
export { Composer, MAX_BUFFER_LENGTH } from './composer/composer';

// Data and lookups
export { MORSE_ALPHABET, morsePattern } from './morse/morse-alphabet';
export { TAP_GRID, tapPattern } from './tapcode/tap-alphabet';
export { COMMAND_TABLE } from './commands/command-table';
export { LongHoldDetector, effectiveHoldThreshold } from './commands/long-hold-detector';
export type { Sensitivity, KnockDetectorConfig } from './knock/knock-detector';
export { KnockDetector, SENSITIVITY_TABLE, MINIMUM_LEVEL } from './knock/knock-detector';
export { HelpKnockDetector } from './commands/help-knock-detector';
export type { VocabEntry } from './prediction/suggestion-engine';
export { suggest, foldDiacritics, normaliseCedilla } from './prediction/suggestion-engine';
