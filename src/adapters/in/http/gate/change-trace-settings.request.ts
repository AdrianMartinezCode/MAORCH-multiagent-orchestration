// The body of `PUT /api/settings/gate-traces`: both fields and no other; the
// use case checks their values.
import { z } from "zod";
import { ChangeTraceSettingsCommand } from "../../../../core/gate/commands/change-trace-settings/change-trace-settings.command.ts";
import { InvalidTraceSettingsError } from "../../../../core/gate/domain/errors/invalid-trace-settings.error.ts";

const schema = z
  .strictObject({ default: z.unknown(), agents: z.unknown() })
  .refine((b) => b.default !== undefined && b.agents !== undefined);

export class ChangeTraceSettingsRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ChangeTraceSettingsRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new InvalidTraceSettingsError(
        'expected exactly { "default": mode, "agents": { id: mode } }',
      );
    }
    return new ChangeTraceSettingsRequest(parsed.data);
  }

  toCommand(): ChangeTraceSettingsCommand {
    return new ChangeTraceSettingsCommand(this.data);
  }
}
