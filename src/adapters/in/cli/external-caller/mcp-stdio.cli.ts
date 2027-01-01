// `pnpm cli mcp-stdio <name>`: the task tools over stdio as `external:<name>`.
import { toPort } from "../arguments.ts";
import { mcpStdio } from "../bridge-command.ts";
import { usage } from "../usage.ts";

export async function mcpStdioCli(
  rest: string[],
  rawPort: string | undefined,
  err: (line: string) => void,
): Promise<number> {
  const [name] = rest;
  if (!name || rest.length > 1) {
    err(`error: mcp-stdio needs <name>\n\n${usage()}`);
    return 2;
  }
  let port: number;
  try {
    port = toPort(rawPort);
  } catch (e) {
    err(`error: ${(e as Error).message}\n\n${usage()}`);
    return 2;
  }
  try {
    await mcpStdio(name, port);
    return 0;
  } catch (e) {
    err(`error: ${(e as Error).message}`);
    return 1;
  }
}
