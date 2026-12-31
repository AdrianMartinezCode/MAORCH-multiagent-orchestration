// The body of `POST /api/messages`.
import { z } from "zod";
import { PostHumanMessageCommand } from "../../../../core/message/commands/post-human-message/post-human-message.command.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z.object({
  to: z.string(),
  body: z.string(),
  thread: z.string().optional(),
});

export class PostMessageRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): PostMessageRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongShape(
        'expected JSON { "to": string, "body": string, "thread"?: string }',
      );
    }
    return new PostMessageRequest(parsed.data);
  }

  toCommand(): PostHumanMessageCommand {
    const { to, body, thread } = this.data;
    return new PostHumanMessageCommand(to, body, thread);
  }
}
