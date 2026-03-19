import type { AppConfig } from "../config.js";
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
        "Commands:",
        "/help — list commands",
        "/summary_today — summaries of important emails today",
        "/last_email — last important email",
        "/reply_last — draft reply for last important email",
        "/important_today — list important emails today",
        "/status — watcher health",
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
