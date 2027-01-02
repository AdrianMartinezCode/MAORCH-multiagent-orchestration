A plugin agent cannot be given the product's MCP server. Four limits hold for an agent that needs the product's tools:

- no MCP server can be attached to a plugin agent (the runtime reads no `.mcp.json` of the repo and the plugin format has no field for an outside server), so the agent gets the product's tools only from an `agent.ts` tool that wraps its API or CLI;
- an `agent.ts` wrapper reaches the repo only through a merged branch, because `land_plugin` refuses `agent.ts`;
- an untrusted `agent.ts` disables the agent until the human runs the trust command;
- shell allow-lists match by prefix, so `curl` or `rm` prefixes cannot be scoped safely.

The prompt of a plugin agent that does a product operation tells it to use the product's MCP or API tools and not to edit the product's own files, and its rules and permissions match (take both from `plugin_format`). Where there is no way to wrap a tool, say that the tool access is missing and let the human decide; never propose, or write, an agent that is told to use a tool it will not have.
