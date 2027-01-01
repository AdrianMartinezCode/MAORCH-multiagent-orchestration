import type { CliCommand } from "../../../../features/adapter-types.ts";
import { listWorkflowsCli } from "./list-workflows.cli.ts";

export const WORKFLOWS_CLI: CliCommand[] = [listWorkflowsCli];
