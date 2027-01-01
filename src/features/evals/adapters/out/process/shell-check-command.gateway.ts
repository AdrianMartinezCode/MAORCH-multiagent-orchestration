import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type {
  CheckCommandGateway,
  CommandRun,
} from "../../../ports/out/check-command.gateway.ts";

const exec = promisify(execFile);

/** What a command may print into a result row. */
const TAIL_CHARS = 2000;
/** A case's command may not run longer than this. */
const COMMAND_TIMEOUT_MS = 10 * 60 * 1000;

export class ShellCheckCommandGateway implements CheckCommandGateway {
  async run(command: string, cwd: string): Promise<CommandRun> {
    try {
      const { stdout, stderr } = await exec("sh", ["-c", command], {
        cwd,
        encoding: "utf8",
        timeout: COMMAND_TIMEOUT_MS,
        maxBuffer: 10 * 1024 * 1024,
      });
      return { exitCode: 0, output: (stdout + stderr).slice(-TAIL_CHARS) };
    } catch (err) {
      const e = err as {
        code?: number | string;
        stdout?: string;
        stderr?: string;
        message: string;
      };
      return {
        exitCode: typeof e.code === "number" ? e.code : null,
        output: ((e.stdout ?? "") + (e.stderr ?? "") || e.message).slice(
          -TAIL_CHARS,
        ),
      };
    }
  }
}
