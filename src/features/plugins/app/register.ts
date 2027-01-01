import { resolve } from "node:path";
import {
  type PluginEntry,
  registration,
  requireGitRepo,
  requireInsideHome,
  workspacesIn,
} from "../domain/model/plugin.ts";
import type { PluginsDeps } from "./deps.ts";

/**
 * The one use case behind `plugins add` and `register_plugin` (ADR 0154,
 * decision 5). Refuses a path that is not a git repo or lies outside the
 * human's home folder (no override), and a repo with no valid plugin.md. The
 * plugin is registered untrusted, and `workspaces` (default the repo) must lie
 * inside the repo.
 */
export function register(
  deps: PluginsDeps,
  req: { path: string; workspaces?: string[] },
): PluginEntry {
  const path = resolve(req.path);
  requireGitRepo(path, deps.source.isGitRepo(path));
  requireInsideHome(path, deps.source.insideHome(path));
  const manifest = deps.source.manifest(path);
  const workspaces = workspacesIn(path, req.workspaces);
  const entries = deps.registry.read();
  const entry = registration(entries, {
    id: manifest.id,
    path,
    workspaces,
    at: deps.clock.now(),
  });
  deps.registry.write([...entries, entry]);
  return entry;
}
