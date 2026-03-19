import type { AppConfig } from "./config.js";
import type { AppState, HealthStatus } from "./types.js";

export function buildHealthStatus(
  cfg: AppConfig,
  state: AppState,
  watcherRunning: boolean,
): HealthStatus {
  return {
    watcherRunning,
    notifyMode: cfg.notifyMode,
    llmEnabled: cfg.llmEnabled,
    lastPollAt: state.lastPollAt,
    lastSuccessfulPollAt: state.lastSuccessfulPollAt,
    lastPollError: state.lastPollError,
    gmailPollIntervalSec: cfg.gmailPollIntervalSec,
  };
}

export function formatHealthForTelegram(h: HealthStatus): string {
  const lines = [
    "Watcher status",
    "",
    `Running: ${h.watcherRunning ? "yes" : "no"}`,
    `Notify mode: ${h.notifyMode}`,
    `LLM: ${h.llmEnabled ? "enabled" : "disabled"}`,
    `Poll interval: ${h.gmailPollIntervalSec}s`,
    `Last poll: ${h.lastPollAt ?? "n/a"}`,
    `Last successful poll: ${h.lastSuccessfulPollAt ?? "n/a"}`,
  ];
  if (h.lastPollError) {
    lines.push("", `Last poll error: ${h.lastPollError}`);
  }
  return lines.join("\n");
}
