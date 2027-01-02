// The scripted model of the whole-run tests: a query() in place of the Agent
// SDK's. It acts only through tools, each first put to the run's PreToolUse hook
// (the real gate) and then called over the server's MCP, as the SDK does.
import { basename } from "node:path";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { QueryFn } from "../../../../src/adapters/out/claude/claude-sdk.runner.ts";

export type Turn = {
  readonly agent: string;
  readonly prompt: string;
  /** An agentbus tool, behind the gate. Gives its text, or why it did not run. */
  tool(name: string, args: Record<string, unknown>): Promise<string>;
};

/** What the turn answers with. A throw fails the turn. */
export type Model = (turn: Turn) => Promise<string>;

export type ToolCall = {
  readonly agent: string;
  readonly tool: string;
  readonly args: Record<string, unknown>;
  readonly result: string;
};

const msg = (m: Record<string, unknown>) => m as unknown as SDKMessage;

async function callTool(
  options: Options,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const full = `mcp__agentbus__${name}`;
  const hook = options.hooks?.PreToolUse?.[0]?.hooks[0];
  if (!hook) throw new Error("no PreToolUse hook");
  const id = `toolu_${Math.floor(performance.now() * 1000)}`;
  const decided = (await hook(
    {
      hook_event_name: "PreToolUse",
      tool_name: full,
      tool_input: args,
      tool_use_id: id,
    } as never,
    id,
    { signal: new AbortController().signal },
  )) as {
    hookSpecificOutput?: {
      permissionDecision?: string;
      permissionDecisionReason?: string;
    };
  };
  const verdict = decided.hookSpecificOutput;
  if (verdict?.permissionDecision === "deny") {
    return `denied: ${verdict.permissionDecisionReason}`;
  }
  const server = options.mcpServers?.agentbus;
  if (server?.type !== "http") throw new Error("no agentbus server");
  return callMcp(server.url, server.headers ?? {}, name, args);
}

export async function callMcp(
  url: string,
  headers: Record<string, string>,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const client = new Client({ name: "scripted", version: "0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        // A socket per request: see NO_KEEP_ALIVE in test/team-sandbox.ts.
        requestInit: { headers: { ...headers, connection: "close" } },
      }),
    );
    const res = await client.callTool({ name, arguments: args });
    const text = (res.content as { text?: string }[])[0]?.text ?? "";
    return res.isError ? `error: ${text}` : text;
  } finally {
    await client.close();
  }
}

export function scriptedQuery(model: Model, calls: ToolCall[]): QueryFn {
  let sessions = 0;
  return ((params: { prompt: string; options: Options }) => {
    const { prompt, options } = params;
    const system = options.systemPrompt as { append?: string } | undefined;
    // A resumed run has no system prompt: its session id names the agent.
    const agent =
      options.resume?.split("|")[1] ??
      /You are agent `([^`]+)`/.exec(system?.append ?? "")?.[1] ??
      basename(options.cwd ?? "").split("@")[0] ??
      "";
    const session = options.resume ?? `fake|${agent}|${++sessions}`;
    async function* script(): AsyncGenerator<SDKMessage> {
      yield msg({
        type: "system",
        subtype: "init",
        session_id: session,
        mcp_servers: [{ name: "agentbus", status: "connected" }],
      });
      let text: string;
      let failed = false;
      try {
        text = await model({
          agent,
          prompt,
          tool: async (name, args) => {
            const result = await callTool(options, name, args);
            calls.push({ agent, tool: name, args, result });
            return result;
          },
        });
      } catch (e) {
        failed = true;
        text = e instanceof Error ? e.message : String(e);
      }
      yield msg({
        type: "result",
        subtype: failed ? "error_during_execution" : "success",
        is_error: failed,
        ...(failed ? { errors: [text] } : { result: text }),
        session_id: session,
        total_cost_usd: 0,
        duration_ms: 0,
        modelUsage: {},
      });
    }
    return script();
  }) as unknown as QueryFn;
}
