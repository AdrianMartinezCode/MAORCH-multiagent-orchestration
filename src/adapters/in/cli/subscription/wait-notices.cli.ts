// `pnpm cli wait-notices <name>`: the command of the Stop hook (ADR 0118).
import { toPort } from "../arguments.ts";
import { usage } from "../usage.ts";
import { waitNoticesCommand } from "./notices-command.ts";

export async function waitNoticesCli(
  rest: string[],
  rawPort: string | undefined,
  err: (line: string) => void,
): Promise<number> {
  const [name] = rest;
  if (!name || rest.length > 1) {
    err(`error: wait-notices needs <name>\n\n${usage()}`);
    return 2;
  }
  let port: number;
  try {
    port = toPort(rawPort);
  } catch (e) {
    err(`error: ${(e as Error).message}\n\n${usage()}`);
    return 2;
  }
  return waitNoticesCommand(name, port, {
    err: (text) => process.stderr.write(`${text}\n`),
  });
}
