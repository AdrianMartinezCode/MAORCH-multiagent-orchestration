// The commits that touched a folder, from `git log` (ADR 0162 §2).
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import type { VersionMarker } from "../domain/scorecard.ts";
import type { VersionSource } from "../ports/versions.ts";

const execFileAsync = promisify(execFile);

/** Field separator in the log format; commit subjects never hold it. */
const SEP = "\x1f";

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

export class GitVersions implements VersionSource {
  commits(dir: string, since?: string) {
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
}

const keyOf = (dir: string, since?: string) => `${dir}\0${since ?? ""}`;

/**
 * The commits of every folder in `dirs`, read with async `git log` calls so the
 * event loop is free meanwhile (ADR 0171). The answer comes from those results;
 * a folder or `since` it was not asked for falls back to `GitVersions`.
 */
export async function gitVersionsFor(
  dirs: string[],
  since?: string,
): Promise<VersionSource> {
  const unique = [...new Set(dirs)];
  const results = new Map<string, VersionMarker[]>();
  await Promise.all(
    unique.map(async (dir) => {
      try {
        const { stdout } = await execFileAsync("git", gitArgs(dir, since), {
          encoding: "utf8",
        });
        results.set(keyOf(dir, since), parseLog(stdout));
      } catch {
        results.set(keyOf(dir, since), []);
      }
    }),
  );
  const sync = new GitVersions();
  return {
    commits: (dir, s) => results.get(keyOf(dir, s)) ?? sync.commits(dir, s),
  };
}
