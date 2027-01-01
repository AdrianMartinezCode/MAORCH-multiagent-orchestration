// The calibration of the judges as scorecards, self measures and the old runner
// service read it: they still hold the one store of before. The rules are in
// domain/model/calibration.ts.
import {
  type CalibrationRow,
  calibrationRows as rowsOf,
} from "../domain/model/calibration.ts";
import type { EvalsStore } from "../ports/store.ts";

export {
  calibrationBasisLookup,
  calibrationLookup,
} from "../domain/model/calibration.ts";

/** The calibration of every judge, from the store's rows. */
export function calibrationRows(
  deps: { store: Pick<EvalsStore, "labels" | "judgedItems"> },
  rubric?: string,
): CalibrationRow[] {
  const labels = deps.store.labels(rubric);
  return rowsOf(
    labels,
    deps.store.judgedItems(rubric === undefined ? {} : { rubric }),
  );
}
