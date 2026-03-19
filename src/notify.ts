import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function sendTelegram(text: string): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    throw new Error("TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing");
  }

  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
    }),
  });

  if (!response.ok) {
    throw new Error(`Telegram notify failed: ${response.status} ${await response.text()}`);
  }
}

async function sendOpenClaw(text: string): Promise<void> {
  const target = process.env.OPENCLAW_NOTIFY_TARGET;

  if (!target) {
    throw new Error("OPENCLAW_NOTIFY_TARGET is missing");
  }

  await execFileAsync("openclaw", [
    "message",
    "send",
    "--to",
    target,
    "--message",
    text,
  ]);
}

export async function sendNotification(text: string): Promise<void> {
  const mode = (process.env.NOTIFY_MODE ?? "log").toLowerCase();

  switch (mode) {
    case "telegram":
      await sendTelegram(text);
      return;
    case "openclaw":
      await sendOpenClaw(text);
      return;
    case "log":
    default:
      console.log("Notification preview:\n");
      console.log(text);
      return;
  }
}
