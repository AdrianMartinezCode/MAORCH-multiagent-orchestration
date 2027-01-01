// What a use case asks of a repo on disk (ADR 0154): its git state, its folder
// of the human's home, its manifest and the code the trust hash pins.
import type {
  Inspection,
  ManifestInfo,
} from "../../domain/model/inspection.ts";
import type { RepoPresence, Trust } from "../../domain/model/plugin.ts";
import type { TemplateFile } from "../../domain/model/scaffold.ts";

export interface PluginSourceReader {
  exists(path: string): boolean;
  /** Whether the repo's folder and its plugin.md are there. */
  presence(repo: string): RepoPresence;
  isGitRepo(repo: string): boolean;
  /** Whether `path` lies inside the human's home folder (symlinks resolved). */
  insideHome(path: string): boolean;
  /** The manifest of the plugin in `<repo>/.agentbus`; throws `NoManifestError` when it is missing and `BadManifestError` when it does not parse. */
  manifest(repo: string): ManifestInfo;
  /** The code the trust hash pins and its hash. */
  pinned(repo: string): { files: string[]; hash: string };
  trustOf(repo: string, trustedHash: string): Trust;
  /** Loads the plugin in `<repo>/.agentbus` for what is wrong with it; registers nothing. */
  inspect(repo: string, serverRoot: string, trustedHash: string): Inspection;
  /** The files of `templates/plugin/.agentbus/`, the starting point of `scaffold`. */
  template(): TemplateFile[];
  /** `rules/lib/catalogue.json`: the rules a plugin may assign, by name. */
  catalogue(): Record<string, unknown>;
}
