import { parseCommaList } from "./utils.js";
import { parseLevel, type LogLevel } from "./logger.js";

export type NotifyMode = "telegram" | "log" | "openclaw";

export type AppConfig = {
  notifyMode: NotifyMode;
  telegramBotToken?: string;
  telegramChatId?: string;
  openclawNotifyTarget?: string;
  gmailPollIntervalSec: number;
  vipSenders: string[];
  keywords: string[];
  llmEnabled: boolean;
  llmBaseUrl?: string;
  llmApiKey?: string;
  llmModel?: string;
  llmTimeoutMs: number;
  logLevel: LogLevel;
  importantCategories: string[];
  summaryMaxEmails: number;
  appTimeZone: string;
  stateRecentImportantCap: number;
  /** Max conversation turns included in reply context (4–12). */
  replyContextMaxTurns: number;
  /** Max characters per message body in context / Telegram output. */
  historyBodyMaxChars: number;
  /** Default list size for /read_last and similar. */
  telegramListDefaultLimit: number;
};

function requireEnv(name: string, condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message || `Missing or invalid required environment variable: ${name}`);
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const notifyRaw = (env.NOTIFY_MODE ?? "log").toLowerCase();
  const notifyMode: NotifyMode =
    notifyRaw === "telegram" || notifyRaw === "openclaw" || notifyRaw === "log" ? notifyRaw : "log";

  const telegramBotToken = env.TELEGRAM_BOT_TOKEN?.trim() || undefined;
  const telegramChatId = env.TELEGRAM_CHAT_ID?.trim() || undefined;
  const openclawNotifyTarget = env.OPENCLAW_NOTIFY_TARGET?.trim() || undefined;

  if (notifyMode === "telegram") {
    requireEnv("TELEGRAM_BOT_TOKEN", Boolean(telegramBotToken), "TELEGRAM_BOT_TOKEN is required when NOTIFY_MODE=telegram");
    requireEnv("TELEGRAM_CHAT_ID", Boolean(telegramChatId), "TELEGRAM_CHAT_ID is required when NOTIFY_MODE=telegram");
  }

  if (notifyMode === "openclaw") {
    requireEnv(
      "OPENCLAW_NOTIFY_TARGET",
      Boolean(openclawNotifyTarget),
      "OPENCLAW_NOTIFY_TARGET is required when NOTIFY_MODE=openclaw",
    );
  }

  const gmailPollIntervalSec = Math.max(10, Number(env.GMAIL_POLL_INTERVAL_SEC ?? 120) || 120);

  const llmEnabled = String(env.LLM_ENABLED ?? "false").toLowerCase() === "true";
  const llmBaseUrl = env.LLM_BASE_URL?.replace(/\/$/, "") || undefined;
  const llmApiKey = env.LLM_API_KEY?.trim() || undefined;
  const llmModel = env.LLM_MODEL?.trim() || undefined;
  const llmTimeoutMs = Math.max(1000, Number(env.LLM_TIMEOUT_MS ?? 45000) || 45000);

  if (llmEnabled) {
    requireEnv("LLM_BASE_URL", Boolean(llmBaseUrl), "LLM_BASE_URL is required when LLM_ENABLED=true");
    requireEnv("LLM_API_KEY", Boolean(llmApiKey), "LLM_API_KEY is required when LLM_ENABLED=true");
    requireEnv("LLM_MODEL", Boolean(llmModel), "LLM_MODEL is required when LLM_ENABLED=true");
  }

  const importantCategories = parseCommaList(env.IMPORTANT_CATEGORIES);
  const defaultImportant = ["invoice", "legal", "hr", "interview"];
  const importantCats = importantCategories.length ? importantCategories : defaultImportant;

  const summaryMaxEmails = Math.max(1, Math.min(50, Number(env.SUMMARY_MAX_EMAILS ?? 20) || 20));
  const stateRecentImportantCap = Math.max(10, Math.min(200, Number(env.STATE_RECENT_IMPORTANT_CAP ?? 50) || 50));

  const replyContextMaxTurns = Math.max(4, Math.min(12, Number(env.REPLY_CONTEXT_MAX_TURNS ?? 6) || 6));
  const historyBodyMaxChars = Math.max(200, Math.min(4000, Number(env.HISTORY_BODY_MAX_CHARS ?? 800) || 800));
  const telegramListDefaultLimit = Math.max(1, Math.min(20, Number(env.TELEGRAM_LIST_DEFAULT_LIMIT ?? 5) || 5));

  return {
    notifyMode,
    telegramBotToken,
    telegramChatId,
    openclawNotifyTarget,
    gmailPollIntervalSec,
    vipSenders: parseCommaList(env.VIP_SENDERS).map((s) => s.toLowerCase()),
    keywords: parseCommaList(env.KEYWORDS).map((s) => s.toLowerCase()),
    llmEnabled,
    llmBaseUrl,
    llmApiKey,
    llmModel,
    llmTimeoutMs,
    logLevel: parseLevel(env.LOG_LEVEL),
    importantCategories: importantCats.map((c) => c.toLowerCase()),
    summaryMaxEmails,
    appTimeZone: env.APP_TIMEZONE?.trim() || "",
    stateRecentImportantCap,
    replyContextMaxTurns,
    historyBodyMaxChars,
    telegramListDefaultLimit,
  };
}

export function configSummaryForLog(cfg: AppConfig): Record<string, unknown> {
  return {
    notifyMode: cfg.notifyMode,
    gmailPollIntervalSec: cfg.gmailPollIntervalSec,
    llmEnabled: cfg.llmEnabled,
    llmModel: cfg.llmModel,
    logLevel: cfg.logLevel,
    vipSenderCount: cfg.vipSenders.length,
    keywordCount: cfg.keywords.length,
    importantCategories: cfg.importantCategories,
    summaryMaxEmails: cfg.summaryMaxEmails,
    replyContextMaxTurns: cfg.replyContextMaxTurns,
    historyBodyMaxChars: cfg.historyBodyMaxChars,
    telegramListDefaultLimit: cfg.telegramListDefaultLimit,
    telegramConfigured: Boolean(cfg.telegramBotToken && cfg.telegramChatId),
    openclawConfigured: Boolean(cfg.openclawNotifyTarget),
  };
}
