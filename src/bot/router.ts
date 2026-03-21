import {
  getThreadMessages,
  listRecentMessages,
  searchMessages,
} from "../gmail.js";
import { sendTelegramText } from "../notify/telegram.js";
import type { BotIntent, NormalizedEmail } from "../types.js";
import { truncateText } from "../utils.js";
import type { CallbackContext } from "./callbacks.js";
import { sendContextualReplyForMessage } from "./contextActions.js";
import { handleBotCommand } from "./commands.js";
import {
  formatHelpInboxAssistant,
  formatRecentEmailList,
  formatThreadPreview,
} from "./format.js";
import { parseFreeTextIntent, parseNewSlashCommand } from "./intents.js";
import { formatImportantTodayList } from "../summary.js";

export async function routeTelegramMessage(text: string, ctx: CallbackContext): Promise<void> {
  const t = text.trim();
  if (!t) return;

  const { cfg, logger, state } = ctx;
  const defLimit = cfg.telegramListDefaultLimit;

  if (t.startsWith("/")) {
    const legacy = handleBotCommand(t, {
      cfg,
      state,
      watcherRunning: ctx.watcherRunning,
    });
    if (legacy) {
      await sendTelegramText(cfg, logger, legacy);
      return;
    }
    const slash = parseNewSlashCommand(t, defLimit);
    if (slash) {
      await dispatchIntent(slash, ctx);
      return;
    }
    await sendTelegramText(
      cfg,
      logger,
      ["Unknown command. Try /help or:", "", formatHelpInboxAssistant(defLimit)].join("\n"),
    );
    return;
  }

  const free = parseFreeTextIntent(t, defLimit);
  if (!free) {
    await sendTelegramText(
      cfg,
      logger,
      [
        "Could not understand. Examples:",
        "",
        formatHelpInboxAssistant(defLimit),
      ].join("\n"),
    );
    return;
  }

  await dispatchIntent(free, ctx);
}

async function dispatchIntent(intent: BotIntent, ctx: CallbackContext): Promise<void> {
  const { cfg, logger, state, getAuth } = ctx;

  try {
    if (intent.type === "important_today") {
      const out = formatImportantTodayList(state, cfg);
      await sendTelegramText(cfg, logger, out);
      return;
    }

    const auth = await getAuth();

    if (intent.type === "read_recent") {
      const list = await listRecentMessages(auth, logger, intent.limit, {
        unreadOnly: intent.unreadOnly,
      });
      await sendTelegramText(
        cfg,
        logger,
        formatRecentEmailList(list, Math.min(cfg.historyBodyMaxChars, 400)),
      );
      return;
    }

    if (intent.type === "read_from_sender") {
      const raw = intent.contact.trim();
      const q = raw.includes("@")
        ? `(from:${raw} OR to:${raw}) in:inbox newer_than:180d`
        : `from:${raw} in:inbox newer_than:180d`;
      const list = await searchMessages(auth, logger, q, intent.limit);
      await sendTelegramText(
        cfg,
        logger,
        formatRecentEmailList(list, Math.min(cfg.historyBodyMaxChars, 400)),
      );
      return;
    }

    if (intent.type === "show_thread") {
      const term = intent.contactOrQuery.trim();
      const searchQ = term.includes("@")
        ? `(from:${term} OR to:${term}) in:inbox newer_than:180d`
        : `from:${term} in:inbox newer_than:180d`;
      const found = await searchMessages(auth, logger, searchQ, 1);
      const first = found[0];
      if (!first) {
        await sendTelegramText(cfg, logger, `No message found for: ${term}`);
        return;
      }
      const thread = await getThreadMessages(auth, logger, first.threadId, 25);
      await sendTelegramText(
        cfg,
        logger,
        formatThreadPreview(thread, Math.min(cfg.historyBodyMaxChars, 1200)),
      );
      return;
    }

    if (intent.type === "search_mail") {
      const list = await searchMessages(auth, logger, intent.query, intent.limit);
      await sendTelegramText(
        cfg,
        logger,
        formatRecentEmailList(list, Math.min(cfg.historyBodyMaxChars, 400)),
      );
      return;
    }

    if (intent.type === "reply_last_with_context") {
      const last = state.lastImportantEmail;
      if (!last) {
        await sendTelegramText(
          cfg,
          logger,
          "No last important email in state. Process an important message first or use /reply_from.",
        );
        return;
      }
      await sendContextualReplyForMessage({ cfg, logger, getAuth }, last.messageId);
      return;
    }

    if (intent.type === "reply_from_sender_with_context") {
      const term = intent.contact.trim();
      const q = term.includes("@")
        ? `(from:${term} OR to:${term}) in:inbox newer_than:180d`
        : `from:${term} in:inbox newer_than:180d`;
      const found = await searchMessages(auth, logger, q, 20);
      const latest = found
        .slice()
        .sort((a: NormalizedEmail, b: NormalizedEmail) => b.internalDate - a.internalDate)[0];
      if (!latest) {
        await sendTelegramText(cfg, logger, `No recent message found from: ${term}`);
        return;
      }
      await sendContextualReplyForMessage({ cfg, logger, getAuth }, latest.id);
      return;
    }
  } catch (error) {
    logger.error("dispatchIntent failed", { intent: intent.type, error: String(error) });
    await sendTelegramText(cfg, logger, `Error: ${truncateText(String(error), 500)}`);
  }
}
