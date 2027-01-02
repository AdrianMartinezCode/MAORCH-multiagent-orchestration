// `pnpm cli send <agent> "<body>"`: a message from the human; prints its id and
// thread.
import { PostHumanMessageCommand } from "../../../../core/message/commands/post-human-message/post-human-message.command.ts";
import type { PostHumanMessagePort } from "../../../../core/message/ports/in/post-human-message.port.ts";

export function postHumanMessageCli(
  postHumanMessage: PostHumanMessagePort,
  { to, body, thread }: { to: string; body: string; thread?: string },
  out: (line: string) => void,
): void {
  const message = postHumanMessage.execute(
    new PostHumanMessageCommand(to, body, thread),
  );
  out(`${message.id}  thread ${message.thread}`);
}
