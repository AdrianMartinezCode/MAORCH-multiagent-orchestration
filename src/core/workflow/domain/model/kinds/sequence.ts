// The default kind: files with `next:` and `gate:`, read by the lead in order
// (ADR 0108). It adds nothing to the folder contract.
import type { WorkflowKindDef } from "./workflow-kind-def.ts";

export const sequence: WorkflowKindDef = { rootKeys: [], fileKeys: [] };
