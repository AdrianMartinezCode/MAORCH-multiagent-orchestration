// Where a task stands in the workflow runs: read from the run tables, never
// from its text. A task that is in neither is told by its text alone.

export type TaskStepPlace = {
  readonly kind: "step";
  readonly run: string;
  /** The name of the run's shape. */
  readonly shape: string;
  /** The shapes of the runs that this run is nested in, the nearest first. */
  readonly within: readonly string[];
  readonly node: string;
  readonly execution: number;
  readonly item?: number;
  readonly outcome?: string;
};

export type TaskRunRef = { readonly run: string; readonly shape: string };

export type TaskPlace =
  | TaskStepPlace
  | {
      readonly kind: "owner";
      /** Those that are not nested first, each part the newest first. */
      readonly runs: readonly [TaskRunRef, ...TaskRunRef[]];
    };

export interface TaskPlaceReader {
  /** By task id; a task that is in no run has no entry. */
  placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
}
