import { installFeatures } from "../features/adapter-registry.ts";
import {
  defaultClaudeConfigDir,
  fsClaudeNotes,
} from "../features/memory/adapters/out/fs/claude-fs.ts";
import { fsMemoryFiles } from "../features/memory/adapters/out/fs/fs.ts";
import { bindClaudeNotes } from "../features/memory/app/claude.ts";
import { bindMemoryFiles } from "../features/memory/app/files.ts";
import { FEATURES } from "./feature-list.ts";

/**
 * Installs the features, and binds the feature ports that code reads without a
 * deps object to their adapters (ADR 0142). Each entry calls it once: `main/cli.ts` and `startStack`;
 * calling it again is harmless.
 */
export function wireFeatures(): void {
  installFeatures(FEATURES);
  bindMemoryFiles(fsMemoryFiles());
  // Read lazily from the environment, so a test can point it elsewhere.
  bindClaudeNotes(fsClaudeNotes(defaultClaudeConfigDir()));
}
