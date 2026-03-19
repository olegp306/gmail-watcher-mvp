import type { AppConfig } from "./config.js";
import type { AppState, ImportantEmailSnapshot } from "./types.js";
import { isTodayInTz, resolvedTimeZone } from "./utils.js";

export function filterImportantToday(
  state: AppState,
  cfg: AppConfig,
): ImportantEmailSnapshot[] {
  const tz = resolvedTimeZone(cfg.appTimeZone);
  return state.recentImportantEmails.filter(
    (e) => e.classification.important && isTodayInTz(e.internalDate, tz),
  );
}

export function formatSummaryToday(state: AppState, cfg: AppConfig): string {
  const list = filterImportantToday(state, cfg).slice(-cfg.summaryMaxEmails);
  if (!list.length) {
    return "No important emails recorded for today yet.";
  }
  const lines = [`Important today (${list.length}):`, ""];
  for (const e of list) {
    lines.push(`• ${e.subject || "(no subject)"} — ${e.classification.summary.slice(0, 120)}`);
  }
  return lines.join("\n");
}

export function formatImportantTodayList(state: AppState, cfg: AppConfig): string {
  const list = filterImportantToday(state, cfg);
  if (!list.length) {
    return "No important emails for today.";
  }
  const lines = [`Important emails today (${list.length}):`, ""];
  for (const e of list) {
    lines.push(`- ${e.from} | ${e.subject}`);
    lines.push(`  ${e.classification.category} | reply: ${e.classification.needsReply ? "yes" : "no"}`);
  }
  return lines.join("\n");
}

export function formatLastEmail(state: AppState): string {
  const e = state.lastImportantEmail;
  if (!e) {
    return "No important email recorded yet.";
  }
  return [
    "Last important email",
    "",
    `From: ${e.from}`,
    `Subject: ${e.subject}`,
    `Category: ${e.classification.category}`,
    `Needs reply: ${e.classification.needsReply ? "yes" : "no"}`,
    "",
    "Summary:",
    e.classification.summary,
  ].join("\n");
}

export function formatReplyLast(state: AppState): string {
  const e = state.lastImportantEmail;
  if (!e) {
    return "No important email recorded yet.";
  }
  const draft = e.classification.draftReply ?? "No draft reply stored.";
  return ["Draft reply for last important email:", "", draft].join("\n");
}
