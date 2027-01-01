// The subscription tools of an outside session (ADR 0118). Served by
// `/mcp/external` and its stdio bridge; agents never get them.
import type { Caller } from "../../../../core/domain/caller.ts";
import type { DeliverNoticesPort } from "../../../../core/subscription/ports/in/deliver-notices.port.ts";
import type { ListSubscriptionsPort } from "../../../../core/subscription/ports/in/list-subscriptions.port.ts";
import type { SubscribePort } from "../../../../core/subscription/ports/in/subscribe.port.ts";
import type { UnsubscribePort } from "../../../../core/subscription/ports/in/unsubscribe.port.ts";
import type { FeatureDeps } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { listSubscriptionsTool } from "./list-subscriptions.tool.ts";
import { readNoticesTool } from "./read-notices.tool.ts";
import { subscribeTool } from "./subscribe.tool.ts";
import { unsubscribeTool } from "./unsubscribe.tool.ts";

/** What the notice tools ask of what a session follows. */
export type NoticePorts = {
  subscribe: SubscribePort;
  unsubscribe: UnsubscribePort;
  list: ListSubscriptionsPort;
  deliverNotices: DeliverNoticesPort;
};

/** What the external MCP server needs: the features' deps and the notice ports. */
export type ExternalDeps = FeatureDeps & { subscriptions: NoticePorts };

type NoticeTool = Omit<ExternalTool, "call" | "offered"> & {
  call: (
    deps: ExternalDeps,
    caller: Caller,
    args: Record<string, unknown>,
    session: string,
  ) => Promise<unknown>;
};

/** In list order. */
export const NOTICE_TOOLS: readonly NoticeTool[] = [
  subscribeTool,
  unsubscribeTool,
  listSubscriptionsTool,
  readNoticesTool,
];
