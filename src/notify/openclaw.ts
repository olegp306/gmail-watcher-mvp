import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { AppConfig } from "../config.js";
import type { Logger } from "../logger.js";

const execFileAsync = promisify(execFile);

export async function sendOpenClawNotification(cfg: AppConfig, logger: Logger, text: string): Promise<void> {
  const target = cfg.openclawNotifyTarget;
  if (!target) {
    throw new Error("OPENCLAW_NOTIFY_TARGET is missing");
  }

  await execFileAsync("openclaw", ["message", "send", "--to", target, "--message", text]);
  logger.info("Sent notification via OpenClaw");
}
