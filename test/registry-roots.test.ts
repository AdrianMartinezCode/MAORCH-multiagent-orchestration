import { expect, it } from "vitest";
import type { PluginRoot } from "../src/core/plugin/domain/model/plugin-root.ts";
import type { ListLoadableRootsPort } from "../src/features/plugins/ports/in/list-loadable-roots.port.ts";
import { registryRoots } from "../src/main/plugin-root.module.ts";

const rootAt = (dir: string): PluginRoot => ({
  definitionsDir: dir,
  repoDir: dir,
  serverRoot: "/server",
});

const given = rootAt("/given");

/** A registry whose loadable roots, or failure, the test changes. */
function setup() {
  const registry: { roots: PluginRoot[]; error?: string } = { roots: [] };
  const listLoadableRoots: ListLoadableRootsPort = {
    execute: () => {
      if (registry.error) throw new Error(registry.error);
      return registry.roots;
    },
  };
  const warnings: string[] = [];
  const roots = registryRoots({
    fixed: [given],
    listLoadableRoots,
    warn: (line) => warnings.push(line),
  });
  return { roots, registry, warnings };
}

it("gives the fixed roots, none by default, without a registry", () => {
  const warn = () => {};

  expect(
    registryRoots({ fixed: [given], listLoadableRoots: undefined, warn })(),
  ).toEqual([given]);
  expect(registryRoots({ listLoadableRoots: undefined, warn })()).toEqual([]);
});

it("gives the fixed roots then the registry's, read on each call", () => {
  const s = setup();
  s.registry.roots = [rootAt("/a")];
  expect(s.roots()).toEqual([given, rootAt("/a")]);

  s.registry.roots = [rootAt("/b"), rootAt("/c")];

  expect(s.roots()).toEqual([given, rootAt("/b"), rootAt("/c")]);
});

it("gives only the fixed roots and warns once per message when the registry throws", () => {
  const s = setup();
  s.registry.roots = [rootAt("/a")];
  s.registry.error = "bad file";

  expect(s.roots()).toEqual([given]);
  expect(s.roots()).toEqual([given]);
  expect(s.warnings).toEqual(["bad file"]);

  s.registry.error = "worse file";
  s.roots();
  s.roots();

  expect(s.warnings).toEqual(["bad file", "worse file"]);
});
