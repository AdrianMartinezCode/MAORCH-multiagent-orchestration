// Reads the case files of every agent and team (ADR 0162 §4): core's and each
// plugin's `agents/<id>/evals/<suite>/<case>.md` and `teams/<id>/evals/...`.
// One bad file or folder is an error and never hides another case.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { splitFrontmatter } from "../../../adapters/definitions/frontmatter.ts";
import { loadPlugins } from "../../../adapters/definitions/plugins.ts";
import { AgentConfigError } from "../../../core/domain/agent-config/errors.ts";
import {
  corePluginRoot,
  type PluginRoots,
} from "../../../core/domain/plugin-root.ts";
import {
  type EvalCase,
  parseCase,
  SUITE_FOLDERS,
  type Suite,
} from "../domain/case.ts";

/** A folder holding `agents/` and `teams/`, and the plugin id that qualifies their names (none for core). */
export type CaseSource = { definitionsDir: string; plugin?: string };

export type CaseLoad = { cases: EvalCase[]; errors: AgentConfigError[] };

/** Core (the project of `agentsDir`) then every plugin the roots load. */
export function caseSourcesFor(
  agentsDir: string,
  roots: PluginRoots,
): CaseSource[] {
  return [
    { definitionsDir: corePluginRoot(agentsDir).definitionsDir },
    ...loadPlugins(roots).plugins.map((p) => ({
      definitionsDir: p.root.definitionsDir,
      plugin: p.manifest.id,
    })),
  ];
}

/** `evals/fixtures/` next to `agents/`; a plugin's cases use core's fixtures (or `repo:`). */
export const fixturesDirFor = (agentsDir: string): string =>
  join(corePluginRoot(agentsDir).definitionsDir, "evals", "fixtures");

const folderNames = (dir: string): string[] => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
};

const SUITE_OF_FOLDER = new Map<string, Suite>(
  (Object.entries(SUITE_FOLDERS) as [Suite, string][]).map(([suite, dir]) => [
    dir,
    suite,
  ]),
);

export function loadCases(
  sources: CaseSource[],
  opts: { fixturesDir: string },
): CaseLoad {
  const load: CaseLoad = { cases: [], errors: [] };
  const fail = (file: string, err: unknown) =>
    load.errors.push(
      err instanceof AgentConfigError
        ? err
        : new AgentConfigError(file, null, (err as Error).message),
    );

  for (const { definitionsDir, plugin } of sources) {
    const qualify = (name: string) => (plugin ? `${plugin}.${name}` : name);
    const entities = [
      ...folderNames(join(definitionsDir, "agents")).map((name) => ({
        dir: join(definitionsDir, "agents", name),
        target: qualify(name),
      })),
      ...folderNames(join(definitionsDir, "teams")).map((name) => ({
        dir: join(definitionsDir, "teams", name),
        target: `team:${qualify(name)}`,
      })),
    ];
    for (const { dir, target } of entities) {
      const evalsDir = join(dir, "evals");
      for (const folder of folderNames(evalsDir)) {
        const suite = SUITE_OF_FOLDER.get(folder);
        if (!suite) {
          fail(
            join(evalsDir, folder),
            new AgentConfigError(
              join(evalsDir, folder),
              null,
              `is not a suite folder (expected ${[...SUITE_OF_FOLDER.keys()].join(", ")})`,
            ),
          );
          continue;
        }
        const suiteDir = join(evalsDir, folder);
        for (const f of readdirSync(suiteDir)
          .filter((n) => n.endsWith(".md"))
          .sort()) {
          const file = join(suiteDir, f);
          try {
            if (!statSync(file).isFile()) continue;
            const evalCase = parseCase(
              file,
              splitFrontmatter(readFileSync(file, "utf8"), file),
              { target, suite },
            );
            const ws = evalCase.workspace;
            if (
              ws?.kind === "fixture" &&
              !isFolder(join(opts.fixturesDir, ws.name))
            ) {
              throw new AgentConfigError(
                file,
                "workspace",
                `fixture "${ws.name}" is not a folder under ${opts.fixturesDir}`,
              );
            }
            load.cases.push(evalCase);
          } catch (err) {
            fail(file, err);
          }
        }
      }
    }
  }
  load.cases.sort(
    (a, b) =>
      a.target.localeCompare(b.target) ||
      a.suite.localeCompare(b.suite) ||
      a.name.localeCompare(b.name),
  );
  return load;
}

const isFolder = (path: string): boolean =>
  existsSync(path) && statSync(path).isDirectory();
