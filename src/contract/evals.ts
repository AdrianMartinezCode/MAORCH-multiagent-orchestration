// The wire types of evals scorecards and runs (ADR 0162 §2), shared by the page,
// the CLI and the HTTP route. They are defined with the feature that builds them.

import type { EvalRun } from "../features/evals/domain/model/eval-run.ts";
import type { LabellingView } from "../features/evals/domain/model/labelling-item.ts";
import type {
  ReportKind,
  ReportSeverity,
  ReportStatus,
  ReportVerdict,
} from "../features/evals/domain/model/report.ts";

export type { LabelEvidence as EvalLabelEvidence } from "../features/evals/domain/model/label.ts";
// Automatic labelling (L2): every judged item with its state, and the settings.
export type {
  LabellingItem as EvalLabellingItem,
  LabellingState as EvalLabellingState,
} from "../features/evals/domain/model/labelling-item.ts";
export type { EvalRun };
export type EvalLabellingView = LabellingView;
export type EvalLabellingSettings = LabellingView["settings"];

// A judge's agreement with the labels, and the judged items waiting for one.
export type {
  Calibration as EvalCalibration,
  CalibrationRow as EvalCalibrationRow,
  LabelQueueItem as EvalLabelQueueItem,
} from "../features/evals/domain/model/calibration.ts";
/** A behaviour report as `GET /api/evals/reports` lists it (ADR 0173). */
export type EvalReportView = {
  id: string;
  target: string;
  tasks: string[];
  kind: ReportKind;
  what: string;
  expected: string | null;
  reporter: string;
  status: ReportStatus;
  investigation_task: string | null;
  /** Why the investigation of an open report is no workflow run. */
  workflow_note?: string;
  verdict: null | {
    verdict: ReportVerdict;
    severity: ReportSeverity | null;
    summary: string;
    closed_at: string;
  };
  created_at: string;
};
// A suite run: the list row, and the grid of cases by trials.
export type {
  CaseView as EvalCaseView,
  GradeView as EvalGradeView,
  PolicyView as EvalPolicyView,
  RunView as EvalRunView,
  TrialView as EvalTrialView,
} from "../features/evals/domain/model/run-view.ts";
export type {
  Collaboration,
  Efficiency,
  JudgeTile,
  Rate,
  Scorecard,
  ScorecardsView,
  ScorecardWeek,
  VersionMarker,
} from "../features/evals/domain/model/scorecard.ts";

/** `GET /api/evals/runs?target=`: newest first. `GET /api/evals/runs/:id` is an `EvalRunView`. */
export type EvalRunsView = { runs: EvalRun[] };
