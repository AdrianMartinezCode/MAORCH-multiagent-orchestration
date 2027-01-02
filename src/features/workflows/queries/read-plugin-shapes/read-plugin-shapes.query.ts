export class ReadPluginShapesQuery {
  /** The plugin in `repo`, registered or not; without it, every loaded one. */
  constructor(readonly repo?: string) {}
}
