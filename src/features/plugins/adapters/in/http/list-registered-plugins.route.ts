import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import type { PluginView } from "../../../domain/model/plugin-view.ts";
import { ListRegisteredPluginsQuery } from "../../../queries/list-registered-plugins/list-registered-plugins.query.ts";

export type PluginListingView = { plugins: PluginView[] };

/**
 * `GET /api/plugins`: the same list as `pnpm cli plugins --json`, read on each
 * call. Read-only on purpose: there is no route to trust, register or remove a
 * plugin, so trusting code stays a human act at the terminal (ADR 0154,
 * decision 9). A server with no registry file (a sandbox) lists none.
 */
export function pluginsRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/plugins", (c) => {
    const { registry } = deps.features.plugins;
    if (!registry) return c.json({ plugins: [] } satisfies PluginListingView);
    // An unreadable registry file answers 500 with its message, which the
    // shared mapper would not show.
    try {
      const plugins = registry.listRegisteredPlugins.execute(
        new ListRegisteredPluginsQuery(),
      );
      return c.json({ plugins } satisfies PluginListingView);
    } catch (err) {
      return c.json({ error: (err as Error).message }, 500);
    }
  });
}
