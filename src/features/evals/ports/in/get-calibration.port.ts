import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { CalibrationRow } from "../../domain/model/calibration.ts";
import type { GetCalibrationQuery } from "../../queries/get-calibration/get-calibration.query.ts";

/** Each judge against the labels. */
export interface GetCalibrationPort
  extends UseCase<GetCalibrationQuery, CalibrationRow[]> {}
