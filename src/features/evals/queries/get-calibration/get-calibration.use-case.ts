// Each judge against the labels (ADR 0162 §5).
import {
  type CalibrationRow,
  calibrationRows,
} from "../../domain/model/calibration.ts";
import type { GetCalibrationPort } from "../../ports/in/get-calibration.port.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { GetCalibrationQuery } from "./get-calibration.query.ts";

export class GetCalibrationUseCase implements GetCalibrationPort {
  constructor(
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judgedItems: Pick<JudgedItemReader, "items">,
  ) {}

  execute({ rubric }: GetCalibrationQuery): CalibrationRow[] {
    return calibrationRows(
      this.labels.list(rubric),
      this.judgedItems.items(rubric === undefined ? {} : { rubric }),
    );
  }
}
