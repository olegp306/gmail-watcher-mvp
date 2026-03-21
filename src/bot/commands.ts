import type { AppConfig } from "../config.js";
import { formatHelpInboxAssistant } from "./format.js";
import { formatHealthForTelegram, buildHealthStatus } from "../health.js";
import type { AppState } from "../types.js";
import {
  formatImportantTodayList,
  formatLastEmail,
  formatReplyLast,
  formatSummaryToday,
} from "../summary.js";

export type CommandContext = {
  cfg: AppConfig;
  state: AppState;
  watcherRunning: boolean;
};

export function handleBotCommand(text: string, ctx: CommandContext): string | null {
  const cmd = text.trim().split(/\s+/)[0]?.toLowerCase();
  if (!cmd?.startsWith("/")) return null;

  switch (cmd) {
    case "/help":
      return [
        "Commands (watcher):",
        "/help — this help",
        "/summary_today — important email summaries today",
        "/last_email — last important email",
        "/reply_last — heuristic draft for last important email",
        "/important_today — list important emails today",
        "/status — watcher health",
        "",
        "Inbox assistant:",
        `/read_last ${ctx.cfg.telegramListDefaultLimit} — recent inbox messages`,
        "/read_last 5 — with count; “/read_last 5 unread” for unread only",
        "/from alice@x.com 3 — messages involving that address",
        "/thread alice@x.com — thread for latest match",
        "/search invoice — Gmail search",
        "/reply_last_context — AI draft using thread + contact history",
        "/reply_from alice@x.com — latest message with that contact",
        "",
        formatHelpInboxAssistant(ctx.cfg.telegramListDefaultLimit),
      ].join("\n");
    case "/summary_today":
      return formatSummaryToday(ctx.state, ctx.cfg);
    case "/last_email":
      return formatLastEmail(ctx.state);
    case "/reply_last":
      return formatReplyLast(ctx.state);
    case "/important_today":
      return formatImportantTodayList(ctx.state, ctx.cfg);
    case "/status":
      return formatHealthForTelegram(buildHealthStatus(ctx.cfg, ctx.state, ctx.watcherRunning));
    default:
      return null;
  }
}
