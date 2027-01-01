// `MemoryFolderRepository` on the local disk.
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { splitFrontmatter } from "../../../../../adapters/out/definitions/frontmatter.ts";
import type { MemoryFolderRepository } from "../../../ports/out/memory-folder.repository.ts";

/** Why rewriting a topic file would lose part of it, or null. */
function unread(file: string): string | null {
  try {
    const { data, body } = splitFrontmatter(readFileSync(file, "utf8"), file);
    for (const [key, value] of Object.entries(data ?? {})) {
      const kept =
        key === "load"
          ? value === "always"
          : (key === "description" || key === "modified") &&
            typeof value === "string";
      if (!kept) return `frontmatter '${key}' would be lost`;
    }
    const other = body
      .split(/\r?\n/)
      .some((l) => l.trim() !== "" && !l.startsWith("- "));
    return other ? "has lines that are not notes" : null;
  } catch {
    return "cannot be read";
  }
}

export class FsMemoryFolderRepository implements MemoryFolderRepository {
  agents(memoryRoot: string): string[] {
    if (!existsSync(memoryRoot)) return [];
    return readdirSync(memoryRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
  }

  exists(path: string): boolean {
    return existsSync(path);
  }

  strays(dir: string): { file: string; reason: string }[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      if (e.name === ".path") return [];
      const reason =
        e.isFile() && e.name.endsWith(".md")
          ? unread(join(dir, e.name))
          : "is not a topic file";
      return reason ? [{ file: e.name, reason }] : [];
    });
  }

  copy(from: string, to: string): void {
    cpSync(from, to, { recursive: true, preserveTimestamps: true });
  }

  remove(dir: string): void {
    rmSync(dir, { recursive: true, force: true });
  }

  rename(from: string, to: string): void {
    renameSync(from, to);
  }
}
