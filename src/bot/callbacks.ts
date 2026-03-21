import type { OAuth2Client } from "google-auth-library";
import type { AppConfig } from "../config.js";
import { refreshEmailClassification } from "../classify.js";
import { getMessage } from "../gmail.js";
import { gmailArchive, gmailMarkRead } from "../actions/gmailActions.js";
import type { Logger } from "../logger.js";
import {
  answerCallbackQuery,
  sendImportantTelegramNotification,
  sendTelegramText,
} from "../notify/telegram.js";
import { findSnapshotByMessageId, updateSnapshotClassification } from "../state.js";
import { sendContextualReplyForMessage, sendExpandedContextPreview } from "./contextActions.js";
import { routeTelegramMessage } from "./router.js";
import type { AppState } from "../types.js";
import { decodeCallbackPayload } from "../utils.js";
import type { TelegramUpdate } from "../notify/telegram.js";

export type CallbackContext = {
  cfg: AppConfig;
  logger: Logger;
  getAuth: () => Promise<OAuth2Client>;
  state: AppState;
  persistState: (s: AppState) => void;
  watcherRunning: boolean;
};

function chatMatches(cfg: AppConfig, chatId: number): boolean {
  return String(chatId) === String(cfg.telegramChatId);
}

export async function handleCallbackQuery(update: TelegramUpdate, ctx: CallbackContext): Promise<void> {
  const q = update.callback_query;
  if (!q?.id || !q.data || !q.message?.chat?.id) return;
  if (!chatMatches(ctx.cfg, q.message.chat.id)) {
    ctx.logger.warn("Ignoring callback from foreign chat", { chatId: q.message.chat.id });
    return;
  }

  const parsed = decodeCallbackPayload(q.data);
  if (!parsed) {
    ctx.logger.warn("Malformed callback payload", { preview: q.data.slice(0, 32) });
    await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Invalid action");
    return;
  }

  const { action, messageId } = parsed;
  ctx.logger.info("Telegram callback", { action, messageId });

  try {
    switch (action) {
      case "r": {
        const snap = findSnapshotByMessageId(ctx.state, messageId);
        const draft = snap?.classification.draftReply ?? "No draft available.";
        await sendTelegramText(ctx.cfg, ctx.logger, `Draft reply:\n${draft}`);
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Sent draft");
        return;
      }
      case "i": {
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Ignored");
        return;
      }
      case "a": {
        const auth = await ctx.getAuth();
        await gmailArchive(auth, messageId, ctx.logger);
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Archived");
        return;
      }
      case "m": {
        const auth = await ctx.getAuth();
        await gmailMarkRead(auth, messageId, ctx.logger);
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Marked read");
        return;
      }
      case "f": {
        const auth = await ctx.getAuth();
        const email = await getMessage(auth, messageId, ctx.logger);
        const refreshed = await refreshEmailClassification(email, ctx.cfg, ctx.logger);
        updateSnapshotClassification(ctx.state, messageId, refreshed, ctx.logger);
        ctx.persistState(ctx.state);
        await sendImportantTelegramNotification(ctx.cfg, ctx.logger, email, refreshed);
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Refreshed");
        return;
      }
      case "rg": {
        await sendContextualReplyForMessage(ctx, messageId);
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Regenerated");
        return;
      }
      case "x": {
        await sendExpandedContextPreview(ctx, messageId);
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "More context");
        return;
      }
      default:
        await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, "Unknown action");
    }
  } catch (error) {
    ctx.logger.error("Callback handler error", { action, messageId, error: String(error) });
    await answerCallbackQuery(ctx.cfg, ctx.logger, q.id, `Failed: ${String(error).slice(0, 80)}`);
  }
}

export async function handleBotMessage(update: TelegramUpdate, ctx: CallbackContext): Promise<void> {
  const msg = update.message;
  if (!msg?.text || !msg.chat?.id) return;
  if (!chatMatches(ctx.cfg, msg.chat.id)) return;

  const text = msg.text.trim();
  await routeTelegramMessage(text, ctx);
}
