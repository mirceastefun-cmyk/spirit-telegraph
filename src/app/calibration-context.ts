import { createContext, useContext } from "react";

/**
 * Lets a screen ask `App` to start calibration. `opener` is the Calibrate_Button that was used;
 * focus returns to it when calibration ends.
 *
 * Implements speak-fixes R1.13, R1.14, R1.24
 */
export type RequestCalibration = (opener: HTMLElement | null) => void;

export const CalibrationContext = createContext<RequestCalibration>(
  () => undefined,
);

/** Returns the callback that starts calibration. A no-op outside `App`. */
export function useRequestCalibration(): RequestCalibration {
  return useContext(CalibrationContext);
}
