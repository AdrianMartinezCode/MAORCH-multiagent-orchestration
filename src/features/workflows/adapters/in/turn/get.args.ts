// `get`: one shape as lines and as the JSON `define` takes.

import { contentOf, drawn, requesterOf } from "./actor.args.ts";
import type { Verb } from "./verb.args.ts";

export const GET: Verb = {
  name: "get",
  fields: {
    shape: {
      type: "text",
      description:
        "get, persist, define of a new version: the shape's name or id",
      required: true,
    },
    version: {
      type: "count",
      description:
        "get: an older version; define with `shape`: the version you changed",
    },
  },
  run({ shape: asked, version }, ctx) {
    const by = requesterOf(ctx);
    const { ref, shape, content } = contentOf(ctx, by, String(asked), version);
    return [
      `\`${ref}\` (${shape.scope}, version ${shape.version}): ${shape.title}`,
      drawn(content),
      "JSON, as `define` takes it:",
      JSON.stringify(content),
    ].join("\n");
  },
};
