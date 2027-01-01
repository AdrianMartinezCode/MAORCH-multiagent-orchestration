// How the worktree and branch sweep runs git and gh: async, with its own
// environment and timeout. Every failure rejects.
import { execFile } from "node:child_process";
import { basename } from "node:path";

/** Runs `gh` with `args` in `cwd` and resolves its stdout; rejects on failure. */
export type Gh = (args: readonly string[], cwd: string) => Promise<string>;

const TIMEOUT_MS = 60_000;
const MAX_OUTPUT = 256 * 1024 * 1024;

/** Drops `user:password@` from every URL in a text. */
export const redact = (text: string) => text.replace(/\/\/[^\s/'"]*@/g, "//");

export const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The server's environment, with no prompt and no inherited repository. */
export function environment(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of ["DIR", "WORK_TREE", "COMMON_DIR", "INDEX_FILE"]) {
    delete env[`GIT_${name}`];
  }
  return {
    ...env,
    LC_ALL: "C",
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "",
    SSH_ASKPASS_REQUIRE: "never",
    GCM_INTERACTIVE: "never",
    GIT_SSH_COMMAND: `${env.GIT_SSH_COMMAND ?? "ssh"} -o BatchMode=yes`,
    GIT_OPTIONAL_LOCKS: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
    // A partial clone must not go to the network for one object.
    GIT_NO_LAZY_FETCH: "1",
    GH_PROMPT_DISABLED: "1",
    GH_NO_UPDATE_NOTIFIER: "1",
  };
}

/** A process killed before it ended: its work may be half done. */
export class CutShort extends Error {}

function exec(
  command: string,
  args: readonly string[],
  cwd: string,
  input = "",
  timeout = TIMEOUT_MS,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      command,
      [...args],
      {
        cwd,
        env: environment(),
        encoding: "utf8",
        timeout,
        killSignal: "SIGKILL",
        maxBuffer: MAX_OUTPUT,
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const why = error.killed
          ? `timed out after ${timeout / 1000} s`
          : stderr.trim().slice(0, 500) || error.message;
        const Failure = error.killed || error.signal ? CutShort : Error;
        reject(new Failure(redact(`${basename(command)} failed: ${why}`)));
      },
    );
    // A process that exits without reading must not crash the server.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

/** One git process with the sweep's environment and timeout; resolves stdout. */
export const git = (
  cwd: string,
  args: readonly string[],
  input?: string,
  timeoutMs?: number,
) => exec("git", args, cwd, input, timeoutMs);

export const line = async (cwd: string, args: readonly string[]) =>
  (await git(cwd, args)).replace(/\n$/, "");

/** The real `gh`: 60 s timeout, no prompts. */
export function ghCli(command = "gh"): Gh {
  return (args, cwd) => exec(command, args, cwd);
}
