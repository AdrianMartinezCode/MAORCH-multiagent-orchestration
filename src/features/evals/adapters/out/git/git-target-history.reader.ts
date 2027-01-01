// The commits that touched a folder, from `git log` (ADR 0162 §2).
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import type { VersionMarker } from "../../../domain/model/scorecard.ts";
import type { TargetHistoryReader } from "../../../ports/out/target-history.reader.ts";

const execFileAsync = promisify(execFile);

/** Field separator in the log format; commit subjects never hold it. */
const SEP = "\x1f";

/** The most `git log` processes running at once in `commitsOf`. */
const MAX_PARALLEL = 8;

function gitArgs(dir: string, since?: string): string[] {
  return [
    "-C",
    dir,
    "log",
    `--format=%H%x1f%cI%x1f%s`,
    ...(since ? [`--since=${since}`] : []),
    "--",
    ".",
  ];
}

function parseLog(out: string): VersionMarker[] {
  return out
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const [sha = "", date = "", ...subject] = line.split(SEP);
      return { sha, date, subject: subject.join(SEP) };
    });
}

export class GitTargetHistoryReader implements TargetHistoryReader {
  commits(dir: string, since?: string): VersionMarker[] {
    try {
      return parseLog(
        execFileSync("git", gitArgs(dir, since), {
          encoding: "utf8",
          stdio: "pipe",
        }),
      );
    } catch {
      return [];
    }
  }

  async commitsOf(
    dirs: readonly string[],
    since?: string,
  ): Promise<ReadonlyMap<string, VersionMarker[]>> {
    const queue = [...new Set(dirs)];
    const results = new Map<string, VersionMarker[]>();
    const worker = async () => {
      for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
        try {
          const { stdout } = await execFileAsync("git", gitArgs(dir, since), {
            encoding: "utf8",
          });
          results.set(dir, parseLog(stdout));
        } catch {
          results.set(dir, []);
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(MAX_PARALLEL, queue.length) }, worker),
    );
    return results;
  }
}
