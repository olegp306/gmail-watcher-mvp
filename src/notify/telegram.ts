import type { AppConfig } from "../config.js";
import type { ClassificationResult, ParsedEmail } from "../types.js";
import type { Logger } from "../logger.js";
import { encodeCallbackPayload } from "../utils.js";
import { formatImportantEmailMessage } from "./format.js";

type TelegramResponse<T> = { ok: boolean; description?: string; result?: T };

async function telegramCall<T>(
  cfg: AppConfig,
  logger: Logger,
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const token = cfg.telegramBotToken!;
  const url = `https://api.telegram.org/bot${token}/${method}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as TelegramResponse<T>;
  if (!json.ok) {
    logger.error("Telegram API error", { method, description: json.description });
    throw new Error(json.description ?? "Telegram API error");
  }
  return json.result as T;
}

export async function sendTelegramText(
  cfg: AppConfig,
  logger: Logger,
  text: string,
  replyMarkup?: Record<string, unknown>,
): Promise<number> {
  const safe = text.length > 4096 ? `${text.slice(0, 4080)}…` : text;
  const payload: Record<string, unknown> = {
    chat_id: cfg.telegramChatId,
    text: safe,
    disable_web_page_preview: true,
  };
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }
  const msg = await telegramCall<{ message_id: number }>(cfg, logger, "sendMessage", payload);
  logger.debug("Telegram message sent", { messageId: msg.message_id });
  return msg.message_id;
}

function inlineKeyboardForMessage(messageId: string) {
  return {
    inline_keyboard: [
      [
        { text: "Reply", callback_data: encodeCallbackPayload("r", messageId) },
        { text: "Ignore", callback_data: encodeCallbackPayload("i", messageId) },
      ],
      [
        { text: "Archive", callback_data: encodeCallbackPayload("a", messageId) },
        { text: "Mark read", callback_data: encodeCallbackPayload("m", messageId) },
      ],
      [{ text: "Refresh summary", callback_data: encodeCallbackPayload("f", messageId) }],
    ],
  };
}

export function inlineKeyboardContextReply(messageId: string) {
  return {
    inline_keyboard: [
      [
        { text: "Regenerate", callback_data: encodeCallbackPayload("rg", messageId) },
        { text: "More context", callback_data: encodeCallbackPayload("x", messageId) },
      ],
      [
        { text: "Mark read", callback_data: encodeCallbackPayload("m", messageId) },
        { text: "Archive", callback_data: encodeCallbackPayload("a", messageId) },
      ],
    ],
  };
}

export async function sendImportantTelegramNotification(
  cfg: AppConfig,
  logger: Logger,
  email: ParsedEmail,
  result: ClassificationResult,
): Promise<void> {
  const text = formatImportantEmailMessage(email, result);
  await sendTelegramText(cfg, logger, text, inlineKeyboardForMessage(email.id));
  logger.info("Sent important email notification to Telegram", { messageId: email.id });
}

export async function answerCallbackQuery(
  cfg: AppConfig,
  logger: Logger,
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  try {
    await telegramCall(cfg, logger, "answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      text: text?.slice(0, 200),
      show_alert: false,
    });
  } catch (error) {
    logger.warn("answerCallbackQuery failed", { error: String(error) });
  }
}

export type TelegramUpdate = {
  update_id: number;
  message?: { message_id: number; chat: { id: number }; text?: string };
  callback_query?: {
    id: string;
    from: { id: number };
    message?: { chat: { id: number }; message_id: number };
    data?: string;
  };
};

export async function telegramGetUpdates(
  cfg: AppConfig,
  logger: Logger,
  offset: number | undefined,
): Promise<TelegramUpdate[]> {
  const result = await telegramCall<TelegramUpdate[]>(cfg, logger, "getUpdates", {
    offset: offset !== undefined && offset > 0 ? offset : undefined,
    timeout: 30,
    allowed_updates: ["message", "callback_query"],
  });
  return result ?? [];
}
