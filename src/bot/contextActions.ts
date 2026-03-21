import type { OAuth2Client } from "google-auth-library";
import type { AppConfig } from "../config.js";
import { buildReplyContext } from "../context/history.js";
import { getProfileEmail } from "../gmail.js";
import { generateContextualReply } from "../llm.js";
import type { Logger } from "../logger.js";
import { inlineKeyboardContextReply, sendTelegramText } from "../notify/telegram.js";
import { formatContextReplyPreview } from "./format.js";

export type BotHandlerContext = {
  cfg: AppConfig;
  logger: Logger;
  getAuth: () => Promise<OAuth2Client>;
};

export async function sendContextualReplyForMessage(ctx: BotHandlerContext, messageId: string): Promise<void> {
  const auth = await ctx.getAuth();
  const profile = await getProfileEmail(auth, ctx.logger);
  const context = await buildReplyContext(
    auth,
    ctx.logger,
    messageId,
    profile,
    ctx.cfg.replyContextMaxTurns,
    ctx.cfg.historyBodyMaxChars,
  );
  const reply = await generateContextualReply(ctx.cfg, ctx.logger, context);
  const fallback =
    !ctx.cfg.llmEnabled || !reply
      ? ctx.cfg.llmEnabled
        ? "LLM returned no structured reply. Showing context only."
        : "LLM is disabled (LLM_ENABLED=false). Enable it for AI drafts, or use the plain history above."
      : undefined;
  const text = formatContextReplyPreview(context, reply ?? null, fallback);
  await sendTelegramText(ctx.cfg, ctx.logger, text, inlineKeyboardContextReply(messageId));
}

export async function sendExpandedContextPreview(ctx: BotHandlerContext, messageId: string): Promise<void> {
  const auth = await ctx.getAuth();
  const profile = await getProfileEmail(auth, ctx.logger);
  const depth = Math.min(ctx.cfg.replyContextMaxTurns + 4, 12);
  const body = Math.min(ctx.cfg.historyBodyMaxChars * 2, 4000);
  const context = await buildReplyContext(auth, ctx.logger, messageId, profile, depth, body);
  const text = formatContextReplyPreview(
    context,
    null,
    "Expanded context preview (no automatic LLM regeneration). Use Regenerate for a new draft.",
  );
  await sendTelegramText(ctx.cfg, ctx.logger, text, inlineKeyboardContextReply(messageId));
}
