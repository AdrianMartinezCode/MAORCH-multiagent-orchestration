// The order of a workflow's files. Apart from workflow.ts, which imports the
// kinds: a kind that imported it back would close a cycle at load time.
import type { WorkflowFile } from "./workflow.ts";

/** Missing `order` last, then by file name. */
export const byOrder = (a: WorkflowFile, b: WorkflowFile) =>
  (a.order ?? Number.POSITIVE_INFINITY) -
    (b.order ?? Number.POSITIVE_INFINITY) ||
  (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
