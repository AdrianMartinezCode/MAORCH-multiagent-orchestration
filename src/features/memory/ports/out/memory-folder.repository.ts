// The memory folders themselves, for moving notes between them.

export interface MemoryFolderRepository {
  /** The agent folders under the memory root, sorted; none for a missing root. */
  agents(memoryRoot: string): string[];
  exists(path: string): boolean;
  /**
   * What in a project folder a rewrite of its topics would not carry over: other
   * files, and topic files with lines or keys that are not read. Empty is safe.
   */
  strays(dir: string): { file: string; reason: string }[];
  /** Copies a folder and all it holds. */
  copy(from: string, to: string): void;
  /** Deletes a folder and all it holds. */
  remove(dir: string): void;
  rename(from: string, to: string): void;
}
