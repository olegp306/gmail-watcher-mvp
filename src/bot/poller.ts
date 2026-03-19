import type { Logger } from "../logger.js";
import type { AppConfig } from "../config.js";
import { telegramGetUpdates } from "../notify/telegram.js";
import { handleBotMessage, handleCallbackQuery, type CallbackContext } from "./callbacks.js";

export async function runTelegramBotLoop(
  cfg: AppConfig,
  logger: Logger,
  getContext: () => CallbackContext,
  signal: AbortSignal,
): Promise<void> {
  logger.info("Telegram bot loop started");

  while (!signal.aborted) {
    try {
      const ctx = getContext();
      const offset = ctx.state.telegramUpdateOffset;
      const updates = await telegramGetUpdates(cfg, logger, offset);

      for (const u of updates) {
        ctx.state.telegramUpdateOffset = u.update_id + 1;
        if (u.callback_query) {
          await handleCallbackQuery(u, ctx);
        } else if (u.message) {
          await handleBotMessage(u, ctx);
        }
        ctx.persistState(ctx.state);
      }
    } catch (error) {
      if (signal.aborted) break;
      logger.warn("Telegram bot loop error", { error: String(error) });
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  logger.info("Telegram bot loop stopped");
}
