// The subscription tools of an outside session (ADR 0118). Served by
// `/mcp/external` and its stdio bridge; agents never get them.
import type { ExternalTool } from "../../../../features/types.ts";
import { listSubscriptionsTool } from "./list-subscriptions.tool.ts";
import { readNoticesTool } from "./read-notices.tool.ts";
import { subscribeTool } from "./subscribe.tool.ts";
import { unsubscribeTool } from "./unsubscribe.tool.ts";

/** In list order. */
export const NOTICE_TOOLS: readonly ExternalTool[] = [
  subscribeTool,
  unsubscribeTool,
  listSubscriptionsTool,
  readNoticesTool,
];
