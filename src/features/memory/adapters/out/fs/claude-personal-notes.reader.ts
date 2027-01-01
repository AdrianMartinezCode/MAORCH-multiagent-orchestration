// `PersonalNotesReader` on the local disk (ADR 0151): reads
// `<config>/projects/<encoded repo>/memory/`. It opens files for reading only.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { splitFrontmatter } from "../../../../../adapters/out/definitions/frontmatter.ts";
import type {
  ClaudeNote,
  ClaudeNotes,
} from "../../../domain/model/personal-notes.ts";
import {
  claudeNote,
  encodeProjectPath,
  parseIndex,
} from "../../../domain/model/personal-notes.ts";
import type { PersonalNotesReader } from "../../../ports/out/personal-notes.reader.ts";

const INDEX = "MEMORY.md";

/** `$CLAUDE_CONFIG_DIR`, else `~/.claude`. */
export const defaultClaudeConfigDir = (): string =>
  process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");

function readNote(dir: string, file: string): ClaudeNote[] {
  try {
    const path = join(dir, file);
    const text = readFileSync(path, "utf8");
    let parsed: { data: unknown; body: string } | null = null;
    try {
      parsed = splitFrontmatter(text, path);
    } catch {
      // No frontmatter, or YAML that does not parse: the whole text is the body.
    }
    return [claudeNote(file, text, parsed, statSync(path).mtime.toISOString())];
  } catch {
    return [];
  }
}

function readIndex(dir: string): ClaudeNotes["index"] {
  try {
    return parseIndex(readFileSync(join(dir, INDEX), "utf8"));
  } catch {
    return [];
  }
}

/** Read-only notes of the repos under `<configDir>/projects`. */
export class ClaudePersonalNotesReader implements PersonalNotesReader {
  /** Without `configDir`, the environment is read at each use, not here. */
  constructor(private readonly configDir?: string) {}

  get projectsDir(): string {
    return join(this.configDir ?? defaultClaudeConfigDir(), "projects");
  }

  notesFor(repo: string): ClaudeNotes {
    const dir = join(this.projectsDir, encodeProjectPath(repo), "memory");
    const empty = { project: repo, dir, exists: false, index: [], notes: [] };
    try {
      if (!existsSync(dir)) return empty;
      const files = readdirSync(dir)
        .filter((f) => f.endsWith(".md") && f !== INDEX)
        .sort();
      return {
        project: repo,
        dir,
        exists: true,
        index: readIndex(dir),
        notes: files.flatMap((f) => readNote(dir, f)),
      };
    } catch {
      return empty;
    }
  }
}
