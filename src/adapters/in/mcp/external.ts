// The MCP server outside Claude sessions use to hand agents tasks (ADR 0066).

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { CheckAnswerTrustQuery } from "../../../core/question/queries/check-answer-trust/check-answer-trust.query.ts";
import type { Caller } from "../../../core/shared/caller.ts";
import { DomainError } from "../../../core/shared/domain.error.ts";
import { RefusedError } from "../../../core/shared/refused.error.ts";
import type { Subscriber } from "../../../core/subscription/domain/model/subscription.ts";
import type { FeatureDeps } from "../../../features/feature-deps.ts";
import { registry } from "../../../features/registry.ts";
import type { ExternalTool } from "../../../features/types.ts";
import { noticeInstructions } from "./subscription/notice-instructions.ts";
import {
  type ExternalDeps,
  NOTICE_TOOLS,
} from "./subscription/subscription.tools.ts";
import { withNotices } from "./subscription/with-notices.ts";

const def = ({
  name,
  description,
  inputSchema,
}: Pick<ExternalTool, "name" | "description" | "inputSchema">) => ({
  name,
  description,
  inputSchema,
});

/** The notice tools' definitions, in list order (ADR 0118). */
export const noticeTools = () => NOTICE_TOOLS.map(def);

const featureTools = (): ExternalTool[] =>
  registry.externalParts.flatMap((p) => p.tools);

/**
 * Each feature's tools offered to every caller, in load order: the task tools
 * first (ADR 0128, 0138). `/mcp/external` and the stdio bridge's list both
 * start with these (ADR 0141).
 */
export const externalTools = () =>
  featureTools()
    .filter((t) => !t.offered)
    .map(def);

/** The feature tools only some callers see, for `caller` (ADR 0134). */
export const grantedTools = (deps: FeatureDeps, caller: Caller) =>
  featureTools()
    .filter((t) => t.offered?.(deps, caller))
    .map(def);

/** Every feature tool only some callers see, for the stdio bridge's list. */
export const grantedToolDefs = () =>
  featureTools()
    .filter((t) => t.offered)
    .map(def);

/**
 * Runs one tool for `caller` in `session` ("" without a session id); the
 * result carries the session's unseen notices (ADR 0118).
 */
export async function callExternalTool(
  deps: ExternalDeps,
  caller: Caller,
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
  session = "",
): Promise<unknown> {
  const who: Subscriber = { caller, session };
  const notice = NOTICE_TOOLS.find((t) => t.name === name);
  if (notice) return notice.call(deps, caller, args, session);
  return withNotices(
    deps.subscriptions.deliverNotices,
    who,
    await callFeatureTool(deps, who, name, args, signal),
  );
}

/** A feature's external tool, by name (ADR 0128, 0138). */
async function callFeatureTool(
  deps: FeatureDeps,
  who: Subscriber,
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<unknown> {
  const feature = registry.external.get(name);
  if (!feature) throw new RefusedError(`unknown tool '${name}'`, "invalid");
  return feature.call(deps, who.caller, args, who.session, signal);
}

function externalServer(
  deps: ExternalDeps,
  caller: Caller,
  session: string,
): Server {
  const server = new Server(
    { name: "agentbus", version: "0.1.0" },
    {
      capabilities: { tools: {} },
      instructions: noticeInstructions(
        session || undefined,
        deps.tasks.checkAnswerTrust.execute(new CheckAnswerTrustQuery(caller)),
      ),
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      ...externalTools(),
      ...noticeTools(),
      ...grantedTools(deps, caller),
    ].map((t) => ({ ...t })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (req, extra) => {
    try {
      const out = await callExternalTool(
        deps,
        caller,
        req.params.name,
        req.params.arguments ?? {},
        extra.signal,
        session,
      );
      return { content: [{ type: "text", text: JSON.stringify(out) }] };
    } catch (e) {
      return {
        content: [{ type: "text", text: `error: ${refusalText(e)}` }],
        isError: true,
      };
    }
  });
  return server;
}

/** A refusal keeps its text; anything else may name our files, so it is only logged. */
function refusalText(e: unknown): string {
  // A `RefusedError` is a `DomainError`.
  if (e instanceof DomainError) return e.message;
  console.error(e);
  return "internal error";
}

/**
 * Answers one MCP request for an outside caller whose token was already
 * checked, in `session` (from `x-agentbus-session`, "" without one).
 */
export async function handleExternal(
  req: Request,
  caller: Caller,
  deps: ExternalDeps,
  session = "",
): Promise<Response> {
  const server = externalServer(deps, caller, session);
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}
