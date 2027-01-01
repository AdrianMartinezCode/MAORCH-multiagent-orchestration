import { randomUUID } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveToken, tokenFile } from "../src/adapters/in/cli/bridge-command.ts";
import { removeExternalCallerCli } from "../src/adapters/in/cli/external-caller/remove-external-caller.cli.ts";
import { RemoveExternalCallerUseCase } from "../src/core/external-caller/commands/remove-external-caller/remove-external-caller.use-case.ts";
import type { RemoveExternalCallerPort } from "../src/core/external-caller/ports/in/remove-external-caller.port.ts";
import { InMemoryExternalCallerRepository } from "./core/fakes/in-memory-external-caller.repository.ts";

// The token file is relative to the current folder, so the name is unique.
let name: string;

beforeEach(() => {
  name = `test-${randomUUID()}`;
  saveToken(name, "t1");
});
afterEach(() => rmSync(tokenFile(name), { force: true }));

describe("external remove", () => {
  it("deletes the token file only after the caller is removed", () => {
    const useCase = new RemoveExternalCallerUseCase(
      new InMemoryExternalCallerRepository(),
    );
    let existedDuringRemove: boolean | undefined;
    const port: RemoveExternalCallerPort = {
      execute: (command) => {
        existedDuringRemove = existsSync(tokenFile(name));
        return useCase.execute(command);
      },
    };

    removeExternalCallerCli(port, name, () => {});

    expect(existedDuringRemove).toBe(true);
    expect(existsSync(tokenFile(name))).toBe(false);
  });

  it("keeps the token file when removing the caller fails", () => {
    const port: RemoveExternalCallerPort = {
      execute: () => {
        throw new Error("database is locked");
      },
    };

    expect(() => removeExternalCallerCli(port, name, () => {})).toThrow(
      "database is locked",
    );
    expect(existsSync(tokenFile(name))).toBe(true);
  });
});
