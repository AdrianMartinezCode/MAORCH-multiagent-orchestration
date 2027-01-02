// A stdio MCP server that forwards the external task tools to a running
// server's `/mcp/external` (ADR 0072). Claude Desktop runs local MCP servers
// only as stdio commands, so it starts this inside WSL with `wsl.exe`; every
// call still goes through the server, its gate and its event log.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { externalTools, grantedToolDefs, noticeTools } from "./external.ts";
import { noticeInstructions } from "./subscription/notice-instructions.ts";

export type BridgeOptions = {
  /** The server's base URL, e.g. `http://127.0.0.1:7777`. */
  url: string;
  /** The `external:<name>` caller's token. */
  token: string;
  /**
   * The Claude session that started the bridge (`CLAUDE_CODE_SESSION_ID`),
   * sent as `x-agentbus-session` so notices reach only it (ADR 0118).
   */
  session?: string;
  /** fetch for the HTTP side; tests pass the app's own. */
  fetch?: typeof fetch;
};

const failure = (text: string): CallToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

/** How long the bridge waits for the server's instructions at start before using its own text. */
const INSTRUCTIONS_WAIT_MS = 2000;

/** A client connected to the server's `/mcp/external` with the caller's token and session (throws when it cannot). */
async function connect(opts: BridgeOptions): Promise<Client> {
  const client = new Client({ name: "agentbus-stdio-bridge", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/mcp/external", opts.url), {
      requestInit: {
        headers: {
          authorization: `Bearer ${opts.token}`,
          ...(opts.session && { "x-agentbus-session": opts.session }),
        },
      },
      ...(opts.fetch && { fetch: opts.fetch }),
    }),
  );
  return client;
}

/**
 * The server's own instructions for this caller, so a trusted session is told
 * so (ADR 0223). The static text when the server is down, refuses the token or
 * takes longer than a couple of seconds.
 */
async function serverInstructions(opts: BridgeOptions): Promise<string> {
  const fallback = noticeInstructions(opts.session);
  let timer: NodeJS.Timeout | undefined;
  const attempt = connect(opts).then(async (client) => {
    try {
      return client.getInstructions() ?? fallback;
    } finally {
      await client.close();
    }
  });
  try {
    return await Promise.race([
      attempt,
      new Promise<string>((resolve) => {
        timer = setTimeout(() => resolve(fallback), INSTRUCTIONS_WAIT_MS);
      }),
    ]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
    // A connect that finishes after the wait closes its own client above.
    attempt.catch(() => undefined);
  }
}

/** One call over a fresh HTTP session: the endpoint is stateless, and the server may restart. */
async function forward(
  opts: BridgeOptions,
  name: string,
  args: Record<string, unknown>,
): Promise<CallToolResult> {
  let client: Client;
  try {
    client = await connect(opts);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return failure(
      (e as { code?: unknown }).code === 401 || /bad token/.test(why)
        ? "the agent server refused this caller's token; add it again with `pnpm cli external add <name> --save`"
        : `the agent server is not reachable at ${opts.url} (${why}); start it with \`pnpm cli serve\``,
    );
  }
  try {
    return (await client.callTool({
      name,
      arguments: args,
    })) as CallToolResult;
  } finally {
    await client.close();
  }
}

/**
 * Serves the task tools on `transport` (stdio in use). The tool list is the
 * server's own, so it works while the agent server is down; calls then say so.
 * The instructions are the server's too, read once at start (ADR 0223).
 */
export async function runStdioBridge(
  opts: BridgeOptions,
  transport: Transport,
): Promise<Server> {
  const server = new Server(
    { name: "agentbus", version: "1" },
    {
      capabilities: { tools: {} },
      instructions: await serverInstructions(opts),
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    // Static, so it works with the server down; the server refuses ungranted callers.
    tools: [...externalTools(), ...noticeTools(), ...grantedToolDefs()],
  }));
  server.setRequestHandler(CallToolRequestSchema, (req) =>
    forward(opts, req.params.name, req.params.arguments ?? {}),
  );
  await server.connect(transport);
  return server;
}
