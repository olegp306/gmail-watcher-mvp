import type { AppConfig } from "./config.js";
import type { Logger } from "./logger.js";
import type { ClassificationResult, ParsedEmail } from "./types.js";
import { formatLogNotification } from "./notify/format.js";
import { sendImportantTelegramNotification } from "./notify/telegram.js";
import { sendOpenClawNotification } from "./notify/openclaw.js";

export async function notifyImportantEmail(
  cfg: AppConfig,
  logger: Logger,
  email: ParsedEmail,
  result: ClassificationResult,
): Promise<void> {
  switch (cfg.notifyMode) {
    case "telegram":
      await sendImportantTelegramNotification(cfg, logger, email, result);
      return;
    case "openclaw": {
      const text = formatLogNotification(email, result);
      await sendOpenClawNotification(cfg, logger, text);
      return;
    }
    case "log":
    default: {
      const text = formatLogNotification(email, result);
      logger.info(`Notification preview:\n${text}`);
      return;
    }
  }
}
