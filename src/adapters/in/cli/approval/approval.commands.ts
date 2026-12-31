// `pnpm cli approvals`, `approve <id>` and `reject <id>` (ADR 0037).
import type { CliCommand } from "../../../../features/adapter-types.ts";
import { approveCli } from "./approve.cli.ts";
import { listPendingApprovalsCli } from "./list-pending-approvals.cli.ts";
import { rejectCli } from "./reject.cli.ts";

/** In the order the usage text lists them. */
export const APPROVALS_CLI: CliCommand[] = [
  listPendingApprovalsCli,
  approveCli,
  rejectCli,
];
