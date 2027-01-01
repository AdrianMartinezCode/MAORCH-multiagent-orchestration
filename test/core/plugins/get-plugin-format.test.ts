import { describe, expect, it } from "vitest";
import { PLUGIN_FORMAT } from "../../../src/features/plugins/domain/model/format.ts";
import { GetPluginFormatQuery } from "../../../src/features/plugins/queries/get-plugin-format/get-plugin-format.query.ts";
import { GetPluginFormatUseCase } from "../../../src/features/plugins/queries/get-plugin-format/get-plugin-format.use-case.ts";
import { FakeSource } from "./fakes.ts";

describe("GetPluginFormatUseCase", () => {
  it("returns the format with the rule catalogue", () => {
    const out = new GetPluginFormatUseCase(new FakeSource()).execute(
      new GetPluginFormatQuery(),
    );
    expect(out).toEqual({ ...PLUGIN_FORMAT, rules: { some_rule: {} } });
  });
});
