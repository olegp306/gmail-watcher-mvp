import "dotenv/config";
import type { OAuth2Client } from "google-auth-library";
import { loadConfig, configSummaryForLog } from "./config.js";
import { createLogger } from "./logger.js";
import { classifyEmail } from "./classify.js";
import { getAuthClient, getMessage, listInboxUnreadMessageIds } from "./gmail.js";
import {
  hasProcessed,
  loadState,
  markProcessed,
  recordImportantEmail,
  saveState,
} from "./state.js";
import { notifyImportantEmail } from "./notify.js";
import { runTelegramBotLoop } from "./bot/poller.js";
import type { AppState } from "./types.js";

async function main(): Promise<void> {
  const cfg = loadConfig();
  const logger = createLogger(cfg.logLevel);

  logger.info("Starting gmail-watcher", configSummaryForLog(cfg));

  let sharedState: AppState = loadState(logger, cfg.stateRecentImportantCap);
  let authPromise: Promise<OAuth2Client> | null = null;
  const getAuth = () => {
    authPromise ??= getAuthClient(logger);
    return authPromise;
  };

  let watcherRunning = true;
  const abortBot = new AbortController();

  const persistState = (s: AppState) => saveState(s, logger);

  const getBotContext = () => ({
    cfg,
    logger,
    getAuth,
    state: sharedState,
    persistState,
    watcherRunning,
  });

  if (cfg.notifyMode === "telegram") {
    void runTelegramBotLoop(cfg, logger, getBotContext, abortBot.signal);
  }

  async function runOnce(): Promise<void> {
    sharedState.lastPollAt = new Date().toISOString();
    const started = Date.now();
    try {
      const auth = await getAuth();
      const ids = await listInboxUnreadMessageIds(auth, logger);
      ids.sort();
      logger.info("Poll tick", { unreadCount: ids.length });

      for (const id of ids) {
        if (hasProcessed(sharedState, id)) {
          continue;
        }

        try {
          const email = await getMessage(auth, id, logger);
          const result = await classifyEmail(email, cfg, logger);

          if (result.important) {
            recordImportantEmail(
              sharedState,
              {
                messageId: email.id,
                threadId: email.threadId,
                from: email.from,
                subject: email.subject,
                internalDate: email.internalDate,
                classification: result,
              },
              cfg.stateRecentImportantCap,
            );
            try {
              await notifyImportantEmail(cfg, logger, email, result);
            } catch (error) {
              logger.error("Notification failed", { messageId: id, error: String(error) });
            }
          }

          markProcessed(sharedState, id);
        } catch (error) {
          logger.error("Failed to process message", { messageId: id, error: String(error) });
        }
      }

      sharedState.lastSuccessfulPollAt = new Date().toISOString();
      sharedState.lastPollError = undefined;
      logger.info("Poll completed", { ms: Date.now() - started });
    } catch (error) {
      sharedState.lastPollError = String(error);
      logger.error("Poll failed", { error: String(error) });
    } finally {
      persistState(sharedState);
    }
  }

  logger.info("Gmail watcher polling started", { intervalSec: cfg.gmailPollIntervalSec });
  await runOnce();

  const pollTimer = setInterval(() => {
    runOnce().catch((error) => logger.error("runOnce error", { error: String(error) }));
  }, cfg.gmailPollIntervalSec * 1000);

  const shutdown = (signal: string) => {
    logger.info("Shutdown signal received", { signal });
    watcherRunning = false;
    abortBot.abort();
    clearInterval(pollTimer);
    persistState(sharedState);
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
